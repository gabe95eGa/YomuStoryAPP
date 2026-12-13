import { useI18n, LanguageProvider, LANGUAGE_KEY, loadLanguage, type Language } from './lib/i18n';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadReviews, saveReviews, type Reviews } from './lib/review';
import { useReadingHistory } from './lib/history';
import { contentService, type ContentService } from './lib/content';
import { localProgressStore, type ProgressStore } from './lib/progress';
import type { Manifest, Story, StoryProgress } from './lib/types';
import { StoryLibrary } from './components/StoryLibrary';
import type { DictionaryService } from './lib/dictionaryModel';
import { localPreferencesStore, type PreferencesStore, type ReaderPreferences } from './lib/preferences';
import { createBackupService } from './lib/backup';
import type { VocabularyStateService } from './lib/vocabulary';
import { vocabularyStateService } from './lib/vocabularyStorage';
import { LearnerContext, useVocabularyItems } from './components/LearnerState';
import type { LearnerContextService } from './lib/learnerContext';

const ReaderPage = lazy(() => import('./components/ReaderPage').then((module) => ({ default: module.ReaderPage })).catch(() => ({ default: ModuleUnavailable })));
const VocabularyRoute = lazy(() => import('./components/VocabularyRoute').catch(() => ({ default: ModuleUnavailable })));

type LoadState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };
const getStoryId = () => window.location.hash.match(/^#\/story\/([a-z0-9_]+)$/)?.[1] ?? null;
const message = (error: unknown) => error instanceof Error ? error.message : 'No se pudo cargar la lectura. Inténtalo de nuevo.';

function LoadMessage({ error, onRetry, onBack }: { error?: string; onRetry?: () => void; onBack?: () => void }) {
  const { t, language } = useI18n();
  return <main className="load-message" id="main-content" tabIndex={-1} aria-live="polite">
    <span className="load-mark" lang="ja" aria-hidden="true">読</span>
    <h1>{error ? t('No pudimos abrir esta página.') : t('Preparando tu lectura…')}</h1>
    {error && <p role="alert">{t(error)}</p>}
    {onRetry && <button type="button" className="primary-button" onClick={onRetry}>{t("Intentar de nuevo")}</button>}
    {onBack && <button type="button" className="text-button" onClick={onBack}>{t("Volver a la biblioteca")}</button>}
    {error && <p><a href="https://gabe95ega.github.io/YomuStoryAPP/">{language === 'en' ? 'Open the published website' : 'Abrir la web publicada'}</a></p>}
  </main>;
}

function ModuleUnavailable() {
  return <LoadMessage error="No se pudo cargar esta parte de la aplicación. Recarga la página para intentarlo de nuevo." onRetry={() => window.location.reload()} />;
}

export default function App(props: Parameters<typeof AppContent>[0]) {
  const [language, setLanguage] = useState(loadLanguage);
  const [languageNotice, setLanguageNotice] = useState('');
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = language === 'en' ? 'YomuStory · Japanese reading' : 'YomuStory · Lecturas en japonés';
  }, [language]);
  function changeLanguage(next: Language) {
    setLanguage(next);
    try { localStorage.setItem(LANGUAGE_KEY, next); setLanguageNotice(''); }
    catch { setLanguageNotice(next === 'en' ? 'Language changed for this session; browser storage is unavailable.' : 'Idioma cambiado para esta sesión; el almacenamiento no está disponible.'); }
  }
  return <LanguageProvider language={language}><AppContent {...props} interfaceLanguage={language} onLanguage={changeLanguage} />
    {languageNotice && <p role="status">{languageNotice}</p>}</LanguageProvider>;
}

