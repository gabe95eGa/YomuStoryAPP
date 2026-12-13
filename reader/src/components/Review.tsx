import { useState } from 'react';
import { useI18n } from '../lib/i18n';
import type { Encounter } from '../lib/history';

export function Review({ cards, seen }: { cards: Encounter[]; seen: number }) {
  const { t } = useI18n();
  const [index, setIndex] = useState<number>();
  const [revealed, setRevealed] = useState(false);
  const card = index === undefined ? undefined : cards[index];
  function select(next?: number) { setRevealed(false); setIndex(next); }
  return <section className="review" aria-labelledby="review-title">
    <div className="review-copy">
      <p className="eyebrow">{t('Palabras vistas')} · {seen}</p>
      <h2 id="review-title">{t('Repasa lo que lees')}</h2>
      <p>{t('Las palabras objetivo se guardan al leer. Aquí puedes repasarlas sin clasificarlas. Las conocidas quedan fuera.')}</p>
      {cards.length > 0 ? <div className="review-actions">
        <button type="button" onClick={() => select(card ? undefined : 0)}>{card ? t('Cerrar repaso') : t('Empezar repaso') + ' · ' + cards.length}</button>
        <button type="button" className="review-link" onClick={() => document.getElementById('anki-title')?.focus()}>{t('Exportar a Anki')} ↓</button>
      </div> : <a href="#/">{t('Ir a la biblioteca')} →</a>}
    </div>
    {card && index !== undefined ? <div className="review-card" aria-live="polite">
      <small>{index + 1} / {cards.length} · <span lang="ja">{card.story}</span></small>
      <h3 lang="ja">{card.lemma}</h3>
      <p lang="ja">{card.sentence}</p>
      {revealed && <div className="review-answer">
        <strong lang="ja">{card.reading}</strong> {card.meaning && ' · ' + t(card.meaning)}
        <p>{t(card.translation ?? '')}</p>
      </div>}
      {!revealed ? <button type="button" onClick={() => setRevealed(true)}>{t('Ver respuesta')}</button>
        : <button type="button" onClick={() => select(index + 1 < cards.length ? index + 1 : undefined)}>
          {index + 1 < cards.length ? t('Otra palabra') : t('Terminar repaso')} →</button>}
    </div> : <div className="review-stack" aria-hidden="true"><span lang="ja">{cards[0]?.lemma ?? '言葉'}</span></div>}
  </section>;
}
