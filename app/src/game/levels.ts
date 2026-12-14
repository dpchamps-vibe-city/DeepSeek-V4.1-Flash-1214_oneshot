import { Rng, hashSeed } from './rng';
import { canMakeJump, jumpReach } from './physics';

export const WORLD_X = 2.62;
export const LEVEL_COUNT = 6;
export const CHECKPOINTS_PER_LEVEL = 3;
export const MOTES_PER_LEVEL = 3;

export type ThemeId = 'meadow' | 'breeze' | 'golden' | 'frost' | 'aurora' | 'summit';
export type BlockKind = 'grass' | 'snow';
export type PlatformType = 'start' | 'solid' | 'moving' | 'crumble' | 'branch' | 'summit';

export interface MoveDef {
  axis: 'x' | 'y';
  amp: number;
  period: number;
  phase: number;
}

export interface PlatformDef {
  id: string;
  level: number;
  x: number;
  y: number;
  w: number;
  depth: number;
  type: PlatformType;
  block: BlockKind;
  stepIndex: number;
  move?: MoveDef;
  checkpointIndex?: number;
  isBranch?: boolean;
  branchKind?: 'mote' | 'moon';
  hostId?: string;
  decorSeed: number;
}

export interface HazardDef {
  id: string;
  level: number;
  kind: 'spikes' | 'pop' | 'sawH' | 'sawV';
  platformId: string;
  /** Centre x for spikes/pop/sawH; edge x for sawV. */
  x: number;
  /** Platform top surface y. */
  y: number;
  w?: number;
  amp?: number;
  period?: number;
  phase?: number;
  dir?: 1 | -1;
}

export interface CollectibleDef {
  id: string;
  level: number;
  kind: 'mote' | 'moon';
  x: number;
  y: number;
  slot: 'arc' | 'gap' | 'branch' | 'keepsake';
  platformId?: string;
}

export interface CheckpointDef {
  index: number;
  x: number;
  y: number;
  platformId: string;
  level: number;
}

export interface BeaconDef {
  x: number;
  y: number;
  platformId: string;
  level: number;
}

export interface LevelDef {
  index: number;
  name: string;
  subtitle: string;
  theme: ThemeId;
  block: BlockKind;
  seedLabel: string;
  baseY: number;
  targetY: number;
  height: number;
  platforms: PlatformDef[];
  hazards: HazardDef[];
  collectibles: CollectibleDef[];
  checkpoints: CheckpointDef[];
  beacon: BeaconDef;
  startPlatformId: string;
  summitPlatformId: string;
  steps: number;
}

export interface Trail {
  seed: string;
  levels: LevelDef[];
}

export interface LevelConfig {
  name: string;
  subtitle: string;
  theme: ThemeId;
  block: BlockKind;
  blurb: string;
  height: number;
  width: [number, number];
  gap: [number, number];
  rise: [number, number];
  specials: { movingX: number; movingY: number; crumble: number };
  hazardChance: number;
  hazardWeights: { spikes: number; pop: number; sawH: number; sawV: number };
}

