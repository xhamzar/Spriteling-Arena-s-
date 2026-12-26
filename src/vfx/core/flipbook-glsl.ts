// Part of the marks program, not another program to compile on first use.
export const MAX_SHEET_LIGHTS = 14;
export const SHEET_FS = `
uniform vec4 uSheet[${5 + 2 * MAX_SHEET_LIGHTS}];
uniform sampler2D uSixWay;
#ifdef VOLUME_SHEET
vec4 vSheetU; vec3 vSheetV, vSheetPos, vSheetCenter;
float volumeShadow(vec3 delta);
vec3 foldColor;
float foldAngle, foldSky;
// Limit total in-scatter, not each channel, preserving hue and sky contrast.
vec3 volumeScatter(vec3 scatter, float sky) {
  float peak = max(scatter.r,max(scatter.g,scatter.b));
  return scatter*((.27+.5*sky)*mix(.55,1.,foldAngle)/(1.+1.4*peak));
}
#else
flat in vec4 vSheetU; flat in vec3 vSheetV;
in vec3 vSheetPos;
flat in vec3 vSheetCenter;
#endif
vec4 sheetSample(vec2 uv, float cell) {
  vec2 grid = uSheet[0].xy;
  vec2 tile = vec2(mod(cell, grid.x), floor(cell / grid.x));
  vec2 span = uTexUv.zw / grid;
  vec2 halfTexel = 0.5 / vec2(textureSize(uTex, 0));
  vec2 p = vec2(uv.x * 0.5 + 0.5, 0.5 - uv.y * 0.5);
  return textureLod(uTex, uTexUv.xy + tile * span + clamp(p * span, halfTexel, span - halfTexel), 0.0);
}
// Half-texel clamps are per cell, and the two panels share normalized region coordinates.
vec2 sixUV(vec2 uv, float cell) {
  vec2 grid = uSheet[0].xy;
  vec2 tile = vec2(mod(cell, grid.x), floor(cell / grid.x));
  vec2 span = uTexUv.zw / grid;
  vec2 border = vec2(0.5, 1.0) / vec2(textureSize(uSixWay, 0));
  vec2 p = vec2(uv.x, -uv.y) * 0.5 + 0.5;
  return (uTexUv.xy + tile * span + clamp(p * span, border, span - border)) * vec2(1.0, 0.5);
}
vec4 sheetPixel(vec2 uv, float cursor) {
  float n = abs(uSheet[0].z);
  float cell = clamp(floor(cursor), 0.0, n - 1.0);
  float nextCell = cell + 1.0 < n ? cell + 1.0 : (uSheet[0].z > 0.0 ? 0.0 : cell);
  // Both hosts premultiply on upload. The bake's A is a copy of density: interpolating
  // premultiplied samples weights heat and transmittance by the contributing coverage.
  vec4 t = mix(sheetSample(uv, cell), sheetSample(uv, nextCell), fract(cursor));
  #ifdef VOLUME_SHEET
  float heat = t.g / max(.001,t.a);
  float sky = mix(t.b / max(.001,t.a), foldSky, foldAngle);
  #else
  if (uSheet[0].w < 0.5 || t.a <= 0.0) return t;
  float heat = t.g / t.a;
  float sky = t.b / t.a;
  #endif
  vec3 cool = uSheet[1].rgb;
  vec3 soot = mix(vec3(dot(cool, vec3(0.30, 0.59, 0.11))), cool, 0.40);
  vec3 light = vec3(0.12 + sky * 0.72);
  vec3 scatter = vec3(0.0);
  if (uSheet[0].w > 1.5) {
    vec2 p = sixUV(uv, cell), q = sixUV(uv, nextCell), bottom = vec2(0.0, 0.5);
    vec4 plus = mix(textureLod(uSixWay, p, 0.0), textureLod(uSixWay, q, 0.0), fract(cursor));
    vec4 minus = mix(textureLod(uSixWay, p+bottom, 0.0), textureLod(uSixWay, q+bottom, 0.0), fract(cursor));
    // A low-res voxel can miss the fine turbulent silhouette. Treat it as thin mist.
    vec3 hi = plus.a > 0.0 ? plus.rgb / plus.a : vec3(1.0);
    vec3 lo = minus.a > 0.0 ? minus.rgb / minus.a : vec3(1.0);
    vec3 x = normalize(vSheetU.xyz), y = normalize(vSheetV);
    vec3 z = normalize(cross(x, y)) * vSheetU.w;
    for (int i = 5; i < 5 + 2 * int(uSheet[1].w); i += 2) {
      vec4 lamp = uSheet[i];
      if (lamp.w <= 0.0) break;
      vec3 delta = lamp.xyz - vSheetPos;
      float falloff = max(0.0, 1.0 - length(delta) / lamp.w);
      vec3 dir = lamp.xyz - vSheetCenter;
      vec3 d = vec3(dot(dir, x), dot(dir, y), dot(dir, z));
      float norm = dot(d, d);
      float response = norm > 1e-12 ? dot(d*d / norm, mix(lo, hi, step(vec3(0.0), d))) : (hi.z + lo.z) * 0.5;
      vec4 power = uSheet[i+1];
      #ifdef VOLUME_SHEET
      response = mix(response, .85, foldAngle)*volumeShadow(delta);
      #endif
      scatter += power.rgb * power.w * falloff * falloff * response;
    }
    #ifdef VOLUME_SHEET
    scatter = volumeScatter(scatter, sky);
    #endif
    light += scatter;
  } else {
    // Radial lobe on a camera-facing puff. Position and reach are in the same host space,
    // even when the particle is rotated, lying on a floor or drawn by a perspective camera.
    vec3 radial = vSheetPos - vSheetCenter;
    for (int i = 5; i < 5 + 2 * int(uSheet[1].w); i += 2) {
      vec4 lamp = uSheet[i];
      if (lamp.w <= 0.0) break;
      vec3 delta = lamp.xyz - vSheetPos;
      float falloff = max(0.0, 1.0 - length(delta) / lamp.w);
      vec3 toLamp = lamp.xyz - vSheetCenter;
      float facing = dot(radial, toLamp) / max(1e-12, length(radial) * length(toLamp));
      vec4 power = uSheet[i+1];
      #ifdef VOLUME_SHEET
      scatter += power.rgb * power.w * falloff * falloff * (0.65 + 0.55 * facing) * volumeShadow(delta);
      #else
      light += power.rgb * power.w * falloff * falloff * (0.65 + 0.55 * facing) * (0.45 + sky);
      #endif
    }
    #ifdef VOLUME_SHEET
    light += volumeScatter(scatter, sky);
    #endif
  }
  vec3 flame = mix(uSheet[2].rgb, uSheet[3].rgb, smoothstep(0.38, 0.76, heat));
  flame = mix(flame, uSheet[4].rgb, smoothstep(0.73, 1.0, heat));
  vec3 matter = mix(soot * light, flame * (0.83 + sky * 0.32), smoothstep(0.23, 0.55, heat));
  // Self-emission survives. Hot gas still scatters some of the coloured incident light.
  if (uSheet[0].w > 1.5) matter += scatter * 0.20 * smoothstep(0.23, 0.55, heat);
  #ifdef VOLUME_SHEET
  foldColor = matter;
  #endif
  return vec4(matter * t.a, t.a);
}`;
