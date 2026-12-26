// Warming effects a game adds after the host was mounted (vfx.add), so their first play does not wait for shaders.
import type { EffectDef } from '../../core/types.ts';

type Adds = { add?(effects: EffectDef | readonly EffectDef[]): EffectDef[] };

/**
 * Wrap a player's add() so the definitions it installs are handed to `warm` (which builds their shader programs).
 * The player is changed in place and returned. A warm-up that fails is ignored: play still builds what it needs.
 */
export function warmAdded<V extends Adds>(vfx: V, warm: (added: EffectDef[]) => unknown): V {
  const add = vfx.add;
  if (!add) return vfx;
  vfx.add = (effects) => {
    const added = add(effects);
    if (added.length > 0) {
      try {
        void Promise.resolve(warm(added)).catch(() => undefined);
      } catch {
        // A renderer that cannot warm now (lost context, disposed) builds on first draw instead.
      }
    }
    return added;
  };
  return vfx;
}
