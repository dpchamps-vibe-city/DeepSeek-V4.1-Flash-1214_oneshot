import * as THREE from 'three';
import { AssetLib } from './assets';
import { audio } from './audio';
import { Input } from './input';
import {
  CHECKPOINTS_PER_LEVEL,
  LEVEL_COUNT,
  MOTES_PER_LEVEL,
  activePlatformsFor,
  findPlatform,
  generateTrail,
  hazardPose,
  platformPose,
  progressFor,
  startPlatformOf,
  type CollectibleDef,
  type CheckpointDef,
  type LevelDef,
  type PlatformDef,
  type Trail,
} from './levels';
import { PHYS, altMetres } from './physics';
import type { Stage } from './stage';
import {
  SCORE,
  getBest,
  starsFromGoals,
  totalPoints,
  totalStars,
  updateBest,
  type GoalSet,
  type RunSave,
  type SaveData,
} from './storage';
import { CharacterRig, LevelView, SAW_COLLISION_RADIUS, createPlayerShadow } from './world';

export type GameMode = 'idle' | 'intro' | 'playing' | 'paused' | 'dying' | 'falling' | 'celebrating' | 'clear';

export type LevelEnterKind = 'intro' | 'continue' | 'restore' | 'start';

export interface LevelSummary {
  level: LevelDef;
  points: number;
  pickupPoints: number;
  summitBonus: number;
  flawlessBonus: number;
  goals: GoalSet;
  motes: number;
  motesTotal: number;
  moon: boolean;
  flawless: boolean;
  stars: number;
  isNewBest: boolean;
  finalLevel: boolean;
  nextLevelName: string | null;
  totalStarsMeta: number;
  totalPointsMeta: number;
  runsCompleted: number;
  elapsed: number;
  peakAltitude: number;
}

export interface GameEvents {
  onLevelEntered(level: LevelDef, kind: LevelEnterKind): void;
  onHudChanged(): void;
  onCheckpoint(cp: CheckpointDef, level: LevelDef): void;
  onCollectible(c: CollectibleDef, info: { motes: number; allMotes: boolean }): void;
  onFlawlessBroken(): void;
  onFall(): void;
  onHurt(): void;
  onRespawn(voluntary: boolean): void;
  onCelebrate(level: LevelDef): void;
  onLevelClear(summary: LevelSummary): void;
  onSave(): void;
}

export interface HudSnapshot {
  mode: GameMode;
  levelIdx: number;
  level: LevelDef | null;
  trailSeed: string;
  score: number;
  levelBaseScore: number;
  levelScore: number;
  motes: number;
  motesTotal: number;
  moon: boolean;
  flawless: boolean;
  motesDone: boolean;
  cpIdx: number;
  cpTotal: number;
  progress: number;
  altitudeM: number;
  levelHeightM: number;
  elapsed: number;
  clearedScore: number | null;
}

interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  groundId: string | null;
  coyote: number;
  jumpBuffer: number;
  jumping: boolean;
  jumpCut: boolean;
}

type CrumbleMode = 'idle' | 'shaking' | 'falling' | 'gone' | 'respawning';
interface CrumbleState {
  mode: CrumbleMode;
  t: number;
}

const FIXED_DT = 1 / 120;
const CRUMBLE_SHAKE = 0.68;
const CRUMBLE_FALL = 0.82;
const CRUMBLE_GONE = 0.55;
const CRUMBLE_RESPAWN = 0.32;
const CELEBRATE_TIME = 1.0;

function freshPlayer(x: number, y: number, groundId: string, facing: 1 | -1 = 1): PlayerState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing,
    onGround: true,
    groundId,
    coyote: 0,
    jumpBuffer: 0,
    jumping: false,
    jumpCut: false,
  };
}

export class Game {
  readonly stage: Stage;
  readonly lib: AssetLib;
  readonly worldRoot: THREE.Group;
  readonly save: SaveData;
  readonly input: Input;
  private events: GameEvents;

  trail!: Trail;
  levels: LevelDef[] = [];
  levelIdx = 0;
  level!: LevelDef;

  mode: GameMode = 'idle';
  private player: PlayerState = freshPlayer(0, 0, '');
  private rig: CharacterRig;
  private shadow: THREE.Mesh;

  private views = new Map<number, LevelView>();
  private activePlatforms: PlatformDef[] = [];
  private poses = new Map<string, { x: number; y: number }>();
  private poseDelta = new Map<string, { dx: number; dy: number }>();
  private crumbles = new Map<string, CrumbleState>();

  private cpIdx = 0;
  private taken = new Set<string>();
  private flawless = true;
  private levelScore = 0;
  private levelBaseScore = 0;
  private clearedScore: number | null = null;
  private levelElapsed = 0;
  private elapsedBeforeRestore = 0;
  private pendingSummary: LevelSummary | null = null;

  private worldTime = 0;
  private accumulator = 0;
  private endTimer = 0;
  private camFloor = 0;
  private camOffset = 1.4;
  private gameplayVisible = false;

