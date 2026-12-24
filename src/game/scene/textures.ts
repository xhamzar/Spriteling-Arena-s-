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

  // 1. Circular Carved Fantasy Stone Arena Floor (Albedo + Bump)
  const floorSize = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = floorSize;
  albedoCanvas.height = floorSize;
  const actx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = floorSize;
  bumpCanvas.height = floorSize;
  const bctx = bumpCanvas.getContext('2d')!;

  const cx = floorSize / 2;
  const cy = floorSize / 2;

  // Base soft cream/ivory sanctuary stone radial gradient (airy pastel fantasy)
  const grad = actx.createRadialGradient(cx, cy, 18, cx, cy, floorSize * 0.52);
  grad.addColorStop(0, '#efe8dc');
  grad.addColorStop(0.46, '#dcd3c3');
  grad.addColorStop(0.8, '#c2c8b6');
  grad.addColorStop(1, '#8fa684');
  actx.fillStyle = grad;
  actx.fillRect(0, 0, floorSize, floorSize);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, floorSize, floorSize);

  // Concentric stone slab rings & radial masonry seams
  const rings = [58, 118, 182, 232, 250];
  actx.strokeStyle = 'rgba(130, 122, 108, 0.34)';
  bctx.strokeStyle = '#484848';

  rings.forEach((r, idx) => {
    const lineW = idx === rings.length - 1 ? 5 : 3;
    actx.lineWidth = lineW;
    bctx.lineWidth = lineW + 1;
    actx.beginPath();
    actx.arc(cx, cy, r, 0, Math.PI * 2);
    actx.stroke();

    bctx.beginPath();
    bctx.arc(cx, cy, r, 0, Math.PI * 2);
    bctx.stroke();

    // Radial block cuts
    const cuts = idx === 0 ? 6 : idx === 1 ? 10 : idx === 2 ? 14 : 20;
    const innerR = idx === 0 ? 18 : rings[idx - 1];
    for (let i = 0; i < cuts; i++) {
      const a = (i / cuts) * Math.PI * 2 + (idx % 2) * 0.25;
      const x1 = cx + Math.cos(a) * innerR;
      const y1 = cy + Math.sin(a) * innerR;
      const x2 = cx + Math.cos(a) * r;
      const y2 = cy + Math.sin(a) * r;

      actx.lineWidth = 2.4;
      actx.beginPath();
      actx.moveTo(x1, y1);
      actx.lineTo(x2, y2);
      actx.stroke();

      bctx.lineWidth = 3;
      bctx.beginPath();
      bctx.moveTo(x1, y1);
      bctx.lineTo(x2, y2);
      bctx.stroke();
    }
  });

  // Subtle carved golden-bronze sun emblem in center
  actx.strokeStyle = 'rgba(204, 152, 66, 0.62)';
  actx.lineWidth = 3;
  actx.beginPath();
  actx.arc(cx, cy, 52, 0, Math.PI * 2);
  actx.stroke();

  actx.beginPath();
  actx.arc(cx, cy, 118, 0, Math.PI * 2);
  actx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    actx.beginPath();
    actx.moveTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
    actx.lineTo(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50);
    actx.stroke();
  }

  // Subtle organic stone speckling & soft sage moss patches near rim
  for (let i = 0; i < 2000; i++) {
    const px = rand() * floorSize;
    const py = rand() * floorSize;
    const d = Math.hypot(px - cx, py - cy);
    const sz = 1 + rand() * 3.5;
    const bright = rand() > 0.45;
    actx.fillStyle = bright
      ? `rgba(255, 252, 245, ${0.06 + rand() * 0.1})`
      : `rgba(148, 140, 124, ${0.05 + rand() * 0.08})`;
    actx.fillRect(px, py, sz, sz);

    bctx.fillStyle = bright ? 'rgba(180,180,180,0.14)' : 'rgba(85,85,85,0.14)';
    bctx.fillRect(px, py, sz, sz);

    if (d > 192 && rand() > 0.84) {
      actx.fillStyle = `rgba(128, 178, 112, ${0.18 + rand() * 0.18})`;
      actx.beginPath();
      actx.arc(px, py, 3 + rand() * 7, 0, Math.PI * 2);
      actx.fill();
    }
  }

  // Soft gold filigree dashes around outer ring
  actx.strokeStyle = 'rgba(222, 182, 102, 0.42)';
  actx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    actx.beginPath();
    actx.arc(cx, cy, 172, a, a + 0.11);
    actx.stroke();
  }

  const floorAlbedo = new THREE.CanvasTexture(albedoCanvas);
  floorAlbedo.colorSpace = THREE.SRGBColorSpace;
  floorAlbedo.anisotropy = Math.min(8, maxAnisotropy);

  const floorBump = new THREE.CanvasTexture(bumpCanvas);
  floorBump.colorSpace = THREE.NoColorSpace;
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
    gctx.beginPath();
    gctx.arc(x, y, r, 0, Math.PI * 2);
    gctx.fill();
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
