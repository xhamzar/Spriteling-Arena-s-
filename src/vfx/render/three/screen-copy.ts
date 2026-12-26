import type * as T from 'three';
import type { ThreeLib } from './renderer.ts';

/** The default framebuffer is already display encoded. Read it once, just before the first heat warp.
 * Offscreen/HDR pipelines instead supply their own linear sceneColor texture. */
export function screenCopy(three: ThreeLib) {
  const origin = new three.Vector2();
  let texture: T.FramebufferTexture | undefined, frame = -1, renderer: T.WebGLRenderer | undefined;
  let ox = NaN, oy = NaN;
  return {
    read(r: T.WebGLRenderer, v: T.Vector4) {
      if (!three.FramebufferTexture || r.getRenderTarget() || v.z <= 0 || v.w <= 0 || r.xr?.isPresenting) return null;
      if (!texture || texture.image.width !== v.z || texture.image.height !== v.w) {
        texture?.dispose();
        texture = new three.FramebufferTexture(v.z, v.w);
        texture.minFilter = texture.magFilter = three.LinearFilter;
        frame = -1;
      }
      if (r !== renderer || frame !== r.info.render.frame || ox !== v.x || oy !== v.y) {
        r.copyFramebufferToTexture(texture, origin.set(v.x, v.y));
        renderer = r; frame = r.info.render.frame; ox = v.x; oy = v.y;
      }
      return texture;
    },
    dispose() { texture?.dispose(); },
  };
}
