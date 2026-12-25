export type CostumeId =
  | 'base'
  | 'classic'
  | 'fox_hoodie'
  | 'pajamas'
  | 'wizard_robe'
  | 'knight_armor'
  | 'frog_cape'
  | 'winter_parka';

export type HeadwearId =
  | 'none'
  | 'cat_ears'
  | 'crown'
  | 'wizard_hat'
  | 'leaf_sprout'
  | 'star_halo'
  | 'winter_hood';

export type AccessoryId =
  | 'none'
  | 'scarf'
  | 'glasses'
  | 'headphones'
  | 'backpack'
  | 'satchel'
  | 'star_badge';

export type ExpressionId =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'sleepy'
  | 'surprised'
  | 'excited';

export type EffectId =
  | 'none'
  | 'elemental_aura'
  | 'floating_particles'
  | 'walking_trail'
  | 'idle_sparkles'
  | 'victory_confetti';

export type PlushAnimationState =
  | 'idle'
  | 'bounce'
  | 'walk'
  | 'run'
  | 'jump'
  | 'attack'
  | 'hurt'
  | 'sleep'
  | 'dance'
  | 'victory'
  | 'roll'
  | 'spin'
  | 'backflip'
  | 'dashslide'
  | 'wave'
  | 'bow'
  | 'sit'
  | 'stretch'
  | 'dizzy'
  | 'cheer';

export interface CharacterCustomization {
  costume: CostumeId;
  headwear: HeadwearId;
  accessory: AccessoryId;
  bodyColor: string;
  faceColor: string;
  eyeColor: string;
  costumeColor: string;
  accessoryColor: string;
  expression: ExpressionId;
  effect: EffectId;
}

export type RarityTier = 'Common' | 'Rare' | 'Epic';

export interface CatalogItem<T extends string> {
  id: T;
  name: string;
  description: string;
  accentHex: string;
  rarity: RarityTier;
}

export const COSTUME_CATALOG: CatalogItem<CostumeId>[] = [
  { id: 'base', name: 'Base', description: 'Plain spriteling, no costume at all', accentHex: '#f5e4cb', rarity: 'Common' },
  { id: 'classic', name: 'Classic', description: 'Signature hood, elemental scarf & gold pendant', accentHex: '#f5e4cb', rarity: 'Common' },
  { id: 'fox_hoodie', name: 'Fox Hoodie', description: 'Red fox hood capelet with paw tips', accentHex: '#d83a32', rarity: 'Epic' },
  { id: 'pajamas', name: 'Pajamas', description: 'Pink & blue star-print sleep onesie', accentHex: '#8fc7f2', rarity: 'Common' },
  { id: 'wizard_robe', name: 'Wizard Robe', description: 'Purple robe, gold trim, moons & stars', accentHex: '#5b2ea6', rarity: 'Epic' },
  { id: 'knight_armor', name: 'Knight', description: 'Steel helm, pauldrons & red cape', accentHex: '#c93a3a', rarity: 'Rare' },
  { id: 'frog_cape', name: 'Forest Frog', description: 'Frog hood & leaf-panel poncho', accentHex: '#58a83c', rarity: 'Rare' },
  { id: 'winter_parka', name: 'Snow Parka', description: 'Blue quilted parka, white fur trim', accentHex: '#4f9be0', rarity: 'Rare' },
];

export const HEADWEAR_CATALOG: CatalogItem<HeadwearId>[] = [
  { id: 'none', name: 'Element Ears', description: 'Natural mascot ears', accentHex: '#f5e4cb', rarity: 'Common' },
  { id: 'cat_ears', name: 'Cat Ears', description: 'Soft rounded plush cat ears', accentHex: '#f29cb8', rarity: 'Rare' },
  { id: 'crown', name: 'Mini Crown', description: 'Golden toy royalty crown', accentHex: '#f5bd42', rarity: 'Epic' },
  { id: 'wizard_hat', name: 'Star Hat', description: 'Pointed velvet magic hat', accentHex: '#6d47ab', rarity: 'Rare' },
  { id: 'leaf_sprout', name: 'Sprout', description: 'Fresh twin meadow leaves', accentHex: '#66c456', rarity: 'Common' },
  { id: 'star_halo', name: 'Star Halo', description: 'Hovering golden charm ring', accentHex: '#ffe066', rarity: 'Epic' },
  { id: 'winter_hood', name: 'Fluff Trim', description: 'Cozy fleece ear puffs', accentHex: '#a5d2f5', rarity: 'Common' },
];

export const ACCESSORY_CATALOG: CatalogItem<AccessoryId>[] = [
  { id: 'scarf', name: 'Scarf', description: 'Cozy scarf with gold charm', accentHex: '#d83a32', rarity: 'Common' },
  { id: 'glasses', name: 'Glasses', description: 'Cute round designer frames', accentHex: '#353a4a', rarity: 'Rare' },
  { id: 'headphones', name: 'Headphones', description: 'Chunky soft studio cans', accentHex: '#6ec4ff', rarity: 'Rare' },
  { id: 'backpack', name: 'Backpack', description: 'Mini explorer pack', accentHex: '#c4834b', rarity: 'Rare' },
  { id: 'satchel', name: 'Side Bag', description: 'Tiny crossbody pouch', accentHex: '#9c6e44', rarity: 'Common' },
  { id: 'star_badge', name: 'Star Badge', description: 'Polished golden pin', accentHex: '#f5bd42', rarity: 'Epic' },
  { id: 'none', name: 'None', description: 'Clean mascot silhouette', accentHex: '#9098ab', rarity: 'Common' },
];

