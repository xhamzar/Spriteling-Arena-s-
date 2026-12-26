// Ground fissure shape: a jagged crack tearing across the ground with lifted rocky edges and an inner glow.
import { defineShape } from '../core/define.ts';

/**
 * A jagged tectonic split racing along +x in ground space (use with space: 'ground').
 * c0 is the main glowing colour inside the chasm (primary), c1 the hot centre line (core/hot),
 * and c2 the deeper chasm wall and lifted rocky rim edges (secondary, darkened toward ink).
 * Includes crisp fractured side-spurs and closes cleanly as `open` goes to 0 so flat themes never ghost.
 */
export const groundFissure = defineShape({
  name: 'ground-fissure',
  about: 'A jagged ground crack racing along +x with lifted rocky edges, fracture spurs and a glowing inner chasm.',
  params: { head: 1, open: 1, width: 0.24, rim: 0.16, jagged: 1, glow: 1 },
  glsl: `float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h);
}

vec4 shape(vec2 uv) {
  float x0 = -0.806;
  float x1 = 0.806;
  float span = x1 - x0;
  float head = clamp(p_head, 0.001, 1.0);
  float open = clamp(p_open, 0.0, 1.0);
  float t = clamp((uv.x - x0) / span, 0.0, 1.0);

  // Per-play sharp angular zigzag centerline: piecewise-linear geological kinks + finer rock teeth.
  float seedRow = floor(fract(SEED) * 97.0);
  float s1 = t * 6.0;
  float i1 = floor(s1);
  float f1 = s1 - i1;
  float z1 = mix(hash21(vec2(i1, seedRow)), hash21(vec2(i1 + 1.0, seedRow)), f1) * 2.0 - 1.0;

  float s2 = t * 15.0;
  float i2 = floor(s2);
  float f2 = s2 - i2;
  float z2 = mix(hash21(vec2(i2 + 29.0, seedRow + 3.0)), hash21(vec2(i2 + 30.0, seedRow + 3.0)), f2) * 2.0 - 1.0;

  float endPin = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.84, 1.0, t));
  float jag = clamp(p_jagged, 0.0, 2.0);
  float centerY = (z1 * 0.21 + z2 * 0.075) * jag * endPin;

  // Taper broadly from the origin-mid belly down to a sharp tearing spear-point at the leading tip.
  float tipTaper = clamp((head - t) / 0.28, 0.0, 1.0);
  tipTaper = pow(tipTaper, 0.72);
  float tailTaper = clamp(t / 0.08, 0.0, 1.0);
  float belly = mix(1.08, 0.62, t);
  float wSeg = t * 11.0;
  float wi = floor(wSeg);
  float wNoise = mix(hash21(vec2(wi + 53.0, seedRow + 7.0)), hash21(vec2(wi + 54.0, seedRow + 7.0)), wSeg - wi);
  float halfW = p_width * open * tipTaper * tailTaper * belly * (0.64 + 0.58 * wNoise);

  // Exact isotropic distance to the open chasm along [x0, tipX].
  float tipX = x0 + head * span;
  float dx = max(x0 - uv.x, uv.x - tipX);
  float dy = abs(uv.y - centerY) - halfW;
  float dChasm = dx > 0.0 ? length(vec2(dx * ASPECT, max(dy, 0.0))) : dy;

  // Three crisp secondary fracture spurs branching off the main crack only after the tear tip passes each point.
  vec2 gp = vec2(uv.x * ASPECT, uv.y);
  float dSpurs = 9.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float kt = 0.2 + fk * 0.26 + (hash21(vec2(fk + 7.0, seedRow + 19.0)) - 0.5) * 0.1;
    float spurOpen = clamp((head - kt) / 0.14, 0.0, 1.0) * open;
    if (spurOpen > 0.001) {
      float side = mod(fk + floor(seedRow), 2.0) < 0.5 ? 1.0 : -1.0;
      float ks1 = kt * 6.0;
      float ki1 = floor(ks1);
      float kz1 = mix(hash21(vec2(ki1, seedRow)), hash21(vec2(ki1 + 1.0, seedRow)), ks1 - ki1) * 2.0 - 1.0;
      float ky = kz1 * 0.21 * jag * smoothstep(0.0, 0.1, kt) * (1.0 - smoothstep(0.84, 1.0, kt));
      float kx = x0 + kt * span;
      vec2 a = vec2(kx * ASPECT, ky);
      float len = (0.48 + 0.3 * hash21(vec2(fk + 13.0, seedRow + 23.0))) * spurOpen;
      vec2 dir = normalize(vec2(0.7 + 0.35 * hash21(vec2(fk + 17.0, seedRow + 29.0)), side * (0.8 + 0.35 * jag)));
      vec2 b = a + dir * len;
      float along = clamp(dot(gp - a, dir) / max(len, 0.01), 0.0, 1.0);
      float sd = segDist(gp, a, b) - 0.044 * spurOpen * (1.0 - 0.72 * along);
      dSpurs = min(dSpurs, sd);
    }
  }
  float dCrack = min(dChasm, dSpurs);

  // Two distinct lifted, jagged rocky lips flanking the split.
  float rSeg = t * 14.0;
  float ri = floor(rSeg);
  float rf = rSeg - ri;
  float rTop = mix(hash21(vec2(ri + 11.0, seedRow + 11.0)), hash21(vec2(ri + 12.0, seedRow + 11.0)), rf);
  float rBot = mix(hash21(vec2(ri + 41.0, seedRow + 13.0)), hash21(vec2(ri + 42.0, seedRow + 13.0)), rf);
  float sideNoise = mix(rBot, rTop, smoothstep(-0.04, 0.04, uv.y - centerY));
  float rimW = p_rim * open * tipTaper * tailTaper * (0.55 + 0.85 * sideNoise);
  float dOuter = min(dChasm - rimW, dSpurs - 0.025 * open);

  // Clean cutoff as the edges settle shut so flat themes and squashed side-views never leave broken hairlines.
  float px = max(PIXEL, 0.7071 * length(fwidth(uv)));
  float show = step(0.05, open) * mix(1.0, step(0.55 * px, halfW + rimW + 0.01), step(0.001, PIXEL));

  float outerFill = fill(dOuter) * show;
  float chasmFill = fill(dCrack) * show;

  // Upward-shining glow inside the chasm: hot c1 core at the deep seam, c0 along inner walls,
  // cooling into a dark crevice when p_glow is low.
  float heat = clamp(p_glow, 0.0, 2.0);
  float depth = clamp(-dCrack / max(halfW, 0.015), 0.0, 1.0);
  vec3 deepDark = mix(c2, INK, 0.68);
  vec3 wallLit = mix(deepDark, c0, clamp(heat * 0.9, 0.0, 1.0));
  vec3 coreLit = mix(c0, c1, clamp(depth * depth * heat * 0.95, 0.0, 1.0));
  vec3 chasmRgb = mix(wallLit, coreLit, smoothstep(0.05, 0.62, depth) * clamp(heat, 0.0, 1.0));

  // Lifted rocky lips: clearly darker fractured earth catching a bright inner rim edge from the glowing chasm.
  float innerLip = 1.0 - smoothstep(0.0, max(rimW * 0.5, 0.01), max(dCrack, 0.0));
  vec3 rockBase = mix(c2, INK, 0.56);
  vec3 rimRgb = mix(rockBase, c0, innerLip * clamp(heat * 0.48, 0.0, 0.7));
  vec3 solidRgb = inked(mix(rimRgb, chasmRgb, chasmFill), dOuter);

  // Soft themes spill glow upward from the open seam, strictly faded to zero before the quad border.
  float edgeFade = 1.0 - smoothstep(0.84, 0.97, max(abs(uv.x), abs(uv.y)));
  float haloA = EDGE * clamp(heat * 0.52, 0.0, 0.92) * open * halo(max(dCrack, 0.0), 0.24) * edgeFade * show;
  float alpha = max(outerFill, haloA);
  vec3 rgb = mix(c0, solidRgb, clamp(outerFill / max(alpha, 0.0001), 0.0, 1.0));
  return vec4(rgb, alpha);
}`,
});
