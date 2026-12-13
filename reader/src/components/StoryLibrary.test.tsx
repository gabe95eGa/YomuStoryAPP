import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { StoryLibrary } from './StoryLibrary';
import { mixLibrary } from './libraryArt';
import type { StoryListing } from '../lib/types';

const stories = ['cooking_001', 'cooking_002', 'travel_001', 'travel_002', 'daily_007'].map((id): StoryListing => ({
  id, path: '', title: id, title_es: id, topics: [], level: 'N4', difficulty: 2, estimated_minutes: 4,
}));

it('shows featured work first and alternates subjects without reordering the manifest', () => {
  const before = structuredClone(stories);
  expect(mixLibrary(stories).map((story) => story.id)).toEqual([
    'daily_007', 'cooking_001', 'travel_001', 'cooking_002', 'travel_002',
  ]);
  expect(stories).toEqual(before);
  expect(mixLibrary([])).toEqual([]);
});

it('limits surprise picks to results and prioritizes unread stories', async () => {
  const user = userEvent.setup();
  const onOpen = vi.fn();
  const progress = { cooking_001: { story_id: 'cooking_001', last_opened: '2026-10-15T10:00:00Z', completed: true } };
  render(<StoryLibrary progress={progress} stories={stories} onOpen={onOpen} />);
  const surprise = screen.getByRole('button', { name: 'Sorpréndeme' });
  const search = screen.getByRole('searchbox', { name: 'Buscar lecturas' });
  await user.type(search, 'cocina');
  await user.click(surprise);
  expect(onOpen).toHaveBeenCalledWith('cooking_002');
  await user.type(search, ' 001');
  await user.click(surprise);
  expect(onOpen).toHaveBeenLastCalledWith('cooking_001');
  await user.type(search, 'xx');
  expect(surprise).toBeDisabled();
});
