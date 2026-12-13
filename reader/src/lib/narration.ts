export type NarrationPhase = 'idle' | 'playing' | 'paused' | 'ended' | 'error';
export interface LocalVoice { id: string; name: string; lang: string }
export interface NarrationState {
  supported: boolean; voices: LocalVoice[]; voiceId: string; rate: number;
  phase: NarrationPhase; sentence: number | null; error?: 'voice' | 'playback' | 'timeout';
}
export interface SpeechEnvironment {
  synth: Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel' | 'addEventListener' | 'removeEventListener'>;
  utterance: (text: string) => SpeechSynthesisUtterance;
}
const voiceId = (voice: SpeechSynthesisVoice) => JSON.stringify([voice.voiceURI, voice.name, voice.lang]);
export const localJapaneseVoices = (voices: SpeechSynthesisVoice[]) => voices.filter((voice) => voice.localService === true && /^ja(?:[-_]|$)/i.test(voice.lang));
export const NARRATION_RATES = [0.65, 0.8, 1, 1.15];
const PREFERENCES = 'yomustory.narration.v1';
function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES) ?? '{}');
    return {
      voiceId: typeof saved?.voiceId === 'string' ? saved.voiceId : '',
      rate: NARRATION_RATES.includes(saved?.rate) ? Number(saved.rate) : 0.8,
    };
  } catch { return { voiceId: '', rate: 0.8 }; }
}
function browserSpeech(): SpeechEnvironment | undefined {
  if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  return { synth: window.speechSynthesis, utterance: (text) => new window.SpeechSynthesisUtterance(text) };
}