function AppContent({ content = contentService, store = localProgressStore, dictionary, vocabulary = vocabularyStateService,
  preferenceStore = localPreferencesStore, contextService, interfaceLanguage, onLanguage }: {
  content?: ContentService; store?: ProgressStore; dictionary?: DictionaryService; vocabulary?: VocabularyStateService; preferenceStore?: PreferencesStore;
  contextService?: LearnerContextService;
  interfaceLanguage?: Language; onLanguage?: (language: Language) => void;
}) {
  const { t, language } = useI18n();
  const [initial] = useState(() => store.load());
  const [initialPreferences] = useState(() => preferenceStore.load());
  const [progress, setProgress] = useState(initial.progress);
  const progressRef = useRef(progress);
  const [notice, setNotice] = useState(initial.notice ?? initialPreferences.notice);
  const [storyId, setStoryId] = useState(getStoryId);
  const [isVocabulary, setIsVocabulary] = useState(() => window.location.hash === '#/vocabulary');
  const [preferences, setPreferences] = useState(initialPreferences.preferences);
  const preferencesRef = useRef(preferences);
  const learner = useVocabularyItems(vocabulary);
  const [library, setLibrary] = useState<LoadState<Manifest>>({ status: 'loading' });
  const [story, setStory] = useState<LoadState<Story>>({ status: 'loading' });
  const history = useReadingHistory(progress, isVocabulary || Boolean(storyId), storyId);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const reconnect = () => setRetry((count) => count + 1);
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, []);

  const updateProgress = useCallback((id: string, patch: Partial<StoryProgress>) => {
    const previous = Object.hasOwn(progressRef.current, id) ? progressRef.current[id] : undefined;
    if (patch.last_sentence && !previous?.completed && !patch.completed) {
      const seen = previous?.seen_sentences ?? (previous?.last_sentence ? [previous.last_sentence] : []);
      patch = { ...patch, seen_sentences: [...new Set([...seen, patch.last_sentence])] };
    }
    const next = { ...progressRef.current, [id]: {
      ...(previous ?? { last_opened: new Date().toISOString(), completed: false }), ...patch, story_id: id,
      updated_at: new Date(Math.max(Date.now(), previous ? Date.parse(previous.updated_at ?? previous.last_opened) + 1 : 0)).toISOString(),
    } };
    progressRef.current = next;
    setProgress(next);
    const warning = store.save(next);
    if (warning) setNotice(warning);
  }, [store]);
  const recordSeen = useCallback((id: string, ids: string[]) => {
    const entry = progressRef.current[id];
    if (!entry || entry.completed) return;
    const previous = entry.seen_sentences ?? (entry.last_sentence ? [entry.last_sentence] : []);
    const seen = new Set([...previous, ...ids]);
    if (seen.size > previous.length) updateProgress(id, { seen_sentences: [...seen] });
  }, [updateProgress]);
  const updatePreferences = useCallback((patch: Partial<ReaderPreferences>) => {
    const next = { ...preferencesRef.current, ...patch,
      updatedAt: new Date(Math.max(Date.now(), Date.parse(preferencesRef.current.updatedAt) + 1)).toISOString() };
    preferencesRef.current = next; setPreferences(next);
    const warning = preferenceStore.save(next); if (warning) setNotice(warning);
  }, [preferenceStore]);
  const [reviews, setReviews] = useState(loadReviews);
  const reviewsRef = useRef(reviews);
  function updateReviews(next: Reviews) {
    const warning = saveReviews(next);
    if (warning) return warning;
    reviewsRef.current = next;
    setReviews(next);
  }
  const backup = useMemo(() => createBackupService(vocabulary, {
    read: () => ({ progress: progressRef.current, preferences: preferencesRef.current, reviews: reviewsRef.current }),
    stage(next) {
      const previous = { progress: progressRef.current, preferences: preferencesRef.current, reviews: reviewsRef.current };
      const restore = () => {
        const warnings = [store.save(previous.progress), preferenceStore.save(previous.preferences), saveReviews(previous.reviews)].filter(Boolean);
        if (warnings.length) throw new Error('No se pudo restaurar el almacenamiento local. Conserva la copia de seguridad.');
      };
      try {
        const progressWarning = store.save(next.progress); if (progressWarning) throw new Error(progressWarning);
        const preferenceWarning = preferenceStore.save(next.preferences); if (preferenceWarning) throw new Error(preferenceWarning);
        const reviewWarning = saveReviews(next.reviews ?? {}); if (reviewWarning) throw new Error(reviewWarning);
      } catch (error) { restore(); throw error; }
      return restore;
    },
    committed(next) {
      progressRef.current = next.progress; preferencesRef.current = next.preferences;
      reviewsRef.current = next.reviews ?? {}; setReviews(reviewsRef.current);
      setProgress(next.progress); setPreferences(next.preferences); setNotice(undefined);
    },
  }), [vocabulary, store, preferenceStore]);

  useEffect(() => {
    const handler = () => { setStoryId(getStoryId()); setIsVocabulary(window.location.hash === '#/vocabulary'); };
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLibrary({ status: 'loading' });
    content.loadManifest(controller.signal).then((data) => {
      if (!controller.signal.aborted) setLibrary({ status: 'ready', data });
    }).catch((error) => { if (!controller.signal.aborted) setLibrary({ status: 'error', message: message(error) }); });
    return () => controller.abort();
  }, [content, retry]);
  useEffect(() => {
    if (!storyId || library.status !== 'ready') return;
    const listing = library.data.stories.find((item) => item.id === storyId);
    if (!listing) { setStory({ status: 'error', message: 'Esta lectura no está disponible en la biblioteca.' }); return; }
    const controller = new AbortController();
    setStory({ status: 'loading' });
    content.loadStory(listing, controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        updateProgress(data.id, { last_opened: new Date().toISOString() });
        setStory({ status: 'ready', data });
      }
    }).catch((error) => { if (!controller.signal.aborted) setStory({ status: 'error', message: message(error) }); });
    return () => controller.abort();
  }, [storyId, library, content, updateProgress]);

  function goLibrary() { window.location.hash = ''; }
  const retryLoad = () => setRetry((count) => count + 1);
  return <LearnerContext.Provider value={learner}><div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>{t("Saltar al contenido")}</a>
    <header className="app-header"><button type="button" className="brand" onClick={goLibrary} aria-label={t("YomuStory, biblioteca")}>
      <svg viewBox="0 0 40 36" aria-hidden="true">
        <circle cx="20" cy="11" r="9" fill="#dc5934" />
        <path fill="#14595a" d="M5 10Q15 11 19 18V31Q14 25 5 24ZM35 10Q25 11 21 18V31Q26 25 35 24Z" />
        <path fill="#18363e" d="M1 14H3V26Q13 27 19 34Q10 30 1 30ZM39 14H37V26Q27 27 21 34Q30 30 39 30Z" />
      </svg>
      <span>Yomu<span>Story</span></span></button><div className="header-navigation">
      <nav aria-label={t("Navegación principal")}><a href="#/" aria-current={!storyId && !isVocabulary ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v16M8 4v16M12 4v16M16 5l4 14" /></svg>{t("Biblioteca")}</a>
        <a href="#/vocabulary" aria-current={isVocabulary ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z" /></svg>{t("Vocabulario")}</a></nav>
      <label className="language-control"><span>{language === 'en' ? 'Language' : 'Idioma'}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></svg>
        <select value={interfaceLanguage} onChange={(event) => onLanguage?.(event.target.value as Language)}>
          <option value="es">Español</option><option value="en">English</option>
        </select></label></div></header>
    {notice && <p className="storage-notice" role="status">{t(notice)}</p>}
    <Suspense fallback={<LoadMessage />}>{isVocabulary ? <VocabularyRoute reviews={reviews} onReviews={updateReviews} history={history} backup={backup} contextService={contextService} vocabulary={vocabulary} /> : library.status === 'loading' ? <LoadMessage />
      : library.status === 'error' ? <LoadMessage error={library.message} onRetry={retryLoad} />
      : !storyId ? <StoryLibrary stories={library.data.stories} progress={progress} onOpen={(id) => { window.location.hash = `/story/${id}`; }} />
      : story.status === 'error' ? <LoadMessage error={story.message} onRetry={retryLoad} onBack={goLibrary} />
      : story.status !== 'ready' || story.data.id !== storyId ? <LoadMessage />
      : <ReaderPage history={history} onSeen={recordSeen} key={story.data.id} story={story.data} progress={progress[storyId]} onBack={goLibrary} dictionary={dictionary}
          preferences={preferences} onPreferences={updatePreferences}
          onPosition={(id) => updateProgress(storyId, { last_sentence: id })}
          onComplete={() => updateProgress(storyId, { completed: true, last_sentence: story.data.content.paragraphs.at(-1)!.sentences.at(-1)!.id })} />}</Suspense>
  </div></LearnerContext.Provider>;
}
