import { useEffect, useMemo, useState } from 'react';
import { normalizeJapanese } from './dictionaryModel';
import type { ProgressMap, Story, Token } from './types';
import type { LearnerVocabularyItem } from './vocabulary';

type IndexedToken = Pick<Token, 'surface' | 'lemma' | 'reading' | 'type' | 'target'>;
export interface IndexedStory {
  id: string; title: string; targets: Story['targets']['vocabulary'];
  sentences: { id: string; text: string; translation_es?: string; tokens: IndexedToken[] }[];
}
export interface Encounter {
  surface: string; surfaceReading: string; lemma: string; reading: string; sources: Map<string, string>;
  target: boolean; meaning?: string; sentence: string; translation?: string; story: string;
}
export type ReadingHistory = Map<string, Encounter>;
const empty: ReadingHistory = new Map();
const pair = (lemma: string, reading: string) => JSON.stringify([normalizeJapanese(lemma), normalizeJapanese(reading)]);

// The reading of a conjugated form is not the dictionary reading. Match its
// kanji stem, keeping different pronunciations of e.g. 開く apart.
export function encounterKey(token: IndexedToken) {
  const lemma = normalizeJapanese(token.lemma);
  const reading = normalizeJapanese(token.reading);
  if ((token.type === 'verb' || token.type === 'adjective') && /\p{Script=Han}/u.test(lemma)) {
    const suffix = normalizeJapanese(token.surface).match(/[ぁ-ん]+$/u)?.[0] ?? '';
    const stem = suffix && reading.endsWith(suffix) ? reading.slice(0, -suffix.length) : reading;
    return pair(lemma, stem);
  }
  if ((token.type === 'verb' || token.type === 'adjective') && /^[ぁ-ん]+$/u.test(lemma)) {
    return pair(lemma, lemma);
  }
  return pair(lemma, reading);
}

export function readingHistory(index: IndexedStory[], progress: ProgressMap, exclude?: string): ReadingHistory {
  const result: ReadingHistory = new Map();
  const meanings = new Map<string, string>();
  for (const story of index) for (const word of story.targets) {
    if (word.meaning_es) meanings.set(pair(word.lemma, word.reading), word.meaning_es);
  }
  const byDate = (id: string) => Date.parse(progress[id]?.last_opened ?? '') || 0;
  for (const story of [...index].sort((a,b) => byDate(b.id) - byDate(a.id))) {
    const state = progress[story.id];
    if (!state || story.id === exclude) continue;
    const seen = new Set(state.seen_sentences ?? [state.last_sentence]);
    for (const sentence of story.sentences) {
      if (!state.completed && !seen.has(sentence.id)) continue;
      for (const token of sentence.tokens) {
        const key = encounterKey(token);
        const previous = result.get(key);
        const sources = previous?.sources ?? new Map<string, string>();
        sources.set(story.id, story.title);
        const target = token.target && story.targets.find((w) => w.lemma === token.lemma);
        if (previous && (!target || previous.target)) continue;
        const reading = normalizeJapanese(target ? target.reading : token.reading);
        result.set(key, { surface: token.surface, surfaceReading: normalizeJapanese(token.reading), lemma: token.lemma, reading, sources, story: story.title,
          target: Boolean(target), meaning: target ? target.meaning_es ?? meanings.get(pair(token.lemma, reading)) : undefined,
          sentence: sentence.text, translation: sentence.translation_es });
      }
    }
  }
  return result;
}

export function automaticCards(history: ReadingHistory, items: LearnerVocabularyItem[]) {
  const known = new Set(items.filter((item) => item.status === 'known').map((item) => pair(item.lemma, item.reading)));
  const unique = new Map<string, Encounter>();
  for (const word of history.values()) {
    const key = pair(word.lemma, word.reading);
    if (word.target && !known.has(key)) unique.set(key, word);
  }
  return [...unique.values()].sort((a,b) => b.sources.size - a.sources.size);
}

export function useReadingHistory(progress: ProgressMap, active: boolean, exclude: string | null) {
  const [index, setIndex] = useState<IndexedStory[]>();
  const needed = active && Object.values(progress).some((item) => item.story_id !== exclude
    && (item.completed || item.last_sentence || item.seen_sentences?.length));
  useEffect(() => {
    if (!needed || index) return;
    const controller = new AbortController();
    fetch(import.meta.env.BASE_URL + 'content/review.json', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && Array.isArray(data)) setIndex(data);
      }).catch(() => { /* Reading and manual review remain available. */ });
    return () => controller.abort();
  }, [needed, index, exclude]);
  return useMemo(() => needed && index ? readingHistory(index, progress, exclude ?? undefined) : empty,
    [needed, index, progress, exclude]);
}
