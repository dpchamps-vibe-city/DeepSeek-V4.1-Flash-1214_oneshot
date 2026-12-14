import { CHARACTERS } from './assets';
import { LEVEL_COUNT, MOTES_PER_LEVEL } from './levels';
import { makeTrailSeed, sanitizeSeed } from './rng';

export const SCORE = {
  mote: 15,
  moon: 50,
  flawless: 75,
  summit: 100,
} as const;

export const MAX_LEVEL_POINTS = SCORE.summit + MOTES_PER_LEVEL * SCORE.mote + SCORE.moon + SCORE.flawless; // 270
export const MAX_STARS = LEVEL_COUNT * 3;
export const MAX_TOTAL_POINTS = MAX_LEVEL_POINTS * LEVEL_COUNT;

export interface GoalSet {
  motes: boolean;
  moon: boolean;
  flawless: boolean;
}

export interface BestLevel {
  points: number;
  stars: number;
  goals: GoalSet;
}

export interface Meta {
  best: Record<string, BestLevel>;
  /** Highest unlocked level index (0-based). */
  unlocked: number;
  character: string;
  sound: boolean;
  trailSeed: string;
  bestHeight: number;
  runsCompleted: number;
  tutorialSeen: boolean;
}

export interface RunSave {
  seed: string;
  levelIdx: number;
  cpIdx: number;
  taken: string[];
  flawless: boolean;
  runScoreBase: number;
  levelScore: number;
  elapsed: number;
}

export interface SaveData {
  meta: Meta;
  run?: RunSave;
}

const KEY = 'cloudberry-climb.save.v1';

export function defaultMeta(): Meta {
  return {
    best: {},
    unlocked: 0,
    character: CHARACTERS[0].id,
    sound: true,
    trailSeed: makeTrailSeed(),
    bestHeight: 0,
    runsCompleted: 0,
    tutorialSeen: false,
  };
}

export function defaultSave(): SaveData {
  return { meta: defaultMeta() };
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = defaultSave();
    if (parsed.meta && typeof parsed.meta === 'object') {
      const m = parsed.meta as Partial<Meta>;
      const meta = base.meta;
      meta.best = (m.best && typeof m.best === 'object' ? m.best : {}) as Record<string, BestLevel>;
      meta.unlocked = Math.max(0, Math.min(LEVEL_COUNT - 1, Number(m.unlocked) || 0));
      meta.character = CHARACTERS.some((c) => c.id === m.character) ? m.character! : CHARACTERS[0].id;
      meta.sound = m.sound !== false;
      meta.trailSeed = typeof m.trailSeed === 'string' && m.trailSeed.length >= 2 ? sanitizeSeed(m.trailSeed) : makeTrailSeed();
      meta.bestHeight = Math.max(0, Number(m.bestHeight) || 0);
      meta.runsCompleted = Math.max(0, Number(m.runsCompleted) || 0);
      meta.tutorialSeen = m.tutorialSeen === true;
      base.meta = meta;
    }
    if (parsed.run && typeof parsed.run === 'object') {
      const r = parsed.run as Partial<RunSave>;
      if (typeof r.seed === 'string' && r.seed.length >= 2) {
        base.run = {
          seed: sanitizeSeed(r.seed),
          levelIdx: Math.max(0, Math.min(LEVEL_COUNT - 1, Number(r.levelIdx) || 0)),
          cpIdx: Math.max(0, Math.min(2, Number(r.cpIdx) || 0)),
          taken: Array.isArray(r.taken) ? r.taken.filter((x): x is string => typeof x === 'string') : [],
          flawless: r.flawless !== false,
          runScoreBase: Math.max(0, Number(r.runScoreBase) || 0),
          levelScore: Math.max(0, Number(r.levelScore) || 0),
          elapsed: Math.max(0, Number(r.elapsed) || 0),
        };
      }
    }
    return base;
  } catch (err) {
    console.warn('Could not read save, starting fresh', err);
    return defaultSave();
  }
}

export function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('Could not write save', err);
  }
}

export function clearSaveRun(data: SaveData): void {
  delete data.run;
}

export function starsFromGoals(goals: GoalSet): number {
  return (goals.motes ? 1 : 0) + (goals.moon ? 1 : 0) + (goals.flawless ? 1 : 0);
}

export function getBest(meta: Meta, levelIdx: number): BestLevel {
  const existing = meta.best[String(levelIdx)];
  if (existing) return existing;
  return { points: 0, stars: 0, goals: { motes: false, moon: false, flawless: false } };
}

export function totalStars(meta: Meta): number {
  return Object.values(meta.best).reduce((sum, b) => sum + (b.stars || 0), 0);
}

export function totalPoints(meta: Meta): number {
  return Object.values(meta.best).reduce((sum, b) => sum + (b.points || 0), 0);
}

export function updateBest(meta: Meta, levelIdx: number, points: number, goals: GoalSet): BestLevel {
  const prev = getBest(meta, levelIdx);
  const merged: GoalSet = {
    motes: prev.goals.motes || goals.motes,
    moon: prev.goals.moon || goals.moon,
    flawless: prev.goals.flawless || goals.flawless,
  };
  const next: BestLevel = {
    points: Math.max(prev.points, points),
    stars: starsFromGoals(merged),
    goals: merged,
  };
  meta.best[String(levelIdx)] = next;
  return next;
}

export function isTouchPreferred(): boolean {
  return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
