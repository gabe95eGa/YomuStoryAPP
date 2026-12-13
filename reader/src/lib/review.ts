import { vocabularyId } from './vocabulary';
import type { Encounter } from './history';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export interface Schedule { reviewed: number; due: number; days: number }
export type Reviews = Record<string, Schedule>;
export const reviewKey = (card: Pick<Encounter, 'lemma' | 'reading'>) => vocabularyId(card.lemma, card.reading);
const storageKey = 'yomustory.review.v1';

export function schedule(previous: Schedule | undefined, grade: Grade, now: number): Schedule {
  const last = previous?.days ?? 0;
  const days = Math.min(365, {
    again: 0, hard: Math.max(1, Math.ceil(last * 1.2)),
    good: Math.max(2, Math.ceil(last * 2.3)), easy: Math.max(4, Math.ceil(last * 3.5)),
  }[grade]);
  // Keep the same local time across daylight-saving changes.
  const date = new Date(now);
  const due = days ? date.setDate(date.getDate() + days) : now + 600000;
  return { reviewed: now, due, days };
}

export function dueCards(cards: Encounter[], reviews: Reviews, now: number) {
  const due = (card: Encounter) => reviews[reviewKey(card)]?.due ?? Infinity;
  return cards.filter((card) => !reviews[reviewKey(card)] || due(card) <= now)
    .sort((a,b) => due(a) - due(b));
}

export function validReviews(value: unknown): value is Reviews {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 100000 && entries.every(([key, item]) =>
    /^token:[^:]+:[^:]+$/.test(key) && key.length <= 4096 && item && typeof item === 'object'
    && Object.keys(item).length === 3 && Number.isSafeInteger(item.reviewed) && item.reviewed > 0
    && Number.isSafeInteger(item.due) && item.due > item.reviewed && item.due < 8640000000000000
    && Number.isInteger(item.days) && item.days >= 0 && item.days <= 365);
}
export function loadReviews(): Reviews {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (validReviews(data)) return data;
  } catch { /* An unavailable store is reported when grading. */ }
  return {};
}
export function saveReviews(data: Reviews) {
  try { localStorage.setItem(storageKey, JSON.stringify(data)); }
  catch { return 'No se ha podido guardar el repaso en este dispositivo.'; }
}
