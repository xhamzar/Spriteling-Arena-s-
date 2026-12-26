// Local coordinates are -1..1, +y up. Use a solid blend for smoke and char; adding light washes out the shadows.
// Colours run from highlight (c0) through body (c1) to the coolest or most shaded material (c2).
import { defineShape } from '../core/define.ts';

/** age 0..1 drives both expansion and cooling. turbulence 0..1 sets the depth of the folds. */
export const fireball = defineShape({
  name: 'fireball',
  about: 'An expanding detonation. Ramp age from 0 to 1; give c2 a smoke colour and c0 the hottest light.',
  params: { age: 0.25, turbulence: 0.85 },
  glsl: `vec4 shape(vec2 uv) {
  float a = clamp(p_age, 0.0, 1.0);
  float scale = 0.22 + 0.56 * (1.0 - pow(1.0 - a, 4.0));
  vec2 q = uv / scale;
  float r = length(q);
  vec2 flow = q * (2.7 - a) + vec2(SEED * 38.0, -a * 1.4);
  vec2 warp = vec2(fbm(flow), fbm(flow + 8.7)) - 0.47;
  vec2 cloud = flow + warp * p_turbulence * 2.1;
  float n = fbm(cloud * 1.65 + a);
  float folds = abs(n - 0.51) * 2.0;
  float rough = (warp.x + warp.y + 0.65 * (n - 0.47)) * p_turbulence;
  float coal = fbm(2.1 * cloud + warp + 5.4);
  float d = r - 0.9 - 0.58 * rough - 0.15 * (coal - 0.47);
  float holes = smoothstep(0.42, 1.0, a) - n - 0.31 + 0.24 * r;
  d = max(d, holes);
  float heat = 1.59 - 1.36 * a - r * 0.92 + rough * 0.37 - folds * 0.89 + (coal - 0.47) * 1.18;
  float s = 0.035 + EDGE * 0.19;
  vec3 rgb = mix(c2 * (0.55 + n), c1, smoothstep(0.27 - s, 0.27 + s, heat));
  rgb = mix(rgb, c0 * 1.26 + c1 * 0.18, smoothstep(0.8 - s, 0.8 + s, heat));
  return vec4(inked(rgb, d), fillw(d, 0.55));
}`,
});

/** One cycle per second at speed 1. Two noise fields hand off as they travel up the plume. */
export const flame = defineShape({
  name: 'matter-flame',
  about: 'A looping upright flame with a hot foot. Animate sway for gusts and width as the fuel dies down.',
  params: { width: 0.48, sway: 1, speed: 1 },
  glsl: `vec4 shape(vec2 uv) {
  float h = (uv.y + 0.88) * 0.55;
  float cycle = T * p_speed + SEED;
  float t = fract(cycle);
  float b = fract(cycle + 0.5);
  float phase = cycle * 6.2831853;
  float x = uv.x - p_sway * h * (0.21 * sin(phase - 7.0 * h) + 0.09 * sin(2.0 * phase - 11.0 * h));
  vec2 q = vec2(x * 5.3 + 24.0 * SEED, h * 3.0);
  float n = mix(fbm(q - vec2(0.0, 3.3 * t)), fbm(q + vec2(9.1, -3.3 * b)), abs(2.0 * t - 1.0));
  float body = p_width * sqrt(max(0.0, 1.0 - h)) * smoothstep(-0.06, 0.19, h);
  float d = abs(x) - body * (1.04 - 0.74 * h) + (n - 0.47) * (0.4 + h);
  d = max(d, max(-h + 0.49 * x * x, h - 0.86 + (n - 0.47) * 0.53 + 0.52 * abs(x)));
  float heat = -d + 0.2 - h * 0.54 + (0.47 - n) * 0.22;
  float s = 0.03 + 0.16 * EDGE;
  vec3 rgb = mix(c2, c1, smoothstep(-s, s, heat));
  rgb = mix(rgb, c0 * 1.3 + c1 * 0.24, smoothstep(0.29 - s, 0.29 + s, heat));
  return vec4(inked(rgb, d), max(fillw(d, 0.46), EDGE * 0.4 * halo(d, 0.12)));
}`,
});