// Only installed Japanese voices are eligible. No default/cloud fallback and no
// HTTP requests, keys, text uploads, persisted audio or learner-state writes.
export function createLocalNarrator(sentences: string[], environment: () => SpeechEnvironment | undefined = browserSpeech) {
  let speech: SpeechEnvironment | undefined;
  const preferences = readPreferences();
  function savePreferences() {
    try { localStorage.setItem(PREFERENCES, JSON.stringify(preferences)); }
    catch { /* Device storage may be blocked. Keep session controls usable. */ }
  }
  let state: NarrationState = { supported: false, voices: [], voiceId: '', rate: preferences.rate, phase: 'idle', sentence: null };
  const listeners = new Set<() => void>();
  let generation = 0;
  let currentUtterance: SpeechSynthesisUtterance | undefined;
  let startTimer: number | undefined;
  let continuous = true;
  let onSentence: (index: number) => void = () => {};
  const publish = (patch: Partial<NarrationState>) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };
  function cancelOwned() {
    window.clearTimeout(startTimer);
    generation++;
    const owned = currentUtterance; currentUtterance = undefined;
    if (owned) {
      try { speech?.synth.cancel(); }
      catch { /* A suspended synthesis service can no longer be cancelled. */ }
    }
  }
  function stop() { cancelOwned(); publish({ phase: 'idle', sentence: null, error: undefined }); }
  function refresh() {
    if (!speech) return;
    let voices: SpeechSynthesisVoice[];
    try { voices = localJapaneseVoices(speech.synth.getVoices()); }
    catch { cancelOwned(); publish({ voices: [], voiceId: '', phase: 'error', error: 'voice' }); return; }
    const choices = [...new Map(voices.map((voice) => [voiceId(voice), { id: voiceId(voice), name: voice.name, lang: voice.lang }])).values()];
    const active = state.phase === 'playing' || state.phase === 'paused';
    const current = choices.find((voice) => voice.id === state.voiceId);
    const preferred = choices.find((voice) => voice.id === preferences.voiceId);
    if (active && !current) stop();
    const selected = (active && current) || preferred || current || choices[0];
    if (selected && state.error === 'voice') stop();
    publish({ voices: choices, voiceId: selected?.id ?? '' });
  }
  function speakAt(index: number, ticket: number) {
    if (!speech || ticket !== generation) return;
    try {
      // Recheck at every sentence, including resume: a voice can disappear or
      // change its locality after the initial discovery event.
      const voice = localJapaneseVoices(speech.synth.getVoices()).find((item) => voiceId(item) === state.voiceId);
      if (!voice) { cancelOwned(); publish({ phase: 'error', error: 'voice' }); refresh(); return; }
      const utterance = speech.utterance(sentences[index]);
      utterance.lang = voice.lang.replace('_', '-'); utterance.voice = voice; utterance.rate = state.rate;
      currentUtterance = utterance;
      // WebKit may silently ignore speak(). Keep the call synchronous with the
      // tap and make the control retryable if no playback event ever arrives.
      let started = false;
      const confirmPlayback = () => {
        if (started || currentUtterance !== utterance) return;
        started = true;
        window.clearTimeout(startTimer);
        onSentence(index);
      };
      utterance.onstart = confirmPlayback;
      utterance.onboundary = confirmPlayback;
      utterance.onend = () => {
        confirmPlayback();
        if (ticket !== generation || currentUtterance !== utterance) return;
        window.clearTimeout(startTimer);
        currentUtterance = undefined;
        if (continuous && index + 1 < sentences.length) speakAt(index + 1, ticket);
        else publish({ phase: 'ended' });
      };
      utterance.onerror = () => {
        if (ticket !== generation || currentUtterance !== utterance) return;
        window.clearTimeout(startTimer);
        currentUtterance = undefined; generation++;
        publish({ phase: 'error', error: 'playback' });
      };
      publish({ phase: 'playing', sentence: index, error: undefined });
      if (ticket !== generation) return;
      startTimer = window.setTimeout(() => {
        if (currentUtterance !== utterance) return;
        cancelOwned();
        publish({ phase: 'error', error: 'timeout' });
      }, 8000);
      speech.synth.speak(utterance);
    } catch { cancelOwned(); publish({ phase: 'error', error: 'playback' }); }
  }
  function playFrom(index: number, nextContinuous = true, notify: (index: number) => void = () => {}) {
    if (!speech || !Number.isInteger(index) || index < 0 || index >= sentences.length) return;
    cancelOwned(); continuous = nextContinuous; onSentence = notify;
    speakAt(index, generation);
  }
  function pause() {
    if (state.phase !== 'playing') return;
    cancelOwned(); publish({ phase: 'paused' });
  }
  function resume() { if (state.phase === 'paused' && state.sentence !== null) playFrom(state.sentence, continuous, onSentence); }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    connect() {
      try { speech = environment(); } catch { return () => {}; }
      if (!speech) return () => {};
      publish({ supported: true });
      speech.synth.addEventListener?.('voiceschanged', refresh);
      window.addEventListener('pagehide', stop);
      window.addEventListener('pageshow', refresh);
      window.addEventListener('focus', refresh);
      const onVisibility = () => {
        if (document.visibilityState === 'visible') refresh();
      };
      document.addEventListener('visibilitychange', onVisibility);
      refresh();
      // Some mobile engines populate the list without firing voiceschanged.
      const retries = [250, 1000, 3000].map((delay) => window.setTimeout(() => {
        if (!state.voices.length || (preferences.voiceId && state.voiceId !== preferences.voiceId)) refresh();
      }, delay));
      return () => {
        retries.forEach((timer) => window.clearTimeout(timer));
        speech?.synth.removeEventListener?.('voiceschanged', refresh);
        window.removeEventListener('pagehide', stop);
        window.removeEventListener('pageshow', refresh);
        window.removeEventListener('focus', refresh);
        document.removeEventListener('visibilitychange', onVisibility);
        cancelOwned(); speech = undefined;
      };
    },
    refresh, playFrom, pause, resume, stop,
    setVoice(id: string) {
      if (!state.voices.some((voice) => voice.id === id)) return;
      stop(); preferences.voiceId = id; savePreferences(); publish({ voiceId: id });
    },
    setRate(rate: number) {
      if (!NARRATION_RATES.includes(rate)) return;
      stop(); preferences.rate = rate; savePreferences(); publish({ rate });
    },
  };
}
export type LocalNarrator = ReturnType<typeof createLocalNarrator>;
