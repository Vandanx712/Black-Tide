import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Centralized GLTF asset cache and template instantiator.
 * Loads each `.glb` URL once, shares GPU BufferGeometries across instances,
 * and clones materials per ship instance so tinting/damage/emissive remain isolated.
 */
export class AssetManager {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, GLTF>();
  private readonly pending = new Map<string, Promise<GLTF>>();

  public loadGLTF(url: string): Promise<GLTF> {
    const cached = this.cache.get(url);
    if (cached) return Promise.resolve(cached);

    const inflight = this.pending.get(url);
    if (inflight) return inflight;

    const promise = this.loader
      .loadAsync(url)
      .then((gltf) => {
        this.cache.set(url, gltf);
        this.pending.delete(url);
        return gltf;
      })
      .catch((err) => {
        this.pending.delete(url);
        throw err;
      });

    this.pending.set(url, promise);
    return promise;
  }

  public getCachedGLTF(url: string): GLTF | undefined {
    return this.cache.get(url);
  }

  public preload(urls: readonly string[]): Promise<void[]> {
    return Promise.all(
      urls.map((url) =>
        this.loadGLTF(url).then(
          () => undefined,
          (err) => {
            console.warn(`[AssetManager] Preload failed for ${url}:`, err);
          }
        )
      )
    );
  }

  /**
   * Clones the cached/loaded scene graph with per-instance material clones
   * (deduplicated per material reference within the cloned instance).
   */
  public async instantiateModel(url: string): Promise<THREE.Group> {
    const gltf = await this.loadGLTF(url);
    return cloneWithIsolatedMaterials(gltf.scene);
  }

  public instantiateCachedSync(url: string): THREE.Group | null {
    const gltf = this.cache.get(url);
    return gltf ? cloneWithIsolatedMaterials(gltf.scene) : null;
  }
}

function cloneWithIsolatedMaterials(source: THREE.Group): THREE.Group {
  const clonedRoot = source.clone(true);
  const materialClones = new Map<THREE.Material, THREE.Material>();

  const cloneMat = (mat: THREE.Material): THREE.Material => {
    let copy = materialClones.get(mat);
    if (!copy) {
      copy = mat.clone();
      materialClones.set(mat, copy);
    }
    return copy;
  };

  clonedRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(cloneMat);
      } else if (obj.material) {
        obj.material = cloneMat(obj.material);
      }
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return clonedRoot;
}

export const assetManager = new AssetManager();
