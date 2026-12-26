// Shared shapes: small fragment programs any effect can place, size, colour and animate.
// In GLSL each parameter is read as p_<name>; c0, c1, c2 are the three colours; U is 0..1 layer time,
// T is seconds, SEED is a per-play random number. fill(), stroke(), halo() and inked() apply the theme's edge.
import { defineShape } from '../core/define.ts';

/** A ring. radius and width are fractions of the quad's half-size. */
export const ring = defineShape({
  name: 'ring',
  about: 'A circle line. Animate radius outward and width down for a shockwave.',
  params: { radius: 0.7, width: 0.12, bloom: 1 },
  glsl: `vec4 shape(vec2 uv) {
  float d = abs(length(uv) - p_radius) - p_width * 0.5;
  float a = max(fill(d), EDGE * 0.55 * p_bloom * halo(max(d, 0.0), p_width * 1.5 + 0.02));
  // The ink outline is a fixed share of the quad: on a thin ring it would be all ink, a dark circle. Scaling the
  // distance keeps it to a sliver of the band as the ring thins (a flat theme thins a fading ring).
  float inkD = d * max(1.0, 0.12 / max(p_width, 1e-4));
  return vec4(inked(mix(c0, c1, clamp(d / max(p_width, 0.001) + 0.5, 0.0, 1.0)), inkD), a);
}`,
});

/** A filled disc, hot in the middle. hole cuts the centre out. */
export const disc = defineShape({
  name: 'disc',
  about: 'A filled circle shading from c1 at the centre to c0 at the rim. Use hole for a donut.',
  params: { radius: 0.8, hole: 0, bloom: 1 },
  glsl: `vec4 shape(vec2 uv) {
  float r = length(uv);
  float d = max(r - p_radius, p_hole - r);
  float a = max(fill(d), EDGE * 0.5 * p_bloom * halo(max(d, 0.0), 0.18));
  return vec4(inked(mix(c1, c0, smoothstep(0.0, p_radius, r)), d), a);
}`,
});

/** A starburst of spikes from the centre. */
export const burst = defineShape({
  name: 'burst',
  about: 'Spikes radiating from the centre: impact stars, muzzle flashes, comic pows.',
  params: { radius: 0.9, spikes: 8, sharp: 1.6, inner: 0.25, jitter: 0.5 },
  glsl: `vec4 shape(vec2 uv) {
  float r = length(uv);
  float turn = atan(uv.y, uv.x) / 6.2831853 + SEED;
  float cell = floor(turn * p_spikes);
  float s = abs(fract(turn * p_spikes) - 0.5) * 2.0;
  float len = 1.0 - p_jitter * hash21(vec2(cell, floor(SEED * 91.0)));
  float edge = mix(p_inner, len, pow(1.0 - s, p_sharp)) * p_radius;
  float d = r - edge;
  return vec4(inked(mix(c1, c0, smoothstep(0.0, p_radius * 0.7, r)), d), fill(d));
}`,
});

/** A soft pool of light. */
export const glow = defineShape({
  name: 'glow',
  about: 'A soft round light with no edge. Use behind other layers.',
  params: { radius: 1, power: 2 },
  glsl: `vec4 shape(vec2 uv) {
  float x = clamp(1.0 - length(uv) / p_radius, 0.0, 1.0);
  return vec4(mix(c0, c1, x * x), pow(x, p_power));
}`,
});

/** Whole-screen colour, for flashes and tints. radial keeps the screen centre clear. */
export const screenTint = defineShape({
  name: 'screen-tint',
  about: 'Covers the screen with c0. Use with fx.post for flashes and tints; raise radial for a vignette.',
  params: { radial: 0 },
  glsl: `vec4 shape(vec2 uv) {
  vec2 q = (uv - ANCHOR) * vec2(ASPECT, 1.0);
  return vec4(c0, mix(1.0, smoothstep(0.35, 1.25, length(q)), p_radial));
}`,
});
