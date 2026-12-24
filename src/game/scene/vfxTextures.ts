import * as THREE from 'three';

export interface VfxTextureSet {
  runeTexture: THREE.CanvasTexture;
  shockwaveTexture: THREE.CanvasTexture;
  craterTexture: THREE.CanvasTexture;
  beamTexture: THREE.CanvasTexture;
  glowTexture: THREE.CanvasTexture;
  sparkTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Crisp arcane magic circle with concentric rings, star lattice, and radial glyph ticks. */
function buildRuneTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size);

  ctx.clearRect(0, 0, size, size);
  ctx.translate(half, half);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';

  // Soft inner glow disc
  const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, half * 0.96);
  glow.addColorStop(0, 'rgba(255,255,255,0.45)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  glow.addColorStop(0.84, 'rgba(255,255,255,0.32)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.96, 0, Math.PI * 2);
  ctx.fill();

  // Outer double ring
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.stroke();

  // Radial rune ticks between rings
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.lineWidth = i % 3 === 0 ? 3.2 : 1.6;
    ctx.beginPath();
    ctx.moveTo(96, 0);
    ctx.lineTo(i % 3 === 0 ? 112 : 105, 0);
    ctx.stroke();
    if (i % 6 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(104, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6-pointed sacred hexagram
  ctx.lineWidth = 3.0;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + tri * (Math.PI / 3);
      const px = Math.cos(a) * 84;
      const py = Math.sin(a) * 84;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Inner circle + 8 cardinal rays
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
    ctx.lineTo(Math.cos(a) * 44, Math.sin(a) * 44);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Stylized jagged blast shockwave ring with bright rim and feathered wake. */
function buildShockwaveTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size);

  ctx.clearRect(0, 0, size, size);
  ctx.translate(half, half);

  // Soft outer energy ring fade
  const grad = ctx.createRadialGradient(0, 0, half * 0.42, 0, 0, half * 0.98);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.76, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.86, 'rgba(255,255,255,0.98)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.98, 0, Math.PI * 2);
  ctx.fill();

  // Stylized jagged flare teeth radiating outward
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const teeth = 28;
  ctx.beginPath();
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const isPeak = i % 2 === 0;
    const jitter = ((i * 37) % 11) / 11;
    const r = isPeak ? half * (0.86 + jitter * 0.1) : half * (0.68 + jitter * 0.08);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fill();

  // Crisp bright inner pressure rim
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Organic cracked impact scorch crater decal with radial fracture lines. */
function buildCraterTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size);

  ctx.clearRect(0, 0, size, size);
  ctx.translate(half, half);

  // Dark ash scorch halo
  const scorch = ctx.createRadialGradient(0, 0, 8, 0, 0, half * 0.92);
  scorch.addColorStop(0, 'rgba(24,10,18,0.88)');
  scorch.addColorStop(0.45, 'rgba(32,14,22,0.58)');
  scorch.addColorStop(0.75, 'rgba(42,20,28,0.22)');
  scorch.addColorStop(1, 'rgba(42,20,28,0)');
  ctx.fillStyle = scorch;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Jagged fracture cracks radiating from center
  ctx.strokeStyle = 'rgba(18,8,14,0.9)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const crackCount = 12;
  for (let i = 0; i < crackCount; i++) {
    const baseAngle = (i / crackCount) * Math.PI * 2 + ((i * 19) % 7) * 0.04;
    let r = 10;
    let a = baseAngle;
    ctx.lineWidth = i % 2 === 0 ? 4.4 : 2.8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    for (let seg = 1; seg <= 5; seg++) {
      r += 16 + ((i * 13 + seg * 29) % 10);
      a += (((i + seg * 3) % 5) - 2) * 0.08;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();

    // Subtle secondary crack fork
    if (i % 2 === 0) {
      const midR = 46;
      const forkA = baseAngle + 0.24;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(baseAngle) * midR, Math.sin(baseAngle) * midR);
      ctx.lineTo(Math.cos(forkA) * (midR + 34), Math.sin(forkA) * (midR + 34));
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Seamless vertical energy streak texture for scrolling sky pillars. */
function buildBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Soft translucent base veil
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  baseGrad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  baseGrad.addColorStop(1, 'rgba(255,255,255,0.22)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Bright vertical plasma streaks wrapping cleanly
  for (let i = 0; i < 18; i++) {
    const x = ((i * 23) % w);
    const width = 4 + ((i * 7) % 10);
    const g = ctx.createLinearGradient(x, 0, x + width, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${0.5 + (i % 3) * 0.16})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, width, h);
  }

  // Diagonal fast-rising energy wisps
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  for (let i = 0; i < 14; i++) {
    const px = ((i * 37) % w);
    const py = ((i * 53) % h);
    const rw = 6 + (i % 4) * 3;
    const rh = 34 + (i % 3) * 20;
    ctx.fillRect(px, py, rw, rh);
    if (py + rh > h) ctx.fillRect(px, py - h, rw, rh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Smooth glowing radial orb sprite texture for halos, trails, and flashes. */
function buildGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size);

  const g = ctx.createRadialGradient(half, half, 2, half, half, half);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.24, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.56, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp 4-point anime star flare sprite for crits, impacts, and detonations. */
function buildSparkTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;
  const [canvas, ctx] = makeCanvas(size);

  ctx.clearRect(0, 0, size, size);
  ctx.translate(half, half);

  // Soft core halo
  const core = ctx.createRadialGradient(0, 0, 1, 0, 0, 34);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();

  // Sharp 4-point tapered diamond cross
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.quadraticCurveTo(5.5, -6, 12, 0);
    ctx.quadraticCurveTo(5.5, 6, 0, 12);
    ctx.quadraticCurveTo(-5.5, 6, -12, 0);
    ctx.quadraticCurveTo(-5.5, -6, 0, -60);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Secondary smaller diagonal points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(Math.PI / 4 + (i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.quadraticCurveTo(3, -3, 6, 0);
    ctx.quadraticCurveTo(-3, -3, 0, -28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createVfxTextures(): VfxTextureSet {
  const runeTexture = buildRuneTexture();
  const shockwaveTexture = buildShockwaveTexture();
  const craterTexture = buildCraterTexture();
  const beamTexture = buildBeamTexture();
  const glowTexture = buildGlowTexture();
  const sparkTexture = buildSparkTexture();

  return {
    runeTexture,
    shockwaveTexture,
    craterTexture,
    beamTexture,
    glowTexture,
    sparkTexture,
    dispose: () => {
      runeTexture.dispose();
      shockwaveTexture.dispose();
      craterTexture.dispose();
      beamTexture.dispose();
      glowTexture.dispose();
      sparkTexture.dispose();
    },
  };
}
