// A wobbly, see-through soap or water bubble: clear centre, bright iridescent rim with lower-right
// bounce sheen, and one glossy curved upper-left highlight. Solid mode (p_solid = 1) keeps flat/pixel
// themes crisp with no translucent tint or checkerboard dithering.
import { defineShape } from '../core/define.ts';

export const wobbleBubble = defineShape({
  name: 'wobble-bubble',
  about:
    'A clear wobbling, squashing bubble: c0 bright rim and soap-film tint, c1 glossy highlight and hot crest, ' +
    'c2 iridescent underside reflection and outer edge.',
  params: {
    /** Mean radius of the bubble as a fraction of the quad half-size (leave room for wobble and glow). */
    radius: 0.7,
    /** Rim thickness in uv units. */
    rim: 0.088,
    /** Outline wobble and squash amplitude (0 is a rigid circle, 1.6 a jelly wobble). */
    wobble: 1,
    /** Whole wobble cycles over the layer's duration. */
    freq: 3,
    /** Interior soap-film tint opacity on soft themes (0 is completely clear). */
    tint: 0.34,
    /** 1 draws opaque crisp rim + highlight with clear centre for flat/pixel themes; 0 draws soft see-through film. */
    solid: 0,
    /** Per-play random phase in 0..1. */
    seed: 0.25,
  },
  glsl: `
vec4 bubbleOver(vec4 top, vec4 under) {
  float a = top.a + under.a * (1.0 - top.a);
  vec3 c = (top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / max(a, 1e-4);
  return vec4(c, a);
}
vec4 shape(vec2 uv) {
  const float TURN = 6.2831853;
  float S = clamp(p_solid, 0.0, 1.0);
  float px = max(PIXEL, 0.7071 * length(fwidth(uv)));
  float live = step(max(0.02, 1.2 * px), p_radius);

  // Organic squash-and-stretch plus harmonic outline ripple as the bubble drifts.
  float cycles = max(1.0, floor(p_freq + 0.5));
  float ph = U * TURN * cycles + fract(p_seed) * TURN;
  float sq = 1.0 + clamp(p_wobble, 0.0, 1.8) * 0.12 * sin(ph);
  vec2 q = vec2(uv.x / sq, uv.y * sq);
  float ang = atan(q.y, q.x);
  float rip = clamp(p_wobble, 0.0, 1.8) * (0.052 * cos(2.0 * ang - ph * 1.2) + 0.03 * sin(3.0 * ang + ph * 0.85));
  float R = p_radius * (1.0 + rip);
  float len = length(q);
  float d = len - R;

  vec2 s = q / max(R, 0.05);
  float r2 = min(dot(s, s), 1.0);
  float z = sqrt(1.0 - r2);
  float edge = 1.0 - z;
  float body = fill(d) * live;

  // Iridescent angle factor: upper-left favors primary c0, lower-right reflects deeper secondary c2.
  float irid = 0.5 + 0.5 * sin(ang + 0.85 + 0.35 * cos(ph));

  // 1. Nearly clear soap-film interior (soft themes only; flat/pixel themes stay transparent inside).
  float tintA = (1.0 - S) * body * p_tint * (0.05 + 0.95 * pow(edge, 1.6));
  vec3 tintC = mix(c0, c2, 0.28 + 0.48 * irid);
  vec4 col = vec4(tintC, tintA);

  // 2. Lower-right curved bounce reflection inside the bubble (gives clear 3D glass depth and secondary sheen).
  vec2 bc = rot2(0.76) * (s - vec2(0.36, -0.37));
  float dBounce = (length(bc / vec2(0.35, 0.13)) - 1.0) * 0.1;
  float bounceA = fill(dBounce) * body * mix(0.68, 1.0, S) * step(max(0.02, 2.2 * px), R * 0.2);
  col = bubbleOver(vec4(c2, bounceA), col);

  // 3. Bright bubble rim just inside the outer edge, with iridescent c0/c2 shift and luminous c1 inner crest.
  float rimW = max(p_rim, 1.5 * PIXEL * S);
  float dRim = abs(d + rimW * 0.55) - rimW * 0.55;
  float rimOn = step(mix(0.002, 0.7 * px, S), rimW) * live;
  float rimFill = fill(dRim);
  float rimHalo = (1.0 - S) * EDGE * 0.62 * halo(max(dRim, 0.0), 0.12);
  float rimA = max(rimFill, rimHalo) * rimOn;
  float crest = max(stroke(d + rimW * 0.5, max(rimW * 0.32, 0.7 * PIXEL)), (1.0 - S) * EDGE * 0.65 * halo(abs(d + rimW * 0.5), rimW));
  vec3 rimBase = mix(c0, c2, 0.22 + 0.52 * irid);
  vec3 rimC = mix(rimBase, c1, clamp(crest * mix(0.68, 0.28, S), 0.0, 1.0));
  col = bubbleOver(vec4(rimC, clamp(rimA, 0.0, 1.0)), col);

  // 4. Crisp outer boundary tint in c2 so the bubble keeps a clear edge on light backgrounds too.
  float dOut = d + rimW * 0.18;
  float outW = max(rimW * 0.28, 0.85 * PIXEL * S);
  float outA = stroke(dOut, outW) * mix(0.7, 1.0, S) * rimOn;
  col = bubbleOver(vec4(c2, outA), col);

  // 5. One glossy curved specular highlight in the upper-left quadrant plus a tiny companion dot.
  vec2 hc = rot2(0.76) * (s - vec2(-0.34, 0.35));
  float dSpec = (length(hc / vec2(0.3, 0.135)) - 1.0) * 0.115;
  float dDot = length(s - vec2(-0.06, 0.58)) * R - 0.055 * R;
  float specFill = max(fill(dSpec), fill(dDot));
  float specHalo = (1.0 - S) * EDGE * 0.55 * halo(max(dSpec, 0.0), 0.08);
  float specA = max(specFill, specHalo) * body * mix(0.95, 1.0, S);
  col = bubbleOver(vec4(c1, clamp(specA, 0.0, 1.0)), col);

  float inkD = d * max(1.0, 0.095 / max(rimW, 1e-4));
  return vec4(inked(col.rgb, inkD), col.a * live);
}`,
});
