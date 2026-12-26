import * as THREE from 'three';

export interface ArenaTextureSet {
  floorAlbedo: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  grassAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  skyGradient: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic pseudo-random helper for consistent procedural textures. */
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

export function createArenaTextures(maxAnisotropy: number): ArenaTextureSet {
  const rand = mulberry32(4217);

  // 1. Square checker-tile arena floor (v32 clay-cookie tidy-up): very large,
  // warm cream/caramel tiles at low contrast with soft cocoa grout. No
  // inlays, no border frame, no rings — the centre stays clean under units,
  // projectiles and pickups.
  const floorSize = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = floorSize;
  albedoCanvas.height = floorSize;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = floorSize;
  bumpCanvas.height = floorSize;
  const bctx = bumpCanvas.getContext('2d')!;

  const tiles = 6; // extra-large tiles: a calm, sparse pattern under the fight
  const tile = floorSize / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const light = (tx + ty) % 2 === 0;
      actx.fillStyle = light ? '#f4e7cb' : '#eedcb9';
      actx.fillRect(tx * tile, ty * tile, tile, tile);
      bctx.fillStyle = light ? '#8a8a8a' : '#828282';
      bctx.fillRect(tx * tile, ty * tile, tile, tile);
    }
  }

  // Thin, soft cocoa grout lines (stitched-cookie seams, not stone joints).
  actx.strokeStyle = 'rgba(146, 104, 58, 0.20)';
  actx.lineWidth = 2;
  bctx.strokeStyle = '#5a5a5a';
  bctx.lineWidth = 2;
  for (let i = 0; i <= tiles; i++) {
    const p = i * tile;
    actx.beginPath(); actx.moveTo(p, 0); actx.lineTo(p, floorSize); actx.stroke();
    actx.beginPath(); actx.moveTo(0, p); actx.lineTo(floorSize, p); actx.stroke();
    bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, floorSize); bctx.stroke();
    bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(floorSize, p); bctx.stroke();
  }

  // Barely-there clay mottling so the big tiles do not look flat-printed.
  // Kept far below pickup/projectile contrast and away from any pattern.
  for (let i = 0; i < 220; i++) {
    const px = rand() * floorSize;
    const py = rand() * floorSize;
    const sz = 1 + rand() * 2.5;
    const bright = rand() > 0.45;
    actx.fillStyle = bright
      ? `rgba(255, 250, 238, ${0.03 + rand() * 0.04})`
      : `rgba(170, 128, 78, ${0.02 + rand() * 0.035})`;
    actx.fillRect(px, py, sz, sz);
  }

  const floorAlbedo = new THREE.CanvasTexture(albedoCanvas);
  floorAlbedo.colorSpace = THREE.SRGBColorSpace;
  floorAlbedo.repeat.set(1 / 1.13, 1);
  floorAlbedo.offset.set((1 - 1 / 1.13) / 2, 0);
  floorAlbedo.anisotropy = Math.min(8, maxAnisotropy);

  const floorBump = new THREE.CanvasTexture(bumpCanvas);
  floorBump.colorSpace = THREE.NoColorSpace;
  floorBump.repeat.set(1 / 1.13, 1);
  floorBump.offset.set((1 - 1 / 1.13) / 2, 0);
  floorBump.anisotropy = Math.min(4, maxAnisotropy);

  // 2. Calm pastel meadow grass (v32): fewer, softer patches so the terrace
  // reads as one quiet storybook lawn behind the arena, not confetti.
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gctx = grassCanvas.getContext('2d')!;
  gctx.fillStyle = '#86bd74';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 280; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 4 + rand() * 11;
    gctx.fillStyle =
      rand() > 0.48
        ? `rgba(160, 214, 140, ${0.10 + rand() * 0.10})`
        : `rgba(104, 166, 94, ${0.08 + rand() * 0.10})`;
    gctx.save();
    gctx.translate(x, y);
    gctx.rotate(rand() * Math.PI);
    gctx.fillRect(-r / 2, -r / 2, r, r * 0.72);
    gctx.restore();
  }
  const grassAlbedo = new THREE.CanvasTexture(grassCanvas);
  grassAlbedo.colorSpace = THREE.SRGBColorSpace;
  grassAlbedo.wrapS = THREE.RepeatWrapping;
  grassAlbedo.wrapT = THREE.RepeatWrapping;
  grassAlbedo.repeat.set(4, 4);

  // 3. Soft Radial Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  sg.addColorStop(0, 'rgba(18, 12, 22, 0.78)');
  sg.addColorStop(0.5, 'rgba(18, 12, 22, 0.42)');
  sg.addColorStop(1, 'rgba(18, 12, 22, 0.0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 4. Dreamy Pastel Blue-to-Cream Fantasy Sky Gradient
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 32;
  skyCanvas.height = 256;
  const skctx = skyCanvas.getContext('2d')!;
  const skyGrad = skctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0.0, '#78ace6');
  skyGrad.addColorStop(0.32, '#a7ccf5');
  skyGrad.addColorStop(0.62, '#e2eefc');
  skyGrad.addColorStop(0.84, '#f7f2e8');
  skyGrad.addColorStop(1.0, '#cce3d0');
  skctx.fillStyle = skyGrad;
  skctx.fillRect(0, 0, 32, 256);
  const skyGradient = new THREE.CanvasTexture(skyCanvas);
  skyGradient.colorSpace = THREE.SRGBColorSpace;

  return {
    floorAlbedo,
    floorBump,
    grassAlbedo,
    contactShadow,
    skyGradient,
    dispose: () => {
      floorAlbedo.dispose();
      floorBump.dispose();
      grassAlbedo.dispose();
      contactShadow.dispose();
      skyGradient.dispose();
    },
  };
}