export const LEVEL_CONFIGS: LevelConfig[] = [
  {
    name: 'Dewdrop Meadow',
    subtitle: 'Where every climb begins',
    theme: 'meadow',
    block: 'grass',
    blurb: 'Wide, gentle isles and a warm hello. Find your feet in the sky.',
    height: 22,
    width: [1.95, 3.15],
    gap: [0.35, 1.15],
    rise: [0.72, 1.12],
    specials: { movingX: 0, movingY: 0, crumble: 0 },
    hazardChance: 0,
    hazardWeights: { spikes: 0, pop: 0, sawH: 0, sawV: 0 },
  },
  {
    name: 'Breezy Bluffs',
    subtitle: 'A little wind beneath your feet',
    theme: 'breeze',
    block: 'grass',
    blurb: 'The first blue stepping-stones drift across the gap. Take your time.',
    height: 25,
    width: [1.65, 2.8],
    gap: [0.5, 1.5],
    rise: [0.8, 1.25],
    specials: { movingX: 0.2, movingY: 0, crumble: 0.05 },
    hazardChance: 0.24,
    hazardWeights: { spikes: 0.55, pop: 0, sawH: 0.45, sawV: 0 },
  },
  {
    name: 'Golden Grove',
    subtitle: 'Long shadows, bright berries',
    theme: 'golden',
    block: 'grass',
    blurb: 'Planks creak, thorns peek out, and the sunset does its best work.',
    height: 28,
    width: [1.45, 2.5],
    gap: [0.65, 1.75],
    rise: [0.82, 1.32],
    specials: { movingX: 0.2, movingY: 0.04, crumble: 0.11 },
    hazardChance: 0.42,
    hazardWeights: { spikes: 0.3, pop: 0.28, sawH: 0.42, sawV: 0 },
  },
  {
    name: 'Frostfern Ridge',
    subtitle: 'Snow on the pines, steel in the air',
    theme: 'frost',
    block: 'snow',
    blurb: 'Snow-dusted isles rise higher and narrower. Watch the swinging saws.',
    height: 31,
    width: [1.3, 2.25],
    gap: [0.8, 1.95],
    rise: [0.85, 1.38],
    specials: { movingX: 0.15, movingY: 0.09, crumble: 0.13 },
    hazardChance: 0.55,
    hazardWeights: { spikes: 0.22, pop: 0.28, sawH: 0.28, sawV: 0.22 },
  },
  {
    name: 'Aurora Arches',
    subtitle: 'The sky puts on a show',
    theme: 'aurora',
    block: 'snow',
    blurb: 'Ribbons of green light, smaller footholds, and very little patience.',
    height: 34,
    width: [1.2, 2.05],
    gap: [0.9, 2.1],
    rise: [0.88, 1.42],
    specials: { movingX: 0.16, movingY: 0.12, crumble: 0.16 },
    hazardChance: 0.62,
    hazardWeights: { spikes: 0.16, pop: 0.28, sawH: 0.28, sawV: 0.28 },
  },
  {
    name: 'Starlit Summit',
    subtitle: 'One last dance above the stars',
    theme: 'summit',
    block: 'snow',
    blurb: 'Everything you have learned, all at once. The summit is waiting.',
    height: 38,
    width: [1.1, 1.9],
    gap: [1.0, 2.25],
    rise: [0.9, 1.46],
    specials: { movingX: 0.16, movingY: 0.14, crumble: 0.17 },
    hazardChance: 0.68,
    hazardWeights: { spikes: 0.12, pop: 0.26, sawH: 0.28, sawV: 0.34 },
  },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const frac = (v: number) => v - Math.floor(v);
const TAU = Math.PI * 2;

function makeDepth(w: number): number {
  return clamp(1.02 + w * 0.085, 1.1, 1.36);
}

/** Current top-centre position of a platform at a given hazard/world time. */
export function platformPose(p: PlatformDef, time: number): { x: number; y: number } {
  if (!p.move) return { x: p.x, y: p.y };
  const offset = p.move.amp * Math.sin((TAU * time) / p.move.period + p.move.phase);
  return {
    x: p.x + (p.move.axis === 'x' ? offset : 0),
    y: p.y + (p.move.axis === 'y' ? offset : 0),
  };
}

export interface HazardPose {
  x: number;
  y: number;
  /** 0..1 how far spikes are extended (pop spikes). */
  ext: number;
  active: boolean;
  rotation: number;
}

/** Deterministic hazard state shared by physics and rendering. */
export function hazardPose(h: HazardDef, time: number): HazardPose {
  const period = h.period ?? 3;
  const phase = h.phase ?? 0;
  switch (h.kind) {
    case 'spikes':
      return { x: h.x, y: h.y, ext: 1, active: true, rotation: 0 };
    case 'pop': {
      // phase stored in radians so all hazards share one convention
      const p = frac(time / period + phase / TAU);
      let ext = 0;
      if (p < 0.3) ext = 0;
      else if (p < 0.42) {
        const t = (p - 0.3) / 0.12;
        ext = t * t * (3 - 2 * t);
      } else if (p < 0.8) ext = 1;
      else if (p < 0.92) {
        const t = (p - 0.8) / 0.12;
        ext = 1 - t * t * (3 - 2 * t);
      }
      return { x: h.x, y: h.y, ext, active: ext > 0.58, rotation: 0 };
    }
    case 'sawH': {
      const x = h.x + (h.amp ?? 0.7) * Math.sin((TAU * time) / period + phase);
      return { x, y: h.y + 0.74, ext: 1, active: true, rotation: time * 7.5 };
    }
    case 'sawV': {
      const y = h.y + 1.35 + (h.amp ?? 0.8) * Math.sin((TAU * time) / period + phase);
      return { x: h.x, y, ext: 1, active: true, rotation: -time * 7.5 };
    }
  }
}

function makePlatform(partial: Omit<PlatformDef, 'depth'> & { depth?: number }): PlatformDef {
  return {
    ...partial,
    depth: partial.depth ?? makeDepth(partial.w),
  };
}

interface PlacementResult {
  x: number;
  gap: number;
}

/** Pick a reachable x for the next main-path platform. */
function pickNextX(
  rng: Rng,
  cursor: PlatformDef,
  w: number,
  move: MoveDef | undefined,
  riseEff: number,
  progress: number,
  cfg: LevelConfig,
): PlacementResult {
  const swayX = move && move.axis === 'x' ? move.amp : 0;
  const xMin = -WORLD_X + w / 2 + swayX + 0.015;
  const xMax = WORLD_X - w / 2 - swayX - 0.015;
  const gapMin = cfg.gap[0];
  const gapMax = lerp(cfg.gap[1] * 0.88, cfg.gap[1], progress);
  const dirPref =
    cursor.x > 0.3 ? -1 : cursor.x < -0.3 ? 1 : rng.sign();

  for (let attempt = 0; attempt < 72; attempt++) {
    const dir =
      attempt < 44
        ? rng.chance(0.84)
          ? dirPref
          : -dirPref
        : attempt % 2 === 0
          ? dirPref
          : -dirPref;
    let gap = rng.float(gapMin, Math.max(gapMin + 0.02, gapMax));
    if (attempt >= 44) gap *= 0.55;
    if (attempt >= 56) gap = 0;
    if (attempt >= 64) gap = -0.25;
    const targetX = cursor.x + dir * (cursor.w / 2 + w / 2 + gap);
    const x = clamp(targetX, xMin, xMax);
    const actualGap = Math.abs(x - cursor.x) - cursor.w / 2 - w / 2;
    const minGap = attempt < 44 ? gapMin * 0.55 : -10;
    if (actualGap < minGap) continue;
    if (!canMakeJump(riseEff, actualGap)) continue;
    return { x, gap: actualGap };
  }

  // Last-resort safe placement: basically straight above the previous isle.
  const x = clamp(cursor.x, xMin, xMax);
  const actualGap = Math.abs(x - cursor.x) - cursor.w / 2 - w / 2;
  return { x, gap: actualGap };
}

function validSpecialWeights(
  cfg: LevelConfig,
  kind: 'spikes' | 'pop' | 'sawH' | 'sawV',
  w: number,
): boolean {
  if (kind === 'spikes' || kind === 'pop') return w >= 1.75;
  if (kind === 'sawH') return w >= 1.15;
  return w >= 1.15;
}

function pickWeighted<T extends string>(
  rng: Rng,
  items: { key: T; weight: number }[],
): T {
  const total = items.reduce((s, it) => s + it.weight, 0);
  let roll = rng.next() * total;
  for (const it of items) {
    roll -= it.weight;
    if (roll <= 0) return it.key;
  }
  return items[items.length - 1].key;
}

export function generateLevel(
  levelIdx: number,
  trailSeed: string,
  prevLevel?: LevelDef,
): LevelDef {
  const cfg = LEVEL_CONFIGS[levelIdx];
  const seedLabel = `${trailSeed}-${levelIdx + 1}`;
  const rng = new Rng(hashSeed(`${trailSeed}|${levelIdx}|cloudberry-v1`));
  const baseY = prevLevel ? prevLevel.targetY : 0;
  const targetY = baseY + cfg.height;

  const platforms: PlatformDef[] = [];
  const hazards: HazardDef[] = [];
  const checkpoints: CheckpointDef[] = [];

  // ----- Starting foothold -------------------------------------------------
  let startPlatform: PlatformDef;
  if (levelIdx === 0) {
    startPlatform = makePlatform({
      id: 'l0-start',
      level: 0,
      x: 0,
      y: 0,
      w: 3.65,
      depth: 1.55,
      type: 'start',
      block: cfg.block,
      stepIndex: 0,
      checkpointIndex: 0,
      decorSeed: rng.int(1, 0x7fffffff),
    });
    platforms.push(startPlatform);
  } else {
    startPlatform = prevLevel!.platforms.find((p) => p.id === prevLevel!.summitPlatformId)!;
  }
  checkpoints.push({
    index: 0,
    x: startPlatform.x,
    y: startPlatform.y,
    platformId: startPlatform.id,
    level: levelIdx,
  });

  // ----- Main ascending path ----------------------------------------------
  let cursor = startPlatform;
  let cursorEffTop = cursor.y;
  let step = 0;
  let cpStage = 0;
  const cpThresholds = [0.33, 0.65];
  const SUM_PATH_MIN_RISE = 0.82;
  const SUMMIT_TRIGGER = 1.62;
  let summit!: PlatformDef;

  while (true) {
    const remaining = targetY - cursorEffTop;
    const progress = clamp((cursorEffTop - baseY) / cfg.height, 0, 1);

    if (remaining <= SUMMIT_TRIGGER) {
      // Final broad summit isle, always centred so it is a clear destination.
      const w = clamp(rng.float(3.3, 3.6), 3.2, 3.72);
      const x = clamp(rng.float(-0.12, 0.12), -WORLD_X + w / 2, WORLD_X - w / 2);
      summit = makePlatform({
        id: `l${levelIdx}-summit`,
        level: levelIdx,
        x,
        y: targetY,
        w,
        depth: 1.55,
        type: 'summit',
        block: cfg.block,
        stepIndex: step + 1,
        decorSeed: rng.int(1, 0x7fffffff),
      });
      platforms.push(summit);
      break;
    }

    // Base rise for this step.
    let riseHi = Math.min(cfg.rise[1], remaining - SUM_PATH_MIN_RISE);
    let riseLo = Math.min(cfg.rise[0], riseHi);
    let rise = riseLo >= riseHi ? riseHi : rng.float(riseLo, riseHi);
    rise = clamp(rise, 0.6, riseHi);

    // Checkpoint steps are decided by height progress, so every level has
    // evenly-spaced safe rest stops regardless of how many steps it took.
    let checkpointStep = false;
    if (cpStage < 2) {
      const approxProg = (cursorEffTop + rise - baseY) / cfg.height;
      if (approxProg >= cpThresholds[cpStage]) {
        checkpointStep = true;
        rise = Math.min(rise, 1.22);
      }
    }

    const approxProg = (cursorEffTop + rise - baseY) / cfg.height;
    const prevSpecial = cursor.type === 'moving' || cursor.type === 'crumble';
    let specialAllowed =
      !checkpointStep &&
      step >= 2 &&
      !prevSpecial &&
      progress > 0.08 &&
      approxProg < 0.88 &&
      remaining > 3.2;

    type ChosenType = 'solid' | 'movingX' | 'movingY' | 'crumble';
    let chosenType: ChosenType = 'solid';
    let movingYAmp: number | undefined;

    if (specialAllowed) {
      const items = [
        { key: 'movingX' as const, weight: cfg.specials.movingX },
        { key: 'movingY' as const, weight: cfg.specials.movingY },
        { key: 'crumble' as const, weight: cfg.specials.crumble },
        { key: 'solid' as const, weight: Math.max(0, 1 - cfg.specials.movingX - cfg.specials.movingY - cfg.specials.crumble) },
      ].filter((it) => it.weight > 0.0001);
      const rolled = pickWeighted(rng, items);
      if (rolled === 'movingY') {
        // Vertical movers need extra headroom below the next landing.
        const ampPreview = rng.float(0.3, 0.46);
        if (targetY - (cursorEffTop + rise + ampPreview) < SUM_PATH_MIN_RISE + 0.02) {
          chosenType = 'solid';
        } else {
          chosenType = 'movingY';
          movingYAmp = ampPreview;
        }
      } else {
        chosenType = rolled;
      }
    }

    let w: number;
    if (checkpointStep) {
      w = rng.float(2.42, 2.66);
    } else if (chosenType === 'movingX') {
      w = rng.float(Math.max(1.55, cfg.width[0]), Math.min(2.25, cfg.width[1]));
    } else if (chosenType === 'movingY') {
      w = rng.float(Math.max(1.8, cfg.width[0] + 0.15), Math.min(2.4, cfg.width[1] + 0.12));
    } else if (chosenType === 'crumble') {
      w = rng.float(Math.max(1.55, cfg.width[0]), Math.min(2.2, cfg.width[1]));
    } else {
      const wMax = cfg.width[1] * (1 - 0.18 * progress);
      w = rng.float(Math.min(cfg.width[0], wMax), wMax);
    }

    let move: MoveDef | undefined;
    if (chosenType === 'movingX') {
      const amp = rng.float(0.42, Math.min(0.78, 0.46 + levelIdx * 0.055));
      move = {
        axis: 'x',
        amp,
        period: rng.float(2.7, 3.7),
        phase: rng.float(0, TAU),
      };
    } else if (chosenType === 'movingY') {
      const amp = movingYAmp ?? rng.float(0.3, 0.46);
      move = {
        axis: 'y',
        amp,
        period: rng.float(2.6, 3.5),
        phase: rng.float(0, TAU),
      };
    }

    const yBase = cursorEffTop + rise;
    const riseEff = rise + (move && move.axis === 'y' ? move.amp : 0);
    const { x } = pickNextX(rng, cursor, w, move, riseEff, progress, cfg);

    const newPlatform = makePlatform({
      id: `l${levelIdx}-p${step + 1}`,
      level: levelIdx,
      x,
      y: yBase,
      w,
      type: checkpointStep ? 'solid' : move ? 'moving' : chosenType === 'crumble' ? 'crumble' : 'solid',
      block: cfg.block,
      stepIndex: step + 1,
      move,
      checkpointIndex: checkpointStep ? cpStage + 1 : undefined,
      decorSeed: rng.int(1, 0x7fffffff),
    });
    platforms.push(newPlatform);

    if (checkpointStep) {
      cpStage++;
      checkpoints.push({
        index: cpStage,
        x: newPlatform.x,
        y: newPlatform.y,
        platformId: newPlatform.id,
        level: levelIdx,
      });
    }

    cursor = newPlatform;
    cursorEffTop = yBase + (move && move.axis === 'y' ? move.amp : 0);
    step++;
  }

  const levelPlatforms = platforms.filter((p) => p.level === levelIdx);
  // Main sequence including the start foothold (which may belong to prev level).
  const mainPlatforms: PlatformDef[] = [
    startPlatform,
    ...levelPlatforms.filter((p) => p.id !== startPlatform.id),
  ];

  // Safety net in case a custom height skipped a checkpoint threshold.
  while (checkpoints.length < CHECKPOINTS_PER_LEVEL) {
    const idx = checkpoints.length;
    const fallback = mainPlatforms
      .filter((p) => p.level === levelIdx && p.type === 'solid' && p.checkpointIndex === undefined)
      .sort(
        (a, b) =>
          Math.abs((a.y - baseY) / cfg.height - cpThresholds[idx - 1]) -
          Math.abs((b.y - baseY) / cfg.height - cpThresholds[idx - 1]),
      )[0];
    if (!fallback) break;
    fallback.checkpointIndex = idx;
    checkpoints.push({ index: idx, x: fallback.x, y: fallback.y, platformId: fallback.id, level: levelIdx });
  }

  // ----- Optional side branches with collectibles --------------------------
  const collectibles: CollectibleDef[] = [];
  const hostIds = new Set<string>();
  const branchRng = new Rng(hashSeed(`${trailSeed}|${levelIdx}|branches`));

  const attachBranch = (kind: 'mote' | 'moon', targetProgress: number): PlatformDef | null => {
    interface Option {
      host: PlatformDef;
      side: -1 | 1;
      room: number;
      score: number;
    }
    const options: Option[] = [];
    const minBw = 1.3;
    for (const p of mainPlatforms) {
      if (p.level !== levelIdx) continue;
      if (p.type !== 'solid') continue;
      if (p.checkpointIndex !== undefined) continue;
      if (hostIds.has(p.id)) continue;
      const prog = (p.y - baseY) / cfg.height;
      if (prog < 0.1 || prog > 0.93) continue;
      const roomLeft = p.x - p.w / 2 + WORLD_X;
      const roomRight = WORLD_X - (p.x + p.w / 2);
      for (const side of [-1, 1] as const) {
        const room = side === -1 ? roomLeft : roomRight;
        if (room < minBw + 0.88) continue;
        options.push({
          host: p,
          side,
          room,
          score: -Math.abs(prog - targetProgress) + branchRng.float(0, 0.06),
        });
      }
    }
    options.sort((a, b) => b.score - a.score);

    for (const opt of options.slice(0, 14)) {
      const host = opt.host;
      if (host.y + 1.1 > targetY - 0.15) continue;
      const bw =
        kind === 'moon'
          ? branchRng.float(1.28, 1.5)
          : branchRng.float(1.36, 1.62);
      const desiredGap = branchRng.float(0.95, 1.28);
      const maxGap = opt.room - bw - 0.04;
      if (maxGap < 0.86) continue;
      const gap = Math.min(desiredGap, maxGap);
      const rise = branchRng.float(0.86, 1.03);
      const edge = opt.side === -1 ? host.x - host.w / 2 : host.x + host.w / 2;
      const bx =
        opt.side === -1
          ? edge - gap - bw / 2
          : edge + gap + bw / 2;
      const branch = makePlatform({
        id: `l${levelIdx}-branch-${kind}`,
        level: levelIdx,
        x: bx,
        y: host.y + rise,
        w: bw,
        depth: 1.1,
        type: 'branch',
        block: cfg.block,
        stepIndex: -1,
        isBranch: true,
        branchKind: kind,
        hostId: host.id,
        decorSeed: branchRng.int(1, 0x7fffffff),
      });
      platforms.push(branch);
      hostIds.add(host.id);
      collectibles.push({
        id: `l${levelIdx}-${kind === 'moon' ? 'moon' : 'mote-2'}`,
        level: levelIdx,
        kind: kind === 'moon' ? 'moon' : 'mote',
        x: branch.x,
        y: branch.y + 0.94,
        slot: kind === 'moon' ? 'keepsake' : 'branch',
        platformId: branch.id,
      });
      return branch;
    }
    return null;
  };

  const moteBranch = attachBranch('mote', 0.45);
  const moonBranch = attachBranch('moon', 0.76);

  const hostSet = (p: PlatformDef) => hostIds.has(p.id);
  const progOf = (p: PlatformDef) => (p.y - baseY) / cfg.height;

  // Arc mote: floats above a friendly platform early in the level.
  const arcCandidates = mainPlatforms
    .filter(
      (p) =>
        p.level === levelIdx &&
        p.type === 'solid' &&
        p.checkpointIndex === undefined &&
        !hostSet(p) &&
        p.w >= 1.2 &&
        progOf(p) > 0.06 &&
        progOf(p) < 0.92,
    )
    .map((p) => ({
      p,
      score:
        -Math.abs(progOf(p) - 0.18) + branchRng.float(0, 0.05),
    }))
    .sort((a, b) => b.score - a.score);
  const arcHost =
    arcCandidates[0]?.p ??
    mainPlatforms.find(
      (p) =>
        p.level === levelIdx &&
        p.type === 'solid' &&
        p.checkpointIndex === undefined &&
        !hostSet(p),
    ) ??
    null;
  const arcProtected = new Set<string>();
  if (arcHost) {
    arcProtected.add(arcHost.id);
    collectibles.push({
      id: `l${levelIdx}-mote-0`,
      level: levelIdx,
      kind: 'mote',
      x: arcHost.x,
      y: arcHost.y + 1.62,
      slot: 'arc',
      platformId: arcHost.id,
    });
  }

  // Gap mote: hangs in the air between two comfortable platforms mid-level.
  let gapChoice: {
    x: number;
    y: number;
    score: number;
  } | null = null;
  for (let i = 0; i < mainPlatforms.length - 1; i++) {
    const a = mainPlatforms[i];
    const b = mainPlatforms[i + 1];
    if (a.level !== levelIdx && b.level !== levelIdx) continue;
    if (a.type !== 'solid' || b.type !== 'solid') continue;
    if (a.level !== levelIdx) continue; // keep pairs inside this level
    if (hostSet(a) || hostSet(b)) continue;
    const edgeGap = Math.abs(b.x - a.x) - a.w / 2 - b.w / 2;
    if (edgeGap < 0.48 || edgeGap > 2.3) continue;
    const midProg = (progOf(a) + progOf(b)) / 2;
    if (midProg < 0.28 || midProg > 0.8) continue;
    const gapX =
      a.x < b.x
        ? (a.x + a.w / 2 + (b.x - b.w / 2)) / 2
        : (b.x + b.w / 2 + (a.x - a.w / 2)) / 2;
    const score = -Math.abs(midProg - 0.54) + branchRng.float(0, 0.04);
    if (!gapChoice || score > gapChoice.score) {
      gapChoice = { x: gapX, y: Math.max(a.y, b.y) + 1.26, score };
    }
  }
  if (!gapChoice) {
    // Fallback: an extra-tall arc above a mid-level platform.
    const p =
      arcCandidates.find((c) => c.p !== arcHost && c.p.y > baseY + cfg.height * 0.35)?.p ??
      arcCandidates[1]?.p ??
      arcHost;
    if (p) {
      gapChoice = { x: p.x, y: p.y + 1.95, score: 0 };
      arcProtected.add(p.id);
    }
  }
  if (gapChoice) {
    collectibles.push({
      id: `l${levelIdx}-mote-1`,
      level: levelIdx,
      kind: 'mote',
      x: gapChoice.x,
      y: gapChoice.y,
      slot: 'gap',
    });
  }
  if (!moteBranch) {
    // Extremely defensive fallback; verification tests assert this never happens.
    const p = arcHost;
    if (p) {
      collectibles.push({
        id: `l${levelIdx}-mote-2`,
        level: levelIdx,
        kind: 'mote',
        x: p.x + 0.35,
        y: p.y + 2.05,
        slot: 'branch',
      });
    }
  }
  if (!moonBranch) {
    const p = arcCandidates[1]?.p ?? arcHost;
    if (p) {
      collectibles.push({
        id: `l${levelIdx}-moon`,
        level: levelIdx,
        kind: 'moon',
        x: p.x - 0.35,
        y: p.y + 2.1,
        slot: 'keepsake',
      });
    }
  }

  // ----- Hazards on main-path solid platforms ------------------------------
  const hazardRng = new Rng(hashSeed(`${trailSeed}|${levelIdx}|hazards`));
  const mainNew = mainPlatforms.filter((p) => p.level === levelIdx);
  let sinceHazard = 9;

  for (let i = 0; i < mainNew.length; i++) {
    const p = mainNew[i];
    const prog = progOf(p);
    const next = mainNew[i + 1];
    const skip =
      p.type !== 'solid' ||
      p.checkpointIndex !== undefined ||
      hostIds.has(p.id) ||
      arcProtected.has(p.id) ||
      p.w < 1.15 ||
      p.stepIndex < 2 ||
      prog < 0.14 ||
      prog > 0.94 ||
      !next ||
      next.checkpointIndex !== undefined ||
      next.type === 'summit';

    if (skip || sinceHazard < 1) {
      sinceHazard++;
      continue;
    }

    const chance = Math.min(0.85, cfg.hazardChance * (0.62 + 0.55 * prog));
    if (!hazardRng.chance(chance)) {
      sinceHazard++;
      continue;
    }

    const validKinds: { key: 'spikes' | 'pop' | 'sawH' | 'sawV'; weight: number }[] = [];
    for (const key of ['spikes', 'pop', 'sawH', 'sawV'] as const) {
      const weight = cfg.hazardWeights[key];
      if (weight > 0 && validSpecialWeights(cfg, key, p.w)) {
        validKinds.push({ key, weight });
      }
    }
    if (validKinds.length === 0) {
      sinceHazard++;
      continue;
    }
    const kind = pickWeighted(hazardRng, validKinds);
    const id = `l${levelIdx}-h${i}`;

    if (kind === 'spikes' || kind === 'pop') {
      const lenMax = Math.max(0.5, p.w - 1.24);
      const lenMin = Math.min(0.58, lenMax);
      const len = clamp(hazardRng.float(0.65, 1.05), lenMin, lenMax);
      const slack = Math.max(0, p.w - len - 1.24);
      const offset = slack > 0 ? hazardRng.float(-slack / 2, slack / 2) : 0;
      hazards.push({
        id,
        level: levelIdx,
        kind,
        platformId: p.id,
        x: p.x + offset,
        y: p.y,
        w: len,
        ...(kind === 'pop'
          ? {
              period: hazardRng.float(2.5, 3.3),
              phase: hazardRng.float(0, TAU),
            }
          : {}),
      });
    } else if (kind === 'sawH') {
      const amp = clamp(p.w / 2 - 0.1, 0.28, 1.05);
      hazards.push({
        id,
        level: levelIdx,
        kind,
        platformId: p.id,
        x: p.x,
        y: p.y,
        amp,
        period: hazardRng.float(2.4, 3.5),
        phase: hazardRng.float(0, TAU),
      });
    } else {
      const dir = hazardRng.sign();
      hazards.push({
        id,
        level: levelIdx,
        kind,
        platformId: p.id,
        x: p.x + dir * (p.w / 2 - 0.06),
        y: p.y,
        amp: hazardRng.float(0.72, 0.9),
        period: hazardRng.float(2.6, 3.7),
        phase: hazardRng.float(0, TAU),
        dir,
      });
    }
    sinceHazard = 0;
  }

  const beacon: BeaconDef = {
    x: summit.x,
    y: summit.y,
    platformId: summit.id,
    level: levelIdx,
  };

  return {
    index: levelIdx,
    name: cfg.name,
    subtitle: cfg.subtitle,
    theme: cfg.theme,
    block: cfg.block,
    seedLabel,
    baseY,
    targetY,
    height: cfg.height,
    platforms,
    hazards,
    collectibles,
    checkpoints,
    beacon,
    startPlatformId: startPlatform.id,
    summitPlatformId: summit.id,
    steps: step + 1,
  };
}

export function generateTrail(seedLabel: string): Trail {
  const levels: LevelDef[] = [];
  for (let i = 0; i < LEVEL_COUNT; i++) {
    levels.push(generateLevel(i, seedLabel, levels[i - 1]));
  }
  return { seed: seedLabel, levels };
}

export function findPlatform(trail: Trail, id: string): PlatformDef | undefined {
  for (const level of trail.levels) {
    const found = level.platforms.find((p) => p.id === id);
    if (found) return found;
  }
  return undefined;
}

export function startPlatformOf(trail: Trail, levelIdx: number): PlatformDef {
  const level = trail.levels[levelIdx];
  return findPlatform(trail, level.startPlatformId)!;
}

/**
 * Platforms relevant while playing a level: its own isles plus the summit
 * foothold borrowed from the previous level.
 */
export function activePlatformsFor(trail: Trail, levelIdx: number): PlatformDef[] {
  const level = trail.levels[levelIdx];
  const start = startPlatformOf(trail, levelIdx);
  const result: PlatformDef[] = [];
  if (start.level !== levelIdx) result.push(start);
  for (const p of level.platforms) {
    if (!result.includes(p)) result.push(p);
  }
  return result;
}

export function progressFor(level: LevelDef, y: number): number {
  return clamp((y - level.baseY) / level.height, 0, 1);
}

/** Debug/verification helper. */
export function rawJumpReach(rise: number): number {
  return jumpReach(rise);
}
