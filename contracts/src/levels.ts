/**
 * The nudity content levels. The single source for the bot, the dashboard, docs, playground and
 * SDK copy.
 */
export const LEVELS = [
  { level: 0, name: 'Everyday', description: 'Regular, fully clothed content. Always allowed.' },
  { level: 1, name: 'Revealing', description: 'Swimwear, lingerie and outfits that show more skin.' },
  { level: 2, name: 'Implied Nudity', description: 'Unclothed, with intimate areas covered or out of view.' },
  { level: 3, name: 'Explicit', description: 'Visible intimate areas.' },
] as const;

export type Level = 0 | 1 | 2 | 3;
export type BlockableLevel = 1 | 2 | 3;

/** Scores are calibrated so the model's own tuned threshold sits at 50; a category counts above 50. */
export const CUTOFF = 50;

export const SEX_OBJECT_LABEL = 'Adult toy or object';
export const ART_LABEL = 'Drawing, anime, painting, statue, stylized 3D';
