import type * as T from 'three';
import { defineShape } from '../../core/define.ts';
import { decalAlpha, decalFor } from '../../core/decal.ts';
import type { LayerUse } from '../../core/layers.ts';
import type { Frame, ShapeItem } from '../../core/frame.ts';
import { MARK_FLOATS } from '../../core/glsl.ts';
import { elevation, type GroundContact } from '../../core/ground.ts';
import type { ProjectedPlay, Projection } from '../../core/player.ts';
import type { Rgb, ShapeDef, Vec3 } from '../../core/types.ts';
import { glow } from '../../shapes/basic.ts';
import { scorch } from '../../shapes/matter.ts';
import { haze } from '../../shapes/warp.ts';
import type { ThreeLib } from './renderer.ts';

const residue = defineShape({
  name: 'ground-residue', about: 'Feathery soot, a wet meniscus or a crystalline frost edge.',
  params: { finish: 0 },
  glsl: `vec4 shape(vec2 uv) {
    vec2 q = uv + SEED * 12.0;
    float n = fbm(q * 5.0), grain = vnoise(q * 39.0);
    float d = length(uv) - .64 + .34 * (n - .5);
    if (p_finish < .5) return vec4(c2, (.48 + .52*grain) * (1.0-smoothstep(-.48,.24,d)));
    float rim = stroke(d, .023);
    if (p_finish < 1.5) {
      float reflection = smoothstep(.45,.78, n + .16*uv.y);
      return vec4(mix(c1*.35, c0, rim*.55 + reflection*.29), max(.72*fillw(d,.14), rim));
    }
    float splinters = abs(fract(18.0*uv.x + 9.0*uv.y + n*4.0)-.5);
    float ice = smoothstep(.25,.62,grain + .4*splinters);
    return vec4(mix(c1,c0,ice), fillw(d + .13*(grain-.5),.2)*(.34+.6*ice));
  }`,
});

function quad(play: ProjectedPlay, def: ShapeDef, pos: [number, number, number], radius: number,
  alpha: number, params: number[], colors: Rgb[]): ShapeItem {
  const { groundX: x, groundY: y } = play.view;
  const c = new Float32Array(12), p = new Float32Array(16);
  const seed = (play.seed >>> 0) / 4294967296;
  p.set(params); colors.forEach((rgb, i) => c.set(rgb, i*4)); c[3] = seed;
  const screen = def.warp === true;
  return { kind: 'shape', def, screen, anchor: screen ? pos : null, pos, unit: radius,
    u: [radius*x[0], radius*x[1], radius*x[2]], v: [radius*y[0], radius*y[1], radius*y[2]],
    ...(screen && { heat: true }), p, c, t: [play.age, 0, seed, alpha], add: 0, aspect: 1, lying: !screen,
    ...(play.clip && { clip: play.clip }), ...(play.art && { art: play.art }) };
}

function stain(play: ProjectedPlay, plane: GroundContact, drawn: readonly LayerUse[]) {
  const mark = decalFor(play.def, play.uses, play.look.element?.id, drawn);
  if (!mark || !play.opacity || !play.intensity) return;
  const pos: [number, number, number] = [play.ox, play.oy, play.oz];
  const age = play.rawAge;
  const n = plane.normal, height = plane.distance === undefined ? 0 : elevation(n, ...pos) - plane.distance;
  const r = play.s * play.def.extent * .42 * Math.sqrt(play.intensity);
  if (!(r > 0) || Math.abs(height) > r*2) return;
  for (let i = 0; i < 3; ++i) pos[i]! -= n[i]! * height;
  const { primary, secondary, accent } = play.look.rgb;
  const dark: Rgb = [secondary[0]*.13, secondary[1]*.13, secondary[2]*.13];
  const burnt = mark === 'scorch';
  const a = play.opacity * play.env * play.rise * Math.min(1, play.intensity) * .88 * decalAlpha(age);
  return quad(play, burnt ? scorch : residue, pos, r, a,
    burnt ? [.88, .34*Math.max(0, 1-age/.65), 13] : [mark === 'soot' ? 0 : mark === 'wet' ? 1 : 2], [accent, primary, dark]);
}

// One coverage estimate per play, even for a bank of many overlapping puffs.
function coverage() {
  let area = 0, x = 0, y = 0, z = 0, radius = 0, peak = 0;
  return {
    reset() { area = x = y = z = radius = peak = 0; },
    add(px: number, py: number, pz: number, size: number, opacity: number) {
      const weight = size*size*Math.min(1,opacity);
      if (!(weight > 0)) return;
      area += weight; x += px*weight; y += py*weight; z += pz*weight;
      radius = Math.max(radius, size); peak = Math.max(peak, opacity);
    },
    get visible() { return area > 0; },
    get center(): [number, number, number] { return [x/area, y/area, z/area]; },
    get radius() { return Math.min(2*radius, Math.max(radius, Math.sqrt(area))); },
    get alpha() { return Math.min(1, peak, area / (radius*radius)); },
  };
}

