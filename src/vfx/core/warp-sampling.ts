import type { ShapeDef } from './types.ts';

// Sampling is fixed per program, not another uniform or a runtime shader permutation.
export function warpSampling(def: ShapeDef): string {
  const { taps = 1, channels, symmetric } = def;
  if (!Number.isInteger(taps) || taps < 1 || taps > 16 || (symmetric && taps === 1)) {
    throw new Error(`Shape "${def.name}": use 1..16 warp taps, at least two for symmetric blur`);
  }
  if (channels && (channels.length !== 3 || !channels.every(x => Number.isFinite(x) && Math.abs(x) <= 16))) {
    throw new Error(`Shape "${def.name}": use three warp channel scales in -16..16`);
  }
  if (taps === 1 && !channels) return '';
  return `:${taps}${symmetric ? 's' : ''}:${channels?.join(',') ?? ''}`;
}

/** The old expression is kept verbatim for single-sample warps, including three's alpha before tone mapping. */
export function warpRead(def: ShapeDef): [string, string] {
  if (!warpSampling(def)) return ['', 'texture(uScene, clamp(st + off * vec2(uViewport.y / uViewport.x, 1.0), 0.0, 1.0))'];
  const { taps = 1, channels, symmetric } = def;
  const scale = channels ? Math.max(...channels.map(Math.abs)) : 1;
  const fraction = taps === 1 ? '1.0' : symmetric ? `2.0 * float(i) / ${taps - 1}.0 - 1.0` : `float(i) / ${taps - 1}.0`;
  const read = (k: number) => `texture(uScene, clamp(st + delta * float(${k}), 0.0, 1.0)).rgb`;
  const rgb = channels ? `vec3(${read(channels[0])}.r, ${read(channels[1])}.g, ${read(channels[2])}.b)` : read(1);
  return [`vec2 stepUV = off * vec2(uViewport.y / uViewport.x, 1.0) * min(1.0, 0.25 / max(0.00001, far * float(${scale})));
  vec3 summed = vec3(0.0);
  for (int i = 0; i < ${taps}; ++i) {
    vec2 delta = stepUV * (${fraction});
    summed += ${rgb};
  }
  `, `vec4(summed / ${taps}.0, 1.0)`];
}
