import {
  LEVEL_CONFIGS,
  WORLD_X,
  activePlatformsFor,
  findPlatform,
  generateTrail,
  hazardPose,
  platformPose,
} from '../src/game/levels';
import { canMakeJump, jumpReach } from '../src/game/physics';
import { Rng, makeTrailSeed } from '../src/game/rng';

function fail(msg: string): never {
  console.error('❌ ' + msg);
  process.exit(1);
}

const seedCount = Number(process.argv[2] ?? 200);
const seeds = ['CLOUDY', 'MOSSY', 'SUNNY', 'FROST', 'AURORA', 'SUMMIT'];
for (let i = 0; i < seedCount; i++) {
  const rng = new Rng(1000 + i * 7919);
  let s = '';
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let j = 0; j < 6; j++) s += alpha[Math.floor(rng.next() * alpha.length)];
  seeds.push(s);
}
seeds.push(makeTrailSeed());

interface Stat {
  steps: number;
  hazards: Record<string, number>;
  branches: number;
  saws: number;
  moves: number;
  crumbles: number;
}
const stats: Stat[][] = LEVEL_CONFIGS.map(() => []);

for (const seed of seeds) {
  const trail = generateTrail(seed);
  if (trail.levels.length !== 6) fail(`${seed}: expected 6 levels`);
  for (const level of trail.levels) {
    const lvl = level.index;
    const tag = `${seed}/L${lvl + 1}`;
    const cfg = LEVEL_CONFIGS[lvl];
    if (level.platforms.length < 5) fail(`${tag}: too few platforms`);
    if (level.checkpoints.length !== 3) fail(`${tag}: checkpoints ${level.checkpoints.length}`);
    if (level.collectibles.filter((c) => c.kind === 'mote').length !== 3) fail(`${tag}: motes ${level.collectibles.length}`);
    if (level.collectibles.filter((c) => c.kind === 'moon').length !== 1) fail(`${tag}: moon count`);
    const branches = level.platforms.filter((p) => p.isBranch);
    if (branches.length !== 2) fail(`${tag}: branches ${branches.length}`);
    if (new Set(level.platforms.map((p) => p.id)).size !== level.platforms.length) fail(`${tag}: duplicate ids`);

    const start = findPlatform(trail, level.startPlatformId)!;
    const summit = findPlatform(trail, level.summitPlatformId)!;
    if (summit.type !== 'summit') fail(`${tag}: summit missing`);
    if (Math.abs(summit.y - level.targetY) > 1e-6) fail(`${tag}: summit height off`);
    if (level.checkpoints[0].platformId !== start.id) fail(`${tag}: cp0 not on start`);

    // Main sequence = start + all level platforms (sorted by stepIndex, branches excluded)
    const main = [
      start,
      ...level.platforms.filter((p) => p.level === lvl && !p.isBranch && p.id !== start.id),
    ];
    for (let i = 1; i < main.length; i++) {
      const a = main[i - 1];
      const b = main[i];
      if (b.stepIndex !== a.stepIndex + 1 && a.level === lvl) fail(`${tag}: step ordering ${a.id}->${b.id}`);
      const aEffTop = a.y + (a.move?.axis === 'y' ? a.move.amp : 0);
      const bEffTop = b.y + (b.move?.axis === 'y' ? b.move.amp : 0);
      const rise = bEffTop - aEffTop;
      const gap = Math.abs(b.x - a.x) - a.w / 2 - b.w / 2;
      if (rise <= 0) fail(`${tag}: non-ascending ${a.id}->${b.id} rise=${rise.toFixed(2)}`);
      if (!canMakeJump(rise, gap, 0.8)) {
        fail(
          `${tag}: unreachable ${a.id}(${a.type},x=${a.x.toFixed(2)},y=${a.y.toFixed(2)},w=${a.w.toFixed(2)}) -> ${b.id}(${b.type},x=${b.x.toFixed(2)},y=${b.y.toFixed(2)},w=${b.w.toFixed(2)}) rise=${rise.toFixed(2)} gap=${gap.toFixed(2)} reach=${jumpReach(rise).toFixed(2)}`,
        );
      }
      // x bounds incl. sway
      for (const p of [a, b]) {
        const sway = p.move?.axis === 'x' ? p.move.amp : 0;
        if (Math.abs(p.x) + p.w / 2 + sway > WORLD_X + 0.03) {
          fail(`${tag}: out of bounds ${p.id} x=${p.x.toFixed(2)} w=${p.w.toFixed(2)} sway=${sway}`);
        }
      }
    }

    // Branches attached and reachable back to host
    for (const br of branches) {
      const host = level.platforms.find((p) => p.id === br.hostId);
      if (!host) fail(`${tag}: branch host missing`);
      const gap = Math.abs(br.x - host!.x) - br.w / 2 - host!.w / 2;
      const rise = br.y - host!.y;
      if (gap < 0.82 || gap > 1.35) fail(`${tag}: branch gap ${gap.toFixed(2)}`);
      if (rise < 0.8 || rise > 1.08) fail(`${tag}: branch rise ${rise.toFixed(2)}`);
      if (!canMakeJump(rise, gap, 0.8)) fail(`${tag}: branch unreachable`);
      if (Math.abs(br.x) + br.w / 2 > WORLD_X + 0.03) fail(`${tag}: branch out of bounds`);
      const coin = level.collectibles.find((c) => c.platformId === br.id);
      if (!coin) fail(`${tag}: branch coin missing`);
      if (coin!.x < br.x - br.w / 2 || coin!.x > br.x + br.w / 2) fail(`${tag}: branch coin off branch`);
    }

    // Collectibles above bounds and sensible
    for (const c of level.collectibles) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) fail(`${tag}: bad collectible`);
      if (c.x < -WORLD_X - 0.2 || c.x > WORLD_X + 0.2) fail(`${tag}: collectible out of bounds x=${c.x.toFixed(2)}`);
      if (c.y < level.baseY || c.y > level.targetY + 2.8) fail(`${tag}: collectible y odd ${c.y}`);
    }

    // Hazards
    const hzCount: Record<string, number> = { spikes: 0, pop: 0, sawH: 0, sawV: 0 };
    for (const h of level.hazards) {
      hzCount[h.kind]++;
      const p = level.platforms.find((pl) => pl.id === h.platformId);
      if (!p) fail(`${tag}: hazard platform missing`);
      if (p!.level !== lvl) fail(`${tag}: hazard on prev level platform`);
      if (p!.checkpointIndex !== undefined) fail(`${tag}: hazard on checkpoint`);
      if (p!.type !== 'solid') fail(`${tag}: hazard on non-solid ${p!.type}`);
      if (Math.abs(h.y - p!.y) > 1e-6) fail(`${tag}: hazard y mismatch`);
      if (h.kind === 'spikes' || h.kind === 'pop') {
        const margin = p!.w / 2 - Math.abs(h.x - p!.x) - (h.w ?? 0) / 2;
        if (margin < 0.55) fail(`${tag}: spike too close to edge margin=${margin.toFixed(2)} w=${p!.w.toFixed(2)} len=${h.w}`);
      }
      // Finite hazard poses across time
      for (const t of [0, 0.37, 1.11, 2.9, 5.5, 13.2]) {
        const pose = hazardPose(h, t);
        if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y)) fail(`${tag}: bad hazard pose`);
        if (h.kind === 'sawV' && (pose.y - p!.y < 0.2 || pose.y - p!.y > 2.6)) fail(`${tag}: sawV range odd`);
      }
      if (h.kind === 'pop' && (h.period ?? 3) < 2.3) fail(`${tag}: pop period too fast`);
    }

    for (const t of [0, 0.4, 1.7, 3.3]) {
      for (const p of activePlatformsFor(trail, lvl)) {
        const pose = platformPose(p, t);
        if (!Number.isFinite(pose.x) || !Number.isFinite(pose.y)) fail(`${tag}: bad platform pose`);
      }
    }

    // Player can always theoretically reach the 3rd checkpoint height within the level
    const cps = level.checkpoints;
    if (!(cps[1].y > level.baseY + 4 && cps[2].y > cps[1].y + 4 && cps[2].y < level.targetY - 2)) {
      fail(`${tag}: checkpoint spacing odd`);
    }

    stats[lvl].push({
      steps: main.length - 1,
      hazards: hzCount,
      branches: branches.length,
      saws: hzCount.sawH + hzCount.sawV,
      moves: level.platforms.filter((p) => p.type === 'moving').length,
      crumbles: level.platforms.filter((p) => p.type === 'crumble').length,
    });
  }
}

console.log(`✅ Verified ${seeds.length} trails × 6 levels (${seeds.length * 6} generated levels).`);
for (let lvl = 0; lvl < LEVEL_CONFIGS.length; lvl++) {
  const arr = stats[lvl];
  const avg = (f: (s: Stat) => number) => (arr.reduce((a, b) => a + f(b), 0) / arr.length).toFixed(2);
  const hz = (k: string) => avg((s) => s.hazards[k]);
  console.log(
    `L${lvl + 1} ${LEVEL_CONFIGS[lvl].name.padEnd(16)} steps=${avg((s) => s.steps)} hazards: spikes=${hz('spikes')} pop=${hz('pop')} sawH=${hz('sawH')} sawV=${hz('sawV')} | moving=${avg((s) => s.moves)} crumble=${avg((s) => s.crumbles)} branches=${avg((s) => s.branches)}`,
  );
}
