import type * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Optional GLTF/GLB asset loader hook for modular plush character parts.
 * Zero 404s when using procedural plush meshes; ready to load external .glb parts seamlessly.
 */
export class PlushGltfAssetLoader {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, THREE.Group>();

  public async loadModularPart(url: string): Promise<THREE.Group | null> {
    const cached = this.cache.get(url);
    if (cached) {
      return cached.clone(true);
    }
    try {
      const gltf = await this.loader.loadAsync(url);
      this.cache.set(url, gltf.scene);
      return gltf.scene.clone(true);
    } catch (err) {
      console.warn(`Optional GLTF part could not be loaded from ${url}:`, err);
      return null;
    }
  }

  public dispose(): void {
    this.cache.clear();
  }
}