type Settings = { decals: boolean; contactShadows: boolean; heatHaze: boolean };
export function worldProjection(three: ThreeLib, scene: T.Object3D, plane: GroundContact, quality: Settings, canWarp: boolean) {
  const drawn: LayerUse[] = [];
  const items: ShapeItem[] = [], hot = coverage(), dense = coverage();
  const key = new three.Vector3(), target = new three.Vector3();
  let keyReady = false, owner: ProjectedPlay | undefined, hasWarp = false;
  function direction() {
    if (!keyReady) {
      keyReady = true; key.fromArray(plane.normal);
      let strongest = 0;
      scene.traverseVisible(object => {
        const lamp = object as T.DirectionalLight;
        if (lamp.isDirectionalLight && lamp.intensity > strongest) {
          strongest = lamp.intensity;
          lamp.getWorldPosition(key).sub(lamp.target.getWorldPosition(target)).normalize();
        }
      });
    }
    return key;
  }
  function reset() { drawn.length = 0; hot.reset(); dense.reset(); hasWarp = false; }
  const projection: Projection = {
    clear() { drawn.length = items.length = 0; owner = undefined; },
    layer(play, use, start, first) {
      if (owner !== play) { owner = play; reset(); }
      if (quality.decals) drawn.push(use);
      if (use.warp) {
        const item = play.frame.items[start];
        if (item?.kind === 'shape' && item.def.warp && item.def.name === haze.name) hasWarp = true;
      }
      if (use.ground || use.kind === 'post') return;
      const label = use.sheet ?? use.sequence ?? use.name ?? use.shape ?? '';
      const smoke = (use.material === 'smoke' || play.def.category === 'smoke'
        || /smoke|dust|billow|fireball|plume|puff/i.test(label));
      const heat = canWarp && quality.heatHaze && !play.reduced && (use.material === 'fire' || /fireball|flame/i.test(label)
        || (['explosion','fire'].includes(play.def.category) && !smoke && use.kind === 'shape'));
      if (!(smoke && quality.contactShadows) && !heat) return;
      const frame = play.frame;
      const add = (x: number, y: number, z: number, size: number, a: number) => {
        if (quality.contactShadows && smoke) dense.add(x, y, z, size, a);
        if (heat) hot.add(x, y, z, size, a);
      };
      let hasVolume = false;
      for (let i = start; i < frame.items.length; i++) {
        const item = frame.items[i]!;
        if (item.kind === 'volume') {
          const b = item.box;
          add(b[12]!, b[13]!, b[14]!, Math.hypot(b[0]!, b[1]!, b[2]!), item.density * item.fallback.t[3]);
          if (item.sheet) hasVolume = true;
        } else if (item.kind === 'shape') {
          add(...item.pos, Math.max(Math.hypot(...item.u), Math.hypot(...item.v)), item.t[3]);
        }
      }
      const m = frame.marks;
      for (let idx = first; idx < frame.markCount; idx++) {
        if (hasVolume) {
          let covered = false;
          for (let j = start; j < frame.items.length; j++) {
            const s = frame.items[j];
            if (s?.kind === 'volume' && s.sheet && idx >= s.sheet.first && idx < s.sheet.first + s.sheet.count) { covered = true; break; }
          }
          if (covered) continue;
        }
        const i = idx * MARK_FLOATS;
        add(m[i]!,m[i+1]!,m[i+2]!,Math.hypot(m[i+4]!,m[i+5]!,m[i+6]!),m[i+15]!);
      }
    },
    draw(play) {
      if (owner !== play) return;
      if (quality.decals) {
        const item = stain(play, plane, drawn);
        if (item && item.t[3] > .003) items.push(item);
      }
      if (dense.visible) {
        const pos = dense.center, n = plane.normal, ray = direction();
        const h = elevation(n, ...pos) - (plane.distance ?? elevation(n, play.ox, play.oy, play.oz));
        const dot = elevation(n, ray.x, ray.y, ray.z);
        const k: Vec3 = dot > .15 ? [ray.x/dot, ray.y/dot, ray.z/dot] : n;
        for (let i = 0; i < 3; i++) pos[i]! -= h*k[i]!;
        const a = .53*dense.alpha / (1 + Math.abs(h)/dense.radius);
        const ink = play.look.rgb.ink;
        items.push(quad(play, glow, pos, Math.min(1.32*dense.radius, .74*play.s*play.def.extent), a, [1, 1.5], [ink,ink]));
      }
      if (hot.visible && !hasWarp) {
        const a = Math.min(1, hot.alpha * play.intensity);
        items.push(quad(play, haze, hot.center, Math.min(hot.radius, play.s*play.def.extent*.57), a, [1.1, 1.36, .46, .064, .27, 1.5], []));
      }
      owner = undefined;
    },
  };
  return { projection,
    begin() {
      items.length = 0; keyReady = false; owner = undefined;
      return quality.decals || quality.contactShadows || (canWarp && quality.heatHaze) ? projection : undefined;
    },
    finish(frame: Frame) {
      // Existing warps must stay ahead of all ground geometry. Add after the player's budget pass.
      let at = 0;
      for (const item of frame.items) { if (item.kind !== 'shape' || !item.def.warp) break; at++; }
      for (const item of items) if (item.screen) frame.items.splice(at++, 0, item);
      for (const item of items) if (!item.screen) frame.items.splice(at++, 0, item);
    },
  };
}
