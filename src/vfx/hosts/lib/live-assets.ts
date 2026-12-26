import { FIELD_PATH_NAMES, loadFieldPaths, type FieldPath, type FieldPathName } from '../../core/field-paths.ts';
import type { Frame } from '../../core/frame.ts';
import { asSheet } from '../../core/sheet-uniforms.ts';
import type { Picture } from '../../core/types.ts';
import { companions, loadThemeSheets } from './theme-sheets.ts';
import type { Sequence } from '../../core/reach.ts';

// Requests and decoded CPU data are page-wide. GPU handles remain local to each renderer.
// Transient fetch failures back off briefly before retrying instead of caching null forever.
const RETRY_MS = 5000;
const retryAt = new Map<string, number>();
const paths = new Map<string, FieldPath | null>();
const panels = new Map<string, Picture | null>();
const bases = new Map<string, Picture | null>();

function deferRetry<V>(cache: Map<string, V>, key: string) {
  cache.delete(key);
  retryAt.set(key, Date.now() + RETRY_MS);
}

function canFetch<V>(cache: Map<string, V>, key: string) {
  return !cache.has(key) && Date.now() >= (retryAt.get(key) ?? 0);
}

export function matterPicture(name: Sequence, directory = './vfx/sheets') {
  const key = directory + '/' + name;
  if (canFetch(bases, key)) {
    bases.set(key, null);
    let failed: unknown;
    void loadThemeSheets({ sheets: { [name]: name } }, directory, (_n, error) => { failed = error; })
      .then(data => {
        const loaded = data[name];
        if (loaded) { bases.set(key, loaded); retryAt.delete(key); }
        else if (failed instanceof Error && /HTTP 404\b/.test(failed.message)) bases.set(key, null);
        else deferRetry(bases, key);
      })
      .catch(() => deferRetry(bases, key));
  }
  return bases.get(key) ?? undefined;
}

export function livePath(name: FieldPathName, directory: boolean | string) {
  if (!directory) return;
  const root = typeof directory === 'string' ? directory : './vfx/paths';
  const key = root + '/' + name;
  if (canFetch(paths, key)) {
    paths.set(key, null);
    void loadFieldPaths([name], root)
      .then(data => {
        const loaded = data[name];
        if (loaded) { paths.set(key, loaded); retryAt.delete(key); }
        else deferRetry(paths, key);
      })
      .catch(() => deferRetry(paths, key));
  }
  return paths.get(key) ?? undefined;
}

async function panel(url: string, columns: number, rows: number) {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status !== 404) deferRetry(panels, url);
    return;
  }
  const blob = await response.blob();
  let image: HTMLImageElement | ImageBitmap;
  if (typeof createImageBitmap === 'function') image = await createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
  else {
    image = new Image(); image.src = URL.createObjectURL(blob);
    try { await image.decode(); } finally { URL.revokeObjectURL(image.src); }
  }
  if (image.width === columns * 64 && image.height === rows * 128) {
    panels.set(url, { image });
    retryAt.delete(url);
  } else if ('close' in image) image.close();
}

export function liveAssets(warm?: () => Promise<import('../../core/glsl.ts').WarmReport>, pathFor = livePath) {
  let ready = !warm, warming = false;
  const resident = new WeakSet<object>();
  let spent = false;
  const admit = (data: object, upload: () => boolean) => {
    if (resident.has(data)) return true;
    if (spent || !upload()) return false;
    spent = true; resident.add(data); return true;
  };
  function prepare(frame: Frame, sixWay: boolean, directory: boolean | string, upload: () => boolean) {
    spent = false;
    if (frame.needsSpatial && warm && !warming && upload()) {
      warming = true;
      void warm().then(report => {
        ready = !report.failed.length && !report.lost;
        if (report.lost) warming = false;
      }, () => {
        warming = false;
      });
    }
    let lit = false;
    for (const item of frame.items) {
      if (item.kind === 'field' && directory && !item.path) {
        const name = FIELD_PATH_NAMES[item.data[90]! - 2];
        if (!name) continue;
        const path = pathFor(name, directory);
        if (path && admit(path, upload)) {
          item.path = path; item.data[63] = path.particles; item.data[67] = path.takes;
        }
      }
      const mark = item.kind === 'volume' ? item.sheet : item;
      if (mark?.kind !== 'marks' || !mark.tex) continue;
      const sheet = asSheet(mark.tex);
      if (!sheet?.matter) continue;
      lit = true;
      if (!sixWay || frame.sheetLightLimit === 0) continue;
      const url = companions.get(sheet.image as object);
      if (!url || sheet.sixWay) continue;
      if (canFetch(panels, url)) {
        panels.set(url, null);
        void panel(url, sheet.columns, sheet.rows).catch(() => deferRetry(panels, url));
      }
      const loaded = panels.get(url);
      if (loaded && admit(loaded, upload)) sheet.sixWay = loaded;
    }
    if (!sixWay) frame.sheetLightLimit = 0;
    return lit ? Math.min(frame.sheetLightLimit ?? 4, frame.lights.length + (frame.sheetLights?.length ?? 0)) : 0;
  }
  return { prepare, get pending() { return !ready; } };
}