/** light is an angle in radians, zero at +x. Sample the same surface up-light twice for local and cast shadow. */
export const billow = defineShape({
  name: 'billow',
  about: 'A rolling smoke bank. Sweep light toward the flash, then raise age from 0 to 1 to tear the cloud apart.',
  params: { age: 0.18, light: 2.3, relief: 1 },
  glsl: `float bank(vec2 q) {
  vec2 p = q * 2.6 + vec2(23.0 * SEED, -p_age * 1.1);
  return 0.62 * fbm(p) + 0.38 * vnoise(rot2(0.8) * p + 7.1);
}
vec4 shape(vec2 uv) {
  float a = clamp(p_age, 0.0, 1.0);
  vec2 q = uv * (1.22 - 0.22 * a);
  vec2 l = vec2(cos(p_light), sin(p_light));
  float n = bank(q);
  float h = 0.52 - dot(q, q) + (n - 0.47) * 1.25;
  float d = max(-h, smoothstep(0.34, 1.0, a) * 0.86 - n - h * 0.24);
  float slope = (n - bank(q + l * 0.065)) * 3.7;
  float shade = max(0.0, bank(q + l * 0.21) - n - dot(q, l) * 0.12) * 1.6;
  float light = clamp(0.53 + dot(q, l) * 0.54 + (slope - shade) * p_relief * 0.68, 0.0, 1.0);
  float s = 0.055 + EDGE * 0.29;
  vec3 rgb = mix(c2, mix(c1, c0, 0.22), smoothstep(0.29 - s, 0.29 + s, light));
  rgb = mix(rgb, c0, smoothstep(0.77 - s, 0.77 + s, light));
  return vec4(inked(rgb, d), fillw(d, 0.95));
}`,
});

/** width is the half-width of the crest. The dark trough and its reflected line suggest a lens, not a scene warp. */
export const shockfront = defineShape({
  name: 'shockfront',
  about: 'A pressure wave with a split inner reflection. Grow radius from 0.1 to 0.9 while raising breakup to 1.',
  params: { radius: 0.65, width: 0.035, breakup: 0.24 },
  glsl: `vec4 shape(vec2 uv) {
  float r = length(uv);
  vec2 ray = uv / max(0.001, r);
  float n = fbm(ray * 4.5 + vec2(SEED * 17.0, -p_radius));
  float w = max(p_width, 0.55 * PIXEL);
  float d = r - p_radius + (n - 0.47) * (0.025 + 0.13 * p_breakup);
  float crest = stroke(d, w);
  float trough = stroke(d + w * 1.8, 1.55 * w);
  float echo = stroke(d + w * (2.9 + n * 1.7), 0.79 * w) * smoothstep(0.18, 0.45, n) * smoothstep(3.0 * w, 9.0 * w, p_radius);
  float keep = smoothstep(-0.12, 0.09, n - 0.64 * p_breakup);
  vec3 rgb = mix(c2, c1, max(crest, echo));
  rgb = mix(rgb, c0, stroke(d - 0.24 * w, w * 0.56));
  float alpha = max(max(crest, 0.65 * trough), max(echo, EDGE * 0.42 * halo(abs(d), w * 4.2)));
  return vec4(inked(rgb, (d - w) * 3.0), keep * alpha);
}`,
});

/** radius is the emitting surface, corona 0..1 the reach of the plasma above it. */
export const core = defineShape({
  name: 'core',
  about: 'A charged nucleus with twisting filaments. Pulse radius and flare corona on release.',
  params: { radius: 0.48, corona: 0.8, speed: 1 },
  glsl: `vec4 shape(vec2 uv) {
  float t = T * p_speed;
  vec2 q = uv / max(0.01, p_radius);
  float r = length(q);
  vec2 spin = rot2(t + 0.9 * r) * q;
  float gas = fbm(spin * 2.4 + vec2(SEED * 35.0, t));
  float vein = fbm(spin * 3.0 - vec2(t, gas * 2.4));
  float wire = stroke(vein - 0.47, max(0.067, fwidth(vein) * 0.83));
  float d = r - 0.94 - (gas - 0.47) * 0.31;
  float reach = max(0.01, p_corona * (0.12 + gas * 1.07));
  float shell = fillw(d - reach, 0.65);
  float hot = max(wire, 1.0 - smoothstep(0.26, 0.84, r + gas * 0.17));
  vec3 rgb = mix(c2, c1, max(fill(d) * (0.3 + 0.7 * vein), halo(abs(d), reach)));
  rgb = mix(rgb, c0 * 1.48 + c1 * 0.33, max(stroke(d, 0.069), hot * fillw(d, 0.5)));
  float alpha = max(fillw(d, 0.33), mix(shell, halo(d, reach), EDGE));
  return vec4(inked(rgb, d - reach), alpha);
}`,
});

