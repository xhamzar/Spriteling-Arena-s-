// A material orders the colours of a layer. An element supplies colours and motion to the whole play.
import { mixRgb } from './curve.ts';
import { drawnOf, paletteStyle, lchOf, rgbOf } from './style.ts';
import type { Look, Role } from './types.ts';

type Order = readonly [Role, Role, Role, Role, Role];
interface Law {
  axis: string;
  /** Start to end of the stroke or lifetime. All four recolourable roles stay individually addressable. */
  order: Order;
  /** The brightest end on dark. A thinning cloud starts dense and ends bright. */
  bright: 'start' | 'end';
  /** On paper, emitted light reads by contrast. Pigments and shadows keep their dark end. */
  onLight: 'invert' | 'keep';
  why: string;
}

const heat = ['core', 'accent', 'primary', 'secondary', 'dark'] as const;
const depth = ['core', 'primary', 'accent', 'secondary', 'dark'] as const;
const thinning = ['dark', 'secondary', 'primary', 'accent', 'core'] as const;

/** Shared ids are the element ids (not synonyms such as electricity, acid or frost). */
export const MATERIALS = {
  fire: { axis: 'heat', order: heat, bright: 'start', onLight: 'invert',
    why: 'A pale centre burns through a luminous body and cools to char.' },
  smoke: { axis: 'thinning', order: thinning, bright: 'end', onLight: 'keep',
    why: 'A dense soot pocket scatters more light as it disperses.' },
  embers: { axis: 'heat', order: heat, bright: 'start', onLight: 'invert',
    why: 'A flying spark loses its white heat before its last afterglow.' },
  lightning: { axis: 'charge', order: ['core', 'accent', 'primary', 'secondary', 'ink'], bright: 'start', onLight: 'invert',
    why: 'The ionised channel outshines its corona and fading branches.' },
  ice: { axis: 'thickness', order: heat, bright: 'start', onLight: 'keep',
    why: 'A frost glint gives way to a translucent face and a shaded fracture.' },
  water: { axis: 'depth', order: depth, bright: 'start', onLight: 'keep',
    why: 'A surface reflection fades through the shallows to a deep trough.' },
  steam: { axis: 'thinning', order: ['secondary', 'primary', 'accent', 'core', 'light'], bright: 'end', onLight: 'keep',
    why: 'Dense vapour lifts into fine, light-scattering mist.' },
  earth: { axis: 'density', order: depth, bright: 'start', onLight: 'keep',
    why: 'Lit dust settles into progressively denser grit and soil.' },
  poison: { axis: 'concentration', order: heat, bright: 'start', onLight: 'keep',
    why: 'Bright acid foam breaks over a deeper pool of residue.' },
  holy: { axis: 'radiance', order: heat, bright: 'start', onLight: 'invert',
    why: 'The source outshines its halo and the halo outshines the spill.' },
  shadow: { axis: 'transmission', order: ['ink', 'secondary', 'primary', 'accent', 'core'], bright: 'end', onLight: 'keep',
    why: 'The umbra blocks the most light and softens towards its fringe.' },
  blood: { axis: 'drying', order: depth, bright: 'start', onLight: 'keep',
    why: 'A wet glint gives way to a darkening stain.' },
} as const satisfies Record<string, Law>;

export type Material = keyof typeof MATERIALS;

/** A Paint, not a colour callback. Keep the declaration on the ramp so copying a spec preserves it.
 * 'head' places the start of the law at s=1 on a ribbon or trail, instead of at s=0. */
export function materialPaint(material: Material, start: 'tail' | 'head' = 'tail'): readonly Role[] {
  const roles = [...MATERIALS[material].order];
  // Small sparks cool quickly, then spend the rest of their short life on the cooling edge.
  if (material === 'embers') roles.splice(3, 0, 'secondary');
  if (start === 'head') roles.reverse();
  return Object.defineProperties(roles, { material: { value: material }, start: { value: start } });
}

/** The three slots of shapes/matter.ts, always in highlight, body, shade order. */
export function materialShape(material: Material) {
  return { material, color: 'core' as const, color2: 'primary' as const, color3: 'secondary' as const };
}

/** Ink already sets off a pale core. Without it, emitted light needs reversed contrast on paper. */
export function invertMaterial(look: Look, material: Material): boolean {
  return look.backdrop === 'light' && MATERIALS[material].onLight === 'invert' && drawnOf(look) !== 'inked';
}

/** Resolve once per layer, after the part's own style. Never sort hues by brightness: a list must still put
 * each colour on the same role. Leave room between neighbouring OKLCH lightness bands, including on paper. */
export function materialLook(look: Look, material: Material, highlight = false): Look {
  if (look.ramp) return look;
  const law = MATERIALS[material];
  const inverse = invertMaterial(look, material);
  const rgb = { ...look.rgb };
  const style = paletteStyle(look);
  const gain = style?.brightness ?? 1;
  const soot = material === 'smoke' || material === 'steam';
  const thermal = material === 'fire' || material === 'embers';
  const main = lchOf(rgb.primary);
  const levels = inverse ? [0.4, 0.5, 0.6, 0.7, 0.8] : [0.93, 0.82, 0.7, 0.54, 0.32];
  for (const [i, role] of law.order.entries()) {
    if (style?.exact.has(role)) continue;
    const rank = law.bright === 'start' ? i : 4 - i;
    // An unrecolourable endpoint must not put the original palette back into a recoloured trail.
    const end = role === 'dark' || role === 'ink' || role === 'light';
    const source = look.recoloured && end ? look.rgb[role === 'light' ? 'core' : 'secondary'] : look.rgb[role];
    const [L, C, h] = lchOf(source);
    const target = levels[rank]!;
    const base = Math.max(target - 0.045, Math.min(target + 0.045, L));
    const lightness = gain <= 1 ? base * gain : 1 - (1 - base) / gain;
    // Keep the theme's hue, but a complementary trim colour must not turn into a second flame or coloured soot.
    // A game's palette is deliberate: keep its chroma up to what the new lightness can display.
    let chroma = C;
    if (!look.recoloured) {
      if (soot) chroma = Math.min(C, 0.035);
      if (thermal && (role === 'core' || role === 'accent') && Math.cos((h - main[2]) * Math.PI / 180) < 0) {
        chroma = Math.min(C, 0.025);
      }
    }
    rgb[role] = rgbOf([lightness, chroma, h]);
  }
  // Matter has three uniforms for four paint slots. Fold the neighbouring highlight into the hot slot
  // when a game gives a palette, never into a role it has set exactly.
  if (highlight && look.recoloured && !style?.exact.has('core')) {
    const [L, C, h] = lchOf(mixRgb(rgb.core, rgb.accent, 0.4));
    // Complementary colours can mix down to a grey darker than the body. Keep at least half the contrast.
    const halfway = (lchOf(rgb.core)[0] + lchOf(rgb.primary)[0]) / 2;
    rgb.core = rgbOf([inverse ? Math.min(L, halfway) : Math.max(L, halfway), C, h]);
  }
  return { ...look, rgb };
}