export const EXPRESSION_CATALOG: CatalogItem<ExpressionId>[] = [
  { id: 'happy', name: 'Happy', description: 'Gentle mascot smile', accentHex: '#ff9fb2', rarity: 'Common' },
  { id: 'excited', name: 'Excited', description: 'Wide bright smile', accentHex: '#ffd15c', rarity: 'Rare' },
  { id: 'surprised', name: 'Surprised', description: 'Cute round gasp', accentHex: '#8bd3ff', rarity: 'Common' },
  { id: 'sleepy', name: 'Sleepy', description: 'Cozy drowsy blink', accentHex: '#b3a3f5', rarity: 'Rare' },
  { id: 'angry', name: 'Pouty', description: 'Tiny fierce brows', accentHex: '#ff7066', rarity: 'Rare' },
  { id: 'sad', name: 'Shy', description: 'Soft downturned smile', accentHex: '#8fa9cc', rarity: 'Common' },
];

export const EFFECT_CATALOG: CatalogItem<EffectId>[] = [
  { id: 'elemental_aura', name: 'Aura Ring', description: 'Soft glowing elemental halo', accentHex: '#ff9944', rarity: 'Rare' },
  { id: 'floating_particles', name: 'Spark Motes', description: 'Drifting elemental particles', accentHex: '#ffd466', rarity: 'Common' },
  { id: 'idle_sparkles', name: 'Orbit Stars', description: 'Tiny hovering star charms', accentHex: '#9be7ff', rarity: 'Epic' },
  { id: 'walking_trail', name: 'Step Puffs', description: 'Soft puffs when moving', accentHex: '#f2c1df', rarity: 'Rare' },
  { id: 'victory_confetti', name: 'Confetti', description: 'Celebration sparkle burst', accentHex: '#66db6e', rarity: 'Epic' },
  { id: 'none', name: 'None', description: 'Clean natural plush look', accentHex: '#9098ab', rarity: 'Common' },
];

export const BODY_SWATCHES = [
  '#f5e4cb', // Cream (Ignis)
  '#64a8e8', // Sky Blue (Aqualis)
  '#9c8062', // Warm Brown (Terron)
  '#f2c94c', // Sunny Gold (Voltix)
  '#f2efe9', // Cloud White (Zephyra)
  '#b4d6f5', // Frost Blue (Glacius)
  '#78bd62', // Meadow Green (Naturia)
  '#684599', // Twilight Purple (Umbra)
  '#f7b7c8', // Blossom Pink
  '#ffb078', // Soft Peach
];

export const FACE_SWATCHES = [
  '#fff3e0',
  '#ffffff',
  '#f7e5cf',
  '#e8f3ff',
  '#f3eaff',
  '#ffe8e8',
];

export const EYE_SWATCHES = [
  '#19161f',
  '#2d3561',
  '#4f2759',
  '#295240',
  '#5e3424',
  '#303847',
];

export const COSTUME_SWATCHES = [
  '#f5e4cb',
  '#d93829',
  '#4c94e6',
  '#8c4de0',
  '#f09230',
  '#5bc269',
  '#e86fa0',
  '#3b4764',
];

export const ACCESSORY_SWATCHES = [
  '#d93829',
  '#f5bd42',
  '#4c94e6',
  '#5bc269',
  '#8c4de0',
  '#f2ede4',
  '#353a4a',
  '#ff85a2',
];

export const PLUSH_ANIMATION_OPTIONS: Array<{ id: PlushAnimationState; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'jump', label: 'Jump' },
  { id: 'attack', label: 'Attack' },
  { id: 'hurt', label: 'Hurt' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'dance', label: 'Dance' },
  { id: 'victory', label: 'Victory' },
  { id: 'roll', label: 'Roll' },
  { id: 'spin', label: 'Spin' },
  { id: 'backflip', label: 'Backflip' },
  { id: 'dashslide', label: 'Dash Slide' },
  { id: 'wave', label: 'Wave' },
  { id: 'bow', label: 'Bow' },
  { id: 'sit', label: 'Sit' },
  { id: 'stretch', label: 'Stretch' },
  { id: 'dizzy', label: 'Dizzy' },
  { id: 'cheer', label: 'Cheer' },
];

export const CUSTOMIZATION_STORAGE_KEY = 'spriteling_arena_customizations_v1';

const COSTUME_IDS: ReadonlySet<string> = new Set(COSTUME_CATALOG.map((c) => c.id));

export function loadSavedCustomizations(): Record<string, CharacterCustomization> {
  try {
    const raw = window.localStorage.getItem(CUSTOMIZATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    // Old saves stay valid; an unknown costume id falls back to Classic
    // instead of rendering a broken look. 'base' round-trips as-is.
    for (const look of Object.values(parsed) as Array<Partial<CharacterCustomization>>) {
      if (look && typeof look === 'object' && !COSTUME_IDS.has(look.costume ?? '')) {
        look.costume = 'classic';
      }
    }
    return parsed;
  } catch {
    return {};
  }
}

export function saveCustomizations(map: Record<string, CharacterCustomization>): void {
  try {
    window.localStorage.setItem(CUSTOMIZATION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}
