import { at } from './curve.ts';
import { MARK_FLOATS } from './glsl.ts';
import type { MarksItem, ShapeItem, Standing, Styled } from './frame.ts';
import type { Layer, Run } from './layers.ts';
import { materialLook, type Material } from './materials.ts';
import { partLook, wholeRecolour, type Style } from './style.ts';
import type { Curve, Picture, ShapeDef, ShapeSpec, Vec3 } from './types.ts';

/** Shipped density companions. A picture must opt in by naming its actual bake. */
export const VOLUME_SHEETS = ['rolling-smoke', 'plume', 'fireball', 'flame', 'puff', 'steam', 'wisp', 'dust', 'dust-ring', 'ember'] as const;

/** The fallback owns the clock and the projected half extents. No independent second set of transforms. */
export interface VolumeSpec extends Omit<ShapeSpec, 'space' | 'facing' | 'sheet' | 'color'> {
  name: string;
  material: Material;
  color?: ShapeSpec['color'];
  fallback: ShapeDef;
  /** Half depth as a multiple of half width. */
  thickness?: Curve;
  density?: Curve;
  turbulence?: Curve;
  /** Vertical noise transport in box radii per local second. */
  flow?: Curve;
  /** Optional key for the host's lazy sequence loader. */
  sequence?: string;
}

export interface VolumeItem extends Styled, Standing {
  kind: 'volume';
  fallback: ShapeItem;
  /** Optional three.js paint, separate from the portable shape's colours. */
  smokePaint?: Float32Array;
  /** Automatic layers retain their sheet palette and sampled clock. Explicit volumes use the independent density ramp. */
  promoted?: Material;
  name?: string;
  /** A loaded matter sheet is the visible fallback instead of the procedural shape. */
  sheet?: MarksItem;
  /** Local unit box to world: three half axes, then the centre. */
  box: Float32Array;
  density: number;
  turbulence: number;
  flow: number;
  sequence?: string;
}

// Express the fallback's in-plane transform in a fixed upright basis. In a flat view keep its normal plane.
function upright(run: Run, v: Vec3, offset: boolean): Vec3 {
  const { right, up, groundX, groundN } = run.view;
  const x = v[0] - (offset ? run.ox : 0), y = v[1] - (offset ? run.oy : 0), z = v[2] - (offset ? run.oz : 0);
  const a = x * right[0] + y * right[1] + z * right[2];
  const b = x * up[0] + y * up[1] + z * up[2];
  return [a * groundX[0] + b * groundN[0], a * groundX[1] + b * groundN[1], a * groundX[2] + b * groundN[2]];
}

/** Match the installed simulation, not the slot it was assigned to or the fallback's palette. */
export function matterVolume(spec: ShapeSpec, fallback: ShapeDef, picture?: Picture): VolumeSpec | undefined {
  if (spec.volumetric === false || spec.space === 'ground' || (spec.facing && spec.facing !== 'camera') || !picture?.matter) return;
  const sequence = VOLUME_SHEETS.find(name => name === picture.volumeSequence);
  if (!sequence || ['core', 'glow', 'burst', 'disc', 'ring', 'shockfront'].includes(fallback.name)) return;
  const material = spec.material ?? (sequence === 'fireball' || sequence === 'flame' || sequence === 'ember' ? 'fire'
    : sequence === 'steam' || sequence === 'wisp' ? 'steam' : sequence.startsWith('dust') ? 'earth' : 'smoke');
  // The simulation has 48 slices across a 64-cell face. Its projection looks along increasing solver z.
  return { name: spec.name ?? fallback.name, fallback, material, size: spec.size, sequence,
    thickness: sequence === 'dust-ring' ? 1 : .75, density: 1 };
}

// A smoke shape limits theme chroma to suggest soot. For the lit box use the same lightness
// bands without that limit. The play's own colours and gradients already take this path.
function smokePalette(spec: VolumeSpec, run: Run & { st?: Style }, shape: ShapeItem): Float32Array | null {
  const parts = run.st?.parts;
  const part = parts && Object.hasOwn(parts, spec.name) ? parts[spec.name] : undefined;
  if (run.look.recoloured || run.look.ramp || wholeRecolour(part?.colors)) return null;
  const look = partLook(run.look, part);
  const rgb = materialLook({ ...look, recoloured: true }, 'smoke').rgb;
  const paint = shape.c.slice();
  const roles = [spec.color ?? 'core', spec.color2 ?? 'primary', spec.color3 ?? 'secondary'] as const;
  roles.forEach((role, i) => {
    // A recoloured ramp derives its dark endpoint from secondary; keep authored soot instead.
    if (role !== 'dark') paint.set(rgb[role], 4 * i);
  });
  return paint.some((v, i) => v !== shape.c[i]) ? paint : null;
}

