// Shapes for themes with no see-through paint (fx.look.solid > 0), where a layer should leave by thinning or
// shrinking instead of fading.
import { defineShape } from '../core/define.ts';

/**
 * A solid circle line, to thin away instead of fading. Unlike a ring drawn with fill(), it never breaks into dots in
 * pixel themes or turns into a faint hairline elsewhere: it is drawn at least one and a half pixels wide, and once it
 * is asked to be thinner than that it is gone.
 */
export const solidRing = defineShape({
  name: 'solid-ring',
  about: 'A solid circle line: c0 outer half, c1 inner half. radius and width are fractions of the quad half-size; under about 1.5 pixels wide it is gone.',
  params: { radius: 0.8, width: 0.1 },
  glsl: `vec4 shape(vec2 uv) {
  float px = max(PIXEL, 0.7071 * length(fwidth(uv)));
  float r = length(uv) - p_radius;
  float w = p_width * 0.5;
  float d = abs(r) - w;
  // The ink outline is a fixed share of the quad: on a thin band it would be all ink, a dark hairline. Scaling the
  // distance keeps the ink to a sliver of the band as it thins.
  float inkD = d * max(1.0, 0.12 / max(w, 1e-4));
  return vec4(inked(mix(c1, c0, step(0.0, r)), inkD), stroke(r, max(w, 0.75 * PIXEL)) * step(0.75 * px, w));
}`,
});
