// Canvas hosts share the browser callback itself. An externally driven renderer can read the
// same paint time from the document timeline, without scheduling a second, orphaned RAF.
const callbacks = new Set<FrameRequestCallback>();
let pending: number | undefined, paint: number | undefined;
export function paintTime(): number | undefined {
  if (paint !== undefined) return paint;
  const time = typeof document === 'undefined' ? undefined : document.timeline?.currentTime;
  return typeof time === 'number' ? time : undefined;
}
function pageTick(now: number): void {
  pending = undefined;
  paint = now;
  try {
    // A callback can stop another host, or start one that must wait for the next paint.
    for (const callback of [...callbacks]) {
      if (!callbacks.delete(callback)) continue;
      try { callback(now); } catch (error) { queueMicrotask(() => { throw error; }); }
    }
  } finally { paint = undefined; }
}
function schedule(callback: FrameRequestCallback): void {
  callbacks.add(callback);
  pending ??= requestAnimationFrame(pageTick);
}
function unschedule(callback: FrameRequestCallback): void {
  callbacks.delete(callback);
  if (!callbacks.size && pending !== undefined) {
    cancelAnimationFrame(pending);
    pending = undefined;
  }
}

/** One automatic update per animation frame. A callback may stop, restart or dispose its own host. */
export function frameClock(tick: (dt: number) => void, shared = false) {
  let active: (() => void) | undefined;
  let disposed = false;
  return {
    get disposed() { return disposed; },
    start(): () => void {
      if (disposed) return () => {};
      if (active) return active;
      let last = performance.now();
      const stop = () => {
        if (active !== stop) return;
        active = undefined;
        if (shared) unschedule(loop);
        else cancelAnimationFrame(raf);
      };
      const loop = (now: number) => {
        if (active !== stop) return;
        try {
          tick(Math.max(0, Math.min(0.1, (now - last) / 1000)));
        } catch (error) {
          if (active === stop) active = undefined;
          throw error;
        }
        last = now;
        if (active === stop) request();
      };
      let raf = 0;
      const request = () => {
        if (shared) schedule(loop);
        else raf = requestAnimationFrame(loop);
      };
      request();
      active = stop;
      return stop;
    },
    dispose() {
      disposed = true;
      active?.();
    },
  };
}
