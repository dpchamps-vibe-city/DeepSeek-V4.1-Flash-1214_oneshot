import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/** Models we actually pull into the game. All from Kenney's Platformer Kit (CC0). */
export const MODEL_NAMES = [
  // climbers
  'character-oopi',
  'character-oobi',
  'character-oodi',
  'character-ooli',
  'character-oozi',
  // terrain
  'block-grass-large',
  'block-grass-large-tall',
  'block-grass-low',
  'block-snow-large',
  'block-snow-large-tall',
  'block-snow-low',
  'block-moving-blue',
  'platform-fortified',
  'platform',
  'rocks',
  // hazards & pickups
  'trap-spikes-large',
  'trap-spikes',
  'saw',
  'coin-gold',
  'jewel',
  'star',
  // landmark props
  'flag',
  'door-large-open',
  'door-rotate-large',
  'button-square',
  'chest',
  'sign',
  // cozy dressing
  'tree',
  'tree-pine',
  'tree-pine-snow',
  'tree-snow',
  'flowers',
  'flowers-tall',
  'mushrooms',
  'grass',
  'hedge',
  'fence-straight',
  'barrel',
  'crate',
  'stones',
  'plant',
  'poles',
  'ladder',
];

export interface CharacterOption {
  id: string;
  model: string;
  name: string;
  blurb: string;
  color: string;
}

export const CHARACTERS: CharacterOption[] = [
  { id: 'oopi', model: 'character-oopi', name: 'Oopi', blurb: 'Minty & fearless', color: '#4fc7b0' },
  { id: 'oobi', model: 'character-oobi', name: 'Oobi', blurb: 'Berry brave', color: '#8e7cf0' },
  { id: 'oodi', model: 'character-oodi', name: 'Oodi', blurb: 'Petal soft', color: '#f47fa4' },
  { id: 'ooli', model: 'character-ooli', name: 'Ooli', blurb: 'Sunny side up', color: '#f6b34b' },
  { id: 'oozi', model: 'character-oozi', name: 'Oozi', blurb: 'Sleepy & steady', color: '#d99a84' },
];

export class AssetLib {
  private templates = new Map<string, GLTF>();
  private loadingManager: THREE.LoadingManager | null = null;

  async loadAll(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    const loader = new GLTFLoader();
    const total = MODEL_NAMES.length;
    let loaded = 0;
    onProgress?.(0, total);
    const base = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');
    await Promise.all(
      MODEL_NAMES.map(async (name) => {
        try {
          const gltf = await loader.loadAsync(`${base}models/${name}.glb`);
          this.templates.set(name, gltf);
        } catch (err) {
          console.error(`Failed to load model ${name}`, err);
          throw err;
        }
        loaded++;
        onProgress?.(loaded, total);
      }),
    );
    // Normalise a few material properties for our lighting setup.
    for (const gltf of this.templates.values()) {
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const mat = m as THREE.MeshStandardMaterial;
          if (mat.isMeshStandardMaterial) {
            mat.roughness = Math.min(1, Math.max(0.72, mat.roughness ?? 0.9));
            mat.metalness = 0;
          }
        }
      });
    }
  }

  has(name: string): boolean {
    return this.templates.has(name);
  }

  get(name: string): GLTF {
    const g = this.templates.get(name);
    if (!g) throw new Error(`Unknown model: ${name}`);
    return g;
  }

  /** Clone a static model. Geometry and materials stay shared between instances. */
  model(name: string): THREE.Group {
    const gltf = this.get(name);
    const clone = gltf.scene.clone(true) as THREE.Group;
    return clone;
  }

  /** Clone an animated, skinned character. */
  character(modelName: string): { root: THREE.Object3D; clips: THREE.AnimationClip[] } {
    const gltf = this.get(modelName);
    const root = SkeletonUtils.clone(gltf.scene) as THREE.Object3D;
    return { root, clips: gltf.animations };
  }
}
