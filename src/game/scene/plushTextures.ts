import * as THREE from 'three';

export interface PlushTextureSet {
  fleeceBump: THREE.CanvasTexture;
  fleeceRoughness: THREE.CanvasTexture;
  cheekBlush: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lightweight procedural plush/fleece micro-grain maps so mobile devices get
 * a soft, cuddly stuffed-toy look without expensive real-time hair/fur shaders.
 */
export function createPlushTextures(): PlushTextureSet {
  const rand = mulberry32(90210);
  const size = 256;

  // 1. Soft fleece bump map (tiny fuzzy loops)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // 2. Soft roughness variation map (matte plush fibers)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#ebebeb';
  rctx.fillRect(0, 0, size, size);

  // Layer fine soft fleece tufts for a cozy velvet-toy surface finish
  for (let i = 0; i < 6800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 1.0 + rand() * 2.6;
    const ry = 0.8 + rand() * 2.0;
    const bright = rand() > 0.44;
    bctx.fillStyle = bright
      ? `rgba(228, 228, 228, ${0.16 + rand() * 0.24})`
      : `rgba(58, 58, 58, ${0.14 + rand() * 0.22})`;
    bctx.beginPath();
    bctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    bctx.fill();

    rctx.fillStyle = bright
      ? `rgba(252, 252, 252, ${0.22})`
      : `rgba(186, 186, 186, ${0.2})`;
    rctx.beginPath();
    rctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    rctx.fill();
  }

  // Subtle stitched seam sheen variation (larger soft clouds)
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 18;
    const g = bctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() > 0.5 ? 168 : 96;
    g.addColorStop(0, `rgba(${tone},${tone},${tone},0.12)`);
    g.addColorStop(1, `rgba(${tone},${tone},${tone},0)`);
    bctx.fillStyle = g;
    bctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const fleeceBump = new THREE.CanvasTexture(bumpCanvas);
  fleeceBump.colorSpace = THREE.NoColorSpace;
  fleeceBump.wrapS = THREE.RepeatWrapping;
  fleeceBump.wrapT = THREE.RepeatWrapping;
  fleeceBump.repeat.set(3.5, 3.5);

  const fleeceRoughness = new THREE.CanvasTexture(roughCanvas);
  fleeceRoughness.colorSpace = THREE.NoColorSpace;
  fleeceRoughness.wrapS = THREE.RepeatWrapping;
  fleeceRoughness.wrapT = THREE.RepeatWrapping;
  fleeceRoughness.repeat.set(3.5, 3.5);

  // 3. Soft rosy blush cheek texture
  const blushCanvas = document.createElement('canvas');
  blushCanvas.width = 64;
  blushCanvas.height = 64;
  const blctx = blushCanvas.getContext('2d')!;
  const bg = blctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  bg.addColorStop(0, 'rgba(255, 134, 154, 0.88)');
  bg.addColorStop(0.5, 'rgba(255, 162, 178, 0.42)');
  bg.addColorStop(1, 'rgba(255, 175, 190, 0.0)');
  blctx.fillStyle = bg;
  blctx.fillRect(0, 0, 64, 64);
  const cheekBlush = new THREE.CanvasTexture(blushCanvas);
  cheekBlush.colorSpace = THREE.SRGBColorSpace;

  return {
    fleeceBump,
    fleeceRoughness,
    cheekBlush,
    dispose: () => {
      fleeceBump.dispose();
      fleeceRoughness.dispose();
      cheekBlush.dispose();
    },
  };
}
