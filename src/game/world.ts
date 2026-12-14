import * as THREE from 'three';
import { AssetLib, CHARACTERS, type CharacterOption } from './assets';
import {
  hazardPose,
  platformPose,
  type BlockKind,
  type CollectibleDef,
  type HazardDef,
  type LevelDef,
  type PlatformDef,
} from './levels';
import { PHYS } from './physics';
import { Rng } from './rng';
import { makeBlobShadow, makeGlowSprite } from './visuals';

export const SAW_COLLISION_RADIUS = 0.38;

type Mesh = THREE.Mesh;

function prepMesh(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    const mesh = child as Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const mm = m as THREE.MeshStandardMaterial;
          if (mm.isMeshStandardMaterial) mm.envMapIntensity = 0.4;
        }
      }
    }
  });
}

function clampScale(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function applyTRS(
  obj: THREE.Object3D,
  pos: [number, number, number],
  scale: [number, number, number],
  rotY = 0,
): void {
  obj.position.set(pos[0], pos[1], pos[2]);
  obj.scale.set(scale[0], scale[1], scale[2]);
  obj.rotation.y = rotY;
}

/** Floating island chunk with a grassy/snowy slab and stepped clay underside. */
export function buildIsland(
  lib: AssetLib,
  block: BlockKind,
  w: number,
  depth: number,
  rng: Rng,
  body = true,
  shadows = true,
): THREE.Group {
  const group = new THREE.Group();
  const grass = block === 'grass';
  const topName = grass ? 'block-grass-large' : 'block-snow-large';
  const tallName = grass ? 'block-grass-large-tall' : 'block-snow-large-tall';
  const slabH = 0.52;

  const slab = lib.model(topName);
  applyTRS(
    slab,
    [0, -slabH, 0],
    [(w + 0.12) / 2.08, slabH, (depth + 0.1) / 2.08],
    0,
  );
  prepMesh(slab, shadows, shadows);
  group.add(slab);

  if (body) {
    const under1 = lib.model(tallName);
    const u1h = 0.44;
    const u1Top = -slabH + 0.1;
    applyTRS(
      under1,
      [rng.float(-0.04, 0.04) * w, u1Top - u1h, 0],
      [(w * 0.62) / 2.08, u1h / 2.0, (depth * 0.56) / 2.08],
      rng.chance(0.5) ? Math.PI / 2 : 0,
    );
    prepMesh(under1, shadows, shadows);
    group.add(under1);

    const under2 = lib.model(tallName);
    const u2h = 0.27;
    const u2Top = u1Top - u1h + 0.08;
    applyTRS(
      under2,
      [rng.float(-0.07, 0.07) * w, u2Top - u2h, 0],
      [(w * 0.34) / 2.08, u2h / 2.0, (depth * 0.36) / 2.08],
      rng.chance(0.5) ? Math.PI / 2 : 0,
    );
    prepMesh(under2, shadows, shadows);
    group.add(under2);

    // Hanging boulders for a hand-modelled floating-isle silhouette.
    const rockCount = w > 2.5 ? 2 : 1;
    for (let i = 0; i < rockCount; i++) {
      const rock = lib.model('rocks');
      const s = rng.float(0.62, 1.02) * clampScale(w / 2.4, 0.78, 1);
      const rx = rng.float(-0.18, 0.18) * w;
      const rz = rng.float(-0.2, 0.16) * depth;
      rock.position.set(rx, u2Top - u2h - rng.float(0.02, 0.2), rz);
      rock.scale.setScalar(s);
      rock.rotation.y = rng.float(0, Math.PI * 2);
      prepMesh(rock, shadows, false);
      group.add(rock);
    }
  }
  return group;
}

function buildCrumblePlatform(lib: AssetLib, w: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const plank = lib.model('platform-fortified');
  const sy = 1.12;
  applyTRS(plank, [0, -0.21 * sy, 0], [w + 0.08, sy, depth], 0);
  prepMesh(plank, true, true);
  group.add(plank);
  // little rope knots / nails add nothing collision-wise but help it read as wood
  return group;
}

function buildMovingPlatform(lib: AssetLib, w: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const sy = 0.82;
  const block = lib.model('block-moving-blue');
  applyTRS(block, [0, -0.5 * sy, 0], [w, sy, depth], 0);
  prepMesh(block, true, true);
  group.add(block);
  const glowL = makeGlowSprite(1.1, 0.55, { color: '#7fd6ff', opacity: 0.5 });
  glowL.position.set(-w / 2 + 0.25, -0.56, 0.2);
  const glowR = glowL.clone();
  glowR.position.x = w / 2 - 0.25;
  group.add(glowL, glowR);
  return group;
}

interface DecorSpec {
  name: string;
  weight: number;
  scale: [number, number];
  bigOnly?: boolean;
  smallOnly?: boolean;
  shadow?: boolean;
  noFuss?: boolean;
}

const GRASS_DECOR: DecorSpec[] = [
  { name: 'grass', weight: 28, scale: [0.95, 1.35] },
  { name: 'flowers', weight: 20, scale: [1.1, 1.55] },
  { name: 'flowers-tall', weight: 11, scale: [1.0, 1.35] },
  { name: 'mushrooms', weight: 10, scale: [1.0, 1.3] },
  { name: 'plant', weight: 8, scale: [1.0, 1.3] },
  { name: 'rocks', weight: 7, scale: [0.75, 1.05] },
  { name: 'stones', weight: 4, scale: [0.95, 1.3] },
  { name: 'hedge', weight: 5, scale: [0.8, 1.05] },
  { name: 'barrel', weight: 2.5, scale: [0.9, 1.1] },
  { name: 'crate', weight: 2.5, scale: [0.95, 1.15] },
  { name: 'tree', weight: 10, scale: [0.7, 0.86], bigOnly: true, shadow: true },
];

const SNOW_DECOR: DecorSpec[] = [
  { name: 'rocks', weight: 30, scale: [0.85, 1.2] },
  { name: 'stones', weight: 12, scale: [1.0, 1.35] },
  { name: 'mushrooms', weight: 5, scale: [0.9, 1.15] },
  { name: 'flowers', weight: 4, scale: [1.0, 1.3] },
  { name: 'tree-pine-snow', weight: 22, scale: [0.74, 0.92], bigOnly: true, shadow: true },
  { name: 'tree-snow', weight: 11, scale: [0.72, 0.88], bigOnly: true, shadow: true },
  { name: 'tree-pine', weight: 5, scale: [0.7, 0.86], bigOnly: true, shadow: true },
];

function pickDecor(rng: Rng, pool: DecorSpec[], bigOk: boolean): DecorSpec {
  const valid = pool.filter((d) => (d.bigOnly ? bigOk : true));
  const total = valid.reduce((s, d) => s + d.weight, 0);
  let roll = rng.next() * total;
  for (const d of valid) {
    roll -= d.weight;
    if (roll <= 0) return d;
  }
  return valid[valid.length - 1];
}

function addDecorToPlatform(
  lib: AssetLib,
  group: THREE.Group,
  p: PlatformDef,
  hazardsOnPlatform: HazardDef[],
  isSummit: boolean,
  rng: Rng,
): void {
  if (p.type === 'moving' || p.type === 'crumble') return;
  const pool = p.block === 'grass' ? GRASS_DECOR : SNOW_DECOR;
  const hasCenterSpikes = hazardsOnPlatform.some((h) => h.kind === 'spikes' || h.kind === 'pop');
  let count = 1;
  if (p.w >= 2.15) count = 2;
  if (p.w >= 2.75) count = 3;
  if (p.isBranch) count = 1;
  if (p.type === 'summit') count = rng.chance(0.5) ? 2 : 1;

  const usedX: number[] = [];
  for (let i = 0; i < count; i++) {
    const spec = pickDecor(rng, pool, p.w >= 2.35);
    let side: 1 | -1 = i % 2 === 0 ? rng.sign() : ((-Math.sign(usedX[usedX.length - 1] || 1)) as 1 | -1);
    if (isSummit) side = i % 2 === 0 ? -1 : 1;
    const inset = rng.float(0.26, Math.min(0.58, p.w / 2 - 0.16));
    let x = side * (p.w / 2 - inset);
    // avoid colliding with centre hazards / marker; edge slots are safe by construction
    if (hasCenterSpikes && Math.abs(x) < 0.55) x = side * (p.w / 2 - 0.18);
    const item = lib.model(spec.name);
    const s = rng.float(spec.scale[0], spec.scale[1]);
    item.scale.setScalar(s);
    const backLimit = Math.max(0.26, p.depth / 2 - 0.16);
    let z = -rng.float(Math.min(0.24, backLimit), backLimit);
    if (spec.name === 'tree' || spec.name.includes('pine') || spec.name === 'tree-snow') {
      z = -Math.min(0.46, p.depth / 2 - 0.13);
    }
    // trees and tall things stay at the back edge
    item.position.set(x, 0, z);
    item.rotation.y = rng.float(-0.5, 0.5) + (rng.chance(0.5) ? Math.PI : 0);
    prepMesh(item, !!spec.shadow, false);
    group.add(item);
    usedX.push(x);
  }
}

interface MarkerVisual {
  index: number;
  group: THREE.Group;
  star: THREE.Object3D;
  starMat: THREE.MeshStandardMaterial | null;
  glow: THREE.Sprite;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  active: boolean;
  pulse: number;
}

interface CollectibleVisual {
  def: CollectibleDef;
  group: THREE.Group;
  spin: THREE.Group;
  glow: THREE.Sprite;
  glow2?: THREE.Sprite;
  orbiters: THREE.Sprite[];
  taken: boolean;
  phase: number;
}

interface HazardVisual {
  def: HazardDef;
  group: THREE.Group;
  spikes?: THREE.Object3D;
  saw?: THREE.Object3D;
  glow?: THREE.Sprite;
  baseScaleY?: number;
}

type CrumbleMode = 'idle' | 'shaking' | 'falling' | 'gone' | 'respawning';

interface PlatformVisual {
  def: PlatformDef;
  group: THREE.Group;
  baseX: number;
  baseY: number;
  crumbleMode?: CrumbleMode;
  crumbleT?: number;
  crumbleBaseRot?: number;
}

export class LevelView {
  readonly group = new THREE.Group();
  readonly level: LevelDef;
  private platforms = new Map<string, PlatformVisual>();
  private collectibles = new Map<string, CollectibleVisual>();
  private hazards = new Map<string, HazardVisual>();
  private markers: MarkerVisual[] = [];
  private beaconStar: THREE.Object3D | null = null;
  private beaconGlow: THREE.Sprite | null = null;
  private clock = 0;

  constructor(lib: AssetLib, level: LevelDef) {
    this.level = level;
    this.group.name = `level-${level.index}`;

    const hazardsByPlatform = new Map<string, HazardDef[]>();
    for (const h of level.hazards) {
      const arr = hazardsByPlatform.get(h.platformId) ?? [];
      arr.push(h);
      hazardsByPlatform.set(h.platformId, arr);
    }

    // ----- Platforms, decor and markers ------------------------------------
    for (const p of level.platforms) {
      if (p.level !== level.index) continue;
      const rng = new Rng((p.decorSeed ^ 0x51ed270b) >>> 0);
      let model: THREE.Group;
      if (p.type === 'moving') model = buildMovingPlatform(lib, p.w, p.depth);
      else if (p.type === 'crumble') model = buildCrumblePlatform(lib, p.w, p.depth);
      else {
        model = buildIsland(lib, p.block, p.w, p.depth, rng, true, true);
        addDecorToPlatform(
          lib,
          model,
          p,
          hazardsByPlatform.get(p.id) ?? [],
          p.type === 'summit',
          rng,
        );
      }
      const holder = new THREE.Group();
      holder.position.set(p.x, p.y, 0);
      holder.add(model);
      this.group.add(holder);
      this.platforms.set(p.id, {
        def: p,
        group: holder,
        baseX: p.x,
        baseY: p.y,
        crumbleBaseRot: model.rotation.z,
      });

      if (p.checkpointIndex !== undefined) {
        const marker = this.buildCheckpoint(lib, p.checkpointIndex);
        marker.group.position.set(p.x, p.y, -0.12);
        this.group.add(marker.group);
        this.markers[p.checkpointIndex] = marker;
      }
    }

    // ----- Collectibles -----------------------------------------------------
    for (const c of level.collectibles) {
      const visual = this.buildCollectible(lib, c);
      this.collectibles.set(c.id, visual);
      this.group.add(visual.group);
    }

    // ----- Hazards ----------------------------------------------------------
    for (const h of level.hazards) {
      const visual = this.buildHazard(lib, h);
      this.hazards.set(h.id, visual);
      this.group.add(visual.group);
    }

    // ----- Beacon -----------------------------------------------------------
    this.buildBeacon(lib, level);

    // ----- Distant scenery --------------------------------------------------
    this.buildBackdrop(lib, level);
  }

  // -------------------------------------------------------------------------
  private buildCheckpoint(lib: AssetLib, index: number): MarkerVisual {
    const group = new THREE.Group();
    const base = lib.model('button-square');
    base.scale.set(1.9, 1.8, 1.9);
    base.position.y = 0;
    prepMesh(base, false, true);
    group.add(base);

    const ringGeo = new THREE.TorusGeometry(0.5, 0.055, 8, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#8b98c7',
      transparent: true,
      opacity: 0.75,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.09, 0.42);
    group.add(ring);

    // A slim shaft of light makes the waystone readable from a distance,
    // even when another isle sits between the camera and the star.
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#8fa5e8',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.13, 1.3, 10, 1, true), beamMat);
    beam.position.set(0, 0.78, 0.8);
    beam.renderOrder = 3;
    group.add(beam);

    const star = lib.model('star');
    star.scale.setScalar(1.46);
    star.position.set(0, 1.46, 0.84);
    let starMat: THREE.MeshStandardMaterial | null = null;
    star.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) {
        const cloned = (mesh.material as THREE.MeshStandardMaterial).clone();
        starMat = cloned;
        cloned.color.set('#929cc4');
        cloned.emissive = new THREE.Color('#5d6a9a');
        cloned.emissiveIntensity = 0.18;
        mesh.material = cloned;
        mesh.castShadow = true;
      }
    });
    group.add(star);

    const glow = makeGlowSprite(2.8, 2.8, { color: '#8fa5e8', opacity: 0.22 });
    glow.position.set(0, 1.54, 0.76);
    group.add(glow);

    return { index, group, star, starMat, glow, beam, beamMat, ring, ringMat, active: false, pulse: 0 };
  }

  private buildCollectible(lib: AssetLib, def: CollectibleDef): CollectibleVisual {
    const group = new THREE.Group();
    group.position.set(def.x, def.y, 0.6);
    const spin = new THREE.Group();
    const orb = new THREE.Group();
    orb.position.z = 0.42 - 0.42;
    group.add(spin);

    if (def.kind === 'mote') {
      const coin = lib.model('coin-gold');
      coin.scale.setScalar(2.15);
      coin.position.y = -0.2 * 2.15;
      prepMesh(coin, true, false);
      spin.add(coin);
      const glow = makeGlowSprite(2.1, 2.1, { color: '#ffd25e', opacity: 0.62 });
      group.add(glow);
      return { def, group, spin, glow, orbiters: [], taken: false, phase: (def.x * 3.1 + def.y) % 6.28 };
    }

    const jewel = lib.model('jewel');
    jewel.scale.setScalar(2.75);
    jewel.position.y = -0.185 * 2.75;
    prepMesh(jewel, true, false);
    spin.add(jewel);

    const glow = makeGlowSprite(4.2, 4.2, { color: '#b38cff', opacity: 0.55 });
    group.add(glow);
    const glow2 = makeGlowSprite(2.2, 2.2, { color: '#ffc4fb', opacity: 0.7 });
    group.add(glow2);

    const orbiters: THREE.Sprite[] = [];
    for (let i = 0; i < 3; i++) {
      const s = makeGlowSprite(0.55, 0.55, { color: i === 1 ? '#ffe8a8' : '#ffb7f4', opacity: 0.95 });
      group.add(s);
      orbiters.push(s);
    }
    return { def, group, spin, glow, glow2, orbiters, taken: false, phase: 0.4 };
  }

  private buildHazard(lib: AssetLib, def: HazardDef): HazardVisual {
    const group = new THREE.Group();
    if (def.kind === 'spikes' || def.kind === 'pop') {
      const spikes = lib.model('trap-spikes-large');
      const sx = ((def.w ?? 0.8) + 0.1) / 0.76;
      const baseZ = 1.18;
      spikes.scale.set(sx, 1.38, baseZ);
      prepMesh(spikes, true, true);
      group.add(spikes);
      const glow = makeGlowSprite(1.6, 0.8, { color: '#ff9a6a', opacity: 0.0 });
      glow.position.y = 0.25;
      group.add(glow);
      group.position.z = 0.64;
      return { def, group, spikes, glow, baseScaleY: 1.38 };
    }

    const saw = lib.model('saw');
    saw.scale.setScalar(1.32);
    prepMesh(saw, true, false);
    group.add(saw);
    const glow = makeGlowSprite(1.7, 1.7, { color: '#ffd0a1', opacity: 0.22 });
    group.add(glow);
    group.position.z = 0.68;
    return { def, group, saw, glow };
  }

  private buildBeacon(lib: AssetLib, level: LevelDef): void {
    const b = level.beacon;
    const group = new THREE.Group();
    group.position.set(b.x, b.y, -0.18);

    // soft pool of light on the summit
    const pool = makeGlowSprite(4.6, 2.2, { color: '#ffe6a1', opacity: 0.45 });
    pool.position.set(0, 0.5, 0.3);
    group.add(pool);

    const arch = lib.model('door-rotate-large');
    arch.scale.setScalar(2.15);
    prepMesh(arch, true, false);
    group.add(arch);

    const innerGlow = makeGlowSprite(1.7, 2.2, { color: '#fff2b8', opacity: 0.72 });
    innerGlow.position.set(0, 1.0, 0.48);
    group.add(innerGlow);

    const flagL = lib.model('flag');
    flagL.scale.setScalar(1.55);
    flagL.position.set(-1.42, 0, 0.22);
    prepMesh(flagL, true, false);
    group.add(flagL);
    const flagR = lib.model('flag');
    flagR.scale.setScalar(1.55);
    flagR.position.set(1.42, 0, 0.22);
    flagR.rotation.y = Math.PI;
    prepMesh(flagR, true, false);
    group.add(flagR);

    const star = lib.model('star');
    star.scale.setScalar(1.9);
    star.position.set(0, 3.06, 0.35);
    prepMesh(star, true, false);
    group.add(star);
    this.beaconStar = star;

    const halo = makeGlowSprite(3.0, 3.0, { color: '#ffe17a', opacity: 0.55 });
    halo.position.set(0, 3.15, 0.2);
    group.add(halo);
    this.beaconGlow = halo;

    this.group.add(group);
  }

  private buildBackdrop(lib: AssetLib, level: LevelDef): void {
    const rng = new Rng((level.index * 7919 + 1337) ^ 0x2f6e2b1);
    const backdrop = new THREE.Group();
    const count = 8;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = rng.float(1.2, 2.35);
      const depth = rng.float(0.85, 1.35);
      const isle = buildIsland(lib, rng.chance(level.block === 'snow' ? 0.84 : 0.16) ? 'snow' : 'grass', w, depth, rng, true, false);
      // keep the central play column clear; far isles add depth at the edges
      const x = side * rng.float(5.2, 11.2);
      const y = level.baseY + rng.float(-2, level.height + 8);
      const z = -rng.float(6.2, 12.5);
      isle.position.set(x, y, z);
      isle.rotation.y = rng.float(-0.4, 0.4);
      isle.scale.setScalar(rng.float(0.7, 0.95));
      const tree = lib.model(rng.chance(level.block === 'snow' ? 0.8 : 0.35) ? 'tree-pine-snow' : 'tree');
      tree.scale.setScalar(rng.float(0.72, 1.0));
      tree.position.set(rng.float(-w * 0.2, w * 0.2), 0, -0.1);
      prepMesh(tree, false, false);
      isle.add(tree);
      isle.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
      backdrop.add(isle);
    }
    this.group.add(backdrop);
  }

  // -------------------------------------------------------------------------
  setCheckpointActive(index: number, active: boolean): void {
    const m = this.markers[index];
    if (!m) return;
    if (m.active === active) return;
    m.active = active;
    m.pulse = 1;
    if (active) {
      m.ringMat.color.set('#ffe17a');
      m.beamMat.color.set('#ffd76b');
      m.beamMat.opacity = 0.34;
      m.glow.material.color.set('#ffd76b');
      if (m.starMat) {
        m.starMat.color.set('#ffffff');
        m.starMat.emissive = new THREE.Color('#ffc84a');
        m.starMat.emissiveIntensity = 0.85;
      }
    } else {
      m.ringMat.color.set('#8b98c7');
      m.beamMat.color.set('#8fa5e8');
      m.beamMat.opacity = 0.2;
      m.glow.material.color.set('#8fa5e8');
      if (m.starMat) {
        m.starMat.color.set('#8e98c2');
        m.starMat.emissive = new THREE.Color('#5d6a9a');
        m.starMat.emissiveIntensity = 0.15;
      }
    }
  }

  setCollected(id: string, taken: boolean): void {
    const c = this.collectibles.get(id);
    if (!c) return;
    c.taken = taken;
    c.group.visible = !taken;
  }

  setCrumbleMode(id: string, mode: CrumbleMode): void {
    const p = this.platforms.get(id);
    if (!p) return;
    p.crumbleMode = mode;
    p.crumbleT = 0;
    if (mode === 'idle' || mode === 'shaking') {
      p.group.visible = true;
      p.group.position.set(p.baseX, p.baseY, 0);
      p.group.rotation.z = 0;
      p.group.scale.setScalar(1);
    } else if (mode === 'falling') {
      p.group.visible = true;
    } else if (mode === 'gone') {
      p.group.visible = false;
    } else if (mode === 'respawning') {
      p.group.visible = true;
      p.group.position.set(p.baseX, p.baseY, 0);
      p.group.rotation.z = 0;
      p.group.scale.setScalar(0.01);
    }
  }

  update(time: number, dt: number): void {
    this.clock += dt;
    // moving platforms
    for (const pv of this.platforms.values()) {
      const p = pv.def;
      if (p.type === 'moving') {
        const pose = platformPose(p, time);
        pv.group.position.x = pose.x;
        pv.group.position.y = pose.y;
      } else if (p.type === 'crumble' && pv.crumbleMode && pv.crumbleMode !== 'idle') {
        pv.crumbleT = (pv.crumbleT ?? 0) + dt;
        const t = pv.crumbleT;
        if (pv.crumbleMode === 'shaking') {
          pv.group.position.x = pv.baseX + Math.sin(t * 68) * 0.045;
          pv.group.rotation.z = Math.sin(t * 52) * 0.022;
        } else if (pv.crumbleMode === 'falling') {
          pv.group.position.y = pv.baseY - 0.5 * 26 * t * t - 0.3 * t;
          pv.group.rotation.z = (pv.crumbleBaseRot ?? 0) + t * 1.9;
          pv.group.position.x = pv.baseX + t * 0.35;
        } else if (pv.crumbleMode === 'respawning') {
          const k = Math.min(1, t / 0.34);
          const s = 1 + 1.35 * Math.pow(k - 1, 3) + 0.35 * Math.pow(k - 1, 2); // ease-out-back-ish
          pv.group.scale.setScalar(Math.max(0.02, s));
        }
      }
    }

    // hazards
    for (const hv of this.hazards.values()) {
      const pose = hazardPose(hv.def, time);
      if (hv.def.kind === 'spikes') {
        hv.group.position.set(hv.def.x, hv.def.y, 0.64);
      } else if (hv.def.kind === 'pop') {
        hv.group.position.set(hv.def.x, hv.def.y, 0.64);
        if (hv.spikes) {
          const ext = pose.ext;
          const baseY = 1.38;
          hv.spikes.scale.y = Math.max(0.015, baseY * ext);
          hv.spikes.position.y = -0.34 * (1 - ext);
          if (hv.glow) hv.glow.material.opacity = (ext > 0.15 && ext < 0.8) ? 0.28 : ext >= 0.8 ? 0.1 : 0;
        }
      } else {
        hv.group.position.set(pose.x, pose.y, 0.68);
        if (hv.saw) hv.saw.rotation.z = pose.rotation;
      }
    }

    // collectibles
    for (const cv of this.collectibles.values()) {
      if (cv.taken) continue;
      const t = time + cv.phase;
      cv.group.position.y = cv.def.y + Math.sin(t * 2.2) * 0.1;
      cv.spin.rotation.y = t * 2.4;
      const baseOp = cv.def.kind === 'moon' ? 0.55 : 0.62;
      cv.glow.material.opacity = baseOp + Math.sin(t * 3.1) * 0.12;
      if (cv.glow2) cv.glow2.material.opacity = 0.62 + Math.sin(t * 4.3 + 1) * 0.16;
      cv.orbiters.forEach((s, i) => {
        const a = t * 1.6 + (i * Math.PI * 2) / 3;
        const r = 0.82;
        s.position.set(Math.cos(a) * r, Math.sin(a * 1.3) * 0.32, Math.sin(a) * r * 0.55);
      });
    }

    // checkpoint markers
    for (const m of this.markers) {
      if (!m) continue;
      m.pulse = Math.max(0, m.pulse - dt * 1.8);
      const t = this.clock + m.index * 1.7;
      m.star.rotation.y = t * 1.8;
      m.star.position.y = 1.46 + Math.sin(t * 2.1) * 0.08 + m.pulse * 0.26;
      if (m.active) {
        m.glow.material.opacity = 0.5 + Math.sin(t * 3.2) * 0.13 + m.pulse * 0.3;
        m.beamMat.opacity = 0.32 + Math.sin(t * 2.4) * 0.06;
        m.ring.scale.setScalar(1 + Math.sin(t * 3) * 0.06 + m.pulse * 0.35);
      } else {
        m.glow.material.opacity = 0.2 + Math.sin(t * 2) * 0.05;
        m.ring.scale.setScalar(1);
      }
    }

    // beacon
    if (this.beaconStar) {
      this.beaconStar.rotation.y = time * 1.5;
      this.beaconStar.position.y = 3.06 + Math.sin(time * 2.2) * 0.12;
    }
    if (this.beaconGlow) {
      this.beaconGlow.material.opacity = 0.5 + Math.sin(time * 2.6) * 0.12;
    }
  }

  /** Used by screenshots/debug to snap view to a clean state. */
  markAllCheckpoints(activeUpTo: number): void {
    for (let i = 0; i < this.markers.length; i++) {
      this.setCheckpointActive(i, i <= activeUpTo);
    }
  }
}

