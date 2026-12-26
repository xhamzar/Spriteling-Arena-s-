// Backdrop selection is per play. The player knows the play's bounds and clock; only the host knows the picture.
import type { Look, Styling, VfxOptions } from './types.ts';

type Game = Pick<VfxOptions, 'backdrop' | 'profile'>;
type Backdrop = Look['backdrop'];

/** Mean brightness in 0..1 over a rectangle in host coordinates, or null if there is no picture there. */
export type BackdropProbe = (x: number, y: number, halfWidth: number, halfHeight: number) => number | null;

export function automatic(game: Game, style: Styling['backdrop'] | null): boolean {
  return (style ?? game.backdrop ?? game.profile?.backdrop) === 'auto';
}

/** A look is always concrete, even at build time, during warm-up and on hosts without a scene. */
export function backdropOf(game: Game, style?: Styling['backdrop'] | null, measured?: Backdrop): Backdrop {
  if (style === 'dark' || style === 'light') return style;
  if (measured && automatic(game, style)) return measured;
  if (game.backdrop === 'dark' || game.backdrop === 'light') return game.backdrop;
  return game.profile?.backdrop === 'light' ? 'light' : 'dark';
}

function quarter(time: number): number {
  return Math.floor(time * 4 + 1e-9);
}

/** Sample one-shots only at their first draw. Long-lived plays can move, or the camera can move around them. */
export class AutoBackdrop {
  choice?: Backdrop;
  private last?: number;

  due(now: number, cyclic: boolean): boolean {
    // Use the player's clock, not the start of each play. Allow for accumulated fractional frame steps.
    return this.last === undefined || (cyclic && (now < this.last || quarter(now) > quarter(this.last)));
  }

  sample(now: number, brightness: number | null): void {
    this.last = now;
    // Leave a band either side of the first decision so small changes in the picture don't flip the palette.
    if (brightness === null || !Number.isFinite(brightness)) this.choice = undefined;
    else if (this.choice === undefined) this.choice = brightness >= 0.55 ? 'light' : 'dark';
    else if (brightness >= 0.62) this.choice = 'light';
    else if (brightness <= 0.48) this.choice = 'dark';
  }
}
