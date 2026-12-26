// Spatial three.js fields only. y is height in the play's ground basis; X and Z are tangent.
export const CONTACT_INPUT = `
uniform vec4 uImpact; // floor, restitution, friction (zero disables), signed hop limit
vec3 flightTerms(float t, float drag) {
  if (drag*t <= .001) return vec3(t,.5*t*t,1.0);
  float decay = exp(-drag*t), d = (1.0-decay)/drag;
  return vec3(d,(t-d)/drag,decay);
}
float impactTime(float h, float v, float a, float drag, float span) {
  if (drag*span <= .001) {
    // Descending root. Use the conjugate for a downward launch to avoid cancellation.
    float det = v*v - 2.0*a*h;
    if (det < 0.0 || (v >= 0.0 && a >= 0.0)) return -1.0;
    float speed = sqrt(det);
    return v < 0.0 ? 2.0*h/(speed-v) : (v+speed)/(-a);
  }
  if (a > 0.0 && v < 0.0) span = min(span,log(1.0-v*drag/a)/drag);
  if (h + dot(vec2(v,a),flightTerms(span,drag).xy) >= 0.0) return -1.0;
  // Exponential drag has no quadratic root. Bracket the first descending crossing
  // on the exact trajectory; no integration, frame clock or previous position.
  // A bracket independent of the requested age keeps landed particles exactly still.
  if (a > 0.0 && v < 0.0) span = log(1.0-v*drag/a)/drag;
  else {
    span = .125;
    for (int i=0; i<10; ++i) {
      if (h + dot(vec2(v,a),flightTerms(span,drag).xy) < 0.0) break;
      span *= 2.0;
    }
  }
  float lo = 0.0;
  for (int j=0; j<12; ++j) {
    float t = .5*(lo+span);
    if (h + dot(vec2(v,a),flightTerms(t,drag).xy) >= 0.0) lo = t; else span = t;
  }
  return span;
}`;

export const CONTACT = `
  if (uImpact.z > 0.0) {
    float floorY = uImpact.x;
    if (uField[15].w > 0.0) {
      // The recorded rebounds are relative to zero. Settle the emitter offset too.
      posF.y += (floorY-startF.y)*smoothstep(0.0,.32,u);
    } else if (flow.w == 0.0 && orbit == 0.0 && curves.y == 0.0) {
      vec3 p = vec3(startF.x,max(startF.y,floorY),startZ);
      vec3 v = vec3(vel,dir3.z*speed);
      float left = age;
      posF.y += max(0.0, floorY-startF.y);
      for (int hop=0; hop<=3; ++hop) {
        float hit = impactTime(max(0.0,p.y-floorY),v.y,acc.y,cone.w,left);
        bool flying = hit < 0.0 || hit > left;
        if (flying && hop == 0) break;
        float span = flying ? left : hit;
        vec3 xy = flightTerms(span,cone.w), depth = flightTerms(span,normalF.z);
        p.xy += v.xy*xy.x + acc*xy.y;
        p.z += v.z*depth.x + normalF.y*depth.y;
        v.xy = v.xy*xy.z + acc*xy.x;
        v.z = v.z*depth.z + normalF.y*depth.x;
        if (!flying) {
          left -= hit;
          p.y = floorY;
          v.y = max(0.0,-v.y*uImpact.y);
          v.xz *= 1.0-uImpact.z;
          if (float(hop) < abs(uImpact.w) && v.y*v.y >= -.004*acc.y) continue;
          if (uImpact.w < 0.0) return;
          if (uImpact.w == 0.0) {
            if (left >= .09) return;
            alphaF *= 1.0-left/.09; radius *= .48; aspectF = 3.0+left*44.0;
          }
          v = vec3(0.0);
        }
        posF = p.xy; z = p.z; speedF = v.xy; vz = v.z;
        break;
      }
    }
    posF.y = max(posF.y,floorY);
  }`;
