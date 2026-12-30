import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasObjectionableContent } from '../lib/contentFilter.ts';

test('ordinary trade vocabulary is never blocked', () => {
  const allowed = [
    'Replace ball cock in toilet tank', 'cockroach infestation in kitchen', 'caulk the bathtub', 'butt joint on the deck',
    'garden hoe and rake', 'male to female hose adapter', 'black pipe nipple', 'crack in the foundation', 'Dick Van Dyke Ave',
    'bastard file', 'fire retardant spray', 'pussy willow trimming', 'dyke pliers', 'stud finder', 'erect a fence',
    'rapeseed oil stain', 'raccoon removal', 'Essex County', 'shitake mushrooms', 'Can you come tomorrow?', '',
  ];
  for (const text of allowed) assert.equal(hasObjectionableContent(text), false, text);
});

test('abusive language is blocked, including simple disguises', () => {
  for (const text of ['fuck you', 'you are a b1tch', 'fuuuuck off']) {
    assert.equal(hasObjectionableContent('fine', text), true, text);
  }
  assert.equal(hasObjectionableContent(null, undefined), false);
});

test('the server repeats exactly the same filter', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(read('../lib/contentFilter.ts'), read('../functions/src/contentFilter.ts'));
});
