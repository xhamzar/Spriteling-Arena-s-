import type { Picture, Theme, SheetSlot } from '../../core/types.ts';

/** Image identity survives palette and flipbook preparation. Never guess URLs for a custom picture. */
export const companions = new WeakMap<object, string>();

/** Load installed matter sheets once, before play. Pass the result as Styling.shapes.
 * Missing sheets leave the corresponding marks alone. Supply a reporter to diagnose bad assets. */
export async function loadThemeSheets<T extends Pick<Theme, 'sheets'>>(theme: T, directory = './vfx/sheets', onError?: (name: string, error: unknown) => void, options: { sixWay?: boolean } = {}): Promise<Partial<Record<SheetSlot, Picture>>> {
  const pictures: Partial<Record<SheetSlot, Picture>> = {};
  const sheets = theme.sheets;
  if (!sheets) return pictures;
  const kinds = Object.keys(sheets) as SheetSlot[];
  for (const name of new Set(kinds.map(kind => sheets[kind]))) {
    if (!name) continue;
    try {
      if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error('Expected a sheet name, not a path');
      const base = `${directory.replace(/\/$/, '')}/${name}`;
      const response = await fetch(`${base}.json`);
      if (!response.ok) throw new Error(`Sheet ${name}: HTTP ${response.status}`);
      const { preset, grid, frames, loop } = await response.json();
      if (preset !== name || ![grid?.columns, grid?.rows, frames].every(n => Number.isSafeInteger(n) && n > 0)
        || frames > grid.columns * grid.rows) throw new Error(`Invalid sheet metadata for ${name}`);
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = `${base}.png`;
      await image.decode();
      // A picture that is not a whole number of cells is some other file: the marks stay.
      if (image.naturalWidth > 0 && image.naturalHeight > 0 && (image.naturalWidth % grid.columns !== 0 || image.naturalHeight % grid.rows !== 0)) throw new Error(`Sheet ${name}: the picture does not fit its ${grid.columns} x ${grid.rows} grid`);
      const picture: Picture = { image, grid, frames, matter: true, volumeSequence: preset, fps: 'life', loop: loop === true, randomStart: loop === true };
      if (!options.sixWay) companions.set(image, base + '.six.png');
      if (options.sixWay) {
        try {
          const panel = new Image();
          panel.crossOrigin = 'anonymous';
          panel.src = base + '.six.png';
          await panel.decode();
          if (panel.naturalWidth !== grid.columns * 64 || panel.naturalHeight !== grid.rows * 128) {
            throw new Error('Invalid six-way grid for ' + name);
          }
          picture.sixWay = { image: panel };
        } catch (error) {
          // Losing a companion must not lose the already decoded matter sheet.
          onError?.(name + '.six', error);
        }
      }
      for (const kind of kinds) if (sheets[kind] === name) pictures[kind] = picture;
    } catch (error) {
      onError?.(name, error);
    }
  }
  return pictures;
}