/** Stretches along +x; negative speed reverses travel. erosion 0..1 cuts away the slower outskirts first. */
export const flow = defineShape({
  name: 'flow',
  about: 'Streaming bands for beams or auras. Stretch along x and raise erosion from 0 to 1 to dissolve the current.',
  params: { width: 0.58, speed: 1, erosion: 0.18 },
  glsl: `vec4 shape(vec2 uv) {
  float t = T * p_speed;
  vec2 q = vec2(uv.x - t * 1.8, uv.y / max(0.01, p_width));
  float bend = fbm(q * vec2(1.5, 1.2) + SEED * 53.0) - 0.47;
  float y = q.y + bend * 0.64;
  float n = fbm(vec2(q.x * 2.4 - t, y * 7.0 + SEED * 31.0));
  float band = abs(sin(y * 10.0 + n * 3.6));
  float power = 0.85 - 0.55 * abs(y) - band * 0.26 + (n - 0.47) * 0.86;
  float taper = smoothstep(0.5 + 0.21 * n, 1.0, abs(uv.x)) * (1.08 + 0.25 * abs(y));
  float d = max(abs(uv.x) - 0.99, max(abs(y) - 1.05, p_erosion + taper - power));
  float s = 0.03 + EDGE * 0.16;
  vec3 rgb = mix(c2, c1, smoothstep(0.4 - s, 0.4 + s, power));
  rgb = mix(rgb, c0, smoothstep(0.66 - s, 0.66 + s, power));
  return vec4(inked(rgb, d * 1.7), fillw(d, 0.48));
}`,
});

/** The sheet spreads from the bottom. lift and spread are multipliers on the crown's height and radius. */
export const splash = defineShape({
  name: 'splash',
  about: 'An upright splash crown. Ramp age from 0 to 1 for the rise, separation into beads and fall.',
  params: { age: 0.34, lift: 1, spread: 1 },
  glsl: `vec4 shape(vec2 uv) {
  float a = clamp(p_age, 0.0, 1.0);
  float y = uv.y + 0.72;
  float fan = max(0.02, p_spread * (0.24 + a * 0.55));
  float x = uv.x / (fan + 0.18 * max(y, 0.0));
  float cell = x * 3.25 + 0.5 + 0.29 * sin(x * 5.1 + y * 2.4 + SEED * 7.0);
  float id = floor(cell);
  float n = hash21(vec2(id, SEED));
  float u = fract(cell) - 0.38 - 0.24 * n;
  float arc = 4.0 * a * (1.0 - a) * p_lift;
  float tip = (0.58 + n * 0.64 + abs(id) * 0.09) * arc;
  float drop = smoothstep(0.26, 0.82, a);
  float crest = tip * (1.0 - drop) * (1.0 - smoothstep(0.0, 0.37, abs(u)));
  float basin = (0.41 + 0.46 * x * x) * arc * (1.0 - drop);
  float top = basin + 0.39 * crest;
  float d = max(max(abs(x) - 1.0, y - top), -y - 0.07 + 0.11 * x * x) + 0.11 * drop;
  float bead = length(vec2(u * 0.23, y - tip)) - (0.032 + n * 0.042);
  bead = max(bead, abs(id) - 3.1);
  float shine = max(stroke(y - top + 0.08, 0.09), halo(length(vec2(u * 0.23 + 0.015, y - tip - 0.02)), 0.055));
  vec3 rgb = mix(c2, c1, clamp(0.32 + y * 0.55 + 0.26 * cos(cell * 6.2831853), 0.0, 1.0));
  d = min(d, bead);
  return vec4(inked(mix(rgb, c0, shine), d * 1.9), fillw(d, 0.23));
}`,
});

/** Use on the ground. The fracture network stays put while the incandescent seams go cold. */
export const scorch = defineShape({
  name: 'scorch',
  about: 'A charred impact scar with glowing fissures. Lower heat from 1 to 0 and fade the layer later.',
  params: { radius: 0.86, heat: 0.7, cracks: 13 },
  glsl: `vec4 shape(vec2 uv) {
  vec2 q = uv / max(0.01, p_radius);
  float r = length(q);
  float n = fbm(q * 7.0 + SEED * 24.0);
  float grain = vnoise(q * 47.0 + SEED);
  float count = max(1.0, floor(p_cracks + 0.5));
  float turn = atan(q.y, q.x + 0.00001) / 6.2831853 + SEED;
  float cell = turn * count + (n - 0.47) * 0.62;
  float h = hash21(vec2(mod(floor(cell), count), SEED));
  float dist = (fract(cell) - 0.28 - h * 0.44) * r * 6.2831853 / count;
  float line = abs(dist) - max(0.63 * PIXEL, 0.044 - r * 0.023);
  float crack = max(line, r - 0.58 - h * 0.45);
  float pit = r - 0.58 + (n - 0.47) * 0.63 + (grain - 0.5) * 0.12;
  float d = min(pit, crack);
  float fire = p_heat * max(halo(abs(dist), 0.075), halo(abs(pit + 0.08), 0.17)) * (0.46 + grain) * smoothstep(0.1, 0.44, r);
  vec3 rgb = mix(c2 * (0.37 + n + 0.28 * grain), c1, smoothstep(0.04, 0.58, fire));
  rgb = mix(rgb, c0, smoothstep(0.64, 1.25, fire));
  return vec4(inked(rgb, 3.0 * d), max(fillw(d, 0.19), EDGE * 0.48 * halo(pit, 0.25)));
}`,
});
