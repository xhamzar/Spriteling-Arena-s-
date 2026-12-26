import type { Frame, LightItem } from './frame.ts';
import { reducedLights } from './frame.ts';
import type { Sheet } from './flipbook.ts';
import type { Picture } from './types.ts';

import { MAX_SHEET_LIGHTS } from './flipbook-glsl.ts';

/** Grid, four colour roles (secondary.w holds the count), then position/power pairs. */
export const SHEET_FLOATS = (5 + 2 * MAX_SHEET_LIGHTS) * 4;
export const NO_PANEL = { sheetLightLimit: 0 };

export function asSheet(pic: Picture): Sheet | null {
  return 'palette' in pic && 'columns' in pic && 'rows' in pic ? pic as Sheet : null;
}

/** Both GPU hosts use this on picture runs, including a reset for an ordinary picture after a sheet.
 * Like the Canvas scene-light path, skip reduced-motion flashes. Keep the brightest points; ties retain draw order. */
export function sheetUniforms(out: Float32Array, pic: Picture, lights: readonly LightItem[], frame?: Pick<Frame, 'sheetLightLimit' | 'sheetLights'>): Picture | null {
  out.fill(0);
  const sheet = asSheet(pic);
  if (!sheet) return null;
  out[0] = sheet.columns;
  out[1] = sheet.rows;
  out[2] = sheet.loop ? sheet.frames : -sheet.frames;
  if (!sheet.matter) return null;
  out[3] = 1;
  const { secondary, primary, accent, core } = sheet.palette;
  out.set(secondary, 4);
  out.set(primary, 8);
  out.set(accent, 12);
  out.set(core, 16);
  const panel = frame?.sheetLightLimit === 0 ? null : sheet.sixWay;
  const cap = Math.max(1, Math.min(MAX_SHEET_LIGHTS, Math.floor(frame?.sheetLightLimit || 4)));
  const end = 20 + cap * 8;
  const scene = panel && frame?.sheetLights;
  let i = 20;
  for (let j = 0; j < lights.length + (scene?.length ?? 0); j++) {
    const l = j < lights.length ? lights[j]! : scene![j - lights.length]!;
    if (reducedLights.has(l) || !(l.radius > 0 && l.intensity > 0)) continue;
    // No sorting or allocation on the common path. Replace the last weakest point on overflow.
    if (i === end) {
      let slot = 20;
      for (let k = 28; k < end; k += 8) if (out[k + 7]! <= out[slot + 7]!) slot = k;
      if (Math.fround(l.intensity) <= out[slot + 7]!) continue;
      out.copyWithin(slot, slot + 8, end);
      i -= 8;
    }
    out[i++] = l.x; out[i++] = l.y; out[i++] = l.z; out[i++] = l.radius;
    out[i++] = l.r; out[i++] = l.g; out[i++] = l.b; out[i++] = l.intensity;
  }
  out[7] = (i - 20) / 8;
  return i > 20 && panel ? panel : null;
}

/** Canvas uses a single cell and the particle colour through the sheet's density mask. */
export function canvasCell(pic: Picture, cursor: number, size: readonly [number, number]): Picture {
  const sheet = asSheet(pic);
  if (!sheet) return pic;
  const [x, y, w, h] = pic.region ?? [0, 0, size[0], size[1]];
  const cw = w / sheet.columns, ch = h / sheet.rows;
  const i = Math.min(Math.floor(cursor), sheet.frames - 1);
  return { image: pic.image, matter: !!sheet.matter, region: [x + i % sheet.columns * cw, y + Math.floor(i / sheet.columns) * ch, cw, ch] };
}
