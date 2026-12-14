import * as THREE from 'three';
import type { ThemeSpec } from './themes';

export interface ViewportInfo {
  width: number;
  height: number;
  aspect: number;
  halfW: number;
  halfH: number;
  touch: boolean;
}

/**
 * Owns the renderer, orthographic diorama camera, lighting rig and fog.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fog: THREE.Fog;

  halfW = 3.5;
  halfH = 5.7;
  aspect = 1;
  width = 1;
  height = 1;
  touch = false;

  camY = 0;
  targetCamY = 0;
  lookX = 0;
  offsetFactor = 0.24;

  private shakeAmount = 0;
  private shakeTime = 0;
  private readonly baseY = 8.2;
  private readonly baseZ = 20;
  private readonly lookAtVec = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog('#d4ecf0', 21.9, 37.5);
    this.scene.fog = this.fog;

    this.camera = new THREE.OrthographicCamera(-10, 10, 6, -6, 0.1, 80);
    this.camera.position.set(0, this.baseY, this.baseZ);
    this.camera.lookAt(0, 0, 0);

    this.hemi = new THREE.HemisphereLight('#dff4ff', '#d59c7e', 1.75);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff0cc', 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -8;
    this.sun.shadow.camera.right = 8;
    this.sun.shadow.camera.top = 9;
    this.sun.shadow.camera.bottom = -9;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 38;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.sun.position.set(-6, 10.5, 10);
    this.sun.target.position.set(0, -1, 0);

    this.resize();
  }

  resize(): ViewportInfo {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(320, window.innerHeight);
    this.width = w;
    this.height = h;
    this.aspect = w / h;
    this.touch = matchMedia('(pointer: coarse)').matches;

    if (this.aspect >= 1) {
      this.halfH = 4.6;
      this.halfW = this.halfH * this.aspect;
    } else {
      this.halfW = 3.3;
      this.halfH = Math.max(4.6, this.halfW / this.aspect);
    }

    const cam = this.camera;
    cam.left = -this.halfW;
    cam.right = this.halfW;
    cam.top = this.halfH;
    cam.bottom = -this.halfH;
    cam.updateProjectionMatrix();

    const dprCap = this.touch ? 1.75 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(w, h, false);

    const coarse = this.touch || w < 700;
    const shadowSize = coarse ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }

    return this.viewportInfo();
  }

  viewportInfo(): ViewportInfo {
    return {
      width: this.width,
      height: this.height,
      aspect: this.aspect,
      halfW: this.halfW,
      halfH: this.halfH,
      touch: this.touch,
    };
  }

  setTheme(theme: ThemeSpec): void {
    this.fog.color.set(theme.fog);
    this.fog.near = 21.9;
    this.fog.far = 33.5;
    this.sun.color.set(theme.sunColor);
    this.sun.intensity = theme.sunIntensity;
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;
  }

  setFog(near: number, far: number): void {
    this.fog.near = near;
    this.fog.far = far;
  }

  snapCamera(y: number, offset = 0): void {
    this.camY = y + offset;
    this.targetCamY = this.camY;
  }

  /** Instantly place the camera for the title diorama. */
  snapOrbit(centerY: number, lookX: number): void {
    this.camY = centerY;
    this.targetCamY = centerY;
    this.lookX = lookX;
    this.shakeAmount = 0;
    this.applyCamera(0);
  }

  setCameraTarget(y: number): void {
    this.targetCamY = y;
  }

  shake(amount: number): void {
    this.shakeAmount = Math.min(0.5, Math.max(this.shakeAmount, amount));
    this.shakeTime = 0;
  }

  /** Smoothly follow the target camera centre. */
  updateFollow(dt: number, lookX = 0): void {
    const response = 1 - Math.exp(-dt * 5.6);
    this.camY += (this.targetCamY - this.camY) * response;
    this.lookX += (lookX - this.lookX) * (1 - Math.exp(-dt * 4.5));
    this.applyCamera(dt);
  }

  /** Set the exact camera (used for the menu diorama). */
  updateOrbit(dt: number, centreY: number, lookX: number, lookY: number, swayX = 0, swayY = 0): void {
    this.camY += (centreY - this.camY) * (1 - Math.exp(-dt * 4));
    this.targetCamY = this.camY;
    this.lookX += (lookX + swayX - this.lookX) * (1 - Math.exp(-dt * 3));
    this.applyCamera(dt, centreY + swayY - this.camY);
  }

  private applyCamera(dt: number, extraY = 0): void {
    this.shakeTime += dt;
    let sx = 0;
    let sy = 0;
    if (this.shakeAmount > 0.002) {
      sx = (Math.random() - 0.5) * 2 * this.shakeAmount;
      sy = (Math.random() - 0.5) * 2 * this.shakeAmount;
      this.shakeAmount *= Math.exp(-dt * 9);
    } else {
      this.shakeAmount = 0;
    }
    this.camera.position.set(this.lookX + sx, this.camY + this.baseY + sy + extraY, this.baseZ);
    this.lookAtVec.set(this.lookX + sx * 0.5, this.camY + extraY, 0);
    this.camera.lookAt(this.lookAtVec);

    // Keep the shadow frustum around the visible playfield.
    const cx = Math.max(-3, Math.min(3, this.lookX * 0.25));
    this.sun.position.set(cx - 6, this.camY + 10.5, 10);
    this.sun.target.position.set(cx, this.camY - 1.2, 0);
    this.sun.target.updateMatrixWorld();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
