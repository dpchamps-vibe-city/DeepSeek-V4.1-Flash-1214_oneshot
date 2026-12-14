import * as THREE from 'three';
import type { ThemeSpec } from './themes';

let glowTex: THREE.CanvasTexture | null = null;
let blobTex: THREE.CanvasTexture | null = null;
let sparkTex: THREE.CanvasTexture | null = null;

function makeRadialCanvas(stops: [number, string][]): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft round glow used for sprites. */
export function glowTexture(): THREE.CanvasTexture {
  if (!glowTex) {
    glowTex = makeRadialCanvas([
      [0, 'rgba(255,255,255,1)'],
      [0.22, 'rgba(255,255,255,0.9)'],
      [0.5, 'rgba(255,255,255,0.34)'],
      [0.78, 'rgba(255,255,255,0.08)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
  }
  return glowTex;
}

/** Dark, soft blob used as a grounding shadow beneath the climber. */
export function blobShadowTexture(): THREE.CanvasTexture {
  if (!blobTex) {
    blobTex = makeRadialCanvas([
      [0, 'rgba(20,22,44,0.72)'],
      [0.45, 'rgba(20,22,44,0.45)'],
      [0.8, 'rgba(20,22,44,0.1)'],
      [1, 'rgba(20,22,44,0)'],
    ]);
  }
  return blobTex;
}

export function sparkTexture(): THREE.CanvasTexture {
  if (!sparkTex) {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    // four-point twinkle
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(32, 4);
    ctx.lineTo(32, 60);
    ctx.moveTo(4, 32);
    ctx.lineTo(60, 32);
    ctx.stroke();
    sparkTex = new THREE.CanvasTexture(canvas);
    sparkTex.colorSpace = THREE.SRGBColorSpace;
  }
  return sparkTex;
}

export interface GlowOptions {
  color?: string;
  opacity?: number;
  additive?: boolean;
  texture?: THREE.Texture;
}

export function makeGlowSprite(scaleX: number, scaleY: number, opts: GlowOptions = {}): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: opts.texture ?? glowTexture(),
    color: opts.color ?? '#ffffff',
    transparent: true,
    opacity: opts.opacity ?? 0.7,
    depthWrite: false,
    blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  return sprite;
}

/** A flat plane with a soft blob texture — used for the player's contact shadow. */
export function makeBlobShadow(width = 1.0, height = 0.42): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshBasicMaterial({
    map: blobShadowTexture(),
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

interface MoteData {
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  phase: number;
  wobble: number;
}

/** Drifting pollen / snow / fireflies that follow the camera vertically. */
export class MoteField {
  readonly points: THREE.Points;
  private geo: THREE.BufferGeometry;
  private mat: THREE.PointsMaterial;
  private motes: MoteData[] = [];
  private clock = 0;
  private rise = 1;
  private spanY = 8;
  private spanX = 7;

  constructor(scene: THREE.Scene, count = 64) {
    this.geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.mat = new THREE.PointsMaterial({
      map: sparkTexture(),
      size: 6.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: new THREE.Color('#fff3b8'),
      toneMapped: false,
    });
    for (let i = 0; i < count; i++) {
      this.motes.push({
        ox: (Math.random() - 0.5) * 14,
        oy: Math.random(),
        oz: -2.5 + Math.random() * 4.2,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.08 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
        wobble: 0.25 + Math.random() * 0.5,
      });
    }
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    scene.add(this.points);
  }

  setTheme(theme: ThemeSpec): void {
    this.mat.color.set(theme.particleColor);
    this.mat.opacity = theme.particleOpacity;
    switch (theme.particleKind) {
      case 'snow':
        this.mat.size = 7.5;
        this.mat.blending = THREE.NormalBlending;
        this.rise = -1;
        break;
      case 'stars':
        this.mat.size = 6.5;
        this.mat.blending = THREE.AdditiveBlending;
        this.rise = 0.45;
        break;
      case 'leaves':
        this.mat.size = 6;
        this.mat.blending = THREE.AdditiveBlending;
        this.rise = -0.6;
        break;
      default:
        this.mat.size = 6;
        this.mat.blending = THREE.AdditiveBlending;
        this.rise = 1;
        break;
    }
    this.mat.needsUpdate = true;
  }

  update(dt: number, camY: number, camX = 0, spanX = 7, spanY = 8): void {
    this.clock += dt;
    this.spanX = Math.max(4, spanX);
    this.spanY = spanY;
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute;
    const t = this.clock;
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const sx = Math.max(4, this.spanX * 0.75);
      let x = m.ox + m.vx * t + Math.sin(t * 0.34 + m.phase) * m.wobble;
      x = ((((x + sx) % (sx * 2)) + sx * 2) % (sx * 2)) - sx;
      const range = this.spanY * 2;
      let y = m.oy * range + m.vy * this.rise * t;
      y = ((y % range) + range) % range; // 0..range
      y = camY - this.spanY + y;
      pos.setXYZ(i, camX + x, y, m.oz);
    }
    pos.needsUpdate = true;
  }
}
