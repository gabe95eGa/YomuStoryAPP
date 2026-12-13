import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { Review } from './Review';
import { dueCards, loadReviews, reviewKey, saveReviews, schedule, type Reviews } from '../lib/review';
import { mergeReaderState, parseBackup } from '../lib/backup';
import backup from '../test/backups/valid.json';

const now = Date.parse('2026-12-13T09:00:00Z');
const cards = Array.from({ length: 12 }, (_, i) => ({
  lemma: '朝' + i, reading: 'あさ', surface: '朝', surfaceReading: 'あさ', sources: new Map(),
  target: true, meaning: 'mañana', sentence: '朝です。', translation: 'Es de mañana.', story: '物語',
}));
function Session() {
  const [reviews, update] = useState(loadReviews);
  return <Review cards={cards} seen={12} reviews={reviews} onReviews={(data) => { update(data); return saveReviews(data); }} />;
}
afterEach(() => vi.useRealTimers());
describe('spaced review', () => {
  it('prioritizes overdue reviews over unseen words and distinguishes readings', () => {
    const state = { [reviewKey(cards[1])]: schedule(undefined, 'again', now) };
    expect(dueCards(cards, state, now)).toHaveLength(11);
    expect(dueCards(cards, state, now + 600000)[0]).toBe(cards[1]);
    expect(reviewKey({ ...cards[1], reading: 'ちょう' })).not.toEqual(reviewKey(cards[1]));
    const previous = schedule(undefined, 'easy', now);
    expect(schedule(previous, 'good', previous.due).days).toBe(10);
    expect(schedule(previous, 'again', previous.due).days).toBe(0);
    expect(schedule({ ...previous, days: 365 }, 'easy', now).days).toBe(365);
  });
  it('limits a session, saves only grades, and restores the queue on reload', () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const view = render(<Session />);
    fireEvent.click(screen.getByText(/Empezar repaso · 10/));
    fireEvent.click(screen.getByText('Ver respuesta'));
    expect(loadReviews()).toEqual({});
    fireEvent.click(screen.getByText('Otra vez'));
    expect(screen.getByText('朝1')).toBeVisible();
    expect(loadReviews()[reviewKey(cards[0])].due).toBe(now + 600000);
    view.unmount(); render(<Session />);
    expect(screen.getByText('Para repasar ahora · 11')).toBeVisible();
    act(() => vi.advanceTimersByTime(601000));
    expect(screen.getByText('Para repasar ahora · 12')).toBeVisible();
  });
  it('does not advance if persistence fails', () => {
    render(<Review cards={cards} seen={12} reviews={{}} onReviews={() => 'error'} />);
    fireEvent.click(screen.getByText(/Empezar repaso/)); fireEvent.click(screen.getByText('Ver respuesta'));
    fireEvent.click(screen.getByText('Bien'));
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.getByText('朝0')).toBeVisible();
  });
  it('merges by review time, restores legacy backups and rejects malformed schedules', () => {
    const key = reviewKey(cards[0]);
    const reviews: Reviews = { [key]: schedule(undefined, 'good', now) };
    const incoming = parseBackup({ ...backup, reviews });
    const current = { progress: {}, preferences: incoming.preferences, reviews };
    const newer = { [key]: schedule(undefined, 'hard', now + 1) };
    expect(mergeReaderState(current, { ...incoming, reviews: newer }, 'merge').reviews).toEqual(newer);
    expect(mergeReaderState(current, parseBackup(backup), 'merge').reviews).toEqual(reviews);
    expect(mergeReaderState(current, parseBackup(backup), 'replace').reviews).toEqual({});
    expect(() => parseBackup({ ...backup, reviews: { [key]: { ...reviews[key], days: -1 } } })).toThrow();
  });
});
