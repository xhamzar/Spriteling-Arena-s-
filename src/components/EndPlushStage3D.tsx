import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type {
  CharacterCustomization,
  PlushAnimationState,
} from '../game/data/customization';
import {
  animatePlushShowcase,
  buildModularPlushRig,
} from '../game/scene/plushRigBuilder';
import { createPlushTextures } from '../game/scene/plushTextures';

/**
 * End-screen stage (v27): a small dedicated scene rendering the player's
 * actual 3D plush rig — same builder, character, costume, headwear,
 * accessory, colours and expression as in battle/studio — playing the
 * animations that already exist there. Defeat is the studio 'dizzy'
 * pose (brief 'hurt' flinch into it), victory is the studio 'cheer'.
 * No redrawn picture, no new animation. Pointer-events stay off so the
 * stats and home/retry buttons are readable and tappable immediately.
 */

function makeContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(18, 12, 22, 0.78)');
  grad.addColorStop(0.5, 'rgba(18, 12, 22, 0.42)');
  grad.addColorStop(1, 'rgba(18, 12, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function EndPlushStage3D({
  isVictory,
  characterId,
  look,
}: {
  isVictory: boolean;
  characterId: string;
  look: CharacterCustomization;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const freezeParam = params.get('endt');
    const freezeTime =
      freezeParam !== null && Number.isFinite(Number(freezeParam))
        ? Math.max(0, Number(freezeParam))
        : null;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return; // Stage keeps its navy backdrop; panel stays fully usable.
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.className = 'end-stage-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 2.6, 0.1, 40);

    scene.add(new THREE.HemisphereLight(0xdceeff, 0x27477e, 1.05));
    const key = new THREE.DirectionalLight(0xfff2de, 2.1);
    key.position.set(2.4, 4.2, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7be0ff, 0.85);
    rim.position.set(-3, 2.2, -2.4);
    scene.add(rim);

    // Soft ground disc + ring, echoing the studio stage.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(1.62, 40),
      new THREE.MeshBasicMaterial({
        color: 0x183763,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.scale.set(1, 0.58, 1);
    ground.position.y = 0.005;
    scene.add(ground);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.56, 1.62, 48),
      new THREE.MeshBasicMaterial({
        color: 0x35649f,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(1, 0.58, 1);
    ring.position.y = 0.012;
    scene.add(ring);

    const plushTextures = createPlushTextures();
    const shadowTexture = makeContactShadowTexture();
    const rig = buildModularPlushRig(
      characterId,
      { ...look, effect: 'none' },
      plushTextures,
      shadowTexture,
    );
    scene.add(rig.root);

    // Dizzy star cue, same gold stars the studio/battle dizzy spawns.
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffd23e,
      emissive: 0xb57415,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      transparent: true,
      opacity: 0,
    });
    const stars = [0, 1, 2].map((i) => {
      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.115 - i * 0.02),
        starMat,
      );
      star.scale.y = 1.45;
      scene.add(star);
      return star;
    });

    const resize = (): void => {
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the whole plush (hat included) inside short/wide stages.
      const fitH = 2.78;
      const fitW = 3.1;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const dist = Math.max(fitH / 2 / tanHalf, fitW / 2 / (tanHalf * camera.aspect));
      camera.position.set(0.55, 1.7, dist);
      camera.lookAt(0, 0.9, 0);
      camera.updateProjectionMatrix();
    };

    const animAt = (t: number): PlushAnimationState =>
      isVictory ? 'cheer' : t < 0.3 ? 'hurt' : 'dizzy';

    function renderFrame(t: number, dt: number): void {
      animatePlushShowcase(rig, animAt(t), t, Math.max(dt, 0.0001), 0.16);

      // Stars orbit the head during the dizzy cycle (fade in its rest beat).
      let starAlpha = 0;
      if (isVictory) {
        starAlpha = 0.9;
      } else if (t >= 0.3) {
        const cycleT = (t - 0.3) % 2.0;
        starAlpha = clamp01(cycleT / 0.2) * (1 - clamp01((cycleT - 1.45) / 0.3));
      }
      if (reducedMotion && !isVictory) starAlpha = 0.85;
      starMat.opacity = starAlpha;
      stars.forEach((star, i) => {
        const a = t * 4.4 + (i * Math.PI * 2) / 3;
        star.visible = starAlpha > 0.02;
        star.position.set(
          Math.cos(a) * 0.8,
          1.96 + Math.sin(a) * 0.15,
          0.18 + Math.sin(a) * 0.4,
        );
        star.rotation.y = t * 5 + i;
        const s = (0.82 + Math.sin(a) * 0.22) * (0.6 + starAlpha * 0.4);
        star.scale.set(s, s * 1.45, s);
      });

      renderer.render(scene, camera);
    }

    // Static frame (probe freeze / reduced motion): step the existing
    // showcase animation forward in small increments to the target time.
    const renderStatic = (target: number): void => {
      const step = 1 / 30;
      for (let t = 0; t < target; t += step) {
        animatePlushShowcase(rig, animAt(t), t, step, 0.16);
      }
      renderFrame(target, step);
    };
    const staticTime = freezeTime ?? (isVictory ? 0.42 : 1.1);

    resize();
    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (freezeTime !== null || reducedMotion) renderStatic(staticTime);
    });
    resizeObserver.observe(mount);

    let frameId = 0;
    if (freezeTime !== null || reducedMotion) {
      renderStatic(staticTime);
      frameId = requestAnimationFrame(() => renderStatic(staticTime));
    } else {
      let last = performance.now();
      const start = last;
      const loop = (now: number): void => {
        frameId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;
        renderFrame((now - start) / 1000, dt);
      };
      frameId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      scene.remove(rig.root);
      rig.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      plushTextures.dispose();
      shadowTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Rebuild only when the shown character/look/outcome changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isVictory,
    characterId,
    look.costume,
    look.headwear,
    look.accessory,
    look.bodyColor,
    look.faceColor,
    look.eyeColor,
    look.costumeColor,
    look.accessoryColor,
    look.expression,
  ]);

  return (
    <div
      ref={mountRef}
      className={`end-stage ${isVictory ? 'is-victory' : 'is-defeat'}`}
      aria-hidden="true"
      data-testid="end-plush-stage"
      data-character={characterId}
      data-costume={look.costume}
      data-headwear={look.headwear}
      data-accessory={look.accessory}
      data-anim={isVictory ? 'cheer' : 'dizzy'}
    />
  );
}
