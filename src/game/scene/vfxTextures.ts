import * as THREE from 'three';

export type UltVfxStyle =
  | 'meteor'
  | 'vortex'
  | 'quake'
  | 'lightning'
  | 'cyclone'
  | 'nova'
  | 'bloom'
  | 'eclipse';

/** Tile order inside the shared ultimate atlas (4 columns x 2 rows of 256px). */
export const ULT_TILE_INDEX: Record<UltVfxStyle, number> = {
  meteor: 0,
  vortex: 1,
  quake: 2,
  lightning: 3,
  cyclone: 4,
  nova: 5,
  bloom: 6,
  eclipse: 7,
};

export interface UltTileUv {
  /** Inset UV rect of the tile (padding guards against mipmap bleeding). */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export function ultTileUv(style: UltVfxStyle): UltTileUv {
  const idx = ULT_TILE_INDEX[style];
  const col = idx % 4;
  const row = Math.floor(idx / 4);
  const padU = 7 / 1024;
  const padV = 7 / 512;
  const u0 = col / 4 + padU;
  const u1 = (col + 1) / 4 - padU;
  // CanvasTexture flipY: canvas row 0 (top) maps to high V.
  const v1 = 1 - row / 2 - padV;
  const v0 = 1 - (row + 1) / 2 + padV;
  return { u0, v0, u1, v1 };
}

export interface VfxTextureSet {
  runeTexture: THREE.CanvasTexture;
  shockwaveTexture: THREE.CanvasTexture;
  craterTexture: THREE.CanvasTexture;
  beamTexture: THREE.CanvasTexture;
  glowTexture: THREE.CanvasTexture;
  sparkTexture: THREE.CanvasTexture;
  /** Shared 1024x512 ultimate atlas: one 256px tile per element. Built once,
   *  shared by every cast (per-cast materials only clone the texture handle
   *  to set UV offset/repeat), disposed only when the renderer closes. */
  ultAtlasTexture: THREE.CanvasTexture;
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
  const ultAtlasTexture = buildUltAtlasTexture();