export function volumeLayer(spec: VolumeSpec, flat: Layer, generic?: ShapeItem): Layer {
  let box: Float32Array | undefined;
  let smokePaint: Float32Array | null | undefined;
  return { particles: flat.particles, draw(run, sampled) {
    const f = run.frame, index = f.items.length;
    flat.draw(run, sampled);
    const drawn = f.items[index];
    const sheet = generic && drawn?.kind === 'marks' && drawn.tex?.matter ? drawn : undefined;
    if (generic && (!sheet || f.volumeSlots === undefined)) return;
    const shape = sheet ? generic : drawn;
    if (shape?.kind !== 'shape') return;
    if (sheet) {
      const offset = sheet.first * MARK_FLOATS;
      for (let i = 0; i < 3; i++) {
        shape.pos[i] = f.marks[offset + i]!;
        shape.u[i] = f.marks[offset + 4 + i]!;
        shape.v[i] = f.marks[offset + 8 + i]!;
      }
    }
    // Keep the largest visible cross sections of this play. Never displace explicit volumes,
    // earlier plays or equally sized layers, and never reorder the fallback draws.
    let replace = -1;
    if (generic && !f.volumeSlots && f.volumeStart !== undefined) {
      let area = Math.hypot(...shape.u) * Math.hypot(...shape.v);
      for (let i = index - 1; i >= f.volumeStart; i--) {
        const other = f.items[i];
        if (other?.kind !== 'volume' || !other.promoted) continue;
        const size = Math.hypot(...other.fallback.u) * Math.hypot(...other.fallback.v);
        if (size < area) { area = size; replace = i; }
      }
    }
    const eligible = (f.volumeSlots || replace >= 0) && !f.clip && !f.blend && !run.look.theme.pixel && !run.look.solid;
    if (generic && !eligible) return;
    const u = shape.t[1];
    const density = Math.max(0, at(spec.density, u, 1));
    if (!density) { f.items.pop(); return; }
    if (!generic) shape.t[3] *= Math.min(1, density);
    const { groundN, groundY, normal } = run.view;
    const floor = groundN[0] !== normal[0] || groundN[1] !== normal[1] || groundN[2] !== normal[2];
    // Only a planar centre needs remapping. A spatial shape already used the particle axes.
    const projectCentre = floor && !flat.spatialPos;
    if (projectCentre && !generic) {
      const p = upright(run, shape.pos, true);
      shape.pos[0] = run.ox + p[0]; shape.pos[1] = run.oy + p[1]; shape.pos[2] = run.oz + p[2];
    }
    // Unsupported styling stays on the fully styled fallback, including clip masks.
    if (!eligible || f.volumeSlots === undefined) return;
    box ??= new Float32Array(16);
    if (shape.clip) delete shape.clip;
    if (f.art) shape.art = f.art; else delete shape.art;
    const depth = Math.hypot(...shape.u) * at(spec.thickness, u, 1);
    if (!(depth > 0)) return;
    box.set(floor ? upright(run, shape.u, false) : shape.u);
    box.set(floor ? upright(run, shape.v, false) : shape.v, 4);
    for (let i = 0; i < 3; i++) box[8 + i] = depth * (floor ? -groundY[i]! : normal[i]!);
    if (projectCentre && generic) {
      const p = upright(run, shape.pos, true);
      shape.pos[0] = run.ox + p[0]; shape.pos[1] = run.oy + p[1]; shape.pos[2] = run.oz + p[2];
    }
    box.set(shape.pos, 12);
    box[15] = 1;
    if (replace >= 0) {
      const other = f.items[replace] as VolumeItem;
      f.items[replace] = other.sheet ?? other.fallback;
    } else f.volumeSlots--;
    const item = f.stamp<VolumeItem>({ kind: 'volume', fallback: shape, sheet, box, density,
      ...(generic ? { promoted: spec.material, name: spec.name } : {}),
      turbulence: at(spec.turbulence, u, 1), flow: at(spec.flow, u, 0.45) + run.look.lift, sequence: spec.sequence });
    if (!generic && spec.material === 'smoke' && f.volumeQuality) {
      // Restyling rebuilds this layer. Only the packed seed and half extents can vary between draws.
      if (smokePaint === undefined) smokePaint = smokePalette(spec, run, shape);
      if (smokePaint) {
        for (let i = 3; i < 12; i += 4) smokePaint[i] = shape.c[i]!;
        item.smokePaint = smokePaint;
      }
    }
    f.items[index] = item;
  } };
}