// ===========================================================================
//  Animated climber rig
// ===========================================================================

export class CharacterRig {
  readonly root = new THREE.Group();
  readonly holder = new THREE.Group();
  readonly characterId: string;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = '';
  private facing = 1;
  private faceAngle = 0.5;
  private squash = 0;
  private squashVel = 0;
  private blink = 0;
  private model: THREE.Object3D;

  constructor(lib: AssetLib, characterId: string) {
    const option: CharacterOption = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];
    this.characterId = option.id;
    const { root, clips } = lib.character(option.model);
    this.model = root;
    this.model.scale.setScalar(1.22);
    this.model.rotation.y = 0;
    prepMesh(this.model, true, false);
    this.holder.add(this.model);
    this.root.add(this.holder);
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of clips) {
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }
    this.play('idle', 0);
  }

  play(name: string, fade = 0.14, opts: { once?: boolean; speed?: number } = {}): void {
    if (!this.actions.has(name)) name = 'idle';
    const action = this.actions.get(name)!;
    if (this.current === name) {
      action.timeScale = opts.speed ?? 1;
      return;
    }
    const prev = this.current ? this.actions.get(this.current) : undefined;
    action.reset();
    action.timeScale = opts.speed ?? 1;
    action.enabled = true;
    action.setEffectiveWeight(1);
    if (opts.once) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }
    action.play();
    if (prev && prev !== action) {
      if (fade > 0) action.crossFadeFrom(prev, fade, true);
      else prev.stop();
    }
    this.current = name;
  }

  get currentAnimation(): string {
    return this.current;
  }

  setFacing(dir: number, dt: number, moving: boolean): void {
    if (dir !== 0) this.facing = dir > 0 ? 1 : -1;
    const target = this.facing * (moving ? 0.86 : 0.5);
    this.faceAngle += (target - this.faceAngle) * (1 - Math.exp(-dt * 14));
    this.holder.rotation.y = this.faceAngle;
  }

  /** Menu/celebration override for facing angle. */
  setPoseAngle(angle: number): void {
    this.faceAngle = angle;
    this.holder.rotation.y = angle;
  }

  bounce(strength: number): void {
    this.squashVel += strength;
  }

  update(dt: number): void {
    this.mixer.update(dt);
    // damped spring for squash & stretch
    const k = 280;
    const c = 19;
    const accel = -k * this.squash - c * this.squashVel;
    this.squashVel += accel * dt;
    this.squash += this.squashVel * dt;
    if (Math.abs(this.squash) < 0.0005 && Math.abs(this.squashVel) < 0.001) {
      this.squash = 0;
      this.squashVel = 0;
    }
    const sy = 1 + this.squash;
    const sx = 1 - this.squash * 0.55;
    this.holder.scale.set(sx, sy, sx);
  }

  setOpacity(_o: number): void {
    // reserved for future dissolve effects
  }
}