  constructor(
    stage: Stage,
    lib: AssetLib,
    worldRoot: THREE.Group,
    save: SaveData,
    events: GameEvents,
    input: Input,
  ) {
    this.stage = stage;
    this.lib = lib;
    this.worldRoot = worldRoot;
    this.save = save;
    this.events = events;
    this.input = input;

    this.rig = new CharacterRig(lib, save.meta.character);
    this.rig.root.visible = false;
    stage.scene.add(this.rig.root);
    this.shadow = createPlayerShadow();
    this.shadow.visible = false;
    stage.scene.add(this.shadow);
    this.camOffset = this.calcCamOffset();
  }

  // =========================================================================
  //  Setup / lifecycle
  // =========================================================================

  private calcCamOffset(): number {
    return this.stage.halfH * 0.24 * 0.93;
  }

  onResize(): void {
    this.camOffset = this.calcCamOffset();
    if (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'intro') {
      this.camFloor = Math.max(this.camFloor, this.player.y + this.camOffset);
      this.stage.snapCamera(this.camFloor);
    }
  }

  setGameplayVisible(visible: boolean): void {
    this.gameplayVisible = visible;
    this.worldRoot.visible = visible;
    this.rig.root.visible = visible && this.mode !== 'idle';
    this.shadow.visible = visible && this.mode !== 'idle';
  }

  setCharacter(id: string): void {
    if (this.rig.characterId === id) return;
    const pos = this.rig.root.position.clone();
    this.stage.scene.remove(this.rig.root);
    this.rig = new CharacterRig(this.lib, id);
    this.rig.root.position.copy(pos);
    this.rig.root.visible = this.gameplayVisible && this.mode !== 'idle';
    this.stage.scene.add(this.rig.root);
    this.save.meta.character = id;
  }

