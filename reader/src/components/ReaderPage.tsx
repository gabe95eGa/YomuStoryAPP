import { encounterKey, type ReadingHistory } from '../lib/history';
import { useI18n } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Story, StoryProgress, Token } from '../lib/types';
import { StorySentence } from './StorySentence';
import { VocabularySheet } from './VocabularySheet';
import type { DictionaryService } from '../lib/dictionaryModel';
import type { ReaderPreferences } from '../lib/preferences';
import { useTokenStatuses } from './LearnerState';
import type { FuriganaMode } from '../lib/furigana';
import { loadAppearance, saveAppearance, type ReadingAppearance } from '../lib/appearance';
import { ComprehensionQuiz } from './ComprehensionQuiz';
import { createLocalNarrator } from '../lib/narration';
import { NarrationPanel } from './NarrationPanel';

export function ReaderPage({ history, onSeen, story, progress, onBack, onPosition, onComplete, dictionary, preferences, onPreferences }: {
  history?: ReadingHistory; onSeen?: (storyId: string, ids: string[]) => void;
  story: Story; progress?: StoryProgress; onBack: () => void;
  onPosition: (id: string) => void; onComplete: () => void;
  dictionary?: DictionaryService;
  preferences?: ReaderPreferences; onPreferences?: (patch: Partial<ReaderPreferences>) => void;
}) {
  const { t, language } = useI18n();
  const allSentences = useMemo(() => story.content.paragraphs.flatMap((paragraph) => paragraph.sentences), [story]);
  useEffect(() => {
    if (!onSeen || typeof IntersectionObserver === 'undefined') return;
    const timers = new Map<Element, number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const node = entry.target;
        clearTimeout(timers.get(node));
        if (!entry.isIntersecting || entry.intersectionRatio < 0.55) continue;
        timers.set(node, window.setTimeout(() => {
          if (document.visibilityState !== 'visible') return;
          onSeen(story.id, [node.id.slice('sentence-'.length)]);
          observer.unobserve(node);
        }, 950));
      }
    }, { threshold: 0.55, rootMargin: '-80px 0px -90px' });
    const observe = () => {
      observer.disconnect();
      timers.forEach((timer) => clearTimeout(timer));
      if (!document.hidden) for (const sentence of allSentences) {
        const node = document.getElementById('sentence-' + sentence.id);
        if (node) observer.observe(node);
      }
    };
    observe();
    document.addEventListener('visibilitychange', observe);
    return () => {
      document.removeEventListener('visibilitychange', observe);
      observer.disconnect();
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [onSeen, story.id, allSentences]);
  const narrator = useMemo(() => createLocalNarrator(allSentences.map((sentence) => sentence.text)), [allSentences]);
  const narration = useSyncExternalStore(narrator.subscribe, narrator.getSnapshot);
  const narrating = narration.phase === 'playing' || narration.phase === 'paused';
  const [current, setCurrent] = useState(() => progress?.completed ? 0
    : Math.max(0, allSentences.findIndex((sentence) => sentence.id === progress?.last_sentence)));
  const [sessionFurigana, setFurigana] = useState<FuriganaMode>('adaptive');
  const [sessionLargeText, setLargeText] = useState(false);
  const furigana = preferences?.furigana ?? sessionFurigana;
  const largeText = preferences ? preferences.textSize === 'large' : sessionLargeText;
  const vocabularyStatuses = useTokenStatuses(story, dictionary);
  const [selected, setSelected] = useState<Token | null>(null);
  const [translations, setTranslations] = useState<Set<string>>(() => new Set());
  function toggleTranslation(id: string) {
    setTranslations((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  const [appearance, setAppearance] = useState(loadAppearance);
  const [appearanceNotice, setAppearanceNotice] = useState(false);
  function changeAppearance(patch: Partial<ReadingAppearance>) {
    const next = { ...appearance, ...patch }; setAppearance(next); setAppearanceNotice(!saveAppearance(next));
  }
  useEffect(() => {
    if (!selected) return;
    let frame = 0;
    const adjust = () => {
      const sentence = document.getElementById(`sentence-${allSentences[current].id}`);
      const panel = document.querySelector('.quick-lookup');
      if (!sentence || !panel) return;
      const bounds = sentence.getBoundingClientRect();
      const limit = window.innerWidth < 1100 ? panel.getBoundingClientRect().top - 18 : window.innerHeight - 100;
      const top = (document.querySelector('.reader-toolbar')?.getBoundingClientRect().bottom ?? 80) + 14;
      const offset = bounds.height > limit - top ? bounds.top - top : bounds.bottom > limit ? bounds.bottom - limit : bounds.top < top ? bounds.top - top : 0;
      if (Math.abs(offset) > 2) window.scrollBy({ top: offset, behavior: 'smooth' });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(adjust); };
    schedule(); window.addEventListener('resize', schedule);
    const panel = document.querySelector('.quick-lookup');
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : undefined;
    if (panel) observer?.observe(panel);
    const activeSentence = document.getElementById(`sentence-${allSentences[current].id}`);
    if (activeSentence) observer?.observe(activeSentence);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', schedule); observer?.disconnect(); };
  }, [selected, current]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    if (current > 0) document.getElementById(`sentence-${allSentences[current].id}`)?.scrollIntoView({ block: 'center' });
    // Resume only when this story's keyed component mounts, not on each progress save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function selectSentence(index: number, focus = false) {
    if (index !== current) narrator.stop();
    setSelected(null);
    setCurrent(index);
    onPosition(allSentences[index].id);
    if (focus) {
      const element = document.getElementById(`sentence-${allSentences[index].id}`);
      element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      element?.focus({ preventScroll: true });
    }
  }
  let index = 0;
  return <main className={`reader-page${selected ? ' has-quick' : ''}${narrating ? ' narrating' : ''}`} data-paper={appearance.paper} data-spacing={appearance.spacing} id="main-content" tabIndex={-1}>
    <nav className="reader-toolbar" aria-label={t("Controles de lectura")}>
      <button type="button" className="back-button" onClick={onBack}><span aria-hidden="true">←</span>{t(" Biblioteca")}</button>
      <div className="reader-options">
        <label className="furigana-control">Furigana
          <select value={furigana} onChange={(event) => {
            const mode = event.target.value as FuriganaMode;
            if (onPreferences) onPreferences({ furigana: mode }); else setFurigana(mode);
          }}><option value="all">{t("Todas")}</option><option value="adaptive">{t("Adaptativa")}</option><option value="none">{t("Ninguna")}</option></select>
        </label>
        <button type="button" className="size-button" aria-label={t("Texto grande")} aria-pressed={largeText} onClick={() => onPreferences ? onPreferences({ textSize: largeText ? 'normal' : 'large' }) : setLargeText(!largeText)}>A<span>A</span></button>
        <details className="reader-settings"><summary>{t('Lectura')} <span aria-hidden="true">☷</span></summary>
          <div className="reader-settings-panel">
            <h2>{t('A tu manera')}</h2>
            <label><input type="checkbox" checked={appearance.continuous} onChange={(event) => changeAppearance({ continuous: event.target.checked })} />{t('Párrafos continuos')}</label>
            <label>{t('Espaciado')}<select value={appearance.spacing} onChange={(event) => changeAppearance({ spacing: event.target.value as ReadingAppearance['spacing'] })}><option value="comfortable">{t('Amplio')}</option><option value="compact">{t('Compacto')}</option></select></label>
            <label>{t('Color del papel')}<select value={appearance.paper} onChange={(event) => changeAppearance({ paper: event.target.value as ReadingAppearance['paper'] })}><option value="light">{t('Claro')}</option><option value="sepia">{t('Sepia')}</option><option value="night">{t('Noche')}</option></select></label>
            {appearanceNotice && <p role="status">{t('El aspecto se ha cambiado solo para esta sesión.')}</p>}
          </div>
        </details>
      </div>
    </nav>
    <header className="reader-header"><p className="eyebrow">{t("Una lectura de YomuStory")}</p>
      <h1 lang="ja" tabIndex={-1} ref={title}>{story.metadata.title}</h1><p className="reader-subtitle">{t(story.metadata.title_es)}</p>
      <div className="reader-meta"><span className="badge">{story.metadata.level}</span><span>{story.metadata.estimated_minutes}{t(" min de lectura")}</span>
        <span lang={language === 'en' ? 'en' : 'ja'}>{story.metadata.topics.map(t).join(' · ')}</span></div>
    </header>
    <NarrationPanel narrator={narrator} current={current} onSentence={(next) => {
      setSelected(null); setCurrent(next);
      if (next === current) onSeen?.(story.id, [allSentences[next].id]);
      else onPosition(allSentences[next].id);
      document.getElementById(`sentence-${allSentences[next].id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }} />
    <div className="reader-layout">
      <aside className="reading-aside"><p className="eyebrow">{t("A tu ritmo")}</p><p>{t("Lee primero.")}<br />{t("La ayuda está a un toque.")}</p>
        <div className="aside-art" aria-hidden="true"><span>読</span></div></aside>
      <article className={`reading-surface${largeText ? ' large-text' : ''}${appearance.continuous ? ' continuous-reading' : ''}`} aria-label={t("Texto de la historia")}>
        <div className="word-key">
          <span className="word-seen">{t('Vista en otro texto')}</span>
          <span className="word-learning">{t('Aprendiendo')}</span>
          <span className="word-known">{t('Conocida')}</span>
          <span className="word-target">{t('Objetivo')}</span>
        </div>
        <details className="reader-instructions"><summary>{t('Cómo usar el lector')}</summary>
          <p className="reader-help">{t('Las rayas indican que la palabra apareció en otra lectura. Los puntos indican que la marcaste para aprender y la línea continua que la conoces. El fondo de color señala un objetivo del relato.')}</p>
          <p className="reader-help">{t('Guardamos en este dispositivo las frases que ves o seleccionas y los textos que completas. Ver una palabra nunca la marca como conocida.')}</p>
          <p className="reader-help" id="reader-help">{t("Puedes tocar cualquier palabra para consultarla y guardarla, tenga marcas o no. Las marcas de estado se repiten en todas sus coincidencias identificadas. Pulsa el espacio vacío de una frase para seleccionarla; con el teclado, enfócala y pulsa Intro o Espacio.")}</p></details>
        {story.content.paragraphs.map((paragraph, paragraphIndex) => <div className="story-paragraph" key={paragraph.id}>
          <div className="paragraph-label">{String(paragraphIndex + 1).padStart(2, '0')}</div>
          {paragraph.sentences.map((sentence) => {
            const sentenceIndex = index++;
            return <StorySentence history={history} key={sentence.id} sentence={sentence} number={sentenceIndex + 1} active={sentenceIndex === current}
              translated={translations.has(sentence.id)} onTranslation={() => toggleTranslation(sentence.id)}
              furigana={furigana} selectedToken={selected ?? undefined} vocabularyStatuses={vocabularyStatuses} onSelect={() => selectSentence(sentenceIndex)}
              onToken={(token) => { selectSentence(sentenceIndex); narrator.pause(); setSelected(token); }} />;
          })}
        </div>)}
        {story.comprehension && <ComprehensionQuiz questions={story.comprehension.questions} />}
        <section className="reading-end" aria-labelledby="end-title"><span className="end-mark" aria-hidden="true">終</span>
          <h2 id="end-title">{progress?.completed ? t('Una historia más, un paso más.') : t('Has llegado al final.')}</h2>
          <p>{progress?.completed ? t('Esta lectura está marcada como completada.') : t('Tómate un momento. ¿Qué te ha quedado de esta historia?')}</p>
          {progress?.completed ? <button type="button" className="primary-button" onClick={onBack}>{t("Volver a la biblioteca ")}<span aria-hidden="true">→</span></button>
            : <button type="button" className="primary-button" onClick={() => { narrator.stop(); onComplete(); }}>{t("Completar lectura ")}<span aria-hidden="true">✓</span></button>}
        </section>
      </article>
    </div>
    <nav className={`position-bar${narrating ? ' narrating' : ''}`} aria-label={t("Navegar por las frases")}>
      <button type="button" className="icon-button" aria-label={t("Frase anterior")} disabled={current === 0} onClick={() => selectSentence(current - 1, true)}>←</button>
      <div className="position-info"><span aria-live="polite">{t("Frase ")}{current + 1}{t(' de ')}{allSentences.length}{progress?.completed ? t(' · Completada') : ''}</span>
        <progress aria-label={t("Posición en la lectura")} max={allSentences.length} value={current + 1} /></div>
      <button type="button" className="position-translation" aria-label={t('Traducción de la frase actual')}
        aria-expanded={translations.has(allSentences[current].id)} aria-controls={`translation-${allSentences[current].id}`}
        onClick={() => { toggleTranslation(allSentences[current].id); document.getElementById(`sentence-${allSentences[current].id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>{t('Traducción')}</button>
      <button type="button" className="icon-button" aria-label={t("Frase siguiente")} disabled={current === allSentences.length - 1} onClick={() => selectSentence(current + 1, true)}>→</button>
      {narrating && <div className="narration-transport"><span>{t('Voz local')}</span>
        <button type="button" onClick={narration.phase === 'playing' ? narrator.pause : narrator.resume}>{narration.phase === 'playing' ? t('Pausar audio') : t('Reanudar audio')}</button>
        <button type="button" onClick={narrator.stop}>{t('Detener audio')}</button></div>}
    </nav>
    {selected && <VocabularySheet encounter={history?.get(encounterKey(selected))} key={`${current}:${selected.start}:${selected.surface}`} quick token={selected} dictionary={dictionary} onClose={() => setSelected(null)} />}
  </main>;
}
