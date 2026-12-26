import type * as T from 'three';
import type { VolumeLib } from './volume.ts';
import type { ThreeLib } from './renderer.ts';

/** Keys are author-supplied sequence names; URLs are always supplied by the host. */
export interface VolumeOptions {
  sequences: Readonly<Record<string, string>>;
  onError?: (name: string, error: unknown) => void;
}

export async function decodeVolume(json: unknown) {
  const v = json as { version: number; encoding: string; grid: number[]; frames: number; loop: boolean; data: string };
  if (v?.version !== 1 || v.encoding !== 'r8-gzip-base64' || !Array.isArray(v.grid) || v.grid.join() !== '32,32,24'
    || !Number.isInteger(v.frames) || v.frames < 2 || v.frames > 36 || typeof v.loop !== 'boolean'
    || typeof v.data !== 'string' || v.data.length > 1200000) throw new Error('Invalid volume header');
  const bytes = Uint8Array.from(atob(v.data), c => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const pixels = new Uint8Array(v.frames * 32 * 32 * 24);
  let offset = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (offset + value.length > pixels.length) { await reader.cancel(); throw new Error('Oversized volume'); }
    pixels.set(value, offset); offset += value.length;
  }
  if (offset !== pixels.length) throw new Error('Truncated volume');
  return { pixels, frames: v.frames, loop: v.loop };
}

const decoded = new Map<string, ReturnType<typeof decodeVolume>>();
function sharedVolume(url: string) {
  let data = decoded.get(url);
  if (!data) {
    data = fetch(url).then(async response => {
      if (!response.ok) throw new Error(`Volume request failed (${response.status})`);
      return decodeVolume(await response.json());
    });
    decoded.set(url, data);
    data.catch(() => { if (decoded.get(url) === data) decoded.delete(url); });
  }
  return data;
}

/** Sweep the baker's high left key down each frame once. A row reads only the
 * previous row, bilinearly offset along the light ray. Never cross a tile. */
export function skyField(pixels: Uint8Array) {
  const sky = new Uint8Array(pixels.length);
  const depth = new Float32Array(32 * 24 * 2);
  const dx = .65 / 1.8, dz = .43 / 1.8;
  for (let start = 0; start < pixels.length; start += 32 * 32 * 24) {
    depth.fill(0);
    for (let y = 31; y >= 0; y--) {
      const row = (y & 1) * 768, prev = 768 - row;
      for (let z = 0; z < 24; z++) for (let x = 0; x < 32; x++) {
        const i = z * 32 + x, j = prev + i;
        const far = depth[j]! * (1-dx) + (x ? depth[j-1]! * dx : 0);
        const near = z ? depth[j-32]! * (1-dx) + (x ? depth[j-33]! * dx : 0) : 0;
        const at = start + (z * 32 + y) * 32 + x;
        const tau = far * (1-dz) + near * dz;
        depth[row+i] = tau + pixels[at]! / 255;
        sky[at] = Math.round(255 * Math.exp(-1.65 * tau));
      }
    }
  }
  return sky;
}

type Sequence = { texture: T.Data3DTexture; frames: number; loop: boolean };

export function volumeCache(three: ThreeLib & VolumeLib, options: VolumeOptions) {
  const pending = new AbortController();
  const cache = new Map<string, Sequence | null>();
  async function load(name: string, url: string) {
    try {
      const { pixels, frames, loop } = await sharedVolume(url);
      if (pending.signal.aborted) return;
      // Four x four tiles, then additional slabs: even the minimum 256-voxel WebGL2 limit is sufficient.
      const sky = skyField(pixels);
      // A trimmed namespace can omit RGFormat; keep the texture's default RGBA then.
      const stride = three.RGFormat ? 2 : 4;
      const atlas = new Uint8Array(stride * 128 * 128 * 24 * Math.ceil(frames / 16));
      let offset = 0;
      for (let i = 0; i < frames; i++) for (let z = 0; z < 24; z++) for (let y = 0; y < 32; y++) {
        const row = (z + 24 * (i >> 4)) * 128 + (i >> 2 & 3) * 32 + y;
        let dest = stride * (row * 128 + (i & 3) * 32);
        for (let x = 0; x < 32; x++, dest += stride, offset++) {
          atlas[dest] = pixels[offset]!;
          atlas[dest+1] = sky[offset]!;
        }
      }
      const texture = new three.Data3DTexture(atlas, 128, 128, 24 * Math.ceil(frames / 16));
      if (three.RGFormat) texture.format = three.RGFormat;
      texture.minFilter = texture.magFilter = three.LinearFilter;
      texture.needsUpdate = true;
      cache.set(name, { texture, frames, loop });
    } catch (e) { if (!pending.signal.aborted) options.onError?.(name, e); }
  }
  return {
    get(name: string) {
      if (!cache.has(name) && Object.hasOwn(options.sequences, name)) {
        cache.set(name, null);
        void load(name, options.sequences[name]!);
      }
      return cache.get(name);
    },
    dispose() {
      pending.abort();
      for (const entry of cache.values()) entry?.texture.dispose();
      cache.clear();
    },
  };
}
