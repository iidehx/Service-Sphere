import {
  DataSet,
  englishDataset,
  englishRecommendedTransformers,
  RegExpMatcher,
} from 'obscenity';

// Kept byte-for-byte identical to functions/src/contentFilter.ts, which repeats
// the check server-side (tests/contentFilter.test.mjs enforces this).

// "Dick" is a common US first name and street name.
const REMOVED_WORDS = new Set(['dick']);

// Ordinary trade vocabulary the stock dataset would otherwise reject.
const TRADE_TERMS = [
  'ball cock', 'bastard file', 'bastard cut', 'bastard thread', 'butt joint', 'butt hinge',
  'chink in', 'chinking', 'dyke pliers', 'dykes pliers', 'van dyke', 'fire retardant', 'retardant',
  'pussy willow', 'rapeseed', 'sex bolt', 'tit for tat',
];

const dataset = new DataSet<{ originalWord: string }>()
  .addAll(englishDataset)
  .removePhrasesIf((phrase) => REMOVED_WORDS.has(phrase.metadata?.originalWord ?? ''))
  .build();

const matcher = new RegExpMatcher({
  ...dataset,
  whitelistedTerms: [...(dataset.whitelistedTerms ?? []), ...TRADE_TERMS],
  ...englishRecommendedTransformers,
});

export const OBJECTIONABLE_CONTENT_MESSAGE =
  'This contains language that is not allowed. Please reword it and try again.';

export function hasObjectionableContent(...texts: Array<string | null | undefined>): boolean {
  return texts.some((text) => Boolean(text) && matcher.hasMatch(text as string));
}
