import type { LayerUse } from './layers.ts';
import type { EffectDef } from './types.ts';

export type Decal = 'scorch' | 'soot' | 'wet' | 'frost';
// More specific material evidence (a frozen or underwater impact) wins over category.
const stains: readonly [Decal, readonly string[], RegExp][] = [
  ['frost', ['ice'], /^(ice|frost|freeze)$/i],
  ['wet', ['water', 'liquid', 'drops'], /^(water|liquid|drops?|droplets?|splash|spray)$/i],
  ['scorch', ['impact', 'explosion'], /^(impact|contact|strike|blast|explosion|shockwave|fireballs?|flames?)$/i],
  ['soot', ['fire', 'flame'], /^(fires?|blaze)$|flame|fireball/i],
];
function geometry(layer: LayerUse) {
  return layer.kind !== 'light' && layer.kind !== 'post' && layer.kind !== 'text';
}
export function decalFor(def: Pick<EffectDef, 'category' | 'kind'>, layers: readonly LayerUse[], element?: string,
  drawn?: readonly LayerUse[]): Decal | undefined {
  if (['screen', 'transition', 'ui', 'text'].includes(def.category) || (drawn && !drawn.some(geometry))) return;
  for (const [mark, keys, names] of stains) {
    if (keys.includes(def.category) || keys.includes(def.kind ?? '') || keys.includes(element ?? '')
      || layers.some(l => !!l.material && keys.includes(l.material))) {
      // Automatic marks last only while a source draws (any visible layer if none is identified); longer marks are authored layers.
      if (drawn) {
        const source = (l: LayerUse) => geometry(l) && ((!!l.material && keys.includes(l.material)) || names.test(l.name ?? '')
          || names.test(l.sheet ?? l.sequence ?? l.shape ?? ''));
        if (!drawn.some(source) && layers.some(source)) return;
      }
      return mark;
    }
  }
}
export function decalAlpha(age: number) {
  return Math.max(0, Math.min(1, age / .08));
}
