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

const LEVELS: readonly [1, 2, 3] = [1, 2, 3];

export function levelScore(f: FrameScores, level: 1 | 2 | 3): number {
  return level === 1 ? f.revealing : level === 2 ? f.implied_nudity : f.explicit;
}

/** Highest level whose score is above the cutoff in this frame. */
export function detectedLevel(f: FrameScores): Level {
  let detected: Level = 0;
  for (const level of LEVELS) {
    if (levelScore(f, level) > CUTOFF && level > detected) detected = level;
  }
  return detected;
}

/** Highest level over all frames, plus the flags when any frame shows them (= `NudityLevelEvaluator.Detect`). */
export function detect(frames: FrameScores[]): { level: Level; sexObject: boolean; art: boolean } {
  let level: Level = 0;
  let sexObject = false;
  let art = false;
  for (const f of frames) {
    const l = detectedLevel(f);
    if (l > level) level = l;
    sexObject ||= f.sex_object > CUTOFF;
    art ||= f.art > CUTOFF;
  }
  return { level, sexObject, art };
}

export function maxOverFrames(frames: FrameScores[]): FrameScores {
  const out: FrameScores = { revealing: 0, implied_nudity: 0, explicit: 0, sex_object: 0, art: 0 };
  for (const f of frames) {
    out.revealing = Math.max(out.revealing, f.revealing);
    out.implied_nudity = Math.max(out.implied_nudity, f.implied_nudity);
    out.explicit = Math.max(out.explicit, f.explicit);
    out.sex_object = Math.max(out.sex_object, f.sex_object);
    out.art = Math.max(out.art, f.art);
  }
  return out;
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

/** The level this frame is judged from: the art policy when the frame is art, else the policy's block level. */
function effectiveBlockFrom(f: FrameScores, p: Policy): { blockFrom: 1 | 2 | 3 | null; viaArt: boolean } {
  if (p.art === 'same_as_photos' || f.art <= CUTOFF) return { blockFrom: p.block_level, viaArt: false };
  return { blockFrom: artBlockFrom(p.art, p.block_level), viaArt: true };
}

export function evaluatePolicy(frames: FrameScores[], p: Policy): PolicyResult & { score: number } {
  let blocked = false;
  let score = 0;
  let matched: Level | null = null;
  let matchedViaArt = false;
  let sexObject = false;

  for (const f of frames) {
    const { blockFrom, viaArt } = effectiveBlockFrom(f, p);
    if (blockFrom === null) continue;

    let frameScore = 0;
    let frameMatched: Level | null = null;
    for (const level of LEVELS) {
      if (level < blockFrom) continue;
      const s = levelScore(f, level);
      frameScore = Math.max(frameScore, s);
      if (s > CUTOFF && (frameMatched === null || level > frameMatched)) frameMatched = level;
    }

    let frameSexObject = false;
    if (p.block_sex_objects) {
      if (f.sex_object > CUTOFF) frameSexObject = true;
      frameScore = Math.max(frameScore, f.sex_object);
    }

    score = Math.max(score, frameScore);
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
