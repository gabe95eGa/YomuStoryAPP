import { describe, expect, it } from 'vitest';
import { automaticCards, encounterKey, readingHistory, type IndexedStory } from './history';
import { exportReview } from './anki';
import { mergeReaderState, parseBackup } from './backup';
import backup from '../test/backups/valid.json';
import type { Story } from './types';

const stories = Object.values(import.meta.glob<Story>('../../../stories/*/*.json', { eager: true, import: 'default' }));
const index: IndexedStory[] = stories.map((s) => ({
  id: s.id, title: s.metadata.title, targets: s.targets.vocabulary,
  sentences: s.content.paragraphs.flatMap((p) => p.sentences),
}));
const entry = { story_id: 'cooking_001', last_opened: '2026-12-13T00:00:00Z', completed: false };

describe('Automatic reading history', () => {
  it('requires actual exposure and excludes the current story, including on reread', () => {
    const story = index.find((item) => item.id === entry.story_id)!;
    expect(readingHistory(index, { cooking_001: entry }).size).toBe(0);
    const partial = { cooking_001: { ...entry, seen_sentences: [story.sentences[1].id] } };
    expect(automaticCards(readingHistory(index, partial), []).map((word) => word.lemma)).toEqual(['材料']);
    expect(readingHistory(index, partial, entry.story_id).size).toBe(0);
    const finished = { cooking_001: { ...entry, completed: true } };
    expect(readingHistory(index, finished, entry.story_id).size).toBe(0);
    expect(automaticCards(readingHistory(index, finished), [])).toHaveLength(5);
  });
  it('matches conjugations while keeping alternate readings apart', () => {
    const verb = { lemma: '開く', surface: '開いた', reading: 'ヒライタ', type: 'verb' };
    expect(encounterKey(verb)).toBe(encounterKey({ ...verb, surface: '開く', reading: 'ひらく' }));
    expect(encounterKey(verb)).not.toBe(encounterKey({ ...verb, reading: 'アイタ' }));
  });
  it('provides bilingual contextual cards for every story, deduplicates, and respects manually known words', () => {
    for (const story of index) {
      const progress = { [story.id]: { ...entry, story_id: story.id, completed: true } };
      const cards = automaticCards(readingHistory(index, progress), []);
      expect(cards.length, story.id).toBe(story.targets.length);
      expect(cards.every((card) => card.translation && card.meaning), story.id).toBe(true);
    }
    const history = readingHistory(index, Object.fromEntries(index.map((s) => [s.id, { ...entry, story_id: s.id, completed: true }])));
    const cards = automaticCards(history, []);
    expect(cards.filter((word) => word.lemma === '約束')).toHaveLength(1);
    const known = { ...backup.vocabulary[0], status: 'known' as const, lemma: '約束', reading: 'ヤクソク' };
    expect(automaticCards(history, [known])).toHaveLength(cards.length - 1);
    expect(exportReview(cards, 'es').text).toContain('ingrediente');
    const english = exportReview(cards, 'en');
    expect(english.text).toContain('ingredient');
    expect(english.text).toContain('yomustory::review');
    expect(english.missing).toBe(0);
  });
  it('restores and merges seen sentences independently of the saved position', () => {
    const record = { ...entry, seen_sentences: ['s1', 's3'] };
    const imported = parseBackup({ ...backup, reading_progress: [record] });
    const state = { preferences: imported.preferences, progress: { cooking_001: { ...entry, last_sentence: 's2' } } };
    const merged = mergeReaderState(state, imported, 'merge').progress.cooking_001;
    expect(merged.last_sentence).toBe('s2');
    expect(new Set(merged.seen_sentences)).toEqual(new Set(['s1','s2','s3']));
    expect(() => parseBackup({ ...backup, reading_progress: [{ ...entry, seen_sentences: [42] }] })).toThrow();
  });
});
