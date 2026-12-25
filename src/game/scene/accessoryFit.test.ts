import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { CharacterCustomization } from '../data/customization';
import { buildModularPlushRig } from './plushRigBuilder';
import type { PlushTextureSet } from './plushTextures';

// v29 regression: pivotizeSlot used to read the lift back from
// slot.position.y, so the SECOND customization rebuild shifted every
// accessory up by the pivot height (glasses over the head, satchel
// strap as a giant vertical ring). Rebuilding the same look repeatedly
// must keep every accessory/headwear exactly in place, on all
// characters and the Base/Pajamas fits.

const stubTextures = {
  fleeceBump: new THREE.Texture(),
  fleeceRoughness: new THREE.Texture(),
  cheekBlush: new THREE.Texture(),
  dispose: () => {},
} as unknown as PlushTextureSet;

const CHARACTERS = ['ignis', 'aqualis', 'terron', 'voltix', 'zephyra', 'glacius', 'naturia', 'umbra'];
const ACCESSORIES: CharacterCustomization['accessory'][] = [
  'scarf', 'glasses', 'headphones', 'backpack', 'satchel', 'star_badge',
];
const HEADWEAR: CharacterCustomization['headwear'][] = [
  'cat_ears', 'crown', 'wizard_hat', 'leaf_sprout', 'star_halo', 'winter_hood',
];

function cfg(over: Partial<CharacterCustomization>): CharacterCustomization {
  return {
    costume: 'pajamas',
    headwear: 'none',
    accessory: 'none',
    bodyColor: '#f5e4cb',
    faceColor: '#fff3e0',
    eyeColor: '#19161f',
    costumeColor: '#8fc7f2',
    accessoryColor: '#d93829',
    expression: 'happy',
    effect: 'none',
    ...over,
  };
}

function slotBox(slot: THREE.Group): THREE.Box3 {
  slot.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(slot);
}

function assertSameBox(a: THREE.Box3, b: THREE.Box3, label: string): void {
  for (const axis of ['x', 'y', 'z'] as const) {
    assert.ok(Math.abs(a.min[axis] - b.min[axis]) < 0.01, `${label}: min.${axis} ${a.min[axis]} -> ${b.min[axis]}`);
    assert.ok(Math.abs(a.max[axis] - b.max[axis]) < 0.01, `${label}: max.${axis} ${a.max[axis]} -> ${b.max[axis]}`);
  }
}

test('accessories stay put across repeated customization rebuilds', () => {
  for (const id of CHARACTERS) {
    for (const costume of ['base', 'pajamas'] as const) {
      const rig = buildModularPlushRig(id, cfg({ costume }), stubTextures, new THREE.Texture() as THREE.CanvasTexture);
      for (const accessory of ACCESSORIES) {
        const look = cfg({ costume, accessory });
        rig.applyCustomization(id, look);
        const first = slotBox(rig.accessorySlot);
        // Cycle through other items like the studio does, then back.
        rig.applyCustomization(id, cfg({ costume, accessory: 'glasses', headwear: 'star_halo' }));
        rig.applyCustomization(id, cfg({ costume, accessory: 'satchel' }));
        rig.applyCustomization(id, look);
        const again = slotBox(rig.accessorySlot);
        if (accessory === 'scarf' && costume !== 'base') {
          // Costumes wear their own neck piece; scarf accessory is suppressed.
          assert.ok(first.isEmpty() && again.isEmpty(), `${id}/${costume}/scarf should be suppressed`);
          continue;
        }
        assertSameBox(first, again, `${id}/${costume}/${accessory}`);
        assert.ok(!first.isEmpty(), `${id}/${costume}/${accessory}: empty`);
      }
      rig.dispose();
    }
  }
});

test('headwear stays put across repeated customization rebuilds', () => {
  for (const costume of ['base', 'pajamas', 'classic', 'fox_hoodie'] as const) {
    const rig = buildModularPlushRig('ignis', cfg({ costume }), stubTextures, new THREE.Texture() as THREE.CanvasTexture);
    for (const headwear of HEADWEAR) {
      const look = cfg({ costume, headwear });
      rig.applyCustomization('ignis', look);
      const first = slotBox(rig.headwearSlot);
      rig.applyCustomization('ignis', cfg({ costume, headwear: 'crown', accessory: 'glasses' }));
      rig.applyCustomization('ignis', look);
      assertSameBox(first, slotBox(rig.headwearSlot), `${costume}/${headwear}`);
    }
    rig.dispose();
  }
});

test('accessory anchors sit on the body, not floating or sunk', () => {
  const rig = buildModularPlushRig('ignis', cfg({}), stubTextures, new THREE.Texture() as THREE.CanvasTexture);
  const center = (accessory: CharacterCustomization['accessory'], costume: CharacterCustomization['costume'] = 'pajamas') => {
    rig.applyCustomization('ignis', cfg({ costume, accessory }));
    rig.applyCustomization('ignis', cfg({ costume, accessory })); // rebuild path
    return slotBox(rig.accessorySlot).getCenter(new THREE.Vector3());
  };
  // Glasses centred on the bead eyes (y 1.16), in front of the face.
  const glasses = center('glasses');
  assert.ok(Math.abs(glasses.y - 1.18) < 0.06, `glasses y=${glasses.y}`);
  assert.ok(glasses.z > 0.3, `glasses z=${glasses.z}`);
  // Scarf wraps the neck on Base.
  const scarf = center('scarf', 'base');
  assert.ok(scarf.y > 0.55 && scarf.y < 0.95, `scarf y=${scarf.y}`);
  // Headphones hug the head sides, band over the crown.
  const phones = center('headphones');
  assert.ok(phones.y > 1.25 && phones.y < 1.6, `headphones y=${phones.y}`);
  // Backpack on the back, satchel at the hip, badge on the chest.
  const pack = center('backpack');
  assert.ok(pack.z < -0.7 && pack.y > 0.55 && pack.y < 0.95, `backpack ${pack.toArray()}`);
  const satchel = center('satchel');
  assert.ok(satchel.y > 0.5 && satchel.y < 1.05, `satchel y=${satchel.y}`);
  const badge = center('star_badge');
  assert.ok(badge.z > 0.55 && badge.y > 0.5 && badge.y < 0.85, `badge ${badge.toArray()}`);
  // Star halo: small horizontal ring above the head.
  rig.applyCustomization('ignis', cfg({ headwear: 'star_halo' }));
  rig.applyCustomization('ignis', cfg({ headwear: 'star_halo' }));
  const halo = slotBox(rig.headwearSlot);
  const haloSize = halo.getSize(new THREE.Vector3());
  assert.ok(halo.min.y > 1.85, `halo minY=${halo.min.y}`);
  assert.ok(haloSize.y < 0.2 && haloSize.x > 0.7 && haloSize.x < 1.15, `halo size=${haloSize.toArray()}`);
  rig.dispose();
});
