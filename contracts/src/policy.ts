/**
 * How frame scores become a level and a verdict, for the bot and the API alike:
 * every score is calibrated so the model's own threshold is 50; a category counts when it is above 50.
 */
import { CUTOFF, type Level } from './levels.ts';
import type { ArtPolicy, Policy, PolicyResult } from './analyze.js';

export interface FrameScores {
  revealing: number;
  implied_nudity: number;
  explicit: number;
  sex_object: number;
  art: number;
}

export function levelScore(f: FrameScores, level: 1 | 2 | 3): number {
  return level === 1 ? f.revealing : level === 2 ? f.implied_nudity : f.explicit;
}

/** Highest level whose score is above the cutoff in this frame. */
export function detectedLevel(f: FrameScores): Level {
  if (f.explicit > CUTOFF) return 3;
  if (f.implied_nudity > CUTOFF) return 2;
  if (f.revealing > CUTOFF) return 1;
  return 0;
}

/** Highest level over all frames, plus the flags when any frame shows them (= `NudityLevelEvaluator.Detect`). */
export function detect(frames: FrameScores[]): { level: Level; sexObject: boolean; art: boolean } {
  let level: Level = 0;
  let sexObject = false;
  let art = false;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const l: Level = f.explicit > CUTOFF ? 3 : f.implied_nudity > CUTOFF ? 2 : f.revealing > CUTOFF ? 1 : 0;
    if (l > level) level = l;
    if (f.sex_object > CUTOFF) sexObject = true;
    if (f.art > CUTOFF) art = true;
  }
  return { level, sexObject, art };
}

export function maxOverFrames(frames: FrameScores[]): FrameScores {
  let revealing = 0;
  let implied_nudity = 0;
  let explicit = 0;
  let sex_object = 0;
  let art = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    if (f.revealing > revealing) revealing = f.revealing;
    if (f.implied_nudity > implied_nudity) implied_nudity = f.implied_nudity;
    if (f.explicit > explicit) explicit = f.explicit;
    if (f.sex_object > sex_object) sex_object = f.sex_object;
    if (f.art > art) art = f.art;
  }
  return { revealing, implied_nudity, explicit, sex_object, art };
}

function artBlockFrom(art: ArtPolicy, fallback: 1 | 2 | 3): 1 | 2 | 3 | null {
  switch (art) {
    case 'block_from_1':
      return 1;
    case 'block_from_2':
      return 2;
    case 'block_from_3':
      return 3;
    case 'allow':
      return null;
    default:
      return fallback;
  }
}

export function evaluatePolicy(frames: FrameScores[], p: Policy): PolicyResult & { score: number } {
  let blocked = false;
  let score = 0;
  let matched: Level | null = null;
  let matchedViaArt = false;
  let sexObject = false;
  const artSameAsPhotos = p.art === 'same_as_photos';
  const artLimit = artSameAsPhotos ? p.block_level : artBlockFrom(p.art, p.block_level);
  const blockSex = p.block_sex_objects;

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const viaArt = !artSameAsPhotos && f.art > CUTOFF;
    const blockFrom = viaArt ? artLimit : p.block_level;
    if (blockFrom === null) continue;

    let frameScore = f.explicit;
    let frameMatched: Level | null = f.explicit > CUTOFF ? 3 : null;
    if (blockFrom <= 2) {
      if (f.implied_nudity > frameScore) frameScore = f.implied_nudity;
      if (frameMatched === null && f.implied_nudity > CUTOFF) frameMatched = 2;
    }
    if (blockFrom === 1) {
      if (f.revealing > frameScore) frameScore = f.revealing;
      if (frameMatched === null && f.revealing > CUTOFF) frameMatched = 1;
    }

    let frameSexObject = false;
    if (blockSex) {
      if (f.sex_object > CUTOFF) frameSexObject = true;
      if (f.sex_object > frameScore) frameScore = f.sex_object;
    }

    if (frameScore > score) score = frameScore;
    if (frameScore > CUTOFF) {
      blocked = true;
      if (frameMatched !== null && (matched === null || frameMatched > matched)) {
        matched = frameMatched;
        matchedViaArt = viaArt;
      }
      if (frameSexObject) sexObject = true;
    }
  }

  const reason: PolicyResult['reason'] = !blocked ? null : matched !== null ? (matchedViaArt ? 'art_level' : 'level') : sexObject ? 'sex_object' : 'level';
  return { blocked, reason, matched_level: matched, score };
}
