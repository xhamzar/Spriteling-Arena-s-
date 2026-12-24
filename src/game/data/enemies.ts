import type { EnemyDefinition } from '../types';
import { ENEMY_ARCHETYPE_REGISTRY, getEnemyArchetypeById } from './enemyData';

export const ENEMY_REGISTRY: Record<string, EnemyDefinition> = ENEMY_ARCHETYPE_REGISTRY;

export function getEnemyById(id: string): EnemyDefinition {
  return getEnemyArchetypeById(id);
}