  return {
    runeTexture,
    shockwaveTexture,
    craterTexture,
    beamTexture,
    glowTexture,
    sparkTexture,
    ultAtlasTexture,
    dispose: () => {
      runeTexture.dispose();
      shockwaveTexture.dispose();
      craterTexture.dispose();
      beamTexture.dispose();
      glowTexture.dispose();
      sparkTexture.dispose();
      ultAtlasTexture.dispose();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ultimate atlas: one procedural 1024x512 canvas, 8 tiles of 256px.  */
/* Every tile uses big light/dark shapes (>= ~18px features) so the   */
/* element reads in grayscale at phone width, not fine noise.         */
/* ------------------------------------------------------------------ */

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

/** Ignis: near-black rock plates split by thick glowing magma cracks. */
function drawMagmaTile(ctx: Ctx, rng: () => number): void {
  ctx.fillStyle = '#241016';
  ctx.fillRect(0, 0, 256, 256);
  // Dark faceted rock plates
  for (let i = 0; i < 26; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 26 + rng() * 44;
    const shade = 18 + Math.floor(rng() * 26);
    ctx.fillStyle = `rgb(${shade + 14},${shade},${shade + 6})`;
    ctx.beginPath();
    const sides = 5 + Math.floor(rng() * 3);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rng() * 0.5;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Branching magma cracks: wide orange glow, bright yellow core (emissive mask)
  const crack = (x: number, y: number, angle: number, len: number, width: number, depth: number) => {
    let px = x;
    let py = y;
    let a = angle;
    const steps = 5;
    const pts: Array<[number, number]> = [[px, py]];
    for (let sIdx = 0; sIdx < steps; sIdx++) {
      a += (rng() - 0.5) * 0.85;
      px += Math.cos(a) * (len / steps);
      py += Math.sin(a) * (len / steps);
      pts.push([px, py]);
    }
    for (const [w, style] of [
      [width * 2.6, 'rgba(255,84,10,0.55)'],
      [width * 1.5, '#ff7a12'],
      [width * 0.72, '#ffd23e'],
      [width * 0.3, '#fff6c8'],
    ] as Array<[number, string]>) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach(([qx, qy], qi) => (qi === 0 ? ctx.moveTo(qx, qy) : ctx.lineTo(qx, qy)));
      ctx.stroke();
    }
    if (depth < 2) {
      const [bx, by] = pts[2 + Math.floor(rng() * 2)];
      crack(bx, by, angle + 0.8 + rng() * 0.6, len * 0.55, width * 0.62, depth + 1);
      crack(bx, by, angle - 0.8 - rng() * 0.6, len * 0.5, width * 0.55, depth + 1);
    }
  };
  crack(128, 128, 0.4, 150, 7, 0);
  crack(128, 128, 2.5, 140, 6, 0);
  crack(128, 128, 4.4, 145, 6.5, 0);
  crack(40, 220, -0.7, 110, 5, 1);
  crack(220, 36, 2.2, 105, 5, 1);
  // Molten pool heart
  const pool = ctx.createRadialGradient(128, 128, 2, 128, 128, 34);
  pool.addColorStop(0, '#fff6c8');
  pool.addColorStop(0.45, '#ffb020');
  pool.addColorStop(1, 'rgba(255,84,10,0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(128, 128, 34, 0, Math.PI * 2);
  ctx.fill();
}

/** Aqualis: bold white foam spiral bands over deep water, big bubbles. */
function drawFoamTile(ctx: Ctx, rng: () => number): void {
  const base = ctx.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, '#1b7fd4');
  base.addColorStop(0.55, '#0f5fae');
  base.addColorStop(1, '#0a4486');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // Spiral foam arms (drawn twice vertically offset for seamless scroll wrap)
  for (const oy of [-128, 0, 128]) {
    for (let arm = 0; arm < 3; arm++) {
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineCap = 'round';
      for (const [w, alpha] of [
        [30, 0.28],
        [19, 0.75],
        [10, 0.98],
      ] as Array<[number, number]>) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (let sIdx = 0; sIdx <= 40; sIdx++) {
          const t = sIdx / 40;
          const a = arm * ((Math.PI * 2) / 3) + t * Math.PI * 2.6;
          const r = 14 + t * 118;
          const px = 128 + Math.cos(a) * r;
          const py = 128 + oy + Math.sin(a) * r * 0.92;
          if (sIdx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  // Big foam bubbles with dark rim (grayscale-readable)
  for (let i = 0; i < 30; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 7 + rng() * 15;
    ctx.fillStyle = 'rgba(235,250,255,0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,52,96,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.32, cy - r * 0.32, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dark swirl heart for contrast
  const heart = ctx.createRadialGradient(128, 128, 2, 128, 128, 40);
  heart.addColorStop(0, 'rgba(4,38,78,0.9)');
  heart.addColorStop(1, 'rgba(4,38,78,0)');
  ctx.fillStyle = heart;
  ctx.beginPath();
  ctx.arc(128, 128, 40, 0, Math.PI * 2);
  ctx.fill();
}

/** Terron: horizontal rock strata, dark cracks, AO-dark base. UV stays still. */
function drawStrataTile(ctx: Ctx, rng: () => number): void {
  const bands: Array<[number, string]> = [
    [0, '#8a6a48'],
    [34, '#6e5136'],
    [66, '#97754e'],
    [98, '#5d422c'],
    [128, '#86643f'],
    [162, '#4e3826'],
    [194, '#77572f'],
    [224, '#3d2c1e'],
  ];
  bands.forEach(([y, color], i) => {
    const nextY = i + 1 < bands.length ? bands[i + 1][0] : 256;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, y + rng() * 5);
    for (let x = 0; x <= 256; x += 32) ctx.lineTo(x, y + (rng() - 0.5) * 9);
    ctx.lineTo(256, nextY + 4);
    ctx.lineTo(0, nextY + 4);
    ctx.closePath();
    ctx.fill();
    // Light top edge of each stratum
    ctx.strokeStyle = 'rgba(255,226,178,0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y + 3);
    for (let x = 0; x <= 256; x += 32) ctx.lineTo(x, y + 3 + (rng() - 0.5) * 7);
    ctx.stroke();
  });
  // Blocky stone joints
  ctx.strokeStyle = 'rgba(26,16,10,0.65)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 9; i++) {
    const x = 20 + rng() * 216;
    const y = rng() * 200;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng() - 0.5) * 22, y + 34 + rng() * 30);
    ctx.stroke();
  }
  // Main dark branching cracks
  ctx.strokeStyle = '#170d07';
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    let px = 30 + rng() * 196;
    let py = rng() * 60;
    ctx.lineWidth = 7 - i * 0.7;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let sIdx = 0; sIdx < 5; sIdx++) {
      px += (rng() - 0.5) * 56;
      py += 34 + rng() * 26;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  // Moss flecks near top, AO gradient at base
  ctx.fillStyle = 'rgba(96,168,74,0.85)';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.ellipse(rng() * 256, rng() * 52, 9 + rng() * 14, 5 + rng() * 6, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const ao = ctx.createLinearGradient(0, 170, 0, 256);
  ao.addColorStop(0, 'rgba(0,0,0,0)');
  ao.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = ao;
  ctx.fillRect(0, 170, 256, 86);
}

/** Voltix: three forked lightning variants on transparency, thick white core. */
function drawLightningTile(ctx: Ctx, rng: () => number): void {
  ctx.clearRect(0, 0, 256, 256);
  const bolt = (x0: number, seedJitter: number) => {
    // Main jagged trunk
    const pts: Array<[number, number]> = [];
    let px = x0;
    for (let i = 0; i <= 7; i++) {
      pts.push([px, (i / 7) * 256]);
      px += (rng() - 0.5) * 44 + seedJitter;
      px = Math.max(x0 - 34, Math.min(x0 + 34, px));
    }
    const forks: Array<Array<[number, number]>> = [];
    for (const at of [2, 4, 5]) {
      const [fx, fy] = pts[at];
      const dir = at % 2 === 0 ? 1 : -1;
      const fork: Array<[number, number]> = [[fx, fy]];
      let qx = fx;
      let qy = fy;
      for (let i = 0; i < 3; i++) {
        qx += dir * (16 + rng() * 16);
        qy += 26 + rng() * 22;
        fork.push([qx, qy]);
      }
      forks.push(fork);
    }
    const strokePath = (path: Array<[number, number]>, w: number, style: string) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach(([qx, qy], qi) => (qi === 0 ? ctx.moveTo(qx, qy) : ctx.lineTo(qx, qy)));
      ctx.stroke();
    };
    for (const fork of forks) strokePath(fork, 13, 'rgba(94,220,255,0.5)');
    strokePath(pts, 21, 'rgba(94,220,255,0.55)');
    for (const fork of forks) strokePath(fork, 7, '#ffe94d');
    strokePath(pts, 11, '#ffe94d');
    for (const fork of forks) strokePath(fork, 3.2, '#ffffff');
    strokePath(pts, 5, '#ffffff');
  };
  bolt(44, -4);
  bolt(128, 5);
  bolt(212, -3);
}

/** Zephyra: tapered wind streaks + simple veined leaves on transparency. */
function drawWindTile(ctx: Ctx, rng: () => number): void {
  ctx.clearRect(0, 0, 256, 256);
  // Tapered streaks fading at both ends, repeated vertically for scroll wrap
  for (const oy of [-128, 0, 128]) {
    for (let i = 0; i < 7; i++) {
      const y = 24 + i * 34 + oy + (rng() - 0.5) * 8;
      const len = 150 + rng() * 90;
      const x0 = rng() * 40;
      const thick = 9 + rng() * 9;
      const grad = ctx.createLinearGradient(x0, 0, x0 + len, 0);
      grad.addColorStop(0, 'rgba(210,255,238,0)');
      grad.addColorStop(0.3, 'rgba(225,255,244,0.95)');
      grad.addColorStop(0.72, 'rgba(140,240,200,0.9)');
      grad.addColorStop(1, 'rgba(140,240,200,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.quadraticCurveTo(x0 + len * 0.5, y - thick, x0 + len, y);
      ctx.quadraticCurveTo(x0 + len * 0.5, y + thick, x0, y);
      ctx.closePath();
      ctx.fill();
      // Dark mint under-edge so streaks survive bright backgrounds
      ctx.strokeStyle = 'rgba(18,110,80,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0 + len * 0.18, y + thick * 0.55);
      ctx.quadraticCurveTo(x0 + len * 0.55, y + thick * 0.95, x0 + len * 0.86, y + 1);
      ctx.stroke();
    }
  }
  // Simple leaves with a bold center vein (alphaTest-friendly silhouette)
  for (let i = 0; i < 12; i++) {
    const cx = 24 + rng() * 208;
    const cy = 24 + rng() * 208;
    const s = 17 + rng() * 15;
    const a = rng() * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#2fae62' : '#57c96e';
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.quadraticCurveTo(0, -s * 0.78, s, 0);
    ctx.quadraticCurveTo(0, s * 0.78, -s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f5c33';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-s * 0.92, 0);
    ctx.lineTo(s * 0.92, 0);
    ctx.stroke();
    ctx.restore();
  }
}

/** Glacius: big pale ice facets with bright edges and frost veins. UV still. */
function drawIceTile(ctx: Ctx, rng: () => number): void {
  const base = ctx.createLinearGradient(0, 0, 256, 256);
  base.addColorStop(0, '#cfeeff');
  base.addColorStop(0.55, '#8fd0f5');
  base.addColorStop(1, '#5aa8e0');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  // Large angular facets, alternating light/dark for grayscale read
  for (let i = 0; i < 22; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 34 + rng() * 58;
    const light = rng() > 0.45;
    ctx.fillStyle = light ? 'rgba(240,252,255,0.75)' : 'rgba(46,116,186,0.5)';
    ctx.beginPath();
    const sides = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rng() * 0.7;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * 0.8;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3.4;
    ctx.stroke();
  }
  // Frost veins branching from corners
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  const vein = (x: number, y: number, angle: number, len: number, w: number, depth: number) => {
    const ex = x + Math.cos(angle) * len;
    const ey = y + Math.sin(angle) * len;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (depth < 3) {
      vein(ex, ey, angle - 0.55, len * 0.62, w * 0.66, depth + 1);
      vein(ex, ey, angle + 0.55, len * 0.62, w * 0.66, depth + 1);
    }
  };
  vein(6, 250, -0.9, 62, 5, 0);
  vein(250, 250, -2.25, 62, 5, 0);
  vein(128, 256, -Math.PI / 2, 56, 4.4, 0);
  // Deep blue shadow pockets
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = 'rgba(24,78,148,0.4)';
    ctx.beginPath();
    ctx.ellipse(rng() * 256, 150 + rng() * 106, 20 + rng() * 26, 10 + rng() * 14, rng(), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Naturia: petal gradient (dark base -> bright tip), bold veins, pollen. */
function drawPetalTile(ctx: Ctx, rng: () => number): void {
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, '#1e7a3c');
  grad.addColorStop(0.42, '#4cb84f');
  grad.addColorStop(0.78, '#a5e063');
  grad.addColorStop(1, '#ffe875');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  // Big petal veins fanning from the base
  ctx.lineCap = 'round';
  for (let i = -3; i <= 3; i++) {
    ctx.strokeStyle = i === 0 ? 'rgba(255,255,220,0.95)' : 'rgba(20,96,44,0.55)';
    ctx.lineWidth = i === 0 ? 7 : 5;
    ctx.beginPath();
    ctx.moveTo(128, 262);
    ctx.quadraticCurveTo(128 + i * 26, 140, 128 + i * 42, 8 + Math.abs(i) * 16);
    ctx.stroke();
  }
  // Soft blush patches
  for (let i = 0; i < 7; i++) {
    const cx = rng() * 256;
    const cy = rng() * 170;
    const r = 26 + rng() * 34;
    const blush = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    blush.addColorStop(0, 'rgba(255,150,190,0.5)');
    blush.addColorStop(1, 'rgba(255,150,190,0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Chunky pollen stars/dots
  for (let i = 0; i < 26; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 4 + rng() * 6;
    ctx.fillStyle = 'rgba(255,246,190,0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dark base shadow so the petal root reads in grayscale
  const shade = ctx.createLinearGradient(0, 196, 0, 256);
  shade.addColorStop(0, 'rgba(8,52,24,0)');
  shade.addColorStop(1, 'rgba(8,52,24,0.6)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 196, 256, 60);
}

/** Umbra: black eclipse disc, thin bright corona, dim nebula + stars. */
function drawEclipseTile(ctx: Ctx, rng: () => number): void {
  ctx.clearRect(0, 0, 256, 256);
  // Dim nebula wash (kept dark; corona rim is the bright read)
  for (let i = 0; i < 9; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 40 + rng() * 70;
    const neb = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    const hue = i % 2 === 0 ? '88,44,160' : '150,44,130';
    neb.addColorStop(0, `rgba(${hue},0.42)`);
    neb.addColorStop(1, `rgba(${hue},0)`);
    ctx.fillStyle = neb;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dim stars
  for (let i = 0; i < 42; i++) {
    const cx = rng() * 256;
    const cy = rng() * 256;
    const r = 1.6 + rng() * 2.6;
    ctx.fillStyle = `rgba(235,230,255,${0.35 + rng() * 0.55})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Radial corona streaks
  ctx.save();
  ctx.translate(128, 128);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + rng() * 0.12;
    const inner = 74;
    const outer = 96 + rng() * 30;
    const grad = ctx.createLinearGradient(
      Math.cos(a) * inner,
      Math.sin(a) * inner,
      Math.cos(a) * outer,
      Math.sin(a) * outer,
    );
    grad.addColorStop(0, 'rgba(255,240,255,0.95)');
    grad.addColorStop(0.4, 'rgba(216,160,255,0.55)');
    grad.addColorStop(1, 'rgba(160,90,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3 + rng() * 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    ctx.stroke();
  }
  // Black disc + mandatory bright corona rim
  const disc = ctx.createRadialGradient(-18, -18, 8, 0, 0, 78);
  disc.addColorStop(0, '#1c1030');
  disc.addColorStop(0.8, '#07030f');
  disc.addColorStop(1, '#000000');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(0, 0, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f4e6ff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 79, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,120,255,0.75)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(0, 0, 86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function buildUltAtlasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const painters: Array<(c: Ctx, r: () => number) => void> = [
    drawMagmaTile,
    drawFoamTile,
    drawStrataTile,
    drawLightningTile,
    drawWindTile,
    drawIceTile,
    drawPetalTile,
    drawEclipseTile,
  ];
  painters.forEach((paint, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(col * 256, row * 256, 256, 256);
    ctx.clip();
    ctx.translate(col * 256, row * 256);
    paint(ctx, seededRng(0x9e3779b9 + idx * 7919));
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}
