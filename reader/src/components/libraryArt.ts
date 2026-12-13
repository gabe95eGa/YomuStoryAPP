import type { StoryListing } from '../lib/types';
import cloud from './art/cloud.svg';
import snow from './art/snow.svg';
import moon from './art/moon.svg';
import bird from './art/bird.svg';
import wedding from './art/wedding.svg';
import cafe from './art/cafe.svg';
import food from './art/food.svg';
import umbrella from './art/umbrella.svg';
import street from './art/street.svg';
import sea from './art/sea.svg';

type Cover = { label: string; art: string };
const featured = new Map<string, Cover>([
  ['japan_007', { label: 'Cuentos', art: cloud }],
  ['random_002', { label: 'Ciencia ficción', art: moon }],
  ['daily_007', { label: 'Blog', art: bird }],
  ['random_001', { label: 'Misterio', art: snow }],
  ['relationships_001', { label: 'Comedia', art: wedding }],
]);
const categories = new Map<string, Cover>([
  ['cooking', { label: 'Cocina', art: food }],
  ['daily', { label: 'Vida cotidiana', art: umbrella }],
  ['work', { label: 'Trabajo', art: cafe }],
  ['travel', { label: 'Viajes', art: sea }],
  ['japan', { label: 'Vida en Japón', art: street }],
  ['relationships', { label: 'Relaciones', art: wedding }],
]);

export function coverFor(id: string): Cover {
  return featured.get(id) ?? categories.get(id.split('_')[0]) ?? { label: 'Historias', art: cloud };
}

// Give the independent stories a front shelf, then alternate categories so
// consecutive cards don't all describe the same setting. Never mutate the manifest.
export function mixLibrary(stories: StoryListing[]) {
  const byId = new Map(stories.map((story) => [story.id, story]));
  const result = [...featured.keys()].flatMap((id) => byId.get(id) ?? []);
  const shelves = new Map<string, StoryListing[]>();
  for (const story of stories) {
    if (featured.has(story.id)) continue;
    const category = story.id.split('_')[0];
    if (!shelves.has(category)) shelves.set(category, []);
    shelves.get(category)!.push(story);
  }
  const rows = Math.max(0, ...Array.from(shelves.values(), (shelf) => shelf.length));
  for (let i = 0; i < rows; i++) {
    for (const shelf of shelves.values()) if (shelf[i]) result.push(shelf[i]);
  }
  return result;
}
