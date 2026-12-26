import { meshShader } from './glsl.ts';
import type { Target } from './glsl.ts';
import type { Frame } from './frame.ts';
import type { MeshItem } from './mesh.ts';

const SAFE_NORM = `vec3 safeNorm(vec3 v, vec3 fb) { float l = dot(v, v); return l > 1e-12 ? v * inversesqrt(l) : fb; }`;

export const meshAttributes = ['aPoint', 'aSmooth', 'aX', 'aY', 'aZ'];
export function meshVertex(target: Target): string {
  return `${meshShader.header(target, 'vs')}
in vec4 aPoint; in vec4 aSmooth; in vec4 aX; in vec4 aY; in vec4 aZ;
out vec3 vWorld; out vec3 vSmooth; out vec3 vLocal; out vec3 vfxClipH;
${SAFE_NORM}
void main() {
  mat3 basis = mat3(aX.xyz, aY.xyz, aZ.xyz);
  vLocal = aPoint.xyz;
  vWorld = basis * vLocal + vec3(aX.w, aY.w, aZ.w);
  vSmooth = safeNorm(basis * (aSmooth.xyz / max(vec3(dot(aX.xyz,aX.xyz), dot(aY.xyz,aY.xyz), dot(aZ.xyz,aZ.xyz)), vec3(1e-12))), vec3(0.0, 0.0, 1.0));
  vfxClipH = vec3(vWorld.xy, 1.0);
  gl_Position = VFX_VIEWPROJ * vec4(vWorld, 1.0);
  ${target === 'gl2' ? 'gl_Position.z = 0.0;' : ''}
}`;
}

export function meshFragment(target: Target): string {
  return `${meshShader.header(target, 'fs')}
in vec3 vWorld; in vec3 vSmooth; in vec3 vLocal;
${meshShader.COMMON_FS}
uniform vec4 uMesh[12];
${SAFE_NORM}
void main() {
  vec3 eye = ${target === 'gl2' ? 'vec3(0.0,0.0,1.0)' : 'isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]) : safeNorm(cameraPosition - vWorld, vec3(0.0,0.0,1.0))'};
  vec3 face = safeNorm(cross(dFdx(vWorld), dFdy(vWorld)), eye);
  face *= dot(face,eye) < 0.0 ? -1.0 : 1.0;
  vec3 smoothN = safeNorm(vSmooth, face);
  bool back = dot(face, smoothN) < 0.0;
  if (back) smoothN = -smoothN;
  float facing = dot(smoothN, eye);
  float edge = 1.0 - abs(facing);
  float rim = edge * edge * uMesh[2].w;
  float flatness = 1.0 - smoothstep(0.04,0.65,uStyle.y);
  vec3 n = safeNorm(mix(smoothN, face, 0.32 + 0.68 * flatness), face);
  float key = clamp(0.38 + 0.62 * dot(n, normalize(vec3(-0.48,0.72,0.55))),0.0,1.0);
  vec3 fill = vec3(0.0);
  for (int i=0; i<4; i++) {
    vec4 light = uMesh[4+i*2];
    vec3 delta = light.xyz - vWorld;
    float d = max(length(delta),0.00001);
    float atten = max(0.0,1.0-d/max(light.w,0.00001));
    fill += uMesh[5+i*2].rgb * (atten * atten * (0.25 + 0.75 * max(0.0,dot(n,delta/d))));
  }
  key = mix(key, floor(key*3.99)/3.0, flatness);
  vec3 rgb = mix(uMesh[1].rgb * 0.47, uMesh[0].rgb, key);
  rgb += rgb * min(fill,vec3(1.5)) + uMesh[2].rgb * rim;
  float a = uMesh[0].w * vfxClip();
  float add = uMesh[1].w;
  float threshold = uMesh[3].x;
  float outline = uStyle.z * 1.6 + min(fwidth(facing),0.4) * 0.55;
  float ink = 1.0-smoothstep(outline,outline+0.045,abs(facing));
  if (threshold > 0.0) {
    vec2 uv = pixelUv(vLocal.xy * 4.7 + vLocal.z * vec2(2.3,-3.8)) + uMesh[3].z * 18.0;
    vec2 yz = pixelUv(vLocal.zy * 6.3 - vLocal.x * vec2(3.1,1.7)) - uMesh[3].z * 9.0;
    float noise = mix(fbm(uv + vec2(0.7,-1.3) * uMesh[3].y), fbm(yz + vec2(-1.5,0.6) * uMesh[3].y), 0.45);
    float d = noise - threshold;
    float width = mix(0.08,0.001,flatness);
    a *= smoothstep(-width,width,d);
    rgb += uMesh[2].rgb * (1.0-smoothstep(0.0,0.065,abs(d)));
    ink = max(ink, 1.0-smoothstep(0.0,0.035,abs(d)));
  }
  ink *= step(0.001,uStyle.z);
  rgb = mix(rgb,uInk.rgb,ink);
  add *= 1.0-ink;
  if (uStyle.x > 0.5) rgb = floor(rgb*5.0+0.5)/5.0;
  a = pixelAlpha(a);
  if (a < 0.002 || (uMesh[3].w > 0.5 && back)) discard;
  ${meshShader.emit(target)}
}`;
}

/** One packed uniform block for both renderers. */
export function meshUniforms(frame: Frame, item: MeshItem, data: Float32Array): void {
  data.fill(0);
  data.set(item.colors[0]); data[3] = item.alpha;
  data.set(item.colors[1], 4); data[7] = item.add;
  data.set(item.colors[2], 8); data[11] = item.rim;
  data[12] = item.erode; data[13] = item.age; data[14] = item.seed;
  data[15] = item.geometry === 'cracks' ? 0 : 1;
  for (let i = 0; i < Math.min(4, item.lightCount); i++) {
    const l = frame.lights[item.firstLight + i];
    if (!l) break;
    data.set([l.x, l.y, l.z, l.radius, l.r * l.intensity, l.g * l.intensity, l.b * l.intensity, 0], 16 + i * 8);
  }
}
