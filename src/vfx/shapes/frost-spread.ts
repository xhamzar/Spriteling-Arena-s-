// Branching frost creeping across a floor: a pale frosted sheen (mode 0) and crackling dendritic ice veins (mode 1).
import { defineShape } from '../core/define.ts';

export const frostWeb = defineShape({
  name: 'frost-web',
  about:
    'Dendritic window-frost creeping outward over a floor (c0 frost body, c1 bright ice veins and tips, c2 deep ' +
    'crystal interior). Set mode 0 for the pale sheen behind the lines and mode 1 for the branching ice veins. ' +
    'Animate spread 0..1 to creep outward, then melt 0..1 to melt back from the edges inward.',
  params: {
    /** 0 draws the pale frost sheen filling in behind the veins; 1 draws the crackling branching ice veins. */
    mode: 0,
    /** How far the frost has crept outward, 0..1. */
    spread: 1,
    /** How far the frost has melted back from the edges inward, 0..1. */
    melt: 0,
    /** Number of main radial frost veins around the circle; rounded to an integer. */
    branches: 8,
    /** Density of the fern-like side twigs sprouting off each main vein. */
    twigs: 1,
    /** Strength of the pale sheen (mode 0) or line thickness scale (mode 1). */
    weight: 1,
    /** Per-play angle offset in turns, 0..1. */
    phase: 0,
    /** 1 for flat/stepped themes with no translucent paint; 0 for soft glowing frost. */
    solid: 0,
    /** Bright crackling highlight at the advancing frost tips while spreading, 0..1. */
    crackle: 0,
  },
  glsl: `
vec4 shape(vec2 uv) {
  const float TURN = 6.2831853;
  float S = clamp(p_solid, 0.0, 1.0);
  float r = length(uv);
  float px = max(PIXEL, 0.7071 * length(fwidth(uv)));

  float sSeed = fract(PLAY * 13.71 + p_phase * 7.13);
  vec2 nOff = vec2(sSeed * 19.3, fract(sSeed * 5.7) * 23.1);
  float nCoarse = vnoise(uv * 3.6 + nOff);
  float nFine = vnoise(uv * 9.5 + nOff * 1.4);

  // Polar sectors for N main radial frost stems (integer count guarantees a seamless wrap at -pi/+pi).
  float N = max(3.0, floor(p_branches + 0.5));
  float ang = atan(uv.y, uv.x);
  float secF = (ang / TURN + 0.5 + p_phase) * N;
  float sec = mod(floor(secF), N);
  float secRand = hash21(vec2(sec * 2.31 + 0.7, sSeed * 11.3));
  float uAng = (fract(secF) - 0.5) * (TURN / N);
  float xPerp = r * uAng;

  // Gentle organic crystalline zig-zag along each main stem using Cartesian noise (no polar seam).
  float kink = (vnoise(uv * 7.2 + nOff + 3.1) - 0.5) * 0.065 * smoothstep(0.05, 0.35, r);
  float stemX = xPerp + kink;
  float dMain = abs(stemX);

  // Organic jagged frost perimeter: main stems jut far ahead as sharp crystalline spears, with deeper notches between.
  float tipLead = 0.14 * (1.0 - smoothstep(0.0, 0.16, dMain));
  float maxR = 0.62 + 0.11 * secRand + 0.11 * nCoarse + tipLead;

  // Creep outward over spread (0..1), then melt back from the edges inward over melt (0..1).
  float growR = p_spread * maxR;
  float meltWobble = 0.16 * (nCoarse - 0.5) * p_melt * (1.0 - p_melt);
  float liveR = max(0.0, growR * (1.0 - p_melt) + meltWobble) * step(p_melt, 0.995);

  if (p_mode < 0.5) {
    // ---- Mode 0: pale frost sheen filling in behind the advancing veins, melting from edges inward.
    // Lags behind the leading crystalline vein tips so the jagged branching tips poke out past the sheen.
    float lag = mix(mix(0.15, 0.19, S), 0.08, p_melt);
    // Flat ice gets wider and picks up more light as the sheen grows stronger.
    float polish = clamp((p_weight - 0.2) / 1.6, 0.0, 1.0);
    lag = lag * mix(1.0, mix(1.58, 0.42, polish), S);
    float sheenR = max(0.0, liveR - lag * smoothstep(0.0, 0.32, liveR));
    if (sheenR <= max(0.012, 0.7 * px)) return vec4(0.0);
    float dSheen = r - sheenR;
    float cov = fillw(dSheen, 0.5);
    float edgeGlow = (1.0 - S) * EDGE * 0.42 * halo(max(dSheen, 0.0), 0.085);

    // Pale frosted crystalline surface: deeper c2 centre, pale icy c0/c1 sheen and frost grain.
    float rim = smoothstep(-0.22, 0.0, dSheen);
    float grain = 0.55 * nFine + 0.45 * vnoise(uv * 18.0 - nOff);
    vec3 col = mix(c2, c0, clamp(0.4 + 0.38 * grain + 0.32 * rim, 0.0, 1.0));
    col = mix(col, c1, clamp(0.18 * grain + 0.42 * rim * rim + 0.28 * polish * S, 0.0, 1.0));

    float softA = clamp((0.18 + 0.22 * rim + 0.14 * grain) * p_weight, 0.0, 0.76);
    float a = mix(max(cov * softA, edgeGlow * min(1.0, p_weight)), cov, S);
    return vec4(inked(col, dSheen), clamp(a, 0.0, 1.0));
  }

  // ---- Mode 1: crackling branching frost veins (main stems + 50-degree window-frost side twigs + fine needles).
  if (liveR <= max(0.012, 0.7 * px)) return vec4(0.0);

  // Taper veins smoothly as they approach the advancing/receding front.
  float inFront = smoothstep(liveR + 0.015, liveR - 0.035, r);
  float tipTaper = clamp(0.38 + 0.62 * smoothstep(liveR, max(0.0, liveR - 0.26), r), 0.0, 1.0);
  float flatBoost = 1.0 + 0.65 * S;

  // Main stem thickness: thicker near origin, sharp needle near tip; bolder in flat themes so veins read over the sheen.
  float mainW = max(0.015 * p_weight * flatBoost * (1.15 - 0.42 * r) * tipTaper, mix(0.003, 0.75 * px, S));
  float mainLine = stroke(dMain, mainW);
  float mainHalo = (1.0 - S) * EDGE * 0.75 * halo(max(dMain - mainW * 0.5, 0.0), mainW * 3.4);

  // V-shaped fern/window-frost side twigs angling outward off both sides of every main stem.
  float twigFreq = 6.2 + 7.2 * p_twigs;
  float sTwig = r * 0.84 - abs(stemX) * 0.92;
  float twigIdx = floor(sTwig * twigFreq);
  float twigFrac = fract(sTwig * twigFreq) - 0.5;
  float dTwig = abs(twigFrac) / (twigFreq * 1.24);
  float twigSeed = hash21(vec2(mod(twigIdx, 31.0) + sec * 3.7, sSeed * 13.1));
  float sectorHalf = r * (TURN / (N * 2.0));
  float twigReach = min(sectorHalf * 0.96, (0.16 + 0.2 * twigSeed) * (0.45 + 0.75 * r));
  float onTwig = smoothstep(twigReach + 0.01, twigReach - 0.045, abs(stemX)) * smoothstep(0.06, 0.14, r) * step(0.12, p_twigs);
  float twigTaper = 1.0 - 0.5 * clamp(abs(stemX) / max(twigReach, 0.02), 0.0, 1.0);
  float twigW = max(0.011 * p_weight * flatBoost * twigTaper * tipTaper, mix(0.0025, 0.68 * px, S));
  float twigLine = stroke(dTwig, twigW) * onTwig;
  float twigHalo = (1.0 - S) * EDGE * 0.55 * halo(max(dTwig - twigW * 0.5, 0.0), twigW * 2.8) * onTwig;

  // Delicate secondary crystal cross-needles inside the frozen patch for authentic window-frost texture.
  float subFreq = twigFreq * 1.65;
  float sSub = r * 1.05 + abs(stemX) * 0.85;
  float dSub = abs(fract(sSub * subFreq) - 0.5) / (subFreq * 1.35);
  float subMask = smoothstep(liveR - 0.06, liveR - 0.24, r) * smoothstep(0.18, 0.34, r) * step(0.55, p_twigs) * (1.0 - S * 0.65);
  float subW = max(0.0055 * p_weight, 0.55 * PIXEL);
  float subLine = stroke(dSub, subW) * subMask * 0.65;

  // Small central crystalline hub that vanishes cleanly as liveR melts to zero.
  float hubR = 0.065 * smoothstep(0.04, 0.22, liveR);
  float hubCov = max(fillw(r - hubR, 0.35), (1.0 - S) * EDGE * 0.55 * halo(max(r - hubR, 0.0), 0.08)) * step(0.004, hubR);

  // Crackling bright rim spark right along the advancing tip while spreading.
  float frontBand = (1.0 - smoothstep(0.0, 0.09, abs(r - liveR + 0.02))) * p_crackle;
  float lineSolid = max(max(mainLine, twigLine), max(subLine, hubCov));
  float lineGlow = max(mainHalo, twigHalo);
  float cov = clamp(max(lineSolid, lineGlow) * inFront, 0.0, 1.0);
  if (S > 0.5) cov = step(0.32, lineSolid * inFront);

  // Colour: c0 icy veins lighting up to blazing c1 core along main stems, hub and advancing crackle tips.
  float hot = clamp(0.4 * mainLine + 0.35 * twigLine + 0.35 * hubCov + 0.65 * frontBand * lineSolid + 0.2 * nFine, 0.0, 1.0);
  // Cool branch shadows separate the fine needles from the bright radial stems.
  vec3 branch = mix(c0, c2, max(subLine, twigLine) * (0.84 - 0.49 * mainLine));
  vec3 col = mix(branch, c1, clamp(0.15 + 0.85 * hot, 0.0, 1.0));
  return vec4(col, cov);
}`,
});
