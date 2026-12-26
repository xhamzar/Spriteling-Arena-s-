import type { Look, Picture } from './types.ts';

const count = (n: number | undefined, fallback: number): number =>
  n !== undefined && Number.isSafeInteger(n) && n > 0 ? n : fallback;

/** A prepared picture belongs to one resolved look. Keeping that identity on the marks item also
 * prevents runs with different palettes but the same source image from coalescing. */
export interface Sheet extends Picture {
  columns: number;
  rows: number;
  frames: number;
  palette: Look['rgb'];
}

export function sheetOf(pic: Picture | null, look: Look): Sheet | null {
  if (!pic || (!pic.grid && !pic.matter)) return null;
  const columns = count(pic.grid?.columns, 1), rows = count(pic.grid?.rows, 1);
  const frames = Math.min(columns * rows, count(pic.frames, columns * rows));
  return { ...pic, image: pic.image, columns, rows, frames, palette: look.rgb };
}

/** Fractional cell in mark float 7 (edge softness, unused by picture marks). No extra random draws. */
export function sheetTime(sheet: Sheet, age: number, u: number, random: number): number {
  const { frames, fps, loop } = sheet;
  const offset = sheet.randomStart ? Math.floor((random - Math.floor(random)) * frames) : 0;
  const t = offset + (typeof fps === 'number' && Number.isFinite(fps) && fps > 0
    ? age * fps : u * (loop ? frames : frames - 1));
  return loop ? t % frames : Math.min(t, frames - 1);
}
