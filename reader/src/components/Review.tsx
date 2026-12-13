import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';
import type { Encounter } from '../lib/history';
import { dueCards, reviewKey, schedule, type Grade, type Reviews } from '../lib/review';

export interface ReviewProps { reviews: Reviews; onReviews: (next: Reviews) => string | undefined }
const grades = [['again', 'Otra vez'], ['hard', 'Con esfuerzo'], ['good', 'Bien'], ['easy', 'Fácil']] as const;

export function Review({ cards, seen, reviews, onReviews }: ReviewProps & { cards: Encounter[]; seen: number }) {
  const { t, language } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  const [session, setSession] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState('');
  const due = dueCards(cards, reviews, now);
  const upcoming = cards.map((word) => reviews[reviewKey(word)]?.due).filter((date) => date > now);
  const nextTime = Math.min(...upcoming);
  const index = session.findIndex((key) => due.some((word) => reviewKey(word) === key));
  const card = due.find((word) => reviewKey(word) === session[index]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = Number.isFinite(nextTime) ? window.setTimeout(refresh, Math.min(86400000, Math.max(0, nextTime - Date.now()) + 50)) : undefined;
    window.addEventListener('focus', refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh); };
  }, [nextTime, now]);
  useEffect(() => { setRevealed(false); setError(''); }, [card]);
  function grade(answer: Grade) {
    if (!card) return;
    const key = reviewKey(card);
    const time = Date.now();
    const warning = onReviews({ ...reviews, [key]: schedule(reviews[key], answer, time) });
    if (warning) { setError(warning); return; }
    setDone(index + 1 === session.length);
    setSession(session.slice(index + 1));
    setRevealed(false);
    setNow(time);
  }
  return <section className="review" aria-labelledby="review-title">
    <div className="review-copy">
      <p className="eyebrow">{t('Palabras vistas')} · {seen}</p>
      <h2 id="review-title">{t('Cuaderno de repaso')}</h2>
      <p aria-live="polite">{!cards.length ? t('Al leer, aquí aparecerán las palabras objetivo que aún no has marcado como conocidas.')
        : due.length ? t('Para repasar ahora') + ' · ' + due.length
        : t('Al día. Próximo repaso') + ' · ' + new Date(nextTime).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <div className="review-actions">
        {card ? <button type="button" className="review-link" onClick={() => setSession([])}>{t('Cerrar repaso')}</button>
          : due.length ? <button type="button" onClick={() => { setDone(false); setSession(due.slice(0, 10).map(reviewKey)); }}>
            {done ? t('Otra tanda') : t('Empezar repaso')} · {Math.min(10, due.length)} →</button>
          : <a href="#/">{t('Ir a la biblioteca')} →</a>}
        {!!cards.length && !card && <button type="button" className="review-link" onClick={() => document.getElementById('anki-title')?.focus()}>{t('Exportar a Anki')} ↓</button>}
      </div>
      <details><summary>{t('Cómo se programa')}</summary>
        <p>{t('Repasa hasta diez palabras por tanda. Si fallas, la palabra vuelve en diez minutos. Si la recuerdas, el intervalo crece según tu respuesta. Solo tú decides qué palabras son conocidas.')}</p>
      </details>
    </div>
    {card ? <div className="review-card" aria-live="polite">
      <small>{t('Quedan')} · {session.length - index}　/　<span lang="ja">{card.story}</span></small>
      <h3 lang="ja">{card.lemma}</h3>
      <p lang="ja">{card.sentence}</p>
      {revealed ? <>
        <div className="review-answer"><strong lang="ja">{card.reading}</strong> {card.meaning && ' · ' + t(card.meaning)}
          <p>{t(card.translation ?? '')}</p>
        </div>
        <div className="review-grades">{grades.map(([value, label]) => {
          const { days } = schedule(reviews[reviewKey(card)], value, now);
          return <button key={value} type="button" onClick={() => grade(value)}>
            {t(label)}<small>{days ? days + ' ' + t(days === 1 ? 'día' : 'días') : '10 min'}</small>
          </button>;
        })}</div>
        {error && <p role="alert">{t(error)}</p>}
      </> : <button type="button" onClick={() => setRevealed(true)}>{t('Ver respuesta')}</button>}
    </div> : <div className="review-preview" aria-hidden="true" lang="ja">
      {due.slice(0, 3).map((word) => <span key={reviewKey(word)}>{word.lemma}</span>)}
    </div>}
  </section>;
}
