import type { ThreeLib } from './renderer.ts';
import type { MeshItem } from '../../core/mesh.ts';
import { meshGeometry } from '../../core/mesh-geometry.ts';
import { meshAttributes } from '../../core/glsl-mesh.ts';

export function solidGeometry(THREE: ThreeLib, kind: MeshItem['geometry'], cap: number, silhouette?: boolean) {
  const geometry = new THREE.InstancedBufferGeometry();
  if (silhouette) geometry.userData.silhouette = true;
  const points = new THREE.InterleavedBuffer(meshGeometry(kind, silhouette), 6);
  const pos = new THREE.InterleavedBufferAttribute(points, 3, 0);
  geometry.setAttribute('position', pos);
  geometry.setAttribute('aPoint', pos);
  geometry.setAttribute('aSmooth', new THREE.InterleavedBufferAttribute(points, 3, 3));
  const data = new Float32Array(cap * 12);
  const buffer = new THREE.InstancedInterleavedBuffer(data, 12, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 3; i++) geometry.setAttribute(meshAttributes[i + 2]!, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
  geometry.instanceCount = 1;
  geometry.userData.meshKind = kind;
  return { geometry, data, buffer, cap };
}
