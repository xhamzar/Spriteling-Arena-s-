// Replaces only the five mark attributes. Projection, pixel snapping, depth, shading and light stay marks'.
import { FIELD_FLOATS } from './field.ts';
import { FLIGHT, PATH_INPUT, PATH_MOTION, PROJECT_AXIS } from './glsl-flight.ts';

import { CONTACT, CONTACT_INPUT } from './glsl-contact.ts';

function fieldInput(spatial: boolean, contact = false): string {
  return `
uniform highp vec4 uField[${FIELD_FLOATS / 4}];${spatial ? PATH_INPUT : ''}${contact ? CONTACT_INPUT : ''}
float fieldRand(uint seed, uint lane) {
  highp uint h = seed + lane * 2654435761u;
  h = (h ^ (h >> 16u)) * 2246822507u;
  h = (h ^ (h >> 13u)) * 3266489909u;
  highp float r = float((h ^ (h >> 16u)) >> 8u);
  highp float inv = 16777216.0;
  return r / inv;
}
// Curl of a travelling sum of three oblique sine potentials. Each velocity is perpendicular
// to its wave vector, so the field stirs without piling particles up at stationary sinks.
vec2 fieldCurl(vec2 p, float t) {
  vec3 waves = cos(vec3(p.x + 0.7*p.y + t, 1.6*p.y - 0.4*p.x - 1.3*t, 2.3*p.x - 1.8*p.y + 0.6*t));
  return vec2(0.7,-1.0)*waves.x*0.52 + vec2(1.6,0.4)*waves.y*0.33 + vec2(-1.8,-2.3)*waves.z*0.12;
}
vec2 fieldDir(float a) { return vec2(cos(a), sin(a)); }
void fieldMark(int id, out vec4 a0, out vec4 a1, out vec4 a2, out vec4 a3, out vec4 a4) {
  a0 = vec4(0.0); a1 = a0; a2 = a0; a3 = a0; a4 = a0;
  highp vec4 clockF = uField[0], keyF = uField[1];
  highp uint kx = uint(keyF.x), ky = uint(keyF.y), uid = uint(id);
  highp uint seed = (kx | (ky << 16u)) ^ (uid * 747796405u);
  // Hash the birth phase so any prefix (adaptive budget or Canvas) covers the whole window.
  float birth = clockF.w * fieldRand(seed, 0u);
  float phaseBirth = birth;
  float cycleF = 0.0;
  if (clockF.z > 0.0) {
    cycleF = floor((clockF.y - birth) / clockF.z);
    if (cycleF < 0.0 && (keyF.z == 0.0 || uField[20].y > 0.0)) return;
    birth += cycleF * clockF.z;
    if (keyF.z > 0.0) cycleF = mod(cycleF, keyF.z);
  } else if (birth > clockF.y) return;
  highp uint cyc = uint(cycleF);
  seed ^= cyc * 2891336453u;
  vec4 launch = uField[4], cone = uField[5], forceF = uField[6], flow = uField[7];
  float life = mix(launch.x, launch.y, fieldRand(seed, 1u));
  if (clockF.z > 0.0) life = min(life, clockF.z);
  float age = clockF.x - birth;
  if (age < 0.0 || age >= life) return;
  float u = age / life;
  float phase = u * 16.0;
  int cell = min(15, int(phase));
  int ix = 23 + cell * 2;
  vec4 paintF = mix(uField[ix], uField[ix+2], phase - float(cell));
  vec2 curves = mix(uField[ix+1].xy, uField[ix+3].xy, phase - float(cell));
  vec4 originF = uField[2], shapeF = uField[3];
  vec2 ab = vec2(fieldRand(seed,2u), fieldRand(seed,3u));
  vec2 startF = originF.xy;
  float bearing = fieldRand(seed,4u) * 6.28318530718;
  if (shapeF.x >= 1.0 && shapeF.x <= 3.0) {
    bearing = mix(shapeF.y,shapeF.z,ab.x);
    startF += fieldDir(bearing) * originF.z * (shapeF.x == 1.0 ? sqrt(ab.y) : 1.0);
  } else if (shapeF.x == 4.0) startF += (ab - 0.5) * originF.zw;
  else if (shapeF.x == 5.0) startF += ab.x * originF.zw;
  float theta = cone.x + bearing * cone.z + (fieldRand(seed,5u) - 0.5) * cone.y;
  vec2 vel = fieldDir(theta) * mix(launch.z, launch.w, fieldRand(seed,6u));${spatial ? FLIGHT : ''}
  vec2 acc = forceF.xy + shapeF.w * fieldDir(cone.z > 0.0 ? bearing : theta);
  float d = age, g = 0.5 * age * age, decay = 1.0;
  if (cone.w * age > 0.001) {
    decay = exp(-cone.w * age); d = (1.0 - decay) / cone.w; g = (age - d) / cone.w;
  }
  vec2 travel = vel*d + acc*g;
  vec2 drift = vec2(0.0);
  vec2 speedF = vel*decay + acc*d;
  if (flow.x != 0.0) {
    float t0 = phaseBirth + cycleF * clockF.z;
    for (int j = 0; j < 3; ++j) {
      float q = (float(j)+0.5)/3.0;
      vec2 forceV = flow.x * fieldCurl((startF + travel*q + drift)*flow.y, (t0 + q*age)*flow.z);
      drift += forceV * (age/3.0);
      if (j == 2) speedF += forceV;
    }
  }
  vec2 posF = startF + travel + drift;${spatial ? PATH_MOTION : ''}
  vec4 orbitF = uField[8];
  float orbit = mix(orbitF.x,orbitF.y,fieldRand(seed,7u));
  if (orbit != 0.0) {
    vec2 cs = fieldDir(orbit * age);
    mat2 turn = mat2(cs, vec2(-cs.y,cs.x));
    posF = turn * posF;
    speedF = turn * speedF + orbit * vec2(-posF.y,posF.x);
  }
  posF = mix(posF, orbitF.zw, curves.y);
  if (flow.w > 0.0 && startF.y >= forceF.w && posF.y < forceF.w) { posF.y = forceF.w; speedF.y = 0.0; }
  vec4 sizes = uField[9], spinF = uField[10], artF = uField[11], styleF = uField[12], endF = uField[13];
  float radius = mix(sizes.x,sizes.y,fieldRand(seed,8u));
  radius *= curves.x * endF.y * (1.0 + (styleF.w - 1.0)*clamp((0.8-radius)*2.0,0.0,1.0));
  float fade = paintF.w * endF.x;
  float alphaF = fade * styleF.x;
  if (styleF.z > 0.0 && fade > 0.003 && fade < 1.0) {
    float weight = pow(fade,styleF.z); radius *= sqrt(weight); alphaF /= weight;
  }
  if (alphaF <= 0.003 || radius <= 0.0) return;
  float aspectF = mix(sizes.z,sizes.w,fieldRand(seed,9u));${contact ? CONTACT : ''}
  vec2 axis = endF.z == 1.0 ? speedF : posF;${spatial ? PROJECT_AXIS : ''}
  float rot = mix(spinF.x,spinF.y,fieldRand(seed,10u)) + age*mix(spinF.z,spinF.w,fieldRand(seed,11u));
  vec2 facing = keyF.w > 0.0 ? fieldDir(endF.w) : endF.z == 0.0 ? fieldDir(rot) : dot(axis,axis) > 0.0 ? normalize(axis) : vec2(1.0,0.0);
  vec4 baseF = uField[14];
  vec3 fx = uField[18].xyz, fy = uField[19].xyz;
  ${spatial ? '' : 'float z = forceF.z * (fieldRand(seed,12u) - 0.5);'}
  a0 = vec4(baseF.xyz + baseF.w * (uField[15].xyz*posF.x + uField[16].xyz*posF.y + uField[17].xyz*z), artF.x);
  a1 = vec4((fx*facing.x + fy*facing.y)*radius*baseF.w*aspectF,artF.y);
  a2 = vec4((fy*facing.x - fx*facing.y)*radius*baseF.w,artF.z);
  a3 = vec4(paintF.rgb,alphaF);
  a4 = vec4(styleF.y,artF.w,fieldRand(seed,13u),u);
}`;
}

export const FIELD_INPUT = fieldInput(false);
export const SPATIAL_INPUT = fieldInput(true);
export const CONTACT_FIELD = fieldInput(true, true);
