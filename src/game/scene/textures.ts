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

  // 1. Square checker-tile arena floor (v28): large, sparse, low-contrast
  // pastel tiles with thin straight grout — no rings, no radial pattern.
  const floorSize = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = floorSize;
  albedoCanvas.height = floorSize;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = floorSize;
  bumpCanvas.height = floorSize;
  const bctx = bumpCanvas.getContext('2d')!;

  const tiles = 8; // big tiles, calm pattern under the fight
  const tile = floorSize / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const light = (tx + ty) % 2 === 0;
      actx.fillStyle = light ? '#eae3d3' : '#ddd4bf';
      actx.fillRect(tx * tile, ty * tile, tile, tile);
      bctx.fillStyle = light ? '#8a8a8a' : '#7c7c7c';
      bctx.fillRect(tx * tile, ty * tile, tile, tile);
      // Sparse small diamond inlay at some tile centres.
      if ((tx * 3 + ty * 5) % 7 === 0) {
        const cxp = tx * tile + tile / 2;
        const cyp = ty * tile + tile / 2;
        actx.fillStyle = 'rgba(27, 58, 102, 0.16)';
        actx.beginPath();
        actx.moveTo(cxp, cyp - 9);
        actx.lineTo(cxp + 9, cyp);
        actx.lineTo(cxp, cyp + 9);
        actx.lineTo(cxp - 9, cyp);
        actx.closePath();
        actx.fill();
      }
    }
  }

  // Thin straight grout lines.
  actx.strokeStyle = 'rgba(90, 96, 110, 0.35)';
  actx.lineWidth = 2;
  bctx.strokeStyle = '#3f3f3f';
  bctx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const p = i * tile;
    actx.beginPath(); actx.moveTo(p, 0); actx.lineTo(p, floorSize); actx.stroke();
    actx.beginPath(); actx.moveTo(0, p); actx.lineTo(floorSize, p); actx.stroke();
    bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, floorSize); bctx.stroke();
    bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(floorSize, p); bctx.stroke();
  }

  // Faint square border inlay near the rim.
  actx.strokeStyle = 'rgba(27, 58, 102, 0.28)';
  actx.lineWidth = 5;
  actx.strokeRect(tile * 0.5, tile * 0.5, floorSize - tile, floorSize - tile);
  actx.strokeStyle = 'rgba(222, 182, 102, 0.4)';
  actx.lineWidth = 2;
  actx.strokeRect(tile * 0.5 + 8, tile * 0.5 + 8, floorSize - tile - 16, floorSize - tile - 16);

  // Light stone speckling (square flecks, kept subtle).
  for (let i = 0; i < 1400; i++) {
    const px = rand() * floorSize;
    const py = rand() * floorSize;
    const sz = 1 + rand() * 3;
    const bright = rand() > 0.45;
    actx.fillStyle = bright
      ? `rgba(255, 252, 245, ${0.05 + rand() * 0.08})`
      : `rgba(148, 140, 124, ${0.04 + rand() * 0.06})`;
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

  // 2. Soft Pastel Meadow Grass Texture with dappled sunlight & clover flecks
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gctx = grassCanvas.getContext('2d')!;
  gctx.fillStyle = '#7bb86e';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 950; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 2 + rand() * 9;
    gctx.fillStyle =
      rand() > 0.48
        ? `rgba(148, 206, 126, ${0.26 + rand() * 0.2})`
        : `rgba(92, 152, 86, ${0.2 + rand() * 0.18})`;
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
