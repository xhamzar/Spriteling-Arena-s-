import type { ElementType } from '../types';

export interface SignatureSkillDefinition {
  id: string;
  spritelingId: string;
  element: ElementType;
  name: string;
  shortLabel: string;
  cooldownSeconds: number;
  windupDuration: number;
  damageMultiplier: number;
  radius: number;
  primaryColor: number;
  secondaryColor: number;
  colorHex: string;
  healPct?: number;
  applyBurnDps?: number;
  applySlowPct?: number;
  knockbackStrength: number;
  vfxStyle: 'meteor' | 'vortex' | 'quake' | 'lightning' | 'cyclone' | 'nova' | 'bloom' | 'eclipse';
}

export const SIGNATURE_SKILLS: Record<string, SignatureSkillDefinition> = {
  ignis: {
    id: 'supernova_meteor',
    spritelingId: 'ignis',
    element: 'Fire',
    name: 'Supernova Meteor',
    shortLabel: 'Meteor',
    cooldownSeconds: 7.5,
    windupDuration: 0.42,
    damageMultiplier: 3.15,
    radius: 4.8,
    primaryColor: 0xff621a,
    secondaryColor: 0xffe066,
    colorHex: '#ff6a2b',
    applyBurnDps: 14,
    knockbackStrength: 9.5,
    vfxStyle: 'meteor',
  },
  aqualis: {
    id: 'tidal_maelstrom',
    spritelingId: 'aqualis',
    element: 'Water',
    name: 'Tidal Maelstrom',
    shortLabel: 'Maelstrom',
    cooldownSeconds: 8.0,
    windupDuration: 0.42,
    damageMultiplier: 2.55,
    radius: 5.0,
    primaryColor: 0x2d9cff,
    secondaryColor: 0xaef6ff,
    colorHex: '#4da3ff',
    healPct: 0.24,
    knockbackStrength: 7.8,
    vfxStyle: 'vortex',
  },
  terron: {
    id: 'quake_monolith',
    spritelingId: 'terron',
    element: 'Earth',
    name: 'Quake Monolith',
    shortLabel: 'Quake',
    cooldownSeconds: 8.5,
    windupDuration: 0.46,
    damageMultiplier: 2.9,
    radius: 5.2,
    primaryColor: 0xd49a4a,
    secondaryColor: 0x62d672,
    colorHex: '#c89452',
    applySlowPct: 0.4,
    knockbackStrength: 10.5,
    vfxStyle: 'quake',
  },
  voltix: {
    id: 'stormbreaker_bolt',
    spritelingId: 'voltix',
    element: 'Lightning',
    name: 'Stormbreaker Bolt',
    shortLabel: 'Bolt',
    cooldownSeconds: 6.8,
    windupDuration: 0.36,
    damageMultiplier: 3.35,
    radius: 4.6,
    primaryColor: 0xffdf42,
    secondaryColor: 0x7ef3ff,
    colorHex: '#ffd147',
    knockbackStrength: 8.6,
    vfxStyle: 'lightning',
  },
  zephyra: {
    id: 'cyclone_tempest',
    spritelingId: 'zephyra',
    element: 'Wind',
    name: 'Cyclone Tempest',
    shortLabel: 'Cyclone',
    cooldownSeconds: 7.0,
    windupDuration: 0.38,
    damageMultiplier: 2.75,
    radius: 5.4,
    primaryColor: 0x68f0be,
    secondaryColor: 0xffffff,
    colorHex: '#7ad4b6',
    knockbackStrength: 11.2,
    vfxStyle: 'cyclone',
  },
  glacius: {
    id: 'glacial_nova',
    spritelingId: 'glacius',
    element: 'Ice',
    name: 'Glacial Nova',
    shortLabel: 'Nova',
    cooldownSeconds: 7.8,
    windupDuration: 0.42,
    damageMultiplier: 2.7,
    radius: 5.3,
    primaryColor: 0x66c2ff,
    secondaryColor: 0xe6f8ff,
    colorHex: '#8ad4ff',
    applySlowPct: 0.52,
    knockbackStrength: 7.5,
    vfxStyle: 'nova',
  },
  naturia: {
    id: 'starbloom_sanctuary',
    spritelingId: 'naturia',
    element: 'Nature',
    name: 'Starbloom Sanctuary',
    shortLabel: 'Bloom',
    cooldownSeconds: 8.2,
    windupDuration: 0.42,
    damageMultiplier: 2.45,
    radius: 5.2,
    primaryColor: 0x63e86f,
    secondaryColor: 0xffe875,
    colorHex: '#6fc257',
    healPct: 0.3,
    knockbackStrength: 6.8,
    vfxStyle: 'bloom',
  },
  umbra: {
    id: 'eclipse_cataclysm',
    spritelingId: 'umbra',
    element: 'Shadow',
    name: 'Eclipse Cataclysm',
    shortLabel: 'Eclipse',
    cooldownSeconds: 7.6,
    windupDuration: 0.44,
    damageMultiplier: 3.4,
    radius: 5.1,
    primaryColor: 0x9b4dff,
    secondaryColor: 0xff5ec0,
    colorHex: '#b366ff',
    knockbackStrength: 9.8,
    vfxStyle: 'eclipse',
  },
};

export function getSignatureSkill(spritelingId: string): SignatureSkillDefinition {
  return SIGNATURE_SKILLS[spritelingId] ?? SIGNATURE_SKILLS.ignis;
}
