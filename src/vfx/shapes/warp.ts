// Warps for fx.post: shapes that bend the picture behind the effect instead of drawing over it. A warp defines
// `vec2 warp(vec2 uv)`: how far to look for each pixel, as a share of the screen's height. uv is -1..1 across the
// whole screen; (uv - ANCHOR) * vec2(ASPECT, 1.0) / UNIT gives round coordinates in effect units from the effect.
//
// Only hosts that hand over their picture draw a warp (the Canvas 2D bridge, the OpenGames 2D host, a canvas
// host given `scene`). Everywhere else the layer's `fallback` is drawn, so every use must give one:
//   fx.post(ripple, { anchored: true, dur: 0.4, p: { radius: ramp(0.3, 3), strength: 0.12 }, fallback: 'none' });
// Use 'none' only when other layers already show the moment (a drawn shockwave ring beside this ripple).
// A warp is drawn before every other effect layer: it bends the game, not the effects on top of it.
import { defineShape } from '../core/define.ts';

/** A ring of bent picture, for shockwaves. radius, width and strength are in effect units. */
export const ripple = defineShape({
  name: 'ripple',
  about: 'A ring that bends the picture behind it like a wave of glass. Animate radius outward and alpha down for a shockwave.',
  params: { radius: 1, width: 0.5, strength: 0.12 },
  warp: true,
  glsl: `vec2 warp(vec2 uv) {
  vec2 q = (uv - ANCHOR) * vec2(ASPECT, 1.0) / max(UNIT, 0.00001);
  float r = length(q);
  float x = (r - p_radius) / max(p_width, 0.001);
  float band = max(0.0, 1.0 - x * x);
  // Pushed outward on the leading half of the ring and pulled back on the trailing half: a crest passing through.
  float push = x * band * band * 3.5;
  return q / max(r, 0.0001) * push * p_strength * UNIT * 0.5;
}`,
});

/** Rising heat shimmer over a soft oval. width, height, lift, amount and grain are in effect units. */
export const haze = defineShape({
  name: 'haze',
  about: 'Heat shimmer: the picture wobbles inside a soft oval above the effect. For fire, exhaust, hot ground, mirages.',
  params: { width: 1.2, height: 1.6, lift: 0.8, amount: 0.05, grain: 0.45, rise: 1.4 },
  warp: true,
  glsl: `vec2 warp(vec2 uv) {
  vec2 q = (uv - ANCHOR) * vec2(ASPECT, 1.0) / max(UNIT, 0.00001) - vec2(0.0, p_lift);
  float mask = halo(length(q / vec2(max(p_width, 0.001), max(p_height, 0.001))), 1.0);
  if (mask <= 0.0) return vec2(0.0);
  vec2 at = q / max(p_grain, 0.01) - vec2(0.0, T * p_rise) + PLAY * 37.0;
  vec2 wobble = vec2(vnoise(at), vnoise(at + vec2(19.7, 7.3))) - 0.5;
  // Mostly sideways, as hot air looks; strongest low down, fading as it rises.
  return wobble * vec2(2.0, 0.8) * mask * p_amount * UNIT * 0.5;
}`,
});