// ===========================================================================
//  Title-screen diorama
// ===========================================================================

export interface MenuDiorama {
  group: THREE.Group;
  character: CharacterRig;
  coins: { group: THREE.Group; baseY: number; phase: number }[];
  flags: THREE.Object3D[];
  update: (time: number, dt: number) => void;
  setCharacter: (lib: AssetLib, characterId: string) => void;
  dispose: () => void;
}

export function buildMenuDiorama(lib: AssetLib, characterId: string): MenuDiorama {
  const group = new THREE.Group();
  const rng = new Rng('cloudberry-menu-v4');
  const coins: MenuDiorama['coins'] = [];

  // Main island
  const main = buildIsland(lib, 'grass', 5.6, 3.2, rng, true, true);
  main.position.set(2.25, 0, 0);
  group.add(main);

  // Floating neighbours creating a little rising trail
  const lowerLeft = buildIsland(lib, 'grass', 2.4, 1.7, rng, true, true);
  lowerLeft.position.set(-1.9, -1.25, -1.2);
  group.add(lowerLeft);
  const lowerTree = lib.model('tree');
  lowerTree.scale.setScalar(0.8);
  lowerTree.position.set(-1.95, -1.25, -1.3);
  prepMesh(lowerTree, true, false);
  group.add(lowerTree);

  const upperRight = buildIsland(lib, 'grass', 2.15, 1.5, rng, true, true);
  upperRight.position.set(5.15, 1.55, -1.4);
  group.add(upperRight);

  const farRight = buildIsland(lib, 'grass', 1.7, 1.2, rng, true, false);
  farRight.position.set(3.7, 3.2, -3.4);
  farRight.scale.setScalar(0.82);
  group.add(farRight);

  const backIsle = buildIsland(lib, 'snow', 1.9, 1.3, rng, true, false);
  backIsle.position.set(-4.2, 2.6, -5.2);
  backIsle.scale.setScalar(0.9);
  group.add(backIsle);
  const backPine = lib.model('tree-pine-snow');
  backPine.scale.setScalar(1.0);
  backPine.position.set(-4.2, 2.6, -5.2);
  prepMesh(backPine, false, false);
  group.add(backPine);

  const farLeft = buildIsland(lib, 'grass', 1.6, 1.15, rng, true, false);
  farLeft.position.set(-4.9, 0.6, -6.8);
  farLeft.scale.setScalar(0.85);
  group.add(farLeft);

  // Portal landmark on the right side of the main isle
  const portal = new THREE.Group();
  portal.position.set(3.85, 0, -0.15);
  const arch = lib.model('door-rotate-large');
  arch.scale.setScalar(1.85);
  prepMesh(arch, true, true);
  portal.add(arch);
  const portalGlow = makeGlowSprite(1.65, 2.1, { color: '#fff0b0', opacity: 0.7 });
  portalGlow.position.set(0, 0.9, 0.42);
  portal.add(portalGlow);
  const star = lib.model('star');
  star.scale.setScalar(1.45);
  star.position.set(0, 2.62, 0.25);
  prepMesh(star, true, false);
  portal.add(star);
  const starGlow = makeGlowSprite(2.4, 2.4, { color: '#ffdc7a', opacity: 0.5 });
  starGlow.position.set(0, 2.7, 0.1);
  portal.add(starGlow);
  group.add(portal);

  // flag + props
  const flag = lib.model('flag');
  flag.scale.setScalar(1.7);
  flag.position.set(4.95, 0, 0.15);
  prepMesh(flag, true, false);
  group.add(flag);

  const sign = lib.model('sign');
  sign.scale.setScalar(1.7);
  sign.position.set(0.35, 0, 0.15);
  sign.rotation.y = 0.22;
  prepMesh(sign, true, false);
  group.add(sign);

  const chest = lib.model('chest');
  chest.scale.setScalar(1.55);
  chest.position.set(5.05, 1.55, -1.2);
  chest.rotation.y = -0.35;
  prepMesh(chest, true, false);
  group.add(chest);

  // trees, flowers, mushrooms on the main isle
  const treeA = lib.model('tree');
  treeA.scale.setScalar(1.12);
  treeA.position.set(0.45, 0, -0.95);
  prepMesh(treeA, true, true);
  group.add(treeA);

  const treeB = lib.model('tree');
  treeB.scale.setScalar(0.9);
  treeB.position.set(4.55, 0, -0.85);
  treeB.rotation.y = 1.2;
  prepMesh(treeB, true, true);
  group.add(treeB);

  const pine = lib.model('tree-pine');
  pine.scale.setScalar(0.78);
  pine.position.set(5.5, 1.55, -1.2);
  prepMesh(pine, true, true);
  group.add(pine);

  const decorSpots: [string, number, number, number][] = [
    ['flowers-tall', 1.0, -0.15, 1.45],
    ['flowers', 0.55, -0.55, 1.45],
    ['flowers', 2.9, -0.85, 1.25],
    ['flowers-tall', 4.75, -1.05, 1.3],
    ['mushrooms', 1.55, 0.35, 1.25],
    ['mushrooms', 0.85, 0.35, 1.1],
    ['grass', 4.1, 0.3, 1.3],
    ['grass', 2.75, 0.25, 1.2],
    ['grass', -2.65, -1.35, 1.25],
    ['flowers', -1.35, -1.05, 1.15],
    ['rocks', 1.9, 0.25, 0.9],
    ['rocks', 5.62, -1.05, 0.85],
    ['plant', 0.55, 0.15, 1.3],
    ['barrel', 1.05, -0.7, 1.25],
    ['crate', 1.55, -0.75, 1.2],
  ];
  for (const [name, x, z, s] of decorSpots) {
    const yBase = x < 0 ? -1.25 : x > 4.5 ? 1.55 : 0;
    const item = lib.model(name);
    item.scale.setScalar(s);
    item.position.set(x, yBase, z);
    item.rotation.y = rng.float(-0.5, 0.5);
    prepMesh(item, false, false);
    group.add(item);
  }

  // A tempting arc of golden berries
  const coinSpots: [number, number, number][] = [
    [1.85, 1.85, 0.35],
    [2.45, 2.25, 0.2],
    [3.05, 2.1, 0.05],
    [3.45, 1.55, -0.05],
    [-0.4, 3.25, 0.1],
  ];
  for (const [x, y, z] of coinSpots) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const coin = lib.model('coin-gold');
    coin.scale.setScalar(2.0);
    coin.position.y = -0.4;
    prepMesh(coin, true, false);
    g.add(coin);
    const glow = makeGlowSprite(1.9, 1.9, { color: '#ffd25e', opacity: 0.5 });
    g.add(glow);
    group.add(g);
    coins.push({ group: g, baseY: y, phase: x * 1.7 });
  }

  // Drifting blue platform as a hint of the climb to come
  const mover = buildMovingPlatform(lib, 1.55, 1.2);
  mover.position.set(-0.55, 2.15, 0.1);
  group.add(mover);

  // The climber
  let character = new CharacterRig(lib, characterId);
  character.root.position.set(1.65, 0, 0.55);
  character.root.scale.setScalar(1.3);
  character.setPoseAngle(0.38);
  character.play('idle', 0);
  group.add(character.root);

  const update = (time: number, dt: number) => {
    character.update(dt);
    for (const c of coins) {
      c.group.position.y = c.baseY + Math.sin(time * 2.1 + c.phase) * 0.1;
      c.group.rotation.y = time * 2.2 + c.phase;
    }
    star.rotation.y = time * 1.3;
    star.position.y = 2.62 + Math.sin(time * 2) * 0.1;
    portalGlow.material.opacity = 0.62 + Math.sin(time * 2.6) * 0.12;
    mover.position.y = 2.15 + Math.sin(time * 1.5) * 0.16;
    mover.position.x = -0.55 + Math.sin(time * 0.8) * 0.35;
    flag.rotation.y = Math.sin(time * 2.2) * 0.12;
  };

  const setCharacter = (l: AssetLib, id: string) => {
    const prevPos = character.root.position.clone();
    group.remove(character.root);
    character = new CharacterRig(l, id);
    character.root.position.copy(prevPos);
    character.root.scale.setScalar(1.3);
    character.setPoseAngle(0.38);
    character.play('idle', 0);
    group.add(character.root);
  };

  return {
    group,
    get character() {
      return character;
    },
    coins,
    flags: [flag],
    update,
    setCharacter,
    dispose: () => {
      group.removeFromParent();
    },
  } as MenuDiorama;
}

/** Builds the grounding shadow used under the playable climber. */
export function createPlayerShadow(): THREE.Mesh {
  return makeBlobShadow(1.02, 0.46);
}

export function playerZ(): number {
  return PHYS.playerZ;
}
