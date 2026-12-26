// Inserted into the spatial variant of fieldMark only. The clock, random lanes, curves,
// contact, orbit, paint and mark output remain the ordinary field's.
export const PATH_INPUT = `
uniform highp sampler2D uPath;
vec3 pathPoint(ivec2 ij) {
  ivec4 b = ivec4(texelFetch(uPath, ij, 0) * 255.0 + 0.5);
  ivec3 top = ivec3(b.w, b.w >> 2, b.w >> 4) & ivec3(3);
  return (vec3(b.xyz + 256 * top) - 512.0) / 192.0;
}`;

export const FLIGHT = `
  vec4 volume = uField[20], normalF = uField[21];
  float z = volume.z + forceF.z * (fieldRand(seed,12u) - 0.5), vz = 0.0;
  float speed = mix(launch.z, launch.w, fieldRand(seed,6u));
  vec2 tilt = fieldDir(normalF.x);
  vec3 dir3 = vec3(fieldDir(theta)*tilt.x, tilt.y);
  if (shapeF.x == 6.0) {
    float height = 2.0 * ab.x - 1.0;
    vec3 radial = vec3(fieldDir(bearing) * sqrt(max(0.0,1.0-height*height)), height);
    vec3 offset = radial * originF.z * pow(ab.y, 1.0/3.0);
    startF += offset.xy; z += offset.z;
    if (cone.z > 0.0 && uField[22].y == 0.0) dir3 = vec3(fieldDir(theta)*length(radial.xy), height);
  } else if (shapeF.x == 7.0) {
    vec2 axis = fieldDir(cone.z > 0.0 ? 1.57079632679 : cone.x);
    vec3 forward = vec3(axis * tilt.x, tilt.y);
    vec3 side = vec3(-axis.y,axis.x,0.0);
    vec3 rim = side*cos(bearing) + cross(forward,side)*sin(bearing);
    vec3 ray = forward*originF.w + rim*originF.z*sqrt(ab.x);
    vec3 offset = ray*pow(ab.y, 1.0/3.0);
    startF += offset.xy; z += offset.z;
    dir3 = dot(ray,ray) > 0.0 ? normalize(ray) : forward;
  } else if (shapeF.x == 8.0) {
    startF += (ab - 0.5) * originF.zw; z += (fieldRand(seed,14u) - 0.5)*volume.w;
  }
  float startZ = z;
  vel = dir3.xy * speed;
  float dz = age, gz = 0.5 * age * age, decayZ = 1.0;
  if (normalF.z * age > 0.001) {
    decayZ = exp(-normalF.z * age); dz = (1.0-decayZ)/normalF.z; gz = (age-dz)/normalF.z;
  }
  z += dir3.z*speed*dz + normalF.y*gz;
  vz = dir3.z*speed*decayZ + normalF.y*dz;`;

export const PATH_MOTION = `
  if (uField[15].w > 0.0) {
    // One take per play. Repeated rows fan out in longitude instead of stacking.
    highp uint root = uint(keyF.x) | (uint(keyF.y) << 16u);
    int rows = int(uField[15].w), take = int(root % uint(uField[16].w));
    int row = take*rows + id%rows;
    float phi = 6.28318530718 * fieldRand(root,17u) + float(id/rows)*2.39996323;
    vec2 cs = fieldDir(phi);
    mat2 turn = mat2(cs, vec2(-cs.y,cs.x)) * mat2((root & 256u) == 0u ? 1.0 : -1.0,0.0,0.0,1.0);
    float offset = (fieldRand(seed,15u)-0.5)*0.16;
    float last = float(textureSize(uPath, 0).x - 1);
    float f = (u + u*(1.0-u)*offset)*last;
    int col = min(int(f),int(last)-1);
    vec3 a = pathPoint(ivec2(col,row)), b = pathPoint(ivec2(col+1,row));
    vec3 point = mix(a,b,f-float(col))*uField[22].x;
    vec3 tangent = (b-a)*(last/life)*(1.0+(1.0-2.0*u)*offset)*uField[22].x;
    point.xz = turn * point.xz; tangent.xz = turn * tangent.xz;
    vec2 bias = vec2(uField[17].w, uField[18].w + (1.0-uField[19].w)*4.0);
    posF = startF + point.xy + bias*g + drift;
    speedF = tangent.xy + bias*d;
    z = startZ + point.z;
    vz = tangent.z;
  }
  if (normalF.w != 0.0) {
    float t = (phaseBirth + cycleF*clockF.z + age*0.5)*flow.z;
    float liftZ = normalF.w*cos(dot(posF,vec2(0.9,-1.2))*flow.y+t);
    z += age*liftZ; vz += liftZ;
  }`;

export const PROJECT_AXIS = `
  if (endF.z > 0.0) {
    vec3 motion = uField[15].xyz*axis.x + uField[16].xyz*axis.y + uField[17].xyz*(endF.z == 1.0 ? vz : z);
    axis = vec2(dot(motion,uField[18].xyz), dot(motion,uField[19].xyz));
  }`;