  private clearViews(): void {
    for (const view of this.views.values()) {
      this.worldRoot.remove(view.group);
      view.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        // custom, per-view resources only (shared template geo/mats are left alone)
        if (mesh.isMesh && mesh.userData?.ownGeometry) mesh.geometry?.dispose?.();
      });
    }
    this.views.clear();
  }

  private ensureViews(): void {
    const startOwner = findPlatform(this.trail, this.level.startPlatformId)!.level;
    const needed = new Set<number>([this.levelIdx, startOwner]);
    for (const idx of needed) {
      if (!this.views.has(idx)) {
        const view = new LevelView(this.lib, this.levels[idx]);
        this.views.set(idx, view);
        this.worldRoot.add(view.group);
      }
    }
    for (const [idx, view] of this.views) {
      view.group.visible = needed.has(idx);
    }
  }

  private viewForLevel(idx: number): LevelView | undefined {
    return this.views.get(idx);
  }

  private initCrumbles(): void {
    this.crumbles.clear();
    const view = this.views.get(this.levelIdx);
    for (const p of this.activePlatforms) {
      if (p.type !== 'crumble') continue;
      this.crumbles.set(p.id, { mode: 'idle', t: 0 });
      if (p.level === this.levelIdx) view?.setCrumbleMode(p.id, 'idle');
    }
  }

  private resetPoses(): void {
    this.poses.clear();
    this.poseDelta.clear();
    for (const p of this.activePlatforms) {
      const pose = platformPose(p, this.worldTime);
      this.poses.set(p.id, pose);
      this.poseDelta.set(p.id, { dx: 0, dy: 0 });
    }
  }

  private applyCheckpointVisuals(): void {
    const view = this.viewForLevel(this.levelIdx);
    if (!view) return;
    for (let i = 1; i < CHECKPOINTS_PER_LEVEL; i++) {
      view.setCheckpointActive(i, i <= this.cpIdx);
    }
    if (this.levelIdx === 0) {
      view.setCheckpointActive(0, true);
    }
    for (const c of this.level.collectibles) {
      view.setCollected(c.id, this.taken.has(c.id));
    }
  }

  private enterLevel(idx: number, kind: LevelEnterKind): void {
    this.levelIdx = idx;
    this.level = this.levels[idx];
    this.worldTime = 0;
    this.accumulator = 0;
    this.endTimer = 0;
    this.levelElapsed = kind === 'restore' ? this.elapsedBeforeRestore : 0;
    this.ensureViews();
    this.activePlatforms = activePlatformsFor(this.trail, idx);
    this.resetPoses();
    this.initCrumbles();
    this.applyCheckpointVisuals();
    this.pendingSummary = null;

    const cp = this.level.checkpoints[Math.min(this.cpIdx, this.level.checkpoints.length - 1)];
    this.player = freshPlayer(cp.x, cp.y, cp.platformId);
    this.rig.root.position.set(cp.x, cp.y, PHYS.playerZ);
    this.rig.holder.rotation.set(0, 0.5, 0);
    this.rig.play('idle', 0.1);
    this.rig.root.visible = this.gameplayVisible;
    this.shadow.visible = this.gameplayVisible;

    this.camOffset = this.calcCamOffset();
    this.camFloor = cp.y + this.camOffset;
    this.stage.snapCamera(this.camFloor);
    this.stage.setCameraTarget(this.camFloor);
    this.input.reset();

    this.events.onLevelEntered(this.level, kind);
    this.events.onHudChanged();
  }

  private resetRunState(idx: number): void {
    this.levelIdx = idx;
    this.cpIdx = 0;
    this.taken.clear();
    this.flawless = true;
    this.levelScore = 0;
    this.levelBaseScore = 0;
    this.clearedScore = null;
    this.levelElapsed = 0;
    this.elapsedBeforeRestore = 0;
    this.pendingSummary = null;
  }

  /** Start a brand-new climb (or jump into an unlocked level from the map). */
  startFresh(seed: string, levelIdx = 0): void {
    this.clearViews();
    this.trail = generateTrail(seed);
    this.levels = this.trail.levels;
    this.resetRunState(Math.max(0, Math.min(LEVEL_COUNT - 1, levelIdx)));
    this.save.meta.trailSeed = seed;
    this.mode = 'intro';
    this.enterLevel(this.levelIdx, 'intro');
    this.persistRun();
    this.setGameplayVisible(true);
  }

  /** Continue the saved run at its last checkpoint. */
  continueRun(run: RunSave): boolean {
    try {
      this.clearViews();
      this.trail = generateTrail(run.seed);
      this.levels = this.trail.levels;
      this.levelIdx = Math.max(0, Math.min(LEVEL_COUNT - 1, run.levelIdx));
      this.cpIdx = Math.max(0, Math.min(2, run.cpIdx));
      this.taken = new Set(run.taken);
      this.flawless = run.flawless;
      this.levelScore = run.levelScore;
      this.levelBaseScore = run.runScoreBase;
      this.clearedScore = null;
      this.elapsedBeforeRestore = run.elapsed;
      this.pendingSummary = null;
      this.save.meta.unlocked = Math.max(this.save.meta.unlocked, this.levelIdx);
      this.mode = 'playing';
      this.enterLevel(this.levelIdx, 'restore');
      this.setGameplayVisible(true);
      return true;
    } catch (err) {
      console.error('Could not restore saved run', err);
      return false;
    }
  }

  /** Called by the intro card. */
  beginPlaying(): boolean {
    if (this.mode !== 'intro') return false;
    this.mode = 'playing';
    this.accumulator = 0;
    this.input.reset();
    this.events.onHudChanged();
    return true;
  }

  pause(): boolean {
    if (this.mode !== 'playing') return false;
    this.mode = 'paused';
    this.input.reset();
    this.accumulator = 0;
    this.persistRun();
    this.events.onHudChanged();
    return true;
  }

  resume(): boolean {
    if (this.mode !== 'paused') return false;
    this.mode = 'playing';
    this.accumulator = 0;
    this.input.reset();
    this.events.onHudChanged();
    return true;
  }

  /** Leave the active climb and return to camp; saved run stays resumable. */
  backToCamp(): void {
    if (this.mode === 'celebrating') return;
    if (this.mode === 'playing') this.persistRun();
    this.mode = 'idle';
    this.input.reset();
    this.setGameplayVisible(false);
  }

  /** Replay the current level from its first foothold (with intro card). */
  replayLevel(): void {
    this.clearViews();
    this.cpIdx = 0;
    this.taken.clear();
    this.flawless = true;
    this.levelScore = 0;
    this.clearedScore = null;
    this.levelElapsed = 0;
    this.elapsedBeforeRestore = 0;
    this.pendingSummary = null;
    this.mode = 'intro';
    this.enterLevel(this.levelIdx, 'intro');
    this.persistRun();
    this.setGameplayVisible(true);
  }

  /** Resume from the last checkpoint without restarting the level. */
  restartCheckpoint(): void {
    if (this.mode !== 'paused') return;
    this.respawnAtCheckpoint(true);
  }

  /** Continue from the level-clear card into the next level without a loading beat. */
  keepClimbing(): boolean {
    if (this.mode !== 'clear' || this.levelIdx >= LEVEL_COUNT - 1) return false;
    const nextBase = this.clearedScore ?? this.levelBaseScore + this.levelScore;
    this.clearViews();
    this.levelIdx++;
    this.cpIdx = 0;
    this.taken.clear();
    this.flawless = true;
    this.levelScore = 0;
    this.levelBaseScore = nextBase;
    this.clearedScore = null;
    this.levelElapsed = 0;
    this.pendingSummary = null;
    this.mode = 'playing';
    this.enterLevel(this.levelIdx, 'continue');
    this.persistRun();
    this.setGameplayVisible(true);
    return true;
  }

  // =========================================================================
  //  Saving
  // =========================================================================

  private persistRun(): void {
    if (!this.trail || !this.level) return;
    if (this.mode === 'celebrating' || this.mode === 'clear' || this.mode === 'idle') return;
    this.save.run = {
      seed: this.trail.seed,
      levelIdx: this.levelIdx,
      cpIdx: this.cpIdx,
      taken: [...this.taken],
      flawless: this.flawless,
      runScoreBase: this.levelBaseScore,
      levelScore: this.levelScore,
      elapsed: this.levelElapsed,
    };
    this.events.onSave();
  }

  // =========================================================================
  //  Goals & HUD
  // =========================================================================

  private motesCount(): number {
    if (!this.level) return 0;
    let n = 0;
    for (const c of this.level.collectibles) {
      if (c.kind === 'mote' && this.taken.has(c.id)) n++;
    }
    return n;
  }

  private moonFound(): boolean {
    if (!this.level) return false;
    return this.level.collectibles.some((c) => c.kind === 'moon' && this.taken.has(c.id));
  }

  getGoals(): GoalSet {
    return {
      motes: this.motesCount() >= MOTES_PER_LEVEL,
      moon: this.moonFound(),
      flawless: this.flawless,
    };
  }

  private get liveScore(): number {
    if (this.clearedScore !== null) return this.clearedScore;
    return this.levelBaseScore + this.levelScore;
  }

  getHud(): HudSnapshot {
    const level = this.level ?? null;
    const atClear = this.mode === 'celebrating' || this.mode === 'clear';
    const score = atClear ? this.clearedScore ?? this.liveScore : Math.max(this.liveScore, this.clearedScore ?? 0);
    return {
      mode: this.mode,
      levelIdx: this.levelIdx,
      level,
      trailSeed: this.trail?.seed ?? '',
      score,
      levelBaseScore: this.levelBaseScore,
      levelScore: this.levelScore,
      motes: this.motesCount(),
      motesTotal: MOTES_PER_LEVEL,
      moon: this.moonFound(),
      flawless: this.flawless,
      motesDone: this.motesCount() >= MOTES_PER_LEVEL,
      cpIdx: this.cpIdx,
      cpTotal: CHECKPOINTS_PER_LEVEL,
      progress: level ? progressFor(level, this.player.y) : 0,
      altitudeM: level ? altMetres(this.player.y) : 0,
      levelHeightM: level ? altMetres(level.targetY) : 0,
      elapsed: this.levelElapsed,
      clearedScore: this.clearedScore,
    };
  }

  get currentLevel(): LevelDef | null {
    return this.level ?? null;
  }

  get currentTrail(): Trail | null {
    return this.trail ?? null;
  }

  get playerPosition(): { x: number; y: number } {
    return { x: this.player.x, y: this.player.y };
  }

  // =========================================================================
  //  Per-frame update
  // =========================================================================

  frame(dt: number): void {
    const d = Math.min(0.05, Math.max(0.0001, dt));
    this.camOffset = this.calcCamOffset();

    if (this.mode === 'playing') {
      this.accumulator += d;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 10 && this.mode === 'playing') {
        this.accumulator -= FIXED_DT;
        steps++;
        this.stepPlaying(FIXED_DT);
      }
      if (steps >= 10) this.accumulator = 0;
      if (this.mode !== 'playing') this.accumulator = 0;
    } else if (this.mode === 'dying' || this.mode === 'falling') {
      this.worldTime += d;
      this.endTimer += d;
      this.updateHurtMotion(d);
      const limit = this.mode === 'dying' ? 0.84 : 0.64;
      if (this.endTimer >= limit) this.respawnAtCheckpoint(false);
    } else if (this.mode === 'celebrating') {
      this.worldTime += d;
      this.endTimer += d;
      if (this.endTimer >= CELEBRATE_TIME) this.finishCelebration();
    }

    const viewDt = this.mode === 'paused' || this.mode === 'intro' ? 0 : d;
    for (const view of this.views.values()) {
      if (view.group.visible) view.update(this.worldTime, viewDt);
    }

    this.updateVisuals(this.mode === 'paused' ? 0 : d);

    if (this.mode !== 'idle') {
      if (this.mode === 'playing') {
        const desired = this.player.y + this.camOffset;
        if (desired > this.camFloor) this.camFloor = desired;
      }
      this.stage.setCameraTarget(this.camFloor);
      this.stage.updateFollow(d, 0);
    }
  }

  // -------------------------------------------------------------------------
  private updatePoses(): void {
    for (const p of this.activePlatforms) {
      const pose = platformPose(p, this.worldTime);
      const prev = this.poses.get(p.id);
      if (prev) {
        this.poseDelta.set(p.id, { dx: pose.x - prev.x, dy: pose.y - prev.y });
      } else {
        this.poseDelta.set(p.id, { dx: 0, dy: 0 });
      }
      this.poses.set(p.id, pose);
    }
  }

  private crumbleActive(id: string): boolean {
    const cs = this.crumbles.get(id);
    if (!cs) return true;
    return cs.mode !== 'falling' && cs.mode !== 'gone';
  }

  private setCrumbleMode(id: string, mode: CrumbleMode): void {
    const cs = this.crumbles.get(id);
    if (!cs) return;
    cs.mode = mode;
    cs.t = 0;
    const view = this.viewForLevel(this.levelIdx);
    if (view) view.setCrumbleMode(id, mode);
  }

  private updateCrumbles(dt: number): void {
    for (const [id, cs] of this.crumbles) {
      cs.t += dt;
      switch (cs.mode) {
        case 'shaking':
          if (cs.t >= CRUMBLE_SHAKE) {
            this.setCrumbleMode(id, 'falling');
            if (this.player.groundId === id) {
              this.player.onGround = false;
              this.player.groundId = null;
              this.player.vy = 0;
              this.player.coyote = 0;
            }
          }
          break;
        case 'falling':
          if (cs.t >= CRUMBLE_FALL) this.setCrumbleMode(id, 'gone');
          break;
        case 'gone':
          if (cs.t >= CRUMBLE_GONE) this.setCrumbleMode(id, 'respawning');
          break;
        case 'respawning':
          if (cs.t >= CRUMBLE_RESPAWN) this.setCrumbleMode(id, 'idle');
          break;
        default:
          break;
      }
    }
  }

  private isSupportedBy(pose: { x: number; y: number }, plat: PlatformDef, x: number, tol = 0.035): boolean {
    return (
      Math.min(x + PHYS.playerHalfW, pose.x + plat.w / 2) -
        Math.max(x - PHYS.playerHalfW, pose.x - plat.w / 2) >
      tol
    );
  }

  // -------------------------------------------------------------------------
  private stepPlaying(dt: number): void {
    const p = this.player;
    const input = this.input;

    this.worldTime += dt;
    this.levelElapsed += dt;
    this.updatePoses();
    this.updateCrumbles(dt);

    // Jump buffering
    if (input.consumeJump()) p.jumpBuffer = PHYS.jumpBuffer;
    else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

    // Stay attached to the platform we were standing on (and ride movers).
    if (p.onGround) {
      const g = p.groundId ? this.activePlatforms.find((pl) => pl.id === p.groundId) : undefined;
      const pose = g ? this.poses.get(g.id) : undefined;
      const ok =
        !!g &&
        !!pose &&
        this.crumbleActive(g.id) &&
        this.isSupportedBy(pose, g, p.x) &&
        Math.abs(p.y - pose.y) < 0.22;
      if (ok && g && pose) {
        const delta = this.poseDelta.get(g.id);
        if (delta) p.x += delta.dx;
        p.y = pose.y;
        p.vy = 0;
      } else {
        p.onGround = false;
        p.groundId = null;
        p.coyote = PHYS.coyoteTime;
      }
    }

    // Horizontal movement
    const dir = input.dir;
    const targetVx = dir * PHYS.runSpeed;
    const accel = p.onGround
      ? dir !== 0
        ? PHYS.accelGround
        : PHYS.frictionGround
      : dir !== 0
        ? PHYS.accelAir
        : PHYS.frictionAir;
    if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
    else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);
    p.x += p.vx * dt;
    const LIMIT_X = 3.05;
    if (p.x < -LIMIT_X) {
      p.x = -LIMIT_X;
      if (p.vx < 0) p.vx = 0;
    } else if (p.x > LIMIT_X) {
      p.x = LIMIT_X;
      if (p.vx > 0) p.vx = 0;
    }
    if (dir !== 0) p.facing = dir as 1 | -1;

    // Did we just walk off the edge?
    if (p.onGround) {
      const g = p.groundId ? this.activePlatforms.find((pl) => pl.id === p.groundId) : undefined;
      const pose = g ? this.poses.get(g.id) : undefined;
      if (!g || !pose || !this.crumbleActive(g.id) || !this.isSupportedBy(pose, g, p.x)) {
        p.onGround = false;
        p.groundId = null;
        p.coyote = PHYS.coyoteTime;
      } else {
        p.y = pose.y;
      }
    }

    // Jump
    if (p.jumpBuffer > 0 && (p.onGround || p.coyote > 0)) {
      p.vy = PHYS.jumpVel;
      p.onGround = false;
      p.groundId = null;
      p.coyote = 0;
      p.jumpBuffer = 0;
      p.jumping = true;
      p.jumpCut = false;
      audio.jump();
      this.rig.bounce(3.6);
      this.rig.play('jump', 0.05);
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }

    // Variable jump height
    if (p.jumping && !input.jumpHeld && p.vy > 0 && !p.jumpCut) {
      p.vy *= PHYS.jumpCut;
      p.jumpCut = true;
    }

    // Vertical motion
    if (p.onGround) {
      p.vy = 0;
    } else {
      const g = p.vy > 0 && input.jumpHeld && !p.jumpCut ? PHYS.gravityUp : PHYS.gravityFall;
      p.vy = Math.max(-PHYS.maxFall, p.vy - g * dt);
      const prevY = p.y;
      p.y += p.vy * dt;

      if (p.vy <= 0) {
        let bestPlat: PlatformDef | null = null;
        let bestTop = -Infinity;
        for (const plat of this.activePlatforms) {
          if (!this.crumbleActive(plat.id)) continue;
          const pose = this.poses.get(plat.id);
          if (!pose) continue;
          const top = pose.y;
          const overlap =
            Math.min(p.x + PHYS.playerHalfW, pose.x + plat.w / 2) -
            Math.max(p.x - PHYS.playerHalfW, pose.x - plat.w / 2);
          if (overlap < 0.04) continue;
          if (prevY >= top - 0.075 && p.y <= top + 0.0005 && top > bestTop) {
            bestTop = top;
            bestPlat = plat;
          }
        }
        if (bestPlat) {
          const impact = -p.vy;
          const pose = this.poses.get(bestPlat.id)!;
          p.y = pose.y;
          p.vy = 0;
          p.onGround = true;
          p.groundId = bestPlat.id;
          p.coyote = 0;
          p.jumping = false;
          p.jumpCut = false;
          this.handleLanding(bestPlat, impact);
        }
      }
    }

    if (this.mode !== 'playing') return;

    // A wooden plank starts to tremble the moment it takes our weight.
    if (p.onGround && p.groundId) {
      const cs = this.crumbles.get(p.groundId);
      if (cs && cs.mode === 'idle') {
        this.setCrumbleMode(p.groundId, 'shaking');
        audio.creak();
      }
    }

    this.checkCollectibles();
    this.checkHazards();
    if (this.mode !== 'playing') return;
    this.checkBeacon();
    if (this.mode !== 'playing') return;
    this.checkFall();
  }

  private handleLanding(plat: PlatformDef, impact: number): void {
    const ratio = Math.min(1, Math.max(0, impact / 17));
    this.rig.bounce(-2.4 - ratio * 3.8);
    if (impact > 2.5) audio.land(0.35 + ratio * 0.65);

    if (plat.level === this.levelIdx && plat.checkpointIndex !== undefined) {
      if (plat.checkpointIndex > this.cpIdx) this.activateCheckpoint(plat.checkpointIndex);
    }
  }

  private activateCheckpoint(index: number): void {
    if (index <= this.cpIdx) return;
    if (index >= this.level.checkpoints.length) return;
    this.cpIdx = index;
    const view = this.viewForLevel(this.levelIdx);
    if (view) {
      for (let i = index; i >= 1; i--) view.setCheckpointActive(i, true);
    }
    const cp = this.level.checkpoints[index];
    this.save.meta.bestHeight = Math.max(this.save.meta.bestHeight, altMetres(cp.y));
    audio.checkpoint();
    this.events.onCheckpoint(cp, this.level);
    this.events.onHudChanged();
    this.persistRun();
  }

  private checkCollectibles(): void {
    const p = this.player;
    const cx = p.x;
    const cy = p.y + 0.56;
    const view = this.viewForLevel(this.levelIdx);
    for (const c of this.level.collectibles) {
      if (this.taken.has(c.id)) continue;
      const r = c.kind === 'moon' ? 0.92 : 0.82;
      const dx = c.x - cx;
      const dy = c.y - cy;
      if (dx * dx + dy * dy > r * r) continue;
      this.taken.add(c.id);
      this.levelScore += c.kind === 'moon' ? SCORE.moon : SCORE.mote;
      view?.setCollected(c.id, true);
      const motes = this.motesCount();
      if (c.kind === 'moon') audio.moon();
      else audio.coin(motes - 1);
      this.events.onCollectible(c, { motes, allMotes: motes >= MOTES_PER_LEVEL });
      this.events.onHudChanged();
      this.persistRun();
    }
  }

  private checkHazards(): void {
    const p = this.player;
    const left = p.x - 0.22;
    const right = p.x + 0.22;
    const bottom = p.y + 0.07;
    const top = p.y + 0.96;
    for (const h of this.level.hazards) {
      const pose = hazardPose(h, this.worldTime);
      if (!pose.active) continue;
      if (h.kind === 'spikes' || h.kind === 'pop') {
        const halfW = Math.max(0.2, (h.w ?? 0.7) / 2 - 0.015);
        const spikeTop = h.y + 0.35 * (h.kind === 'pop' ? pose.ext : 1);
        const spikeBottom = h.y + 0.05;
        if (right > pose.x - halfW && left < pose.x + halfW && top > spikeBottom && bottom < spikeTop) {
          this.triggerHurt();
          return;
        }
      } else {
        const nx = Math.max(left, Math.min(pose.x, right));
        const ny = Math.max(bottom, Math.min(pose.y, top));
        const dx = pose.x - nx;
        const dy = pose.y - ny;
        const r = SAW_COLLISION_RADIUS;
        if (dx * dx + dy * dy < r * r) {
          this.triggerHurt();
          return;
        }
      }
    }
  }

  private checkBeacon(): void {
    const p = this.player;
    if (!p.onGround || p.groundId !== this.level.beacon.platformId) return;
    if (Math.abs(p.x - this.level.beacon.x) < 0.95) {
      this.triggerClear();
    }
  }

  private checkFall(): void {
    const p = this.player;
    const worldHalfH = this.stage.halfH / 0.93 + 0.4;
    const cp = this.level.checkpoints[this.cpIdx];
    if (p.y < this.camFloor - worldHalfH || p.y < cp.y - 8.5) {
      this.triggerFall();
    }
  }

  private breakFlawless(): void {
    if (!this.flawless) return;
    this.flawless = false;
    this.events.onFlawlessBroken();
    this.events.onHudChanged();
  }

  private triggerHurt(): void {
    if (this.mode !== 'playing') return;
    this.breakFlawless();
    this.mode = 'dying';
    this.endTimer = 0;
    this.accumulator = 0;
    this.player.onGround = false;
    this.player.groundId = null;
    this.player.vx = 0;
    this.player.vy = 5.4;
    this.rig.play('die', 0.05, { once: true });
    audio.hurt();
    this.stage.shake(0.3);
    this.events.onHurt();
  }

  private triggerFall(): void {
    if (this.mode !== 'playing') return;
    this.breakFlawless();
    this.mode = 'falling';
    this.endTimer = 0;
    this.accumulator = 0;
    this.player.onGround = false;
    this.player.groundId = null;
    this.player.vx = 0;
    this.player.vy = Math.min(this.player.vy, -3.5);
    this.rig.play('fall', 0.08);
    audio.fall();
    this.events.onFall();
  }

  private updateHurtMotion(dt: number): void {
    const p = this.player;
    if (this.mode === 'dying') {
      p.vy -= 24 * dt;
      p.y += p.vy * dt;
    } else {
      p.vy = Math.max(-PHYS.maxFall, p.vy - 30 * dt);
      p.y += p.vy * dt;
    }
  }

  private respawnAtCheckpoint(voluntary: boolean): void {
    const cp = this.level.checkpoints[this.cpIdx];
    // Reset crumbling planks so the way back up is always intact.
    for (const [id, cs] of this.crumbles) {
      cs.mode = 'idle';
      cs.t = 0;
      const view = this.viewForLevel(this.levelIdx);
      if (view) view.setCrumbleMode(id, 'idle');
    }
    this.resetPoses();
    this.player = freshPlayer(cp.x, cp.y, cp.platformId, this.player.facing);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.holder.rotation.set(0, this.player.facing * 0.5, 0);
    this.rig.play('idle', 0.12);
    this.camOffset = this.calcCamOffset();
    this.camFloor = cp.y + this.camOffset;
    this.stage.snapCamera(this.camFloor);
    this.stage.setCameraTarget(this.camFloor);
    this.accumulator = 0;
    this.endTimer = 0;
    this.mode = 'playing';
    this.input.reset();
    this.shadow.visible = this.gameplayVisible;
    audio.respawn();
    this.events.onRespawn(voluntary);
    this.events.onHudChanged();
    this.persistRun();
  }

  // -------------------------------------------------------------------------
  private triggerClear(): void {
    if (this.mode !== 'playing') return;
    const goals = this.getGoals();
    const motes = this.motesCount();
    const moon = this.moonFound();
    const pickupPoints = this.levelScore;
    const flawlessBonus = goals.flawless ? SCORE.flawless : 0;
    const total = pickupPoints + SCORE.summit + flawlessBonus;
    const prevBest = getBest(this.save.meta, this.levelIdx);
    const isNewBest =
      total > prevBest.points ||
      (goals.motes && !prevBest.goals.motes) ||
      (goals.moon && !prevBest.goals.moon) ||
      (goals.flawless && !prevBest.goals.flawless);
    const updated = updateBest(this.save.meta, this.levelIdx, total, goals);
    const finalLevel = this.levelIdx === LEVEL_COUNT - 1;
    this.save.meta.unlocked = Math.max(
      this.save.meta.unlocked,
      Math.min(LEVEL_COUNT - 1, this.levelIdx + 1),
    );
    this.save.meta.bestHeight = Math.max(this.save.meta.bestHeight, altMetres(this.level.targetY));
    if (finalLevel) this.save.meta.runsCompleted += 1;

    this.clearedScore = this.levelBaseScore + total;
    this.pendingSummary = {
      level: this.level,
      points: total,
      pickupPoints,
      summitBonus: SCORE.summit,
      flawlessBonus,
      goals,
      motes,
      motesTotal: MOTES_PER_LEVEL,
      moon,
      flawless: goals.flawless,
      stars: updated.stars,
      isNewBest,
      finalLevel,
      nextLevelName: finalLevel ? null : this.levels[this.levelIdx + 1].name,
      totalStarsMeta: totalStars(this.save.meta),
      totalPointsMeta: totalPoints(this.save.meta),
      runsCompleted: this.save.meta.runsCompleted,
      elapsed: this.levelElapsed,
      peakAltitude: altMetres(this.level.targetY),
    };

    // The climb beyond this summit, or the end of the trail, is saved right away.
    if (finalLevel) {
      delete this.save.run;
    } else {
      this.save.run = {
        seed: this.trail.seed,
        levelIdx: this.levelIdx + 1,
        cpIdx: 0,
        taken: [],
        flawless: true,
        runScoreBase: this.clearedScore,
        levelScore: 0,
        elapsed: 0,
      };
    }

    this.mode = 'celebrating';
    this.endTimer = 0;
    this.accumulator = 0;
    this.player.onGround = true;
    this.rig.play('emote-yes', 0.1);
    this.rig.bounce(3.5);
    if (finalLevel) audio.summitFanfare();
    else audio.clear();
    this.events.onCelebrate(this.level);
    this.events.onSave();
    this.events.onHudChanged();
  }

  private finishCelebration(): void {
    if (this.mode !== 'celebrating' || !this.pendingSummary) return;
    this.mode = 'clear';
    this.events.onLevelClear(this.pendingSummary);
    this.events.onHudChanged();
  }

  // =========================================================================
  //  Visuals
  // =========================================================================

  private updateVisuals(dt: number): void {
    const p = this.player;
    this.rig.root.position.set(p.x, p.y, PHYS.playerZ);

    if (this.mode === 'playing') {
      const dir = this.input.dir;
      const moving = Math.abs(p.vx) > 0.65;
      if (!p.onGround) {
        this.rig.play(p.vy > 0.15 ? 'jump' : 'fall', 0.07, { speed: p.vy > 0 ? 1.05 : 1.0 });
      } else if (moving) {
        this.rig.play('walk', 0.12, { speed: 0.7 + (Math.abs(p.vx) / PHYS.runSpeed) * 0.62 });
      } else {
        this.rig.play('idle', 0.16);
      }
      this.rig.setFacing(dir !== 0 ? dir : p.facing, dt, moving);
    } else if (this.mode === 'intro' || this.mode === 'paused') {
      this.rig.setFacing(p.facing, dt, false);
    }

    if (this.mode !== 'idle') this.rig.update(dt);
    this.updateShadow();
  }

  private updateShadow(): void {
    if (!this.gameplayVisible || (this.mode !== 'playing' && this.mode !== 'intro' && this.mode !== 'paused' && this.mode !== 'celebrating' && this.mode !== 'clear' && this.mode !== 'dying' && this.mode !== 'falling')) {
      this.shadow.visible = false;
      return;
    }
    const p = this.player;
    let bestTop = -Infinity;
    let found = false;
    for (const plat of this.activePlatforms) {
      if (!this.crumbleActive(plat.id)) continue;
      const pose = this.poses.get(plat.id);
      if (!pose) continue;
      if (pose.y > p.y + 0.15) continue;
      const overlap =
        Math.min(p.x + PHYS.playerHalfW, pose.x + plat.w / 2) -
        Math.max(p.x - PHYS.playerHalfW, pose.x - plat.w / 2);
      if (overlap < 0.02) continue;
      if (pose.y > bestTop) {
        bestTop = pose.y;
        found = true;
      }
    }
    if (!found || p.y - bestTop > 9) {
      this.shadow.visible = false;
      return;
    }
    const height = Math.max(0, p.y - bestTop);
    const k = Math.max(0.42, Math.min(1, 1 - height * 0.11));
    this.shadow.visible = true;
    this.shadow.position.set(p.x, bestTop + 0.03, PHYS.playerZ);
    this.shadow.scale.setScalar(k);
    const mat = this.shadow.material as THREE.MeshBasicMaterial;
    mat.opacity = Math.max(0.18, Math.min(0.7, 0.72 - height * 0.09));
  }

  // =========================================================================
  //  Debug helpers (used by automated checks)
  // =========================================================================

  debugTeleport(x: number, y: number, groundId?: string): void {
    // Intended for automated smoke tests only.
    this.player.x = x;
    this.player.y = y;
    this.player.vx = 0;
    this.player.vy = 0;
    if (groundId) {
      this.player.groundId = groundId;
      this.player.onGround = true;
    } else {
      this.player.onGround = false;
      this.player.groundId = null;
    }
  }

  debugSetPlayer(x: number, y: number, groundId: string): void {
    this.debugTeleport(x, y, groundId);
  }

  debugInfo(): Record<string, unknown> {
    return {
      mode: this.mode,
      levelIdx: this.levelIdx,
      player: { ...this.player },
      cpIdx: this.cpIdx,
      flawless: this.flawless,
      levelScore: this.levelScore,
      taken: [...this.taken],
      views: [...this.views.keys()],
      startPlatform: this.level?.startPlatformId,
      summitPlatform: this.level?.summitPlatformId,
    };
  }

  debugStartAtCheckpoint(idx: number): void {
    this.cpIdx = Math.max(0, Math.min(CHECKPOINTS_PER_LEVEL - 1, idx));
    const cp = this.level.checkpoints[this.cpIdx];
    this.player = freshPlayer(cp.x, cp.y, cp.platformId);
    this.resetPoses();
    this.camFloor = cp.y + this.calcCamOffset();
    this.stage.snapCamera(this.camFloor);
    this.stage.setCameraTarget(this.camFloor);
    const view = this.viewForLevel(this.levelIdx);
    if (view) {
      for (let i = 1; i < CHECKPOINTS_PER_LEVEL; i++) view.setCheckpointActive(i, i <= this.cpIdx);
    }
  }

  debugStartPlatform(): PlatformDef {
    return startPlatformOf(this.trail, this.levelIdx);
  }
}

// Re-export a couple of helpers that tests/UI find convenient.
export { LEVEL_COUNT, CHECKPOINTS_PER_LEVEL, MOTES_PER_LEVEL, findPlatform, starsFromGoals };
