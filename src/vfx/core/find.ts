// Finding effects by words: the one resolver every OpenVFX search uses. Given search rows (the registry's effects),
// links (keywords answered by an effect or a pair, judged or compiled, each with a probability p) and a query, it
// ranks what matches and turns the words that name a colour, an art style (theme), an element or one of the effect's
// variants into play options. Pure: no DOM, no fetch, no files.
//
//   rank(rows, 'red explosion', { input })         -> matches, best first, each with p, q, why and its options
//   buildIndex(rows, { links, kinds, aliases })    -> the postings a split keyword index is written from
//   findIndexed('red explosion', store)            -> the same ranking read from a split index through store.get()
//   playOptions(match, { x, y }, THEMES, ELEMENTS) -> the object to hand to vfx.play(match.effect, ...)
//
// Ranking: p * q with an ordering weight for specificity (see specificity below), then the most query words, the
// highest score and the effect whose id says least. The weight never changes the reported probability or quality. An effect
// found by its own words has p = PRIORS.own times the square of how strongly they matched; a link has the p its judge or compile
// rule is calibrated to. A word scores by where it appears: id and title 10, find phrases 8, events and category 6,
// part, parameter and variant names 4, the description and variant notes 2; a link's keywords 10 and its context
// words (family, domain) 4. A synonym scores 0.7 of what its target scores. The whole query equal to an id, an alias,
// a title, a find phrase or a link keyword counts as matching every word at 10, and adds 100 for an id or alias, 20
// for the others (with two extra levels for primary keywords). Chinese runs match find.zh phrases: the same phrase 10, one inside the other 8, a shared pair of
// characters 3. Colour and art-style words are styling, not subject: "red explosion" searches "explosion". When
// the best literal hit is weak, the nearest kind's lead can answer instead at a low p. The same styling applies.
//
// tools/vfx.mjs carries a copy of this ranking (it is downloaded alone and imports nothing). Change both together.

import type { ContextFit, Fit, Profile } from './context.ts';

/** Search can name a theme alongside the player's context, without importing a theme object. */
export type SearchProfile = Profile & { theme?: string };
export interface FindOptions {
  /** Prefer this language. Omit to detect scripts and compare vocabulary coverage. */
  lang?: string;
  limit?: number;
  /** Only an explicit profile enables fit ranking. An empty one checks the theme of each play. */
  profile?: SearchProfile;
  /** Theme id to use with a profile, overriding its theme and the words or link. */
  theme?: string | { id: string };
}
export type SearchFit = ContextFit & { themes?: Readonly<Record<string, Fit>> };
type FitTable = Readonly<Record<string, SearchFit>>;

/** Version of the search keys and the split index layout. Keep v1 readable: exact phrase weights are still ordinary numeric postings. */
export const FIND_FORMAT = 1;
/** The CLI strong-match threshold in keywords/required.json. */
export const WEAK_P = 0.5;

/** Words players and agents use that the effects' own phrases may not. */
export const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  boom: ['explosion'], explode: ['explosion'], bomb: ['explosion'], grenade: ['explosion'], kaboom: ['explosion'],
  coin: ['coin', 'pickup'], money: ['coin'], gold: ['coin'], loot: ['pickup'], gem: ['coin'], score: ['coin'],
  hit: ['impact'], damage: ['impact'], punch: ['impact'], sword: ['slash'], blade: ['slash'], attack: ['slash'],
  bullet: ['projectile'], gun: ['projectile'], missile: ['projectile'], arrow: ['projectile'], spell: ['projectile', 'lightning'],
  health: ['heal'], hp: ['heal'], potion: ['heal'], electric: ['lightning'], electricity: ['lightning'], shock: ['lightning'],
  teleport: ['portal'], gate: ['portal'], barrier: ['shield'], protect: ['shield'], armor: ['shield'], armour: ['shield'],
  wipe: ['transition'], fade: ['transition'], scene: ['transition'], storm: ['rain', 'lightning'], water: ['rain'],
  爆炸: ['explosion'], 爆: ['explosion'], 金币: ['coin'], 硬币: ['coin'], 钱: ['coin'], 拾取: ['pickup'], 打击: ['impact'],
  命中: ['impact'], 受伤: ['impact'], 刀: ['slash'], 剑: ['slash'], 斩: ['slash'], 子弹: ['projectile'], 射击: ['projectile'],
  治疗: ['heal'], 加血: ['heal'], 闪电: ['lightning'], 雷: ['lightning'], 护盾: ['shield'], 传送: ['portal'], 雨: ['rain'],
  转场: ['transition'], 过场: ['transition'],
};

/** Colour words and the colour each asks for. */
export const COLOR_WORDS: Readonly<Record<string, string>> = {
  red: '#ff3030', orange: '#ff8800', yellow: '#ffff00', gold: '#ffd700', green: '#22dd55',
  cyan: '#00ffff', blue: '#0080ff', violet: '#8800ff', purple: '#9800ff', pink: '#ff66c4',
  white: '#ffffff', black: '#000000', silver: '#c0c0c0', teal: '#00b3b3', magenta: '#ff00ff',
  brown: '#99552b', grey: '#888888', gray: '#888888',
  golden: '#ffd700', lime: '#bfff00', amber: '#ffbf00', turquoise: '#40e0d0', aqua: '#00ffff',
};
/** Words that ask for an art style by another name. */
export const THEME_ALIASES: Readonly<Record<string, string>> = { cartoon: 'toon', pixelated: 'pixel' };
/** Words that ask for an element by another name. */
export const ELEMENT_ALIASES: Readonly<Record<string, string>> = {
  electric: 'lightning', electrical: 'lightning', electricity: 'lightning', fiery: 'fire', flaming: 'fire',
  icy: 'ice', frost: 'ice', frozen: 'ice', toxic: 'poison', magical: 'arcane',
};
// Material vocabulary is intentionally separate from the installed element ids. For now use the closest
// available element, or a tint on a non-elemental lead. Never send an unrecognised material option to play.
const MATERIALS: Readonly<Record<string, { element: string; tint: string }>> = {
  fire: { element: 'fire', tint: '#ff881a' }, smoke: { element: 'shadow', tint: '#999999' },
  sparks: { element: 'lightning', tint: '#ffcc55' }, electricity: { element: 'lightning', tint: '#aa99ff' },
  ice: { element: 'ice', tint: '#99eeff' }, water: { element: 'water', tint: '#3399ff' },
  steam: { element: 'water', tint: '#dceeff' }, dust: { element: 'earth', tint: '#ca9966' },
  poison: { element: 'poison', tint: '#99dd22' }, holy: { element: 'holy', tint: '#ffdd77' },
  shadow: { element: 'shadow', tint: '#7755aa' }, blood: { element: 'blood', tint: '#cc1122' },
};
const own = <T>(map: Readonly<Record<string, T>>, key: string): T | undefined => (Object.hasOwn(map, key) ? map[key] : undefined);
function materialId(word: string): string | undefined {
  const id = own(ELEMENT_ALIASES, word) ?? word;
  return id === 'lightning' ? 'electricity' : Object.hasOwn(MATERIALS, id) ? id : undefined;
}
function materialOf(all: readonly string[]): string | undefined {
  for (const word of all) {
    const id = materialId(word);
    if (id) return id;
  }
  return undefined;
}

// Multipliers are play options, not effect parameters. Direction assumes a screen with y increasing down.
const MANNER: Readonly<Record<string, PlainStyle>> = {
  tiny: { scale: 0.35 }, small: { scale: 0.65 }, big: { scale: 1.5 }, huge: { scale: 2 }, giant: { scale: 2.5 },
  slow: { speed: 0.5 }, fast: { speed: 1.6 }, quick: { speed: 2 }, lingering: { speed: 0.4 },
  faint: { intensity: 0.45, opacity: 0.5 }, soft: { intensity: 0.7, edge: 0.8 }, intense: { intensity: 1.6 }, violent: { intensity: 2 },
  sparse: { density: 0.4 }, dense: { density: 1.8 }, wide: { stretch: [1, 1.6] }, narrow: { stretch: [1, 0.55] },
  upward: { rotation: -Math.PI / 2 }, downward: { rotation: Math.PI / 2 }, leftward: { rotation: Math.PI }, rightward: { rotation: 0 },
  clockwise: { spin: 2 }, counterclockwise: { spin: -2 },
};
const manner = (w: string): boolean => Object.hasOwn(MANNER, w);

// ---------------------------------------------------------------- game events

/**
 * Ways to say that something happened, for every event of events/vocabulary.ts (the test keeps the two in step; this
 * file is embedded alone, so it cannot import it). Phrases are split by '|'. An event without a phrase is one whose
 * only words are ordinary subjects ("rain", "portal"): searching those words already finds it.
 */
export const EVENT_WORDS: Readonly<Record<string, string>> = {
  'hit.light': 'hit|hits|struck', 'hit.heavy': 'hit|hits|struck|smack|wallop', 'hit.crit': 'crit|critical hit',
  'hit.blocked': 'parry|parried|deflect|deflected|blocked', 'hit.miss': 'dodged|evade|evaded',
  'bullet.impact': 'ricochet', 'attack.slash': 'slash|slashes|slashing', 'attack.melee': 'melee', 'attack.heavy': 'heavy attack',
  'attack.shoot': 'shoot|shoots|shooting', 'projectile.fire': 'launch|launched|fires a', 'spell.cast': 'cast|casts|casting',
  'spell.lightning': '', 'strike.lightning': '', 'explode.small': 'explode|explodes|exploding|detonate|detonates|blow up|blows up',
  'explode.large': 'explode|explodes|exploding|detonate|detonates|blow up|blows up', 'barrel.explode': '',
  'attack.warning': 'telegraph|incoming attack', spawn: 'spawn|spawns|spawned|spawning|appears',
  'spawn.enemy': 'enemy spawn|enemy spawns|enemy appears', 'spawn.portal': '',
  'death.enemy': 'dies|died|dying|death|killed|kill|slain|defeated|perish|perishes', 'death.boss': 'boss dies|boss death|boss killed|boss defeated',
  'player.hurt': 'hurt|hurts|damaged|wounded|injured|take damage|takes damage|taking damage',
  'player.lowhealth': 'low health|low hp|near death', 'player.death': 'player dies|player death|you died|you die',
  respawn: 'respawn|respawns|respawning|revive|revived|resurrect|resurrection', 'enemy.alert': 'alerted|enemy spots|spotted',
  'enemy.lost': 'loses sight|loses track', heal: 'heal|heals|healed|healing|recover|recovers|restore health',
  'buff.regen': 'regen|regenerate|regeneration', 'buff.defense': 'defence up|defense up', 'buff.attack': 'attack up|enrage|enraged',
  'buff.speed': 'speed up|speed boost|haste', 'buff.luck': 'luck up', 'debuff.poison': 'poisoned', 'debuff.slow': 'slowed',
  'debuff.burn': 'set on fire|catches fire', 'debuff.freeze': 'frozen solid|freezes', 'debuff.stun': 'stunned',
  'debuff.sleep': 'asleep|falls asleep', 'debuff.confuse': 'confused', 'debuff.charm': 'charmed', 'debuff.silence': 'silenced',
  'debuff.curse': 'cursed', 'debuff.bleed': 'bleeding', 'debuff.blind': 'blinded', 'debuff.petrify': 'petrified|turned to stone',
  'debuff.clear': 'cleanse|cleansed|purify', 'shield.on': 'shield up', 'shield.hit': 'shield hit', 'shield.break': 'shield break|shield breaks',
  invincible: 'invincible|invulnerable', levelup: 'level up|levels up|levelup|leveled up|rank up', 'charge.gather': 'charging up|charge up',
  'charge.release': 'charged release', absorb: 'absorb|absorbs|absorbing', graze: 'graze|near miss',
  'pickup.coin': 'pickup|pick up|picked up|collect|collects|collected|collecting|obtain|acquire',
  'pickup.gem': 'pickup|pick up|picked up|collect|collects|collected|collecting|obtain|acquire',
  'pickup.health': 'health pickup', 'pickup.item': 'pickup|pick up|picked up|collect|collects|collected|collecting|obtain|acquire',
  'pickup.key': 'pickup|pick up|picked up|collect|collects|collected|collecting|obtain|acquire',
  'pickup.powerup': 'power up|powerup', 'score.gain': 'bank|banks|banked|banking|deposit|deposits|deposited|deliver|delivers|delivered|delivery|cash in|cashed in|turn in|score points|points scored',
  combo: 'combo', 'chest.open': 'open chest|chest opens|opening chest', 'reward.big': 'reward|jackpot|bank|banked|banking|deposit|deposited|cash in|cashed in',
  achievement: 'achievement|unlock|unlocked|unlocks', 'item.drop': 'item drop|loot drop', jump: 'jump|jumps|jumping|leap|leaps|double jump',
  land: 'land|lands|landing|touchdown', 'land.heavy': 'ground pound|hard landing', dash: 'dash|dashes|dashing|dodge roll',
  footstep: 'footstep|footsteps', slide: 'slides|sliding', 'teleport.out': 'teleport|teleports|blink away|vanishes',
  'teleport.in': 'teleport|teleports|warp in', 'teleport.gate': '', 'portal.open': '', 'weather.rain': '', 'weather.storm': '',
  'weather.snow': '', 'weather.thunder': '', 'weather.fog': '', 'world.quake': 'earthquake|quake', 'ambient.dust': '',
  'ambient.fireflies': '', 'fire.burn': '', 'water.splash': 'splash|splashes|splashing', 'break.wood': 'smash|smashed|shatter|shatters',
  'break.glass': 'smash|smashed|shatter|shatters', 'break.stone': 'smash|smashed|shatter|shatters',
  'scene.change': 'scene change|change scene', 'level.start': 'level start|wave start|round start',
  'level.complete': 'level complete|level clear|stage clear|wave clear|level cleared|stage cleared',
  'game.over': 'game over|lose|lost the game|defeat', victory: 'victory|win|wins|won|winning|victorious',
  checkpoint: 'checkpoint|save point', 'ui.confirm': 'confirm|confirmed', 'ui.error': 'invalid|denied|not allowed',
  'ui.select': 'selected|hover', 'ui.ready': 'cooldown ready|ability ready|recharged', 'ui.target': 'lock on|locked on',
  objective: 'objective',
};

/**
 * Words for how it looks, not what happened. They stop being subjects only in a query that names an event, so none of
 * them may be a thing an effect could be ("flat", "deep", "sea" and "warm" can).
 */
const LOOK_WORDS: ReadonlySet<string> = new Set((
  'soft moody painterly cinematic elegant subtle gentle dreamy gritty grim cute stylised stylized realistic retro ' +
  'dark dim bright vivid pastel dramatic calm cozy cosy muted atmospheric juicy satisfying beautiful pretty'
).split(' '));
/** Also only looks in a later clause, where the event is already said: light, mood, place and art-style words. */
const LATER_LOOK_WORDS: ReadonlySet<string> = new Set((
  'glow glowing light shimmer sheen sparkle sparkles sparkly shine shiny art mood style styled look nice clean crisp ' +
  'minimal flat warm cool cold deep sea lowpoly anime fantasy scifi noir vintage watercolor watercolour handdrawn comic ' +
  'colour color colored coloured tone toned palette theme themed'
).split(' '));

/**
 * The events a query's words name. `said` are the words that stand for an event without being its own name ("bank",
 * "hurt", "killed"), and `events` the events those stand for: only they add anything to a search, since an event's own
 * word ("jump", "splashing") is already a search word of the effects that declare it.
 */
function eventsSaid(all: readonly string[]): { events: string[]; said: string[] } | undefined {
  const text = ` ${all.join(' ')} `;
  const events = new Set<string>();
  const said = new Set<string>();
  let named = false;
  for (const [name, phrases] of Object.entries(EVENT_WORDS)) {
    const own = name.split('.');
    for (const phrase of phrases ? phrases.split('|') : []) {
      if (!text.includes(` ${phrase} `)) continue;
      named = true;
      const content = phrase.split(' ').filter((w) => !STOP_WORDS.has(w) && !FUNCTION_WORDS.has(w));
      if (content.some((w) => own.some((part) => w.startsWith(part)))) continue;
      events.add(name);
      for (const w of content) said.add(w);
    }
  }
  return named ? { events: [...events], said: [...said] } : undefined;
}

/**
 * "bank treasure, soft warm gold glow": the first comma clause says what happened and every later word says only how
 * it looks, so the first clause alone chooses the effect. Otherwise undefined, and the query is read whole.
 */
function eventClause(query: string, themes: readonly string[]): string | undefined {
  const [first = '', ...rest] = query.split(/[,;]/);
  if (!rest.length || !eventsSaid(words(first))) return;
  const later = words(rest.join(' '));
  const look = (w: string): boolean => STOP_WORDS.has(w) || Object.hasOwn(COLOR_WORDS, w) || manner(w) ||
    themes.includes(own(THEME_ALIASES, w) ?? w) || LOOK_WORDS.has(w) || LATER_LOOK_WORDS.has(w);
  return later.length && later.every(look) ? first.trim() : undefined;
}

/** Words that never name what is searched for. */
export const STOP_WORDS: ReadonlySet<string> = new Set(['a', 'an', 'the', 'and', 'of', 'for', 'with', 'on', 'vfx', 'effects', 'effect']);

// Written as escapes in strings, so this file and the prebuilt files made from it stay ASCII in these ranges.
const CJK = '[\\u3400-\\u9fff\\uf900-\\ufaff]';
const CJK_RUN = new RegExp(`${CJK}+`, 'g');
const HAS_CJK = new RegExp(CJK);
/** Longest find.zh phrase whose every substring is a key; longer phrases still match whole. */
const ZH_SUB_MAX = 12;

/** Lower-case latin words and digits, accents dropped: "Café-Boom 2" -> ['cafe', 'boom', '2']. */
const MARKS = new RegExp('[\\u0300-\\u036f]', 'g');
export const words = (text: unknown): string[] => String(text ?? '').normalize('NFD').replace(MARKS, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** A light English stem: plurals only. */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** A part, parameter or variant name as words: the whole name ('sparkspeed') and its camelCase words ('spark', 'speed'). */
export const nameWords = (name: string): string[] => [...new Set([...words(name), ...words(String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2'))])];

/** A phrase as one key: lower case, single spaces. */
const phraseOf = (text: unknown): string => String(text ?? '').toLowerCase().trim().replace(/\s+/g, ' ');

// Only explicitly selected locales use these tokens. Keep words(), including its English stem callers,
// and CJK_RUN unchanged: they also determine default posting caps, ties, style options and link sizes.
const LOCAL_STOP: Readonly<Record<string, readonly string[]>> = {
  es: ['que', 'se', 'efecto', 'a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'para', 'por', 'un', 'una', 'y'],
  pt: ['se', 'ao', 'aos', 'efeito', 'por', 'ate', 'nas', 'que', 'numa', 'a', 'as', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'na', 'no', 'o', 'os', 'para', 'um', 'uma'],
  fr: ['qui', 'se', 'dans', 's', 'effet', 'a', 'au', 'aux', 'avec', 'd', 'de', 'des', 'du', 'en', 'et', 'l', 'la', 'le', 'les', 'pour', 'un', 'une'],
  de: ['sich', 'einem', 'einer', 'beim', 'wird', 'eines', 'vom', 'werden', 'effekt', 'am', 'an', 'auf', 'aus', 'das', 'dem', 'den', 'der', 'des', 'die', 'ein', 'eine', 'im', 'in', 'mit', 'und', 'von', 'zu', 'zum'],
  ru: ['в', 'от', 'по', 'и', 'с', 'из', 'при', 'со', 'эффект'], ar: ['من', 'في', 'مع', 'عند', 'عن'],
  ja: [], ko: ['이펙트', '효과'],
};
const LOCAL_RUNS: Readonly<Record<string, RegExp>> = {
  ja: new RegExp(`[${CJK.slice(1, -1)}\\u3040-\\u30ff\\u31f0-\\u31ff]+`, 'g'),
  ko: new RegExp(`[${CJK.slice(1, -1)}\\u1100-\\u11ff\\u3130-\\u318f\\uac00-\\ud7af]+`, 'g'),
};
const phraseLanguage = (locale?: string): string | undefined => {
  const lang = locale?.toLowerCase().split('-')[0];
  return lang && Object.hasOwn(LOCAL_STOP, lang) ? lang : undefined;
};

/** Per-effect phrase tokens for a page's own text filters. No locale means no extra words. */
export function localWords(text: string, locale: string): string[] {
  const lang = phraseLanguage(locale);
  if (!lang) return [];
  const p = text.normalize('NFKC').toLowerCase();
  const keep = (w: string) => !LOCAL_STOP[lang]!.includes(w);
  if (lang === 'ru') return (p.replace(/\u0451/g, '\u0435').match(/[\p{Script=Cyrillic}0-9]+/gu) ?? []).filter(keep);
  if (lang === 'ar') return (p.replace(/[\p{M}\u0640]/gu, '').match(/[\p{Script=Arabic}0-9]+/gu) ?? []).filter(keep);
  const runs = LOCAL_RUNS[lang];
  if (runs) return (p.match(runs) ?? []).filter(keep);
  return words(p.replace(/\u00df/g, 'ss').replace(/\u0153/g, 'oe')).filter(keep);
}

// ---------------------------------------------------------------- rows

/** What search reads of an effect: the registry's index.json entry has every field. */
export interface FindRow {
  id: string;
  title: string;
  category?: string;
  use?: string;
  find?: Readonly<Record<string, readonly string[] | undefined>>;
  events?: readonly string[];
  parts?: readonly string[];
  /** Parameter names, or the registry's { name: spec } table. */
  params?: readonly string[] | Readonly<Record<string, unknown>>;
  /** Variant names, or { name, about }. */
  variants?: readonly (string | { name: string; about?: string })[];
  timing?: string;
  duration?: number;
  needs?: readonly string[];
  elemental?: boolean;
  /** Whether the effect flies to a target (a projectile, a beam). */
  target?: boolean;
  /** Chance a strict review approves it, 0..1 (the registry record's `quality`). Default 1. */
  quality?: number;
  /** Earlier ids of this effect: they find it and resolve to it. */
  aliases?: readonly string[];
  aliasVariants?: Readonly<Record<string, string>>;
  /** Names of its object parts: what the play option `objects: false` turns off. */
  objects?: readonly string[];
  /** Whether it still draws with its objects off: 'y', 'c' (partly) or 'n' (then a link's `objects: false` is ignored). */
  bare?: string;
  /** Optional context and theme grades, never used as search words. */
  fit?: SearchFit;
}

/** Play options as plain JSON: Styling with the theme and element named by id. */
export type PlainStyle = Record<string, unknown>;

/** How a result was found, from the surest to the last resort. */
export type Level = 'own' | 'judged' | 'compiled' | 'kind';

/**
 * A link: a keyword (a catalogue idea, a common term, a category...) answered by one effect, or a pair played as one
 * combination, with ready options and the probability `p` that it fits.
 */
export interface LinkRow {
  /** The keyword reference: 'head:fireball', 'idea:<domain>/<idea>', 'cat:explosion'... */
  id: string;
  /** The effect it plays, or a pair. */
  e: string | readonly string[];
  /** Plain-JSON play options (theme and element by id); for a pair, one per effect. */
  o?: PlainStyle | readonly PlainStyle[];
  /** Its keywords: whole phrases, scored as a title is. The first one is its title. */
  k: readonly string[];
  /** Context words (a catalogue family or domain), scored as part names are. */
  more?: readonly string[];
  /** Probability that the effect fits the keyword (calibrated per judge and grade, or per compile rule). */
  p: number;
  level: 'judged' | 'compiled';
}

/** A kind of effect (glow, burst, beam...): the words that name it and its lead effect, the last-resort answer. */
export interface KindRow { id: string; words: readonly string[]; lead: string; modes?: readonly string[] }

/** The probability given to what is not a judged or compiled link: an effect's own words, and the nearest kind. */
export interface Priors {
  /** An effect found by its own id, title and find words, at full strength. Weaker words scale it down. */
  own: number;
  /** The nearest kind's lead when a query word names the kind. */
  kind: number;
  /** The nearest kind's lead when no word matched anything. */
  none: number;
}
export const PRIORS: Priors = { own: 0.8, kind: 0.2, none: 0.05 };

const variantsOf = (row: FindRow): { name: string; about: string }[] =>
  (Array.isArray(row.variants) ? row.variants : []).map((v) => (typeof v === 'string' ? { name: v, about: '' } : { name: String(v?.name ?? ''), about: String(v?.about ?? '') }));
const paramNames = (row: FindRow): string[] => (Array.isArray(row.params) ? [...(row.params as readonly string[])] : Object.keys(row.params ?? {}));
const unit = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : fallback);

function put(keys: Map<string, number>, key: string, weight: number): void {
  if (key && (keys.get(key) ?? 0) < weight) keys.set(key, weight);
}
function putZh(keys: Map<string, number>, phrase: string, ns = ''): void {
  put(keys, `${ns}Z:${phrase}`, 10);
  if (phrase.length > ZH_SUB_MAX) return;
  for (let i = 0; i < phrase.length; i += 1) for (let j = i + 1; j <= phrase.length; j += 1) put(keys, `${ns}z:${phrase.slice(i, j)}`, 8);
}

// Distinguish a former id with a preserved preset from an ordinary search phrase in either index.
const PRESET_ID = 101;

/** Every search key of an effect with its weight. Latin keys are stems; '=' keys whole phrases; 'z:'/'Z:' Chinese. */
function standardKeys(row: FindRow): Map<string, number> {
  const keys = new Map<string, number>();
  const latin = (list: string[], weight: number): void => { for (const w of list) if (!STOP_WORDS.has(w)) put(keys, stem(w), weight); };
  latin([...words(row.id.replace(/[.-]/g, ' ')), ...words(row.title)], 10);
  latin((row.find?.en ?? []).flatMap(words), 8);
  latin([...(row.events ?? []).flatMap(words), ...words(row.category)], 6);
  latin([...(Array.isArray(row.parts) ? row.parts : []), ...paramNames(row), ...variantsOf(row).map((v) => v.name)].flatMap(nameWords), 4);
  latin([...words(row.use), ...variantsOf(row).flatMap((v) => words(v.about))], 2);
  put(keys, `=${phraseOf(row.id)}`, 100);
  for (const alias of row.aliases ?? []) put(keys, `=${phraseOf(alias)}`, row.aliasVariants?.[alias] ? PRESET_ID : 100);
  for (const p of [row.title, ...(row.find?.en ?? []), ...(row.find?.zh ?? [])]) put(keys, `=${phraseOf(p)}`, 20);
  // Keep the distinction on the existing whole-phrase posting, including in a split index. A first
  // keyword can be shared: "snow" names both a scene and the effect whose short id is also "snow".
  const short = words(row.id.split('.').at(-1)).join(' ');
  for (const first of [row.find?.en?.[0], row.find?.zh?.[0]]) {
    if (first) put(keys, `=${phraseOf(first)}`, phraseOf(first) === short ? 22 : 21);
  }
  for (const p of row.find?.zh ?? []) putZh(keys, phraseOf(p));
  return keys;
}

function addLocalKeys(keys: Map<string, number>, lang: string, phrases: readonly string[]): void {
  const ns = `${lang}:`;
  for (const phrase of phrases) {
    const parts = localWords(phrase, lang);
    if (!parts.length) continue;
    put(keys, `${ns}=${parts.join(' ')}`, phrase === phrases[0] ? 22 : 20);
    for (const word of parts) {
      if (LOCAL_RUNS[lang]) putZh(keys, word, ns);
      else {
        put(keys, ns + word, 8);
        if (word.length >= 3) put(keys, ns + '~' + formOf(word, lang), 8);
      }
    }
  }
}

export function effectKeys(row: FindRow): Map<string, number> {
  const keys = standardKeys(row);
  for (const [lang, phrases] of Object.entries(row.find ?? {})) {
    if (Object.hasOwn(LOCAL_STOP, lang) && phrases) addLocalKeys(keys, lang, phrases);
  }
  return keys;
}

/** Every search key of a link with its weight. */
export function linkKeys(l: Pick<LinkRow, 'k' | 'more'>): Map<string, number> {
  const keys = new Map<string, number>();
  for (const phrase of l.k) {
    for (const w of words(phrase)) if (!STOP_WORDS.has(w)) put(keys, stem(w), 10);
    put(keys, `=${phraseOf(phrase)}`, 20);
    for (const run of phraseOf(phrase).match(CJK_RUN) ?? []) putZh(keys, run);
  }
  for (const w of (l.more ?? []).flatMap(words)) if (!STOP_WORDS.has(w)) put(keys, stem(w), 4);
  return keys;
}

/** The keys a blocked term (a brand, a game, a character) would make: none of them is ever indexed. */
export function blockedKeys(terms: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const term of terms) {
    const phrase = phraseOf(term);
    if (!phrase) continue;
    out.add(`=${phrase}`);
    const latin = words(phrase);
    if (latin.length === 1) out.add(stem(latin[0] as string));
    for (const run of phrase.match(CJK_RUN) ?? []) { out.add(`Z:${run}`); out.add(`z:${run}`); }
  }
  return out;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const effectsOf = (l: Pick<LinkRow, 'e'>): string[] => (typeof l.e === 'string' ? [l.e] : [...l.e].map(String));
/** The order effects are numbered in: fewest id words first, then by id. The number is the last tie-break of a rank. */
export const effectOrder = (a: FindRow, b: FindRow): number => words(a.id.replace(/[.-]/g, ' ')).length - words(b.id.replace(/[.-]/g, ' ')).length || cmp(a.id, b.id);
/** The order links are numbered in: shortest title first, then by keyword, then by effect. */
const linkTie = (a: LinkRow, b: LinkRow): number => cmp(a.id, b.id) || cmp(typeof a.e === 'string' ? a.e : a.e.join(' '), typeof b.e === 'string' ? b.e : b.e.join(' '));
export const linkOrder = (a: LinkRow, b: LinkRow): number => words(a.k[0]).length - words(b.k[0]).length || linkTie(a, b);

/** `objects: false` as per-part `off` for an effect whose object parts are known; other options unchanged. */
export function expandObjects(o: PlainStyle, objects: readonly string[] | undefined): PlainStyle {
  if (o.objects !== false || !objects || objects.length === 0) return o;
  const { objects: _off, ...rest } = o;
  const parts: Record<string, unknown> = { ...(rest.parts && typeof rest.parts === 'object' ? (rest.parts as Record<string, unknown>) : {}) };
  for (const name of objects) parts[name] = { ...(parts[name] && typeof parts[name] === 'object' ? (parts[name] as object) : {}), off: true };
  return { ...rest, parts };
}

// ---------------------------------------------------------------- the index

/** What a ranked match needs of an effect: one row of an effect page. `q` is its quality. */
export interface EffectEntry {
  id: string; title: string; timing: string; duration: number; needs: string[]; elemental: boolean; variants: string[]; target: boolean; q: number;
  aliasVariants?: Readonly<Record<string, string>>;
}
/** What a ranked match needs of a link: one row of a link page. `e` holds its effects' numbers (one, or a pair). */
export interface LinkEntry { id: string; e: number[]; o: PlainStyle[]; title: string; p: number; level: 'judged' | 'compiled' }
/** A kind as the index keeps it: its words as stems and its lead effect's number. */
export interface KindEntry { id: string; words: string[]; lead: number; modes?: string[] }

/** At most this many links are kept under one key: the most probable, then the shortest-titled. */
export const LINK_CAP = 256;
/**
 * At most this many effects are kept under one key: the highest weight, then the lowest number. Only a word in very
 * many effects reaches it (with 20,000 effects, a word of their descriptions), and those it drops scored least.
 */
export const EFFECT_CAP = 2048;
/**
 * A posting is [number, value]. For an effect, value = weight * 1000 + its q in thousandths. For a link, value =
 * (weight * 16 + the words of its title, at most 15) * 1000 + its p * q in thousandths: a query naming only some of
 * a link's words is a weaker answer ("coin" is not "rain of coins"), so its p counts at the share named.
 */
export const PRIOR_SCALE = 1000;
const encode = (weight: number, prior: number, size = 0): number => (size > 0 ? weight * 16 + Math.min(15, size) : weight) * PRIOR_SCALE + Math.round(unit(prior, 0) * (PRIOR_SCALE - 1));
/** How many subject words a link's title has (colour words style, they are not subject), for the share a query names. */
export const titleSize = (title: string): number => Math.max(1, words(title).filter((w) => !STOP_WORDS.has(w) && !Object.hasOwn(COLOR_WORDS, w)).length + (phraseOf(title).match(CJK_RUN) ?? []).length);

/**
 * Postings: for each key, a flat list [number, value, number, value, ...]. Effects are numbered 0..effects-1 in
 * `effectOrder`, links effects.. in `linkOrder`. Links naming an effect that is not in `rows` are left out.
 */
export interface FindIndex {
  hints?: LanguageHints;
  clues?: Map<string, string[]>;
  dictionaries?: Dictionaries;
  /** Only graded effects. Kept outside the effect and link pages. */
  fit?: FitTable;
  effects: EffectEntry[];
  links: LinkEntry[];
  kinds: KindEntry[];
  postings: Map<string, number[]>;
  /** Earlier ids by the live id they resolve to. */
  aliases: Record<string, string>;
  priors: Priors;
  /** Links left out because an effect is unknown, with that effect's id. */
  dropped: { id: string; e: string }[];
}

export type Dictionary = Readonly<Record<string, readonly string[]>>;
export type Dictionaries = Readonly<Record<string, Dictionary>>;
export interface IndexInput {
  /** A source-backed, effects-only search can supply the same hints before loading phrase text. */
  phrases?: { routes: PhraseRoutes; require(lang: string): void };
  /** Per-language foreign words to English alternatives, never part of the standard postings. */
  dictionaries?: Dictionaries;
  links?: readonly LinkRow[];
  /** Kinds for the last resort. Without them each category is a kind, led by its first effect. */
  kinds?: readonly KindRow[];
  /** An alias table, { old id: live id }, besides each row's own `aliases`. */
  aliases?: Readonly<Record<string, string>>;
  /** Terms never indexed. */
  block?: readonly string[];
  /**
   * Other languages: { term in that language: [english tokens] }, one table per language. Each term becomes a key
   * holding what its English words find (all of them when it has several), so a query in that language ranks as the
   * English one would, through the same files.
   */
  i18n?: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  priors?: Partial<Priors>;
  cap?: number;
}

const findEntryOf = (row: FindRow): EffectEntry => ({
  id: row.id, title: row.title, timing: String(row.timing ?? 'once'), duration: Number(row.duration ?? 1),
  needs: [...(row.needs ?? [])], elemental: row.elemental === true, variants: variantsOf(row).map((v) => v.name), target: row.target === true,
  q: unit(row.quality, 1),
  ...(row.aliasVariants ? { aliasVariants: row.aliasVariants } : {}),
});

/** Effects with quality 0 (unverified or rejected) are never served: buildIndex leaves them out. */
export function buildIndex(rows: readonly FindRow[], input: IndexInput = {}): FindIndex {
  return buildParts(rows.filter((r) => r.quality !== 0).sort(effectOrder), input, true);
}

// The writer needs all languages. Interactive lookup starts with standard keys only.
function buildParts(sorted: FindRow[], input: IndexInput, complete: boolean): FindIndex {
  const number = new Map(sorted.map((r, i) => [r.id, i]));
  const aliases: Record<string, string> = {};
  const alias = (from: string, to: string): void => { if (!number.has(from) && number.has(to)) aliases[from] = to; };
  for (const row of sorted) for (const a of row.aliases ?? []) alias(String(a), row.id);
  for (const [from, to] of Object.entries(input.aliases ?? {})) alias(from, String(to));
  const ordOf = (id: string): number | undefined => number.get(id) ?? number.get(aliases[id] ?? '');
  const blocked = blockedKeys(input.block ?? []);
  const postings = new Map<string, number[]>();
  const add = (into: Map<string, [number, number][]>, key: string, ord: number, value: number, cap: number): void => {
    if (cap === 0 || blocked.has(key)) return;
    let list = into.get(key);
    if (!list) into.set(key, (list = []));
    list.push([ord, value]);
    // A common word can occur millions of times. A posting outside the best cap so far can never
    // make the final list, including on ties. Prune in batches to bound memory while building it.
    if (cap > 0 && list.length >= cap * 2) list.sort(postingOrder).length = cap;
  };
  const addEffects = (keysOfRow: (row: FindRow) => Map<string, number>): void => {
    const byKey = new Map<string, [number, number][]>();
    sorted.forEach((row, ord) => { for (const [key, w] of keysOfRow(row)) add(byKey, key, ord, encode(w, unit(row.quality, 1)), EFFECT_CAP); });
    for (const [key, list] of byKey) postings.set(key, capped(list, EFFECT_CAP));
  };
  addEffects(complete ? effectKeys : standardKeys);
  const entries = sorted.map(findEntryOf);
  const dropped: { id: string; e: string }[] = [];
  const kept: { row: LinkRow; ords: number[]; length: number }[] = [];
  for (const row of input.links ?? []) {
    const ids = effectsOf(row);
    const ords = ids.map(ordOf);
    const unknown = ids.find((_, i) => ords[i] === undefined);
    if (unknown !== undefined || ids.length === 0 || ids.length > 2) dropped.push({ id: row.id, e: unknown ?? ids.join('+') });
    else kept.push({ row, ords: ords as number[], length: words(row.k[0]).length });
  }
  kept.sort((a, b) => a.length - b.length || linkTie(a.row, b.row));
  const extra = new Map<string, [number, number][]>();
  const cap = Math.max(0, Math.trunc(input.cap ?? LINK_CAP));
  let previous: LinkRow | undefined;
  let keys = new Map<string, number>();
  let size = 0;
  const links: LinkEntry[] = kept.map(({ row, ords }, i) => {
    const title = String(row.k[0] ?? '');
    const p = unit(row.p, 0);
    const prior = p * ords.reduce((q, ord) => q * (entries[ord] as EffectEntry).q, 1);
    if (row.k !== previous?.k || row.more !== previous.more) {
      keys = linkKeys(row);
      size = titleSize(title);
      previous = row;
    }
    for (const [key, w] of keys) add(extra, key, sorted.length + i, encode(w, prior, size), cap);
    const given = Array.isArray(row.o) ? row.o : [row.o ?? {}];
    return {
      id: row.id, e: ords, title, p, level: row.level === 'judged' ? 'judged' : 'compiled',
      o: ords.map((ord, i) => {
        const o: PlainStyle = { ...((given[i] ?? {}) as PlainStyle) };
        const former = entries[ord]?.aliasVariants?.[effectsOf(row)[i]!];
        if (former && o.variant === undefined) o.variant = former;
        // An effect that draws nothing without its objects keeps them.
        if (sorted[ord]?.bare === 'n' && o.objects === false) delete o.objects;
        return expandObjects(o, sorted[ord]?.objects);
      }),
    };
  });
  kept.length = 0;
  for (const [key, list] of extra) postings.set(key, [...(postings.get(key) ?? []), ...capped(list, cap)]);
  extra.clear();
  addTranslations(postings, input.i18n, blocked, EFFECT_CAP + cap);
  let kinds: KindEntry[] = [];
  for (const k of input.kinds ?? []) {
    const lead = ordOf(k.lead);
    if (lead === undefined) dropped.push({ id: `kind:${k.id}`, e: k.lead });
    else {
      const vocabulary = [...words(k.id), ...k.words.flatMap(words)];
      const modes = k.modes?.map((mode) => words(mode).map(stem).join(' ')).filter(Boolean).sort((a, b) => b.length - a.length);
      kinds.push({ id: k.id, words: [...new Set(vocabulary.filter((w) => !STOP_WORDS.has(w)).map(stem))], lead,
        ...(modes?.length ? { modes } : {}) });
    }
  }
  if (kinds.length === 0) {
    // No kinds: each category is one, led by its best effect (highest quality, then lowest number).
    const lead = new Map<string, number>();
    entries.forEach((e, ord) => {
      const cat = String(sorted[ord]?.category ?? e.id.split('.')[0]);
      const best = lead.get(cat);
      if (best === undefined || e.q > (entries[best] as EffectEntry).q) lead.set(cat, ord);
    });
    kinds = [...lead].sort((a, b) => cmp(a[0], b[0])).map(([cat, ord]) => ({ id: cat, words: words(cat).map(stem), lead: ord }));
  }
  const graded = sorted.filter((r) => r.fit);
  const fit = graded.length ? Object.fromEntries(graded.map((r) => [r.id, r.fit!])) : undefined;
  const index: FindIndex = { effects: entries, links, kinds, postings, aliases, priors: { ...PRIORS, ...input.priors }, dropped, ...(fit ? { fit } : {}) };
  if (complete) {
    const hints = languageHints(sorted, input.dictionaries);
    if (Object.keys(hints).length) {
      index.hints = hints;
      index.clues = tieClues(sorted, input, postings, entries.length);
    }
    if (input.dictionaries) index.dictionaries = input.dictionaries.ja
      ? { ...input.dictionaries, ja: japaneseDictionary(sorted, input.dictionaries.ja) } : input.dictionaries;
  } else {
    const loaded = new Set<string>();
    const load = (lang: string) => {
      if (loaded.has(lang)) return;
      input.phrases?.require(lang);
      addEffects((row) => {
        const keys = new Map<string, number>();
        const phrases = row.find?.[lang];
        if (phrases) addLocalKeys(keys, lang, phrases);
        return keys;
      });
      loaded.add(lang);
    };
    if (input.dictionaries) {
      const dictionaries = input.dictionaries;
      let ja: Dictionary | undefined;
      const lazy: Record<string, Dictionary> = {};
      for (const lang of Object.keys(dictionaries)) Object.defineProperty(lazy, lang, {
        enumerable: true, get: () => lang === 'ja' ? ja ??= japaneseDictionary(sorted, dictionaries.ja!) : dictionaries[lang],
      });
      index.dictionaries = lazy;
    }
    pending.set(index, { sorted, input, load });
  }
  return index;
}

// A stored Japanese run can be a segment in a longer query. Keep it distinct
// from [] (an explicit stop) and never modify the caller's dictionary.
function japaneseDictionary(rows: readonly FindRow[], dictionary: Dictionary): Dictionary {
  const ja: Record<string, readonly string[]> = { ...dictionary };
  for (const row of rows) for (const phrase of row.find?.ja ?? []) {
    for (const run of localWords(phrase, 'ja')) ja[run] ??= [''];
  }
  return ja;
}

const pending = new WeakMap<FindIndex, { sorted: FindRow[]; input: IndexInput; load(lang: string): void }>();

/**
 * Translated terms as keys. A term's stem (one latin word) or Chinese run holds the candidates of its English tokens'
 * stems (those found by every token when there are several and any are, else by any) at the best value a token gave;
 * its whole phrase holds what the English phrase holds, or for several words those same candidates. A key the index
 * already has keeps its own candidates and gains these.
 */
function addTranslations(postings: Map<string, number[]>, tables: IndexInput['i18n'], blocked: Set<string>, cap: number): void {
  const put = (key: string, found: readonly (readonly [number, number])[]): void => {
    if (blocked.has(key) || found.length === 0) return;
    const merged = new Map<number, number>(found);
    const had = postings.get(key) ?? [];
    for (let i = 0; i + 1 < had.length; i += 2) merged.set(had[i] as number, Math.max(merged.get(had[i] as number) ?? 0, had[i + 1] as number));
    postings.set(key, capped([...merged], cap));
  };
  const pairs = (list: readonly number[] = []): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < list.length; i += 2) out.push([list[i] as number, list[i + 1] as number]);
    return out;
  };
  for (const table of Object.values(tables ?? {})) {
    for (const [term, tokens] of Object.entries(table ?? {})) {
      if (!Array.isArray(tokens)) continue;
      const english = tokens.flatMap(words).filter((w) => !STOP_WORDS.has(w));
      if (english.length === 0) continue;
      const best = new Map<number, number>();
      const seen = new Map<number, number>();
      for (const w of english) {
        for (const [ord, v] of pairs(postings.get(stem(w)))) {
          seen.set(ord, (seen.get(ord) ?? 0) + 1);
          if (v > (best.get(ord) ?? -1)) best.set(ord, v);
        }
      }
      const every = [...best].filter(([ord]) => seen.get(ord) === english.length);
      const found = every.length > 0 ? every : [...best];
      const phrase = phraseOf(term);
      const latin = words(phrase);
      const exact = pairs(postings.get(`=${phraseOf(tokens.join(' '))}`));
      if (HAS_CJK.test(phrase)) for (const run of phrase.match(CJK_RUN) ?? []) put(`Z:${run}`, found);
      else if (latin.length === 1 && !STOP_WORDS.has(latin[0] as string)) put(stem(latin[0] as string), found);
      put(`=${phrase}`, exact.length > 0 || latin.length <= 1 ? exact : found);
    }
  }
}

const postingOrder = (a: [number, number], b: [number, number]): number => b[1] - a[1] || a[0] - b[0];

/** Postings as a flat [number, value, ...] list: highest value first, then lowest number, at most `cap`. */
function capped(list: [number, number][], cap: number): number[] {
  list.sort(postingOrder);
  const out: number[] = [];
  for (const [ord, value] of list.slice(0, cap)) out.push(ord, value);
  return out;
}

/** FNV-1a over UTF-16 code units: the bucket a key lives in, and a file's content hash. */
export function fnv1a(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
const hex8 = (n: number): string => n.toString(16).padStart(8, '0');
/** The bucket of a key. Chinese keys go by their first character, so the substrings of one query run share buckets. */
export const bucketOf = (key: string, buckets: number): number => {
  // Keep a run's substring lookups together by namespace and initial character.
  const start = /^(?:ja:|ko:)?[zZ]:/.exec(key)?.[0];
  return fnv1a(start ? start.toLowerCase() + key.charAt(start.length) : key) % buckets;
};

// ---------------------------------------------------------------- queries

/** One way a query word can score: through `key`, at `factor` of the key's weight or at a fixed `value`. */
interface Alt { key: string; factor: number; value?: number; group: 'a' | 'b' | 's'; prefix?: boolean }
/** A query read once: its subject words, how each can score, and the words that ask for a style. */
export interface Plan {
  phrase: string;
  /** Prefix for explicit translated phrases only. */
  ns?: string;
  /** Translated subjects can use standard kinds as well as postings. */
  translated?: boolean;
  /** Use standard phrase keys for the English reading, retaining the source language on answers. */
  gloss?: boolean;
  /** The phrase without its colour and art-style words ("pixel red explosion" -> "explosion"), when that differs. */
  core?: string;
  /** All the query's latin words, for the style. */
  all: string[];
  tokens: { token: string; alts: Alt[]; optional?: boolean; alternatives?: string[] }[];
  /** Explicit exclusions in an English sentence, never positive search or styling clues. */
  excluded?: string[];
  /** Bounded probes of existing whole-phrase postings, for English prose only. */
  phrases?: string[];
  /** Original words in a translation, including words omitted by an English gloss. */
  sources?: { word: string; index: number }[];
  /** The game events the words name, and the words that named them. */
  events?: { events: string[]; said: string[] };
}

// A comma alone often lists colours or parts. Only cut at an explicit hand-off, never at bare
// "into" or "and". Adjacent hand-offs ("on impact, then ...") describe the same boundary.
const STAGE = new RegExp([
  /-+>|=>|→|;/,
  /\b(?:(?:and\s+)?then|and\s+(?:finally|lastly)|after\s+that|followed\s+by|(?:ending|finishing)\s+(?:in|with))\b/,
  /\bon\s+(?:impact|hit)\b|\bwhen\s+it\s+(?:hits|lands)\b/,
  /\bleaving\s+behind\b|\b(?:and\s+leaves?|(?:that|which)\s+leaves)(?:\s+behind)?(?=\s+(?:an?|the)\b)/,
  /\b(?:that|which)\s+(?:(?:splits|bursts|explodes|shatters)\s+into|makes|creates|spawns|triggers|releases|kicks\s+up)\b/,
  /\bbefore(?:\s+(?:releasing|firing|launching|casting|triggering))?(?=\s+an?\s+(?!(?:second|moment|minute|hour|beat|pause|delay|while)\b))/,
  /\bto\s+reveal(?=\s+an?\s)/,
  /\band\s+(?:on|upon)\s+hitting(?:\s+[\w'-]+){1,3}?(?=[,:]|\s+an?\b)/,
  /\bon\s+(?:death|landing|contact|expiry|destruction),?\s+leaving(?=\s+(?:an?|the)\b)/,
].map((cue) => cue.source).join('|'), 'gi');

// These can describe a single motion. Only use them *inside* an established sequence.
const EXTRA_STAGE = /,?\s+(?:leaving(?=\s+(?:an?|the)\b)|and(?=\s+(?:landing|takeoff|arrival|departure)\s+\w))\s+/i;
const hasStageSubject = (part: string): boolean => words(part).some((w) => !STOP_WORDS.has(w));
const stageModifier = (w: string): boolean => Object.hasOwn(COLOR_WORDS, w) || manner(w) || /^(?:bright|dark|dim|pale)$/.test(w);

// Two modifiers can share a subject: "a red then blue glow", "pulses red then blue again".
function sharedStageSubject(before: string, right: string): boolean {
  const left = words(before).filter((w) => !STOP_WORDS.has(w));
  const next = words(right.replace(/\s+again$/i, '')).filter((w) => !STOP_WORDS.has(w));
  return (left.length > 0 && left.every(stageModifier)) || (next.length > 0 && next.every(stageModifier));
}

/** Explicit English stages, in order. Search additionally checks the selected query language. */
export function splitQuery(query: string): string[] {
  let text = query.trim();
  const whole = [text];
  if (/[^\x00-\x7f\s→’“”–—]/u.test(text)) return whole;
  // Move a final cue next to its verb without changing the subject's spelling or case.
  text = text.replace(/\bleaving\s+((?:an?|the)(?:\s+[\w'-]+){1,6})\s+behind$/i, 'leaving behind $1')
    .replace(/\band\s+((?:an?|the)(?:\s+[\w'-]+){1,6})\s+afterwards?$/i, 'and finally $1');
  const clauses: string[] = [];
  let start = 0;
  for (const match of text.matchAll(STAGE)) {
    const before = text.slice(start, match.index).trim();
    const end = match.index + match[0].length;
    // A bare "then" can just describe a change of state, not a new subject. Be conservative
    // about continuations of a participle and short, verb-like tails. A comma makes it explicit.
    if (/^then$/i.test(match[0]) && !before.endsWith(',')) {
      const right = text.slice(end, end + 100).trim().split(/[,;]|\bthen\b/i, 1)[0]!.trim();
      // Verb inflection or paired changes of light/motion are weak evidence for another effect.
      if (/^(?:resume\b|darkness$|(?:fade|dim|flicker|flatten|stop|return|scatter|recede|reappear|darken|brighten|disappear)s?$)/i.test(right)) continue;
      if (sharedStageSubject(before, right)) continue;
      if (/\s\w+s$/i.test(before) && /^\w+s(?:\s+\w+)?$/i.test(right)) continue;
      if (/^(?:\w+ing|dark|bright|dim|light)\s/i.test(before) && /^(?:bright|dark|dim|light|flash)\b/i.test(right)) continue;
      if (/\s\w+ing\b/i.test(before) && /^(?!lightning\b)\w+ing\b/i.test(right)) continue;
    }
    if (/^(?:on\s+(?:impact|hit)|when)\b/i.test(match[0])) {
      const after = text.slice(end);
      // "On impact resistant glass" uses a modifier, not a trigger.
      if (/^(?:-\w|\s+(?:with|against|from|of|by|in|at|to|the|for|resistant|proof|absorbing|sensitive|activated|testing)\b)/i.test(after)) continue;
      // A postposed trigger can time a second subject ("and a ring when it lands").
      // Require a timing cue on the left or another stage after it, not just "with a tail on impact".
      if (/\b(?:at|on)\s+\w+\s+and\b/i.test(before) || /^,?\s+and\s+(?:finally|lastly|then)\b/i.test(after)) {
        const timed = before.split(/\s+(?:and|with)\s+(?=(?:an?|the)(?:\s+[\w'-]+){1,6}$)/i);
        if (timed.length === 2 && timed.every(hasStageSubject)) {
          clauses.push(...timed);
          start = end;
          continue;
        }
      }
    }
    if (before) clauses.push(before);
    start = end;
  }
  if (!start) return whole;
  clauses.push(text.slice(start));
  const parts = clauses.map((part) => part.trim().replace(/^[,:\s]+|[,:\s]+$/g, '')
    .replace(/^(?:and\s+)?(?:it\s+)?(?:(?:splits|bursts|explodes)\s+into|leaves(?:\s+behind)?)\s+/i, ''))
    .filter(hasStageSubject);
  if (parts.length < 2) return whole;
  return parts.flatMap((part) => {
    const extra = part.split(EXTRA_STAGE);
    return extra.every(hasStageSubject) ? extra : [part];
  });
}

// Query context is still searchable (notably "game over" and "screen flash"). These
// sets affect sentence and stage planning, not postings or standalone short queries.
const FUNCTION_WORDS = new Set((
  'at to in into onto from over under up down out off through by as across around along between above below behind front near toward towards ' +
  'it its itself that this these those them their they he she his her him you your we our me my ' +
  'then where when while if before after during until once upon which who is are was were be being been has have had does do can will would should ' +
  'some few about just only each every all any or but also there here'
).split(' '));
const SCENE_WORDS = new Set((
  'player hero heroes mage wizard knight enemy monster boss zombie character ally caster opponent target npc ' +
  'arena room level scene world battlefield path floor ground screen sky'
).split(' '));
const COUNT = /^(?:\d+(?:ms|s|sec|min)?|one|two|three|four|five|six|seven|eight|nine|ten|several|couple|seconds?|secs?|milliseconds?|ms|minutes?|times)$/;

// Try inflections on the query side only. e.g. striking -> strik/strike,
// spinning -> spinn/spin. Never change the public stem or persisted keys.
function forms(word: string): string[] {
  const base = stem(word);
  if (!/^[a-z]{3,}(?:ing|ed)$/.test(base)) return [base];
  const root = base.replace(/(?:ing|ed)$/, '');
  return [base, root, /(.)\1$/.test(root) ? root.slice(0, -1) : root + 'e'];
}

// The split index stores exact keyword postings, not keyword lists per effect.
// Probe adjacent phrases and nearby pairs in either order, bounding extra reads
// independently of the length of a pasted description. Titles can be farther apart.
function sentencePhrases(p: Plan): string[] {
  const required = new Set(p.tokens.flatMap((t) => t.optional ? [] : t.alternatives ?? [t.token]));
  const phrases = new Set<string>();
  const all = p.all.slice(0, 32);
  const content = all.filter((w) => !STOP_WORDS.has(w) && !FUNCTION_WORDS.has(w) && !COUNT.test(w));
  for (const w of required) if (phrases.size < 16) {
    phrases.add(w);
    for (const f of forms(w)) phrases.add(f);
  }
  for (let i = 0; i + 1 < all.length; i++) {
    const a = all[i]!, b = all[i + 1]!;
    if (!required.has(a) && !required.has(b)) continue;
    if (!STOP_WORDS.has(a) && !STOP_WORDS.has(b)) {
      phrases.add(`${a} ${b}`);
      phrases.add(`${stem(a)} ${stem(b)}`);
    }
    if (i + 2 < all.length && required.has(a) && (STOP_WORDS.has(b) || FUNCTION_WORDS.has(b) || required.has(b))) {
      phrases.add(`${stem(a)} ${b} ${stem(all[i + 2]!)}`);
    }
  }
  for (const gap of [1, 2]) for (let i = gap; i < content.length; i++) {
    const a = content[i - gap]!, b = content[i]!;
    if (!required.has(a) && !required.has(b)) continue;
    phrases.add(`${stem(a)} ${stem(b)}`);
    phrases.add(`${stem(b)} ${stem(a)}`);
  }
  return [...phrases].slice(0, 48);
}

const scene = (w: string) => SCENE_WORDS.has(w) || SCENE_WORDS.has(stem(w));
const framing = (w: string) => FUNCTION_WORDS.has(w) || scene(w) || COUNT.test(w);

const alternatives = /\b(?:[a-z0-9]+,\s*)*[a-z0-9]+,?\s+or\s+(?:(?:an?|the)\s+)?[a-z0-9]+\b/gi;

function sentence(p: Plan): Plan {
  const excluded: string[] = [];
  const positive = p.phrase.replace(/['’]s\b/g, '').replace(/\b(?:not|without|no)\s+(?:(?:an?|the)\s+)?(?!only\b)([a-z0-9]+)\b/g, (_, word: string) => {
    excluded.push(word);
    return ' ';
  });
  if (excluded.length) {
    p.all = words(positive);
    p.tokens = p.tokens.filter(({ token }) => p.all.includes(token));
    p.excluded = excluded.filter((w) => !p.all.includes(w));
  }
  // A comma list ending in "or" asks for a single idea. Share one token's best
  // posting, rather than rewarding an effect once for each alternative it names.
  for (const list of positive.matchAll(alternatives)) {
    const choices = words(list[0]).filter((w) => w !== 'or' && !STOP_WORDS.has(w));
    const group = p.tokens.filter(({ token }) => choices.includes(token));
    if (group.length < 2) continue;
    group[0]!.alts = group.flatMap((t) => t.alts);
    group[0]!.alternatives = choices;
    const others = new Set(group.slice(1));
    p.tokens = p.tokens.filter((t) => !others.has(t));
  }
  // A scene actor introducing an object ("the mage casts a ...") is framing,
  // unlike an action such as disappearing or reappearing that is itself requested.
  const introductions = new Set([...positive.matchAll(/\b([a-z]+) (casts?|raises?|creates?|summons?) (?:an?|the)\b/g)]
    .filter((m) => SCENE_WORDS.has(m[1]!)).map((m) => m[2]!));
  for (const t of p.tokens) {
    const w = t.token;
    if (!t.alternatives && (framing(w) || introductions.has(w) || w === 'plus')) t.optional = true;
  }
  if (p.tokens.every((t) => t.optional)) {
    const subject = p.tokens.find((t) => scene(t.token));
    if (subject) delete subject.optional;
  }
  for (const t of p.tokens) if (!t.optional) {
    for (const word of t.alternatives ?? [t.token]) {
      for (const key of forms(word).slice(1)) t.alts.push({ key, factor: 0.9, group: 's' });
    }
  }
  p.phrases = sentencePhrases(p);
  return p;
}

/** Read a query. `themes` are the art-style ids: words naming them style the play and are not searched for. */
export function plan(query: string, themes: readonly string[] = []): Plan {
  return queryPlan(query, themes, phraseOf(query).split(' ').length > 5);
}

// A short stage can still describe a scene ("energy gathering at the mage").
// Only consider framing left after the ordinary keyword plan removes style words.
function clausePlan(query: string, themes: readonly string[] = []): Plan {
  const p = plan(query, themes);
  return p.phrases === undefined && p.tokens.some(({ token }) => framing(token)) ? queryPlan(query, themes, true) : p;
}

function queryPlan(query: string, themes: readonly string[], prose: boolean): Plan {
  const phrase = phraseOf(query);
  const all = words(prose ? phrase.replace(/['’]s\b/g, '') : phrase);
  const themeSet = new Set(themes);
  const cjk = [...new Set(phrase.match(CJK_RUN) ?? [])];
  const events = cjk.length ? undefined : eventsSaid(all);
  const isStyle = (w: string): boolean => STOP_WORDS.has(w) || Object.hasOwn(COLOR_WORDS, w) || themeSet.has(own(THEME_ALIASES, w) ?? w) ||
    (!!events && LOOK_WORDS.has(w));
  const latin = [...new Set(all)];
  const hasSubject = latin.some((w) => !isStyle(w) && !manner(w));
  const search = (w: string) => !isStyle(w) && !(hasSubject && manner(w));
  const subject = latin.filter(search);
  const terms = subject.length > 0 || cjk.length > 0 ? [...subject, ...cjk] : latin;
  const tokens = terms.map((token) => ({ token, alts: altsOf(token) }));
  const kept = all.filter((w) => search(w) || STOP_WORDS.has(w));
  const core = cjk.length === 0 && kept.length > 0 && kept.length < all.length ? kept.join(' ') : undefined;
  const p = { phrase, all, tokens, ...(core ? { core } : {}), ...(events ? { events } : {}) };
  return prose && !cjk.length ? sentence(p) : p;
}

function latinAlts(word: string, factor: number, group: 'a' | 's'): Alt[] {
  const s = stem(word);
  return [{ key: s, factor, group }, ...(s.length >= 3 ? [{ key: s, factor: factor / 3, group, prefix: true }] : [])];
}

function altsOf(token: string): Alt[] {
  if (!HAS_CJK.test(token)) {
    const syns = own(SYNONYMS, token) ?? own(SYNONYMS, stem(token)) ?? [];
    return [...latinAlts(token, 1, 'a'), ...syns.flatMap((syn) => latinAlts(syn, 0.7, 's'))];
  }
  const alts = runAlts(token, '');
  for (const [key, syns] of Object.entries(SYNONYMS)) {
    if (/^[a-z]/.test(key) || !token.includes(key)) continue;
    for (const syn of syns) alts.push(...latinAlts(syn, 0.7, 's'));
  }
  return alts;
}

function runAlts(token: string, ns: string): Alt[] {
  const alts: Alt[] = [{ key: `${ns}Z:${token}`, factor: 1, group: 'a' }, { key: `${ns}z:${token}`, factor: 1, group: 'a' }];
  if (token.length <= ZH_SUB_MAX + 8) {
    for (let i = 0; i < token.length; i += 1) for (let j = i + 1; j <= token.length; j += 1) {
      if (j - i < token.length) alts.push({ key: `${ns}Z:${token.slice(i, j)}`, factor: 0, value: 8, group: 'a' });
    }
  }
  for (let i = 0; i + 2 <= token.length; i += 1) alts.push({ key: `${ns}z:${token.slice(i, i + 2)}`, factor: 0, value: 3, group: 'b' });
  return alts;
}

/** Do not infer a language from a shared spelling or interpret translated words as English styles. */
function localPlan(query: string, locale?: string): Plan | undefined {
  const lang = phraseLanguage(locale);
  if (!lang || /^[a-z0-9-]+\.[a-z0-9-]+$/i.test(query.trim())) return;
  const parts = localWords(query, lang);
  if (!parts.length) return;
  const ns = `${lang}:`;
  const tokens = [...new Set(parts)].map((token) => ({ token, alts: localAlts(token, lang) }));
  return { ns, phrase: parts.join(' '), all: [], tokens };
}

// Secondary keys only: a literal name always keeps its original posting and weight.
function formOf(w: string, lang: string): string {
  if (lang === 'ar') return w.replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (w.length < 4) return w;
  if (lang === 'ru') return w.replace(/(?<=.{3})(?:иями|ами|ями|ого|его|ому|ему|ая|яя|ое|ее|ие|ые|ий|ый|ой|ую|юю|ах|ях|ов|ев|ей|ом|ем|ам|ям|ым|им|ых|их|а|я|ы|и|е|у|ю|о|ь)$/u, '');
  if (lang === 'de') return w.replace(/(?<=.{3})(?:en|er|e|n|s)$/, '');
  if (lang === 'fr') return w.replace(/(?<!e)aux$/, 'al').replace(/[sx]$/, '').replace(/(?<=.{3})e$/, '');
  if (lang === 'pt') w = w.replace(/(?:oes|aes)$/, 'ao');
  if (lang === 'es' || lang === 'pt') return w.replace(/(?<=[lnrsz])es$|s$/, '').replace(/(?<=.{3})[ao]$/, '');
  return w;
}

function localAlts(word: string, lang: string): Alt[] {
  const ns = `${lang}:`;
  if (LOCAL_RUNS[lang]) return runAlts(word, ns);
  const alts: Alt[] = [{ key: ns + word, factor: 1, group: 'a' }];
  if (word.length >= 3) alts.push({ key: `${ns}~${formOf(word, lang)}`, factor: 0.94, group: 'a' });
  return alts;
}

/** Use an affix or a compound only when the resulting words are in the vocabulary. */
function wordParts(word: string, lang: string, map: Map<string, string[]>): string[] {
  if (map.has(word)) return [word];
  if (lang === 'ja') return segments(word, map);
  if (lang === 'ko') {
    const base = word.replace(/(?:으로|은|는|이|가|을|를|의|에|로|와|과|도)$/, '');
    if (map.has(base)) return [base];
    if (map.get(base + '색')?.some((w) => Object.hasOwn(COLOR_WORDS, w))) return [base + '색'];
  }
  if (lang === 'ar') {
    const normalized = formOf(word, lang);
    for (const prefix of ['ال', 'وال', 'فال', 'بال', 'كال', 'لل', 'و', 'ف', 'ب', 'ل', 'ك']) {
      if (!normalized.startsWith(prefix)) continue;
      const base = normalized.slice(prefix.length);
      if (map.has(base) || map.has('~' + base)) return [base];
    }
  }
  if (lang === 'de') {
    for (let i = word.length - 3; i >= 3; i--) {
      const right = word.slice(i);
      if (!map.has(right)) continue;
      const left = word.slice(0, i);
      for (const base of [left, left.replace(/[ns]$/, ''), left.replace(/en$/, '')]) {
        if (map.has(base)) return [base, right];
      }
    }
  }
  return [word];
}

// Prepare the inverted vocabulary once per dictionary object, including for cached split files.
const prepared = new WeakMap<Dictionary, Map<string, string[]>>();
function vocabulary(dict: Dictionary, lang: string): Map<string, string[]> {
  let map = prepared.get(dict);
  if (map) return map;
  map = new Map();
  for (const [foreign, english] of Object.entries(dict)) {
    const key = localWords(foreign, lang).join(' ');
    if (!key) continue;
    const keys = [key];
    if (!LOCAL_RUNS[lang] && !key.includes(' ') && english.length) keys.push('~' + formOf(key, lang));
    for (const k of keys) {
      if (!english.length || !map.has(k)) map.set(k, [...english]);
      else if (map.get(k)!.length) map.set(k, [...new Set([...map.get(k)!, ...english])]);
    }
  }
  prepared.set(dict, map);
  return map;
}

/** Longest match first. Retain contiguous unknown spans rather than dropping characters. */
function segments(word: string, map: Map<string, string[]>): string[] {
  const out: string[] = [];
  let unknown = 0;
  for (let at = 0; at < word.length;) {
    let end = Math.min(at + 32, word.length);
    while (end > at && !map.has(word.slice(at, end))) end--;
    if (end === at) { at++; continue; }
    if (unknown < at) out.push(word.slice(unknown, at));
    out.push(word.slice(at, end));
    unknown = at = end;
  }
  if (unknown < word.length) out.push(word.slice(unknown));
  return out;
}

function dictionaryGroups(phrase: string, lang: string, map: Map<string, string[]>) {
  const parts = phrase.split(' ');
  const groups: { word: string; english: string[] }[] = [];
  for (let i = 0; i < parts.length; i++) {
    const pair = parts[i] + ' ' + (parts[i + 1] ?? '');
    const words = map.has(pair) ? [pair] : wordParts(parts[i]!, lang, map);
    if (words[0] === pair) i++;
    for (const word of words) {
      const english = map.get(word) ?? map.get('~' + formOf(word, lang));
      if (english?.length === 0) continue;
      groups.push({ word, english: english?.filter(Boolean) ?? [] });
    }
  }
  return groups;
}

/** Words without an English alternative, for diagnosing gaps in translated search. */
export function unmappedWords(query: string, lang: string, dict?: Dictionary): string[] {
  const parts = localWords(query, lang);
  if (!dict || !parts.length) return parts;
  return dictionaryGroups(parts.join(' '), lang, vocabulary(dict, lang)).filter((g) => !g.english.length).map((g) => g.word);
}

function translate(p: Plan, dict: Map<string, string[]> | undefined, themes: readonly string[]): Plan {
  if (!p.ns || !dict) return p;
  const lang = p.ns.slice(0, -1);
  const groups = dictionaryGroups(p.phrase, lang, dict);
  if (!groups.length) return { ...p, tokens: [] };
  const modifier = (w: string) => manner(w) || Object.hasOwn(COLOR_WORDS, w) || themes.includes(own(THEME_ALIASES, w) ?? w);
  const subjects = groups.filter((g) => !g.english.some(modifier));
  const search = subjects.length ? subjects : groups;
  const all = groups.flatMap(({ english }) => {
    const style = english.find(modifier) ?? english.find((w) => materialId(w) || Object.hasOwn(ELEMENT_ALIASES, w));
    return style ? [style] : english;
  });
  const tokens = search.map(({ word, english }) => {
    // A mapped run is already segmented: use its whole-run and substring
    // postings without splitting the segment into still smaller fragments.
    const alts: Alt[] = word.split(' ').flatMap((w) =>
      LOCAL_RUNS[lang] && english.length ? localAlts(w, lang).slice(0, 2) : localAlts(w, lang));
    for (const w of english) for (const alt of altsOf(w)) {
      if (!alt.prefix) alts.push({ ...alt, factor: alt.factor * 0.98, group: 's' });
    }
    return { token: english[0] ?? word, alts };
  });
  const core = search.map((g) => g.word).join(' ');
  const sources = search.map(({ word }, index) => ({ word, index }));
  return { ...p, translated: true, all, tokens, sources, ...(core !== p.phrase ? { core } : {}) };
}

/** A literal translated phrase keeps its own ranking. For Spanish and Portuguese,
 * read other queries as English, attaching senses to a single subject token. */
function glossPlan(raw: Plan, map: Map<string, string[]>, themes: readonly string[], lookup: Lookup): Plan | undefined {
  const code = raw.ns!.slice(0, -1);
  if ((code === 'es' || code === 'pt') && !lookup.get(exactKey(raw))) {
    const source = dictionaryGroups(raw.phrase, code, map);
    const groups = source.filter((g) => g.english.length);
    const english = queryPlan(groups.map((g) => g.english[0]).join(' '), themes, false);
    if (english.tokens.length) {
      for (const token of english.tokens) for (const g of groups) {
        if (g.english[0] !== token.token) continue;
        for (const w of g.english.slice(1)) token.alts.push(...altsOf(w));
      }
      const positions = new Map(english.tokens.map(({ token }, i) => [token, i]));
      const sources = source.flatMap(({ word, english: [term] }) => {
        const index = term ? positions.get(term) : -1;
        return index === undefined ? [] : [{ word, index }];
      });
      return { ...english, ns: raw.ns!, translated: true, gloss: true, sources };
    }
  }
}

function scriptLanguage(query: string): string | undefined {
  if (/\p{Script=Cyrillic}/u.test(query)) return 'ru';
  if (/\p{Script=Arabic}/u.test(query)) return 'ar';
  if (/\p{Script=Hangul}/u.test(query)) return 'ko';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(query)) return 'ja';
  return undefined;
}

// Only languages with overlapping scripts need membership tests. Each filter uses four
// double-hashed probes into a printable six-bits-per-character bitmap (JSON and browser safe).
const LATIN_LANGS = ['es', 'pt', 'fr', 'de'];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
type LanguageHints = Record<string, string>;
function probes(word: string, length: number): number[] {
  const h = fnv1a(word);
  const step = (fnv1a(word, 0x9e3779b9) | 1) >>> 0;
  return [0, 1, 2, 3].map((i) => (h + i * step) % length);
}
function membership(tokens: Set<string>, bitsPerWord: number): string {
  const bits = new Uint8Array(Math.max(64, Math.ceil(tokens.size * bitsPerWord / 6)));
  for (const word of tokens) for (const at of probes(word, bits.length * 6)) bits[Math.floor(at / 6)]! |= 1 << (at % 6);
  return Array.from(bits, (b) => ALPHABET[b]).join('');
}
function containsWord(bits: string, word: string): boolean {
  return probes(word, bits.length * 6).every((at) =>
    (ALPHABET.indexOf(bits[Math.floor(at / 6)]!) & (1 << (at % 6))) !== 0);
}

/** Routing only: positive whole-phrase probes must still be checked against the actual text. */
export interface PhraseRoutes { words: LanguageHints; literals: LanguageHints; overlap: LanguageHints }
const literalProbes = (key: string) => [key, '!' + key, '#' + key];
const routeKey = (alts: Alt[]) => fnv1a(alts.at(-1)!.key).toString(36);
export function phraseRoutes(rows: readonly FindRow[]): PhraseRoutes {
  const live = rows.filter((r) => r.quality !== 0);
  const literals: LanguageHints = {}, overlap: LanguageHints = {};
  for (const code of [...LATIN_LANGS, 'ja']) {
    const phrases = tieClues(live, {}, new Map(), live.length, [code], 'phrase');
    if (phrases.size) literals[code] = membership(new Set([...phrases.keys()].flatMap(literalProbes)), 9);
    if (code === 'ja') continue;
    live.forEach((row, i) => {
      // One slot per effect modulo 1024. Hash and slot collisions only overestimate overlap.
      const slot = String.fromCharCode(0x400 + i % 1024);
      for (const phrase of row.find?.[code] ?? []) for (const word of localWords(phrase, code)) {
        const key = routeKey(localAlts(word, code));
        if (!(overlap[key] ??= '').includes(slot)) overlap[key] += slot;
      }
    });
  }
  return { words: languageHints(live), literals, overlap };
}

// Each literal Latin word also has its normalized key (or is too short to have one).
// A phrase hit requires all tokens; otherwise each token contributes at most 8.
function couldBeat(p: Plan, routes: PhraseRoutes, own: number, best: number): boolean {
  const counts = new Map<string, number>();
  let high = 0;
  for (const token of p.tokens) for (const slot of routes.overlap[routeKey(token.alts)] ?? '') {
    const count = (counts.get(slot) ?? 0) + 1;
    counts.set(slot, count);
    high = Math.max(high, count);
  }
  return high === p.tokens.length || own * ownFit(high * 8, p.tokens.length) ** 2 > best;
}

function languageHints(rows: readonly FindRow[], dictionaries?: Dictionaries, languages = [...LATIN_LANGS, 'ja']): LanguageHints {
  const hints: LanguageHints = {};
  for (const lang of languages) {
    const tokens = new Set<string>();
    const short = new Set<string>();
    const add = (phrase: string): void => {
      for (const word of localWords(phrase, lang)) {
        if (lang === 'ja' && !/^\p{Script=Han}+$/u.test(word)) continue;
        tokens.add(word);
      }
    };
    for (const row of rows) for (const phrase of row.find?.[lang] ?? []) {
      add(phrase);
      if (lang !== 'ja') {
        const literal = localWords(phrase, lang).join(' ');
        if (literal && literal.length <= 3) short.add(literal);
      }
    }
    if (short.size) hints[lang + 'Short'] = [...short].sort().join(' ');
    for (const key of Object.keys(dictionaries?.[lang] ?? {})) add(key);
    if (!tokens.size) continue;
    for (const word of LOCAL_STOP[lang]!) tokens.add(formOf(word, lang));
    hints[lang] = membership(tokens, 7);
  }
  return hints;
}
function knows(hints: LanguageHints, lang: string, word: string): boolean {
  const bits = hints[lang];
  return !!bits && (LOCAL_STOP[lang]!.includes(word) || containsWord(bits, word));
}

// Link ordinals are not effects and may be interleaved by a legacy table.
function rareStem(list: readonly number[] | undefined, effects: number): boolean {
  if (!list) return false;
  let count = 0;
  for (let i = 0; i < list.length && count < 2; i += 2) if (list[i]! < effects) count++;
  return count < 2;
}

/** Small annotations travel in the standard bucket already fetched for a phrase or stem.
 * Keep the original words (including articles) for deciding whole-phrase ties. */
function tieClues(rows: readonly FindRow[], input: IndexInput, postings: Map<string, number[]>, effects: number,
  languages = [...LATIN_LANGS, 'ja'], part?: 'phrase' | 'style') {
  const clues = new Map<string, string[]>();
  const add = (key: string, value: string) => {
    const list = clues.get(key) ?? [];
    if (!list.includes(value)) list.push(value);
    clues.set(key, list);
  };
  for (const lang of languages) {
    if (part !== 'style') for (const row of rows) for (const phrase of row.find?.[lang] ?? []) {
      const literal = phraseOf(phrase);
      if (lang === 'ja' && !/^[\p{Script=Han}\s]+$/u.test(literal)) continue;
      if (localWords(phrase, lang).length) add('=' + literal, lang);
    }
    if (lang === 'ja' || part === 'phrase') continue;
    for (const [foreign, english] of Object.entries(input.dictionaries?.[lang] ?? {})) {
      const word = localWords(foreign, lang).join(' ');
      if (!english[0] || !word || word.includes(' ') || foreign.includes(' ')) continue;
      const key = stem(word);
      if (!rareStem(postings.get(key), effects)) continue;
      add(key, `${word}:${lang}:${english[0]}`);
    }
  }
  // Existing translation-table phrases are part of the standard vocabulary.
  for (const table of Object.values(input.i18n ?? {})) for (const term of Object.keys(table ?? {})) {
    clues.set('=' + phraseOf(term), ['en']);
  }
  return clues;
}

function styleWord(w: string, themes: readonly string[], elements: readonly string[]): boolean {
  return manner(w) || Object.hasOwn(COLOR_WORDS, w) || !!materialId(w) ||
    themes.includes(own(THEME_ALIASES, w) ?? w) || elements.includes(own(ELEMENT_ALIASES, w) ?? w);
}

interface Decision { codes: string[]; covered: boolean; standardLeads: boolean; style?: string }
function languageCheck(query: string, standard: Plan, lookup: Lookup, themes: readonly string[], elements: readonly string[], deferClues = false) {
  if (/^[a-z0-9-]+\.[a-z0-9-]+$/i.test(query.trim())) return;
  const han = /^[\p{Script=Han}\s]+$/u.test(query);
  if (!han && !/\p{Script=Latin}/u.test(query)) return;
  const tokens = han ? standard.tokens.map((t) => t.token) : words(query.toLowerCase().replace(/ß/g, 'ss').replace(/œ/g, 'oe'));
  if (!tokens.length || lookup.get(exactKey(standard))) return;
  const exact = deferClues ? [] : lookup.clues?.(exactKey(standard)) ?? [];
  if (exact.includes('en')) return;
  const content = new Set(standard.tokens.map((t) => t.token));
  const known = (word: string) => han ? !!lookup.get(`Z:${word}`) || !!lookup.get(`z:${word}`) :
    !content.has(word) || !!lookup.get(stem(word)) || STOP_WORDS.has(word);
  const accented = !han && /[^\x00-\x7f]/.test(query.replace(/[^\p{Script=Latin}]/gu, ''));
  const count = tokens.filter(known).length;
  const covered = count === tokens.length && !accented;
  const styles = new Map<string, Set<string>>();
  if (!han && tokens.length > 1) for (const word of content) {
    if (styleWord(word, themes, elements)) continue;
    for (const entry of lookup.clues?.(stem(word)) ?? []) {
      const [source, code, primary] = entry.split(':');
      if (source !== word || !code || !primary || !styleWord(primary, themes, elements)) continue;
      if (!styles.has(word)) styles.set(word, new Set());
      styles.get(word)!.add(code);
    }
  }
  if (!deferClues && covered && !exact.length && !styles.size) return;
  return { tokens, han, covered, exact, styles, count: accented && tokens.length > 1 ? Math.min(count, tokens.length - 1) : count };
}
function identify(hints: LanguageHints, check: NonNullable<ReturnType<typeof languageCheck>>): Decision {
  const { tokens, exact, covered, styles } = check;
  const candidates = [{ code: 'en', hits: check.count }];
  for (const code of check.han ? ['ja'] : LATIN_LANGS) {
    if (!hints[code]) continue;
    if (!check.han && tokens.length === 1 && tokens[0]!.length <= 3 && !hints[code + 'Short']?.split(' ').includes(tokens[0]!)) continue;
    const hits = tokens.filter((word) => {
      if (knows(hints, code, word)) return true;
      if (code === 'de') for (let i = 3; i <= word.length - 3; i++) {
        if (knows(hints, code, word.slice(i)) && knows(hints, code, word.slice(0, i))) return true;
      }
      return false;
    }).length;
    if (hits) candidates.push({ code, hits });
  }
  const high = Math.max(...candidates.map((c) => c.hits));
  const tied = candidates.filter(({ hits }) => hits >= high - 1);
  const unique = new Set<string>();
  for (const codes of styles.values()) {
    const matching = tied.filter(({ code }) => codes.has(code));
    if (matching.length === 1) unique.add(matching[0]!.code);
  }
  const style = unique.size === 1 ? [...unique][0] : undefined;
  // Prioritize literal matches when more than three languages overlap. Stable sort
  // retains standard, es, pt, fr, de order for equal coverage.
  const codes = tied.sort((a, b) => Number(exact.includes(b.code)) - Number(exact.includes(a.code)) || b.hits - a.hits)
    .slice(0, 3).map((c) => c.code);
  if (tied.some((c) => c.code === 'en') && !codes.includes('en')) codes[2] = 'en';
  if (style && !codes.includes(style)) codes[codes[2] === 'en' ? 1 : 2] = style;
  const standardLeads = candidates.slice(1).every((c) => c.hits < check.count);
  return { codes, covered, standardLeads, ...(style ? { style } : {}) };
}

interface Candidate { code: string; out: Match[]; exact: boolean; best: number }
function candidate(code: string, out: Match[], exact: boolean): Candidate {
  return { code, out, exact, best: out.reduce((p, m) => Math.max(p, m.p), 0) };
}
function choose(decision: Decision, answers: Candidate[]): Match[] {
  const standard = answers.find((a) => a.code === 'en');
  const order = ['en', ...LATIN_LANGS, 'ja'];
  const best = answers.sort((a, b) => Number(b.exact) - Number(a.exact) || b.best - a.best ||
    order.indexOf(a.code) - order.indexOf(b.code))[0];
  // A lower-coverage reading of the same effect isn't evidence of a language
  // switch. Preserve the standard options and alternatives unless it adds style.
  const same = decision.standardLeads && !best?.exact && best?.out[0]?.effect === standard?.out[0]?.effect;
  if (standard && (same || best === standard || (decision.covered && (!best?.exact || standard.best >= WEAK_P)))) {
    return answers.find((a) => a.code === decision.style)?.out ?? standard.out;
  }
  return best?.out ?? [];
}

function searchPlans(query: string, standard: Plan, lang: string | undefined, decision?: Decision): Plan[] {
  if (decision) return decision.codes.map((code) => code === 'en' ? standard : localPlan(query, code))
    .filter((p): p is Plan => !!p);
  const preferred = localPlan(query, lang);
  return preferred ? [preferred, standard] : [standard];
}

const exactKey = (p: Plan, phrase = p.phrase): string => `${p.gloss ? '' : p.ns ?? ''}=${phrase}`;

/** Every key a plan reads (prefix scans aside): what a split index must fetch the buckets of. */
export function keysOf(p: Plan): string[] {
  const keys = new Set<string>([exactKey(p), ...(p.core ? [exactKey(p, p.core)] : [])]);
  for (const phrase of p.phrases ?? []) keys.add('=' + phrase);
  for (const word of p.excluded ?? []) keys.add(stem(word));
  for (const t of p.tokens) for (const a of t.alts) if (!a.prefix) keys.add(a.key);
  for (const name of p.events?.events ?? []) for (const w of name.split('.')) keys.add(stem(w));
  if (p.events?.events.length) keys.add('ambient');
  return [...keys];
}

/** Postings by key. `prefixes`, when given, lists the latin keys that start with a stem (an in-memory index only). */
export interface Lookup {
  clues?(key: string): readonly string[] | undefined;
  get(key: string): readonly number[] | undefined;
  prefixes?(stem: string): Iterable<string>;
}

/**
 * One ranked candidate: its number, how many query words it matched, its score and its unweighted `pq`: p * q, where
 * an effect's own p is the `own` prior scaled by how strongly its words matched (all query words in its id or title
 * is full strength) and a link's p is its own times `share`, the share of its title's words the query named.
 */
export interface Scored { ord: number; matched: number; score: number; pq: number; order: number; share: number; exact: boolean; preserved?: boolean; sentenceP?: number }

/** The most a link counts for when the query is not its keyword exactly: it was judged for other words. */
export const NEAR_LINK = 0.5;

/** How strongly an effect's own words answered: 1 when the query's words all hit its id, title or exact phrase. */
export const ownFit = (score: number, tokens: number): number => Math.min(1, score / (10 * Math.max(1, tokens)));

// Ordering only. Whole phrases beat incidental mentions, especially an effect's primary keyword (21),
// even more so when its short id agrees (22), or the literal id or alias was requested (100).
const specificity = (weight: number): number => weight >= 22 ? 4 : weight === 21 ? 2.5 : weight ? 1.5 : 1;

/**
 * Score every candidate of a plan, best first: specificity-weighted p * q, then the most query words
 * matched, then the whole query being its id, title or keyword, then the highest
 * score, then the lowest number. `effects` is how many numbers are effects (the rest are links).
 */
export function score(p: Plan, lookup: Lookup, effects = Infinity, priors: Priors = PRIORS): Scored[] {
  return scoring(p, lookup, effects, priors).top;
}

// Retain the per-token winners just until we have explained the returned matches.
interface Ranking {
  top: Scored[]; hits: Map<number, number>[];
  titles?: { candidates: Scored[]; apply: (rows: EffectEntry[]) => void };
}
const subjectCount = (p: Plan): number => p.tokens.filter((t) => !t.optional).length || p.tokens.length;

// Compare identity in the other direction: how much of a name did the user say?
// Common single words are poor evidence. Use posting frequency, not a vocabulary
// of favoured subjects. Multiword phrases and primary keywords are more specific.
function sentenceEvidence(p: Plan, lookup: Lookup, effects: number) {
  const said = new Set(p.all.flatMap(forms));
  const subjects = new Set(p.tokens.flatMap((t) => t.optional ? [] : (t.alternatives ?? [t.token]).flatMap(forms)));
  const strength = (parts: string[], primary: boolean) => {
    if (parts.length >= 2) return Math.min(1, (primary ? 0.9 : 0.63) + (parts.length - 2) * 0.08);
    const list = lookup.get(stem(parts[0]!)) ?? [];
    let frequency = 0;
    while (frequency * 2 < list.length && list[frequency * 2]! < effects) frequency++;
    return (primary ? 0.82 : 0.55) / (1 + frequency / 500);
  };
  const names = new Map<number, number>();
  for (const phrase of p.phrases!) {
    const list = lookup.get('=' + phrase) ?? [];
    const parts = phrase.split(' ').filter((w) => !STOP_WORDS.has(w));
    if (!parts.length) continue;
    for (let i = 0; i < list.length; i += 2) {
      const ord = list[i]!;
      const weight = Math.floor(list[i + 1]! / PRIOR_SCALE);
      if (ord >= effects || weight < 20 || weight > 22) continue;
      const identity = strength(parts, weight >= 21);
      // Weight 21 names a primary keyword without id corroboration. It can
      // still be a loose synonym, unlike a title or a matching short id.
      names.set(ord, Math.max(names.get(ord) ?? 0, weight === 21 && parts.length > 1 ? identity * 0.8 : identity));
    }
  }
  const titleFit = (title: string) => {
    const parts = words(title).filter((w) => !STOP_WORDS.has(w));
    const found = parts.filter((w) => forms(w).some((f) => said.has(f)));
    if (!found.some((w) => forms(w).some((f) => subjects.has(f)))) return 0;
    if (parts.length === found.length) return strength(parts, true);
    // For a fragment, require literal stems: a different subject sharing
    // only an inflected action is not independent support for a keyword.
    return found.length >= 2 && found.every((w) => said.has(stem(w))) ? 0.9 * found.length / parts.length : 0;
  };
  // A contained noun can be a prop between two requested actions. In an
  // actor-led "... does X and does Y" clause, check for evidence of either verb.
  const verbs = new Set<string>();
  for (const m of p.all.join(' ').matchAll(/\b(\w+) (\w{3,}s) (?:\w+ ){0,8}and (\w{3,}s)\b/g)) {
    if (SCENE_WORDS.has(m[1]!)) { verbs.add(m[2]!); verbs.add(m[3]!); }
  }
  const actions = p.tokens.flatMap((t, i) => !t.optional && verbs.has(t.token) ? [i] : []);
  return { names, titleFit, actions };
}

function sentenceScore(s: Scored, identity: number, fit: number, own: number, q: number) {
  const evidence = 0.65 * identity + 0.35 * fit;
  const confidence = Math.max(fit ** 2, evidence);
  s.sentenceP = own * confidence;
  s.pq = s.sentenceP * q;
  s.order = own * (0.55 * identity + 0.45 * fit) * (0.75 + 0.25 * q);
}

/** The weight a declared event or category has in the postings; a word in a title or find phrase weighs more. */
const EVENT_WEIGHT = 6;

/** Effects that answer one of these events, each with a posting value: every word of the event's name finds it. */
function answering(events: readonly string[], lookup: Lookup, effects: number): Map<number, number> {
  const out = new Map<number, number>();
  // Background scenery often lists an event it can accompany, but it is not the answer to a moment.
  const scenery = new Set<number>();
  const ambient = lookup.get('ambient') ?? [];
  for (let i = 0; i + 1 < ambient.length; i += 2) if (Math.floor(ambient[i + 1]! / PRIOR_SCALE) >= 10) scenery.add(ambient[i]!);
  for (const name of events) {
    let both: Map<number, number> | undefined;
    for (const word of name.split('.')) {
      const list = lookup.get(stem(word)) ?? [];
      const next = new Map<number, number>();
      for (let i = 0; i + 1 < list.length; i += 2) {
        const ord = list[i]!;
        if (ord < effects && Math.floor(list[i + 1]! / PRIOR_SCALE) >= EVENT_WEIGHT && (!both || both.has(ord))) next.set(ord, list[i + 1]!);
      }
      both = next;
    }
    for (const [ord, value] of both ?? []) if (!scenery.has(ord)) out.set(ord, value);
  }
  return out;
}

function scoring(p: Plan, lookup: Lookup, effects: number, priors: Priors): Ranking {
  // Events only help where the words alone found nothing sure: a confident answer is never reordered.
  if (p.events) {
    const { events: _named, ...wordsOnly } = p;
    const plain = scoring(wordsOnly, lookup, effects, priors);
    const sure = (s: Scored) => (s.ord < effects ? s.sentenceP ?? priors.own * ownFit(s.score, subjectCount(p)) ** 2 : s.pq) >= WEAK_P;
    if (plain.top.some(sure)) return plain;
  }
  const hits: Ranking['hits'] = [];
  const matched = new Map<number, number>();
  const total = new Map<number, number>();
  const prior = new Map<number, number>();
  const size = new Map<number, number>();
  const note = (ord: number, value: number): number => {
    if (!prior.has(ord)) prior.set(ord, (value % PRIOR_SCALE) / (PRIOR_SCALE - 1));
    const raw = Math.floor(value / PRIOR_SCALE);
    if (ord < effects) return raw;
    size.set(ord, raw % 16);
    return Math.floor(raw / 16);
  };
  // Context still matches and breaks ties. Only score it as a subject when there
  // isn't a more specific idea (e.g. the only noun in the request is "sky").
  const subjects = subjectCount(p);
  const context = subjects < p.tokens.length ? new Map<number, number>() : undefined;
  const excluded = new Set<number>();
  for (const word of p.excluded ?? []) {
    const list = lookup.get(stem(word)) ?? [];
    for (let i = 0; i + 1 < list.length; i += 2) {
      const ord = list[i]!;
      if (ord < effects && Math.floor(list[i + 1]! / PRIOR_SCALE) === 10) excluded.add(ord);
    }
  }
  const declared = p.events && answering(p.events.events, lookup, effects);
  for (const { token, alts, optional } of p.tokens) {
    const a = new Map<number, number>();
    const b = new Map<number, number>();
    const s = new Map<number, number>();
    const into = (m: Map<number, number>, ord: number, v: number): void => { if (v > (m.get(ord) ?? 0)) m.set(ord, v); };
    for (const alt of alts) {
      const target = alt.group === 'a' ? a : alt.group === 'b' ? b : s;
      const keys = alt.prefix ? [...(lookup.prefixes?.(alt.key) ?? [])].filter((k) => k !== alt.key) : [alt.key];
      for (const key of keys) {
        const list = lookup.get(key);
        if (!list) continue;
        for (let i = 0; i + 1 < list.length; i += 2) {
          const ord = list[i] as number;
          into(target, ord, alt.value ?? note(ord, list[i + 1] as number) * alt.factor);
          if (alt.value !== undefined) note(ord, list[i + 1] as number);
        }
      }
    }
    for (const [ord, v] of b) if (!a.has(ord)) a.set(ord, v);
    for (const [ord, v] of s) into(a, ord, v);
    // The word that named an event also finds what declares that event, as the event's own name would.
    if (declared && p.events!.said.includes(token)) {
      for (const [ord, value] of declared) { note(ord, value); into(a, ord, EVENT_WEIGHT); }
    }
    hits.push(a);
    for (const [ord, v] of a) {
      if (v <= 0) continue;
      if (optional && context) {
        // A title or find phrase can distinguish "game over" from "game".
        // Don't reward a stray preposition from the description.
        if (v >= 8) context.set(ord, (context.get(ord) ?? 0) + 1);
        continue;
      }
      matched.set(ord, (matched.get(ord) ?? 0) + 1);
      total.set(ord, (total.get(ord) ?? 0) + v);
    }
  }
  // The whole query is this one's id, title, find phrase or link keyword: it matches every word as a title word
  // would, even where a common word's list was capped, and gains the phrase's weight.
  const literal = lookup.get(exactKey(p)) ?? [];
  const exact = [...literal, ...(p.core && !(p.ns && !p.gloss && literal.length) ? lookup.get(exactKey(p, p.core)) ?? [] : [])];
  const whole = new Map<number, number>();
  for (let i = 0; i + 1 < exact.length; i += 2) {
    const ord = exact[i] as number;
    const w = note(ord, exact[i + 1] as number);
    // A direct request for a preserved id is unambiguous, even beside a higher-quality word match.
    if (ord < effects && w === PRESET_ID && p.phrase.includes('.')) {
      const pq = priors.own * (prior.get(ord) ?? 1);
      return { hits, top: [{ ord, matched: p.tokens.length, score: w, pq, order: pq * specificity(w), share: 1, exact: true, preserved: true }] };
    }
    whole.set(ord, Math.max(w, whole.get(ord) ?? 0));
    matched.set(ord, p.tokens.length);
    total.set(ord, Math.max(total.get(ord) ?? 0, 10 * p.tokens.length) + w);
  }
  const out: Scored[] = [];
  for (const [ord, m] of matched) {
    const sc = total.get(ord) ?? 0;
    const q = prior.get(ord) ?? 1;
    // A link counts at the share of its title the query named and the share of the query it answered.
    // (a word of its context, such as the idea's family, answers less than a word of its title).
    // A link judged for other words than these counts at most at NEAR_LINK of its p.
    if (excluded.has(ord) && !whole.has(ord)) continue;
    const fit = ownFit(sc, subjects);
    const share = whole.has(ord) ? 1 : NEAR_LINK * Math.min(1, m / Math.max(1, size.get(ord) ?? 1)) * fit;
    const pq = ord < effects ? priors.own * fit ** 2 * q : q * share;
    const order = pq * specificity(whole.get(ord) ?? 0);
    const count = whole.has(ord) ? m : m + (context?.get(ord) ?? 0);
    out.push({ ord, matched: count, score: sc, pq, order, share, exact: whole.has(ord) });
  }
  if (!p.phrases || p.ns || !out.length) return { hits, top: out.sort(byScore) };
  const evidence = sentenceEvidence(p, lookup, effects);
  const consider = (s: Scored, title = 0) => {
    const phrase = evidence.names.get(s.ord) ?? 0;
    // Agreement with a partial title helps distinguish a real subject from
    // a secondary keyword on an otherwise unrelated effect.
    const missedActions = evidence.actions.length >= 2 && evidence.actions.every((i) => !hits[i]?.has(s.ord));
    const supported = phrase && title ? Math.min(0.9, phrase + 0.2 * title) : 0;
    const identity = missedActions ? 0 : Math.max(title, phrase, supported);
    sentenceScore(s, identity, ownFit(s.score, subjects), priors.own, prior.get(s.ord) ?? 1);
  };
  // Check titles for the strongest ordinary hits too, before phrase matches
  // can crowd out an inflected or reordered title. Bound split-index page reads.
  const candidates = out.filter((s) => s.ord < effects && !s.exact).sort((a, b) => b.score - a.score || byScore(a, b));
  const ordinary = candidates.slice(0, 12);
  for (const s of candidates) consider(s);
  out.sort(byScore);
  const shortlist = [...new Set([...ordinary, ...out.slice(0, 6).filter((s) => s.sentenceP !== undefined)])];
  return { hits, top: out, titles: { candidates: shortlist, apply(rows) {
    shortlist.forEach((s, i) => consider(s, evidence.titleFit(rows[i]!.title)));
    out.sort(byScore);
  } } };
}

type Order = Pick<Scored, 'order' | 'matched' | 'exact' | 'score' | 'ord'>;
const byScore = (x: Order, y: Order) => y.order - x.order || y.matched - x.matched || Number(y.exact) - Number(x.exact) || y.score - x.score || x.ord - y.ord;

// Prefer a complete mode over incidental words ("spark fan" rather than a spark on a wire). A mode
// describes the shape, not necessarily a variant on the lead. Only styleFromWords can select a variant.
const KIND_WORDS: Readonly<Record<string, string>> = {
  tornado: 'vortex', twister: 'vortex', whirlpool: 'vortex', whirlwind: 'vortex', cyclone: 'vortex',
  spark: 'spray', burst: 'spray', halo: 'glow', ribbon: 'trail', ember: 'motes',
};
type Near = { kind: KindEntry; overlap: number; mode?: string };
const shapeWords = (p: Plan) => p.tokens.map((t) => t.token).filter((w) => !materialId(w) || w === 'sparks');
const namesKind = (w: string, kind: KindEntry) => w === stem(kind.id) || own(KIND_WORDS, w) === kind.id;
export function nearestKind(p: Plan, kinds: readonly KindEntry[]): Near | null {
  const said = ` ${p.all.map(stem).join(' ')} `;
  const subject = shapeWords(p);
  const stems = (subject.length ? subject : p.tokens.map((t) => t.token)).map(stem);
  let best: Near | null = null;
  let high = -1;
  for (const kind of kinds) {
    const mode = kind.modes?.find((m) => said.includes(` ${m} `));
    const named = stems.some((w) => namesKind(w, kind));
    const hits = stems.filter((w) => kind.words.includes(w) || namesKind(w, kind)).length;
    const overlap = Math.max(hits, mode ? mode.split(' ').length : 0);
    const value = overlap + (named ? 2 : 0) + (mode ? 2 : 0);
    if (value > high) { best = { kind, overlap, ...(mode ? { mode } : {}) }; high = value; }
  }
  return best;
}

// ---------------------------------------------------------------- styles from words

/**
 * The play options a query's words ask for on one effect: colours ('red', 'gold'), an art style ('pixel', 'cartoon'),
 * size, motion, strength, density, an element when the effect takes one ('icy', 'poison') and one of its variants named in full ('emerald plasma').
 */
export function styleFromWords(all: readonly string[], effect: Pick<EffectEntry, 'elemental' | 'variants'>, themes: readonly string[] = [], elements: readonly string[] = []): PlainStyle {
  const style: PlainStyle = {};
  for (const w of all) if (manner(w)) Object.assign(style, MANNER[w]);
  if (Array.isArray(style.stretch)) style.stretch = [...style.stretch];
  const palette = [...new Set(all.map((w) => own(COLOR_WORDS, w)).filter((c): c is string => typeof c === 'string'))].slice(0, 4);
  if (palette.length > 0) style.colors = palette;
  const theme = all.map((w) => own(THEME_ALIASES, w) ?? w).find((w) => themes.includes(w));
  if (theme) style.theme = theme;
  const element = all.map((w) => own(ELEMENT_ALIASES, w) ?? w).find((w) => elements.includes(w));
  if (effect.elemental && element) style.element = element;
  const said = ` ${all.join(' ')} `;
  const variant = effect.variants.find((name) => said.includes(` ${words(String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2')).join(' ')} `));
  if (variant) style.variant = variant;
  return style;
}

/** One effect of a match with the options to play it with. */
export interface MatchStep {
  effect: string;
  options: PlainStyle;
  /** Original clause and its fit. Only chains wait for a previous step. */
  q?: string;
  /** Host placement supplied by the effect registry, and an optional destination anchor. */
  placement?: string;
  at?: 'target';
  after?: 'end' | number | string;
  p?: number;
}

/** A ranked result: an effect, a link to one (or to a pair), or the nearest kind's lead, with its options. */
export interface Match {
  /** Language of a per-effect translation hit. Absent for standard results and kind fallbacks. */
  lang?: string;
  /** The requested context, for playCode's host setup. Absent on ordinary searches. */
  profile?: SearchProfile;
  kind: 'effect' | 'link' | 'kind';
  /** The effect's id, the link's keyword reference, or the kind's id. */
  id: string;
  /** The (first) effect to play. */
  effect: string;
  title: string;
  matched: number;
  score: number;
  /** Probability the answer fits the words. */
  p: number;
  /** Quality of the effect (of a pair: the product). */
  q: number;
  level: Level;
  /** A few words on how it was found: 'own keyword', 'judged link head:fireball', 'nearest kind glow'... */
  why: string;
  /** Plain-JSON play options of the first effect: its link's, with the query's colour, style, element and variant words over. */
  options: PlainStyle;
  /** Every effect to play with its options. A pair without chain plays together. */
  steps: MatchStep[];
  /** Play these steps one after another with sequence, not compose. */
  chain?: true;
  /** Subject words this answer did not cover, in request order. */
  missed?: string[];
  timing: string;
  duration: number;
  needs: string[];
  target: boolean;
}

function missing(p: Plan, themes: readonly string[], elements: readonly string[], covered: (i: number, word: string) => boolean) {
  const missed = new Set<string>();
  const check = (word: string, i: number) => {
    const term = p.tokens[i];
    const token = term?.token;
    if (term?.optional || (term && (term.alternatives ?? [term.token]).some((w) => covered(i, w)))) return;
    // Literal foreign words are not English styles. An unmapped word in a gloss has no token.
    if (token && (!p.ns || p.translated)) {
      if (STOP_WORDS.has(token) || manner(token) || Object.hasOwn(COLOR_WORDS, token)) return;
      if (themes.includes(own(THEME_ALIASES, token) ?? token) || elements.includes(own(ELEMENT_ALIASES, token) ?? token)) return;
    }
    for (const part of word.split(' ')) missed.add(part);
  };
  if (p.sources) for (const { word, index } of p.sources) check(word, index);
  else p.tokens.forEach(({ token }, i) => check(token, i));
  return missed.size ? { missed: [...missed] } : {};
}

// Keep per-step timing until the answer has been deduplicated. Replay words are still searchable
// subjects, not style words: a match for the word already supplies that look.
type BuiltMatch = { match: Match; effects: EffectEntry[] };
const REPLAY = new Map<string, 'reverse' | number>([
  ['reverse', 'reverse'], ['reversed', 'reverse'], ['reversing', 'reverse'], ['backward', 'reverse'],
  ['backwards', 'reverse'], ['rewind', 'reverse'], ['rewinding', 'reverse'], ['rewound', 'reverse'],
  ['twice', 2], ['thrice', 3], ['x2', 2], ['x3', 3], ['x4', 4], ['x5', 5], ['2x', 2], ['3x', 3], ['4x', 4], ['5x', 5],
]);

function applyReplay(m: Match, effects: EffectEntry[], all: readonly string[]): void {
  if (!m.missed?.some((word) => REPLAY.has(word))) return;
  m.missed = m.missed.filter((word) => {
    const replay = REPLAY.get(word);
    // A locale may normalise a spelling that words() did not read as a replay request.
    if (replay === undefined || !all.includes(word)) return true;
    let applied = false;
    for (const [i, { timing, duration }] of effects.entries()) {
      const { options } = m.steps[i]!;
      if (replay === 'reverse') {
        if (timing !== 'once' && timing !== 'transition' && timing !== 'loop') continue;
        options.reverse ??= true;
      } else {
        if (timing !== 'once') continue;
        // Space out the beats, but never wait more than 0.4 game seconds between starts.
        options.repeat ??= { count: replay, delay: Math.round(Math.min(0.4, duration * 0.4) * 100) / 100 };
      }
      applied = true;
    }
    return !applied;
  });
  if (!m.missed.length) delete m.missed;
}

type ReplayReading = { plan: Plan; drop: string[]; lookup?: Lookup };
type AnswerScore = Scored & { reading?: ReplayReading & { hits: Ranking['hits'] } };

// A replay word can name one answer but just control playback on another. Only uncovered
// instructions leave the subject; timing decides later which of them stay in missed.
function replayPlans(p: Plan, ranking: Ranking, standard: Plan, themes: readonly string[], elements: readonly string[]) {
  const replay = standard.all.filter((w) => REPLAY.has(w));
  if (!replay.length || ranking.top[0]?.preserved) return;
  const original: ReplayReading = { plan: p, drop: [] };
  const plans = new Map<string, ReplayReading>();
  const readingFor = (s?: Scored): ReplayReading => {
    if (s?.exact) return original;
    const drop = missing(p, themes, elements, (i) => !!s && !!ranking.hits[i]?.has(s.ord))
      .missed?.filter((w) => replay.includes(w));
    if (!drop?.length) return original;
    const key = drop.join(' ');
    if (!plans.has(key)) {
      const phrase = phraseOf(standard.phrase.replace(/[\p{Script=Latin}\p{M}0-9]+/gu, (w) => drop.includes(words(w)[0] ?? '') ? '' : w));
      const shorter = p.ns ? localPlan(phrase, p.ns.slice(0, -1)) : queryPlan(phrase, themes, standard.phrases !== undefined);
      if (!shorter?.tokens.length) return original;
      plans.set(key, { plan: shorter, drop });
    }
    return plans.get(key)!;
  };
  const unmatched = readingFor(); // An exact alias may have no individual word postings.
  const byOrd = new Map(ranking.top.map((s) => [s.ord, readingFor(s)]));
  if (!plans.size) return;
  const score = (lookup: Lookup, n: number, priors: Priors) => {
    const scored = [original, ...plans.values()].map((row) => ({
      row,
      ranking: row === original ? ranking : scoring(row.plan, row.lookup ?? lookup, n, priors),
    }));
    const titles = scored.flatMap(({ row, ranking: r }) => (row !== original && r.titles ? [r.titles] : []));
    const groups = (): AnswerScore[][] => scored.map(({ row, ranking: r }) => {
      const reading = { ...row, hits: r.hits };
      return r.top.filter((s) => (byOrd.get(s.ord) ?? unmatched) === row).map((s) => ({ ...s, reading }));
    }).filter((group) => group.length);
    return { titles, groups };
  };
  return { plans: [...plans.values()], score };
}

// A category is a fallback palette, not search evidence. Remember it only for
// direct effects, and apply it after language selection, deduplication and ranking.
const categoryElement = new WeakMap<Match, string>();
function withFirstElement(matches: Match[]): Match[] {
  const first = matches[0];
  if (first) {
    const element = categoryElement.get(first);
    if (element && !first.options.theme && !first.options.colors && !first.options.element) first.options.element = element;
  }
  return matches;
}

function matchOf(s: AnswerScore, p: Plan, priors: Priors, effects: EffectEntry[], link: LinkEntry | undefined, themes: readonly string[], elements: readonly string[], hits: Ranking['hits']): BuiltMatch {
  const request = p;
  if (s.reading) ({ plan: p, hits } = s.reading);
  const steps = effects.map((e, i) => {
    // An exact former id selects its preserved look, not style words embedded in the id.
    const variant = !link && e.aliasVariants && Object.hasOwn(e.aliasVariants, p.phrase) ? e.aliasVariants[p.phrase] : undefined;
    return { effect: e.id, options: variant ? { variant } : { ...(link?.o[i] ?? {}), ...styleFromWords(p.all, e, themes, elements) } };
  });
  const first = effects[0] as EffectEntry;
  const q = effects.reduce((x, e) => x * e.q, 1);
  const match: Match = {
    ...(p.ns ? { lang: p.ns.slice(0, -1) } : {}),
    kind: link ? 'link' : 'effect', id: link ? link.id : first.id, effect: first.id, title: link ? link.title : first.title,
    matched: s.matched, score: s.score, p: link ? link.p * s.share : s.sentenceP ?? priors.own * ownFit(s.score, subjectCount(p)) ** 2, q,
    level: link ? link.level : 'own', why: link ? `${link.level === 'judged' ? 'judged link' : 'compiled'} ${link.id}` : 'own keyword',
    options: (steps[0] as MatchStep).options, steps,
    ...missing(p, themes, elements, (i) => s.exact || !!hits[i]?.has(s.ord)),
    timing: first.timing, duration: Math.max(...effects.map((e) => e.duration)), needs: [...new Set(effects.flatMap((e) => e.needs))], target: effects.some((e) => e.target),
  };
  if (!link && first.elemental && !s.preserved && !match.options.colors && !match.options.theme && !match.options.element) {
    const category = first.id.split('.', 1)[0]!;
    if (elements.includes(category) && !p.excluded?.includes(category)) categoryElement.set(match, category);
  }
  if (s.reading?.drop.length) {
    const original = request.sources?.flatMap(({ word }) => word.split(' ')) ?? request.tokens.map(({ token }) => token);
    const missed = new Set([...(match.missed ?? []), ...s.reading.drop]);
    match.missed = [...missed].sort((a, b) => original.indexOf(a) - original.indexOf(b));
  }
  return { match, effects };
}

// Merge by fit across readings, retaining the scorer's order within each one. Only the
// next answer per reading needs its pages loaded to compare the actual link probabilities.
function replayMatches(groups: AnswerScore[][]) {
  const queues = groups.map((group) => group.reverse());
  const heads = new Map<AnswerScore, BuiltMatch>();
  const needed = () => queues.map((q) => q.at(-1)!).filter((s) => !heads.has(s));
  const take = () => {
    const compare = (a: AnswerScore, b: AnswerScore) => heads.get(b)!.match.p - heads.get(a)!.match.p || byScore(a, b);
    queues.sort((a, b) => compare(a.at(-1)!, b.at(-1)!));
    const score = queues[0]!.pop()!;
    if (!queues[0]!.length) queues.shift();
    const built = heads.get(score)!;
    heads.delete(score);
    return { built, score };
  };
  const done = (full: (s: Scored) => boolean) => queues.every((q) => full(q.at(-1)!));
  return { heads, needed, take, done };
}

// With no close literal answer, compose a recognised shape. Require a real subject match: a colour,
// material or manner alone must not turn a longer, unrelated request into a kind hit.
function fallback(p: Plan, kinds: readonly KindEntry[], best?: Match): Near | null {
  if ((p.ns && !p.translated) || (best && best.p >= 0.7)) return null;
  const near = nearestKind(p, kinds);
  if (!best) return near;
  if (!near?.overlap) return null;
  const subject = shapeWords(p).map(stem);
  if (!subject.length) return null;
  if (best.p < 0.2 && near.overlap * 2 >= subject.length) return near;
  // For an explicit material + shape, partial hits on the material alone are common. Only compose
  // above the ordinary weak-match cutoff when the complete shape is a kind name or mode.
  const mode = near.mode?.split(' ').filter((w) => !materialId(w) && !STOP_WORDS.has(w)).join(' ');
  const named = subject.length === 1 && namesKind(subject[0]!, near.kind);
  return materialOf(p.all) && (named || mode === subject.join(' ')) ? near : null;
}

function kindMatch(p: Plan, near: Near, lead: EffectEntry, priors: Priors, themes: readonly string[], elements: readonly string[]): BuiltMatch {
  const options = styleFromWords(p.all, lead, themes, elements);
  const material = materialOf(p.all);
  if (near.overlap && material) {
    const hint = MATERIALS[material]!;
    if (!options.element && lead.elemental && elements.includes(hint.element)) options.element = hint.element;
    if (!options.colors && (!options.element || ['smoke', 'steam', 'dust', 'sparks'].includes(material))) options.colors = [hint.tint];
  }
  const pk = near.overlap > 0 ? priors.kind : priors.none;
  const why = near.overlap ? [`composed kind ${near.kind.id}`, near.mode && `mode ${near.mode}`,
    material && `material ${material}`].filter(Boolean).join(' ') : `nearest kind ${near.kind.id} (no word matched)`;
  const match: Match = {
    ...(p.ns ? { lang: p.ns.slice(0, -1) } : {}),
    kind: 'kind', id: near.kind.id, effect: lead.id, title: lead.title, matched: near.overlap, score: 0, p: pk, q: lead.q, level: 'kind',
    why, options, steps: [{ effect: lead.id, options }],
    ...missing(p, themes, elements, (_, word) => {
      const w = stem(word);
      return near.kind.words.includes(w) || namesKind(w, near.kind) || !!near.mode?.split(' ').includes(w) ||
        (!!near.overlap && !!material && materialId(word) === material);
    }),
    timing: lead.timing, duration: lead.duration, needs: lead.needs, target: lead.target,
  };
  return { match, effects: [lead] };
}

export interface RankOptions extends FindOptions {
  /** Art-style ids, so their names style the play. */
  themes?: readonly string[];
  /** Element ids. */
  elements?: readonly string[];
  /** Also score a word against longer words it begins ("expl" finds explosion) at a third. Default true. */
  prefix?: boolean;
  /** Links, kinds, aliases and blocked terms to build the index with (built once per object). */
  input?: IndexInput;
}

interface MemoryIndex { index: FindIndex; lookup: Lookup; hintsFor(han: boolean): LanguageHints }
const built = new WeakMap<readonly FindRow[], WeakMap<IndexInput, MemoryIndex>>();
const NO_INPUT: IndexInput = {};

/** An in-memory index of rows, built once per rows array and input object. */
export function memoryIndex(rows: readonly FindRow[], input: IndexInput = NO_INPUT): MemoryIndex {
  let byInput = built.get(rows);
  if (!byInput) built.set(rows, (byInput = new WeakMap()));
  let made = byInput.get(input);
  if (!made) {
    const sorted = rows.filter((r) => r.quality !== 0).sort(effectOrder);
    const index = buildParts(sorted, input, false);
    const { load } = pending.get(index)!;
    const clues = new Map<boolean | string, Map<string, string[]>>();
    const source = input.phrases;
    let styles: Map<string, string[]> | undefined;
    const hints = new Map<boolean, LanguageHints>();
    const languages = (han: boolean) => han ? ['ja'] : LATIN_LANGS;
    const get = (key: string) => {
      if (key[2] === ':' && Object.hasOwn(LOCAL_STOP, key.slice(0, 2))) load(key.slice(0, 2));
      return index.postings.get(key);
    };
    const cluesFor = (key: string) => {
      if (!key.startsWith('=')) {
        if (!input.dictionaries || !rareStem(index.postings.get(key), index.effects.length)) return;
        styles ??= tieClues(sorted, input, index.postings, index.effects.length, LATIN_LANGS, 'style');
        return styles.get(key);
      }
      const han = /^=[\p{Script=Han}\s]+$/u.test(key);
      if (source) return languages(han).filter((code) => {
        const bits = source.routes.literals[code];
        if (!bits || !literalProbes(key).every((probe) => containsWord(bits, probe))) return false;
        source.require(code);
        if (!clues.has(code)) clues.set(code, tieClues(sorted, input, index.postings, index.effects.length, [code], 'phrase'));
        return clues.get(code)!.has(key);
      });
      if (!clues.has(han)) clues.set(han, tieClues(sorted, input, index.postings, index.effects.length, languages(han), 'phrase'));
      return clues.get(han)!.get(key);
    };
    const hintsFor = (han: boolean) => {
      if (source) return source.routes.words;
      if (!hints.has(han)) hints.set(han, languageHints(sorted, input.dictionaries, languages(han)));
      return hints.get(han)!;
    };
    const latin = [...index.postings.keys()].filter((k) => /^[a-z0-9]+$/.test(k)).sort();
    const prefixes = (s: string): string[] => {
      let lo = 0;
      let hi = latin.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((latin[mid] as string) < s) lo = mid + 1;
        else hi = mid;
      }
      const out: string[] = [];
      for (let i = lo; i < latin.length && (latin[i] as string).startsWith(s); i += 1) out.push(latin[i] as string);
      return out;
    };
    made = { index, lookup: { get, clues: cluesFor, prefixes }, hintsFor };
    byInput.set(input, made);
  }
  return made;
}

// A translated reading must not hide effects named by standard keys. Keep the
// winning reading first. For a possible API name, surface the strongest standard
// effect next; for prose only fill spare places. Never add prefix expansions.
function standardReading(standard: Plan, hits: Match[], o: FindOptions): Plan | undefined {
  if (!hits[0]?.lang || !standard.tokens.length || (o.limit ?? 10) <= 1) return;
  const name = /^[a-z][a-z0-9_-]*$/i.test(standard.phrase);
  if (!name && (o.lang !== undefined || hits.length >= (o.limit ?? 10))) return;
  return { ...standard, tokens: standard.tokens.map(({ token, alts }) => ({ token,
    alts: alts.filter((a) => !a.prefix && a.group === 'a' && a.value === undefined),
  })) };
}

function includeStandard(hits: Match[], other: Match[], p: Plan, o: FindOptions): Match[] {
  const seen = new Set(hits.map(answerOf));
  const effects = new Set(hits.filter((m) => m.kind === 'effect').map((m) => m.id));
  const extra = other.filter((m) => m.kind === 'effect' && !effects.has(m.id) && !seen.has(answerOf(m)));
  if (!extra.length) return hits;
  if (/^[a-z][a-z0-9_-]*$/i.test(p.phrase) && extra[0]!.score >= 4) hits.splice(1, 0, extra.shift()!);
  return hits.concat(extra).slice(0, Math.ceil(o.limit ?? 10));
}

/** JSON with object keys in order, so equal options give equal text. */
const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
};
/** What a match plays: its effects with their options. Two matches that play the same thing are one answer. */
export const answerOf = (m: Match): string => canonical(m.steps.map((s) => m.chain ? [s.effect, s.options, s.after ?? 'end'] : [s.effect, s.options]));

// Apply the requested theme to the same fresh options the caller will play, before deduplication.
function withProfile(m: Match, o: FindOptions): Match {
  if (!o.profile) return m;
  m.profile = o.profile;
  const theme = (typeof o.theme === 'string' ? o.theme : o.theme?.id) ?? o.profile.theme;
  if (theme) for (const step of m.steps) step.options.theme = theme;
  return m;
}

// A fit grade describes playback, not what the words mean. Keep the original p and q. Use the worst applicable
// grade once, including both steps of a pair: several minor reservations never add up to a hard mismatch.
function fitFactor(m: Match, fit: FitTable, profile: SearchProfile): number {
  const { view, look, backdrop } = profile;
  // Match sizeClass in core/profile.ts. Only the extremes have grades; the standalone CLI embeds this file alone.
  const px = profile.size;
  const size = typeof px !== 'number' ? px : !Number.isFinite(px) || px < 0 ? undefined
    : px < 12 ? 'tiny' : px >= 160 ? 'huge' : undefined;
  let factor = 1;
  for (const { effect, options } of m.steps) {
    const f = fit[effect];
    if (!f) continue;
    // Absent axes are neutral. Relative grades already account for the dark baseline; only check it if asked.
    const grades = [view && f.view?.[view], look && f.look?.[look],
      (backdrop === 'dark' || backdrop === 'light') && f.backdrop?.[backdrop],
      (size === 'tiny' || size === 'huge') && f.size?.[size],
      typeof options.theme === 'string' && f.themes?.[options.theme]];
    if (grades.includes('n')) return 0.1;
    if (grades.includes('c')) factor = 0.9;
  }
  return factor;
}

/** The input is already best first. A duplicate plays identically, so it also has the same fit. Stable insertion
 * keeps the old tie order. Since penalties only decrease order, the next unadjusted order bounds all remaining answers. */
function answers(all: readonly string[], o: FindOptions, fit?: FitTable, orders?: Map<Match, Order>) {
  const limit = Math.ceil(o.limit ?? 10);
  const out: Match[] = [];
  const seen = new Set<string>();
  const values: number[] = [];
  const add = ({ match, effects }: BuiltMatch, scored?: Scored): void => {
    const order = scored?.order ?? 0;
    const m = withProfile(match, o);
    if (m.kind === 'kind' && m.matched) m.why += ` ${JSON.stringify(m.options)}`;
    const key = answerOf(m);
    if (seen.has(key)) return;
    seen.add(key);
    const value = o.profile && fit ? order * fitFactor(m, fit, o.profile) : order;
    applyReplay(m, effects, all);
    orders?.set(m, { order: value, matched: m.matched, score: m.score, exact: scored?.exact ?? false, ord: scored?.ord ?? -1 });
    if (!o.profile || !fit) {
      if (out.length < limit) out.push(m);
      return;
    }
    let i = out.length;
    while (i > 0 && value > values[i - 1]!) i--;
    if (i >= limit) return;
    out.splice(i, 0, m);
    values.splice(i, 0, value);
    if (out.length > limit) { out.pop(); values.pop(); }
  };
  const full = (next: Scored): boolean => !(out.length < limit) && next.order <= (values.at(-1) ?? Infinity);
  return { out, add, full };
}

const partSubjects = (p: Plan) => p.tokens.filter((t) =>
  !t.optional && !framing(t.token) && !stageModifier(t.token) && !STOP_WORDS.has(t.token));

// Keep alternatives and modifiers attached to their subject. Work in offsets so the
// original spelling (including a comma list) is retained in each step's label.
function simultaneous(query: string, p: Plan) {
  if (!p.phrases || /[^\x00-\x7f\s’“”–—]/u.test(query)) return;
  const subjects = new Set(partSubjects(p).flatMap((t) => t.alternatives ?? [t.token]));
  const hasSubject = (s: string) => words(s).some((w) => subjects.has(w));
  const masked = query.replace(alternatives, (list) => list.replaceAll(',', ' '));
  const starts = [0];
  const pieces: string[] = [];
  for (const join of masked.matchAll(/(?:[,:]\s*)?\b(?:and|with|while|as|plus)\b|[,:]/gi)) {
    const end = join.index + join[0].length;
    const left = query.slice(starts.at(-1), join.index).trim();
    if (!hasSubject(left)) continue;
    // A trailing motion describes the carrier, not an independent flying trail.
    if (/with$/i.test(join[0]) && /^\s+(?:a\s+)?trail\s+\w+ing\b/i.test(query.slice(end))) continue;
    pieces.push(left);
    starts.push(end);
    // Bound the extra clause searches on pasted descriptions.
    if (pieces.length >= 8) return;
  }
  if (!hasSubject(query.slice(starts.at(-1)))) {
    pieces.pop();
    starts.pop();
  }
  pieces.push(query.slice(starts.at(-1)).trim());
  const colon = query.indexOf(':');
  return { clauses: pieces, context: starts.filter((start) => start <= colon).length };
}

// Only the full request participates in language selection for splitting. Each clause then uses
// the usual resolver, including its own language choice, profile, deduplication and kind fallback.
function stages(query: string, o: FindOptions, standard: Plan, themes: readonly string[] = []) {
  if (o.lang && !/^en(?:-|$)/i.test(o.lang)) return;
  const ordered = splitQuery(query);
  const chain = ordered.length > 1;
  const split = chain ? { clauses: ordered, context: 0 } : simultaneous(query, standard);
  if (!split || split.clauses.length < 2) return;
  const plans = split.clauses.map((q) => partPlan(q, chain, themes));
  return { chain, ...split, plans, orders: new Map<Match, Order>() };
}

/**
 * The words that choose the effect, and their plan. All the query's words still style the play, so the look clauses
 * after an event ("coin pickup, soft gold") give colours and manner without being searched.
 */
function read(query: string, o: FindOptions, themes: readonly string[] = []): [string, Plan] {
  const clause = o.lang && !/^en(?:-|$)/i.test(o.lang) ? undefined : eventClause(query, themes);
  const standard = plan(clause ?? query, themes);
  if (clause !== undefined) standard.all = words(phraseOf(query));
  return [clause ?? query, standard];
}

// A relative distance describes where to play the effect, not a request for footsteps.
function partPlan(q: string, chain: boolean, themes: readonly string[] = []): Plan {
  return clausePlan(chain ? q : q.replace(/\b(?:a few|several|\d+)\s+(?:steps|feet|metres|meters)\s+away\b/gi, '').trim(), themes);
}

type Stages = NonNullable<ReturnType<typeof stages>>;
function compoundAnswer(request: Stages, whole: Match[], parts: Match[][], themes: readonly string[], o: FindOptions, fit?: FitTable): Match[] {
  const { clauses, orders, chain, plans, context } = request;
  // A Step names one effect, not a nested compose. Never silently discard half of a judged pair.
  let candidates = parts.map((matches, i) => ({
    label: clauses[i]!, one: matches.find((m) => m.steps.length === 1),
    subjects: partSubjects(plans[i]!),
  }));
  // Keep the setup in the full search and styling, but don't play it if the description stands alone.
  if (context && candidates.slice(context).filter(({ one }) => one && one.p >= 0.3).length >= 2) {
    candidates = candidates.slice(context);
  }
  // Staging words are not subject words, even for a literal alternative to a sequence.
  const subjects = new Set(candidates.flatMap(({ label }) => words(label)));
  for (const m of whole) if (m.missed) {
    m.missed = m.missed.filter((word) => subjects.has(word));
    if (!m.missed.length) delete m.missed;
  }
  const single = !chain && whole.find((m) => m.steps.length === 1);
  if (single) {
    // An "or" group shares one posting: no miss only proves one alternative matched,
    // not that the single covers a different effect selected for the group.
    const covered = candidates.filter(({ subjects, one }) => subjects.length && subjects.every((t) =>
      !single.missed?.includes(t.token) && (!t.alternatives || one?.effect === single.effect || orders.get(single)?.exact)));
    if (covered.length >= 2) {
      if (covered.length === candidates.length) return whole;
      const first = covered[0]!;
      first.one = single;
      first.label = covered.map((c) => c.label).join(' and ');
      first.subjects = covered.flatMap((c) => c.subjects);
      candidates = candidates.filter((c) => c === first || !covered.includes(c));
    }
  }
  const strong = !chain && candidates.filter(({ one }) => one && one.p >= WEAK_P).length >= 2;
  const selected: Match[] = [];
  const labels: string[] = [];
  const gaps = new Set<string>();
  for (const { label, one, subjects } of candidates) {
    if (!one || (!chain && one.p < (strong ? WEAK_P : 0.3))) {
      if (chain) return whole;
      for (const t of subjects) gaps.add(t.token);
      continue;
    }
    // The whole-sentence match's misses belong to other parts, resolved separately.
    if (one !== single) for (const word of one.missed ?? []) gaps.add(word);
    if (!chain && selected.some((m) => m.effect === one.effect)) continue;
    selected.push(one);
    labels.push(label);
  }
  if (selected.length < 2) return whole;
  const first = selected[0]!;
  const theme = (o.profile && ((typeof o.theme === 'string' ? o.theme : o.theme?.id) ?? o.profile.theme)) ??
    words(clauses.join(' ')).map((w) => own(THEME_ALIASES, w) ?? w).find((w) => themes.includes(w));
  const steps = selected.map((m, i): MatchStep => {
    const prev = selected[i - 1];
    // An unbounded loop never reaches 'end'. Hand off after one declared period.
    const loop = prev && ['loop', 'sustained', 'reactive'].includes(prev.timing) && prev.options.hold === undefined;
    const destination = !chain && i > 0 && !m.target && /\b(?:enemy|opponent|target|away|destination)\b/i.test(labels[i]!);
    return { q: labels[i]!, effect: m.effect, options: theme ? { ...m.options, theme } : m.options,
      p: m.p, ...(chain ? { after: loop ? prev.duration : 'end' } : {}), ...(destination ? { at: 'target' } : {}) };
  });
  const missed = [...gaps];
  const answer: Match = {
    kind: first.kind, id: first.id, effect: first.effect, options: steps[0]!.options, steps, ...(chain ? { chain: true } : {}),
    title: selected.map((m) => m.title).join(chain ? ' → ' : ' + '), level: first.level,
    why: `${chain ? 'sequence' : 'compose'} of ${steps.length} effects`,
    matched: selected.reduce((n, m) => n + m.matched, 0), score: selected.reduce((n, m) => n + m.score, 0),
    p: Math.min(...selected.map((m) => m.p)), q: selected.reduce((q, m) => q * m.q, 1),
    timing: chain ? selected.at(-1)!.timing : first.timing,
    duration: chain ? selected.reduce((n, m) => n + m.duration, 0) : Math.max(...selected.map((m) => m.duration)),
    needs: [...new Set(selected.flatMap((m) => m.needs))], target: selected.some((m) => m.target),
    ...(missed.length ? { missed } : {}), ...(o.profile ? { profile: o.profile } : {}),
  };
  // Rank simultaneous clauses on the same quality scale as a sentence single.
  // The weakest clause limits fit; q still describes the whole group's quality.
  const strength = chain ? answer.p * answer.q : Math.min(...selected.map((m) => m.p * (0.75 + 0.25 * m.q)));
  const order = strength * (o.profile && fit ? fitFactor(answer, fit, o.profile) : 1);
  const key = { order, matched: answer.matched, exact: false, score: answer.score, ord: Infinity };
  // Reusing the whole match counts its evidence just once. If the extra steps
  // cover none of its misses, they can't earn precedence over that same single.
  const redundant = single && selected.includes(single) && single.missed?.every((word) => gaps.has(word));
  // Credit coverage over a partial single, but never displace an answering judged pair.
  const at = whole.findIndex((m) => {
    if (redundant && m === single) return false;
    if (!chain && !m.missed?.length) {
      if (m.steps.length > 1 && m.level === 'judged') return false;
      // Summing the steps' matched words must not break a tie with a complete single.
      if (m.steps.length === 1 && m.p >= answer.p && m.q >= answer.q) return false;
    }
    return (m.steps.length === 1 && m.missed?.some((w) => !missed.includes(w))) || byScore(key, orders.get(m)!) < 0;
  });
  whole.splice(at < 0 ? whole.length : at, 0, answer);
  return whole.slice(0, Math.ceil(o.limit ?? 10));
}

/**
 * Rank effects and links for a query, best first, each answer once (an effect found by its own words and by a link
 * with the same options is listed at its better place). Never empty while there is an effect: the nearest kind's lead.
 */
export function rank(rows: readonly FindRow[], query: string, o: RankOptions = {}): Match[] {
  const [subject, standard] = read(query, o, o.themes);
  query = subject;
  const request = stages(query, o, standard, o.themes);
  const whole = rankSingle(rows, query, o, standard, request?.orders);
  if (!request || !whole.length || whole[0]?.lang) return withFirstElement(whole);
  // The answer limit applies to the final list, not the search for a playable clause.
  const parts = request.clauses.map((q, i) => rankSingle(rows, q, { ...o, limit: undefined }, request.plans[i]!));
  return withFirstElement(compoundAnswer(request, whole, parts, o.themes ?? [], o, memoryIndex(rows, o.input).index.fit));
}

function rankSingle(rows: readonly FindRow[], query: string, o: RankOptions, standard: Plan, orders?: Map<Match, Order>): Match[] {
  const { index, lookup, hintsFor } = memoryIndex(rows, o.input ?? NO_INPUT);
  const use: Lookup = o.prefix === false ? { get: lookup.get, clues: lookup.clues } : lookup;
  const n = index.effects.length;
  const themes = o.themes ?? [];
  const elements = o.elements ?? [];
  const lang = o.lang ?? scriptLanguage(query);
  const routes = o.input?.phrases?.routes;
  const check = lang === undefined ? languageCheck(query, standard, use, themes, elements, !!routes) : undefined;
  const results = (p: Plan, ranking: Ranking): Match[] => {
    ranking.titles?.apply(ranking.titles.candidates.map((s) => index.effects[s.ord]!));
    const { out, full, add } = answers(standard.all, o, index.fit, orders);
    const matchAt = (s: AnswerScore): BuiltMatch => {
      const link = s.ord >= n ? index.links[s.ord - n] : undefined;
      return matchOf(s, p, index.priors, (link ? link.e : [s.ord]).map((ord) => index.effects[ord] as EffectEntry), link, themes, elements, ranking.hits);
    };
    const replay = replayPlans(p, ranking, standard, themes, elements);
    if (replay && p.ns && p.translated) {
      const code = p.ns.slice(0, -1);
      const map = vocabulary(index.dictionaries![code]!, code);
      for (const row of replay.plans) row.plan = (p.gloss && glossPlan(row.plan, map, themes, use)) || translate(row.plan, map, themes);
    }
    const replayed = replay?.score(p.gloss ? { get: use.get } : use, n, index.priors);
    if (replayed) {
      for (const t of replayed.titles) t.apply(t.candidates.map((s) => index.effects[s.ord]!));
    }
    const groups = replayed?.groups();
    const top = groups?.[0] ?? ranking.top;
    const compose = (best?: Match, score?: Scored) => {
      const near = score?.preserved ? null : fallback(p, index.kinds, best);
      if (near) add(kindMatch(p, near, index.effects[near.kind.lead]!, index.priors, themes, elements), score);
    };
    if (groups && groups.length > 1) {
      const merge = replayMatches(groups);
      while (!merge.done(full)) {
        for (const s of merge.needed()) merge.heads.set(s, matchAt(s));
        const { built, score } = merge.take();
        if (!out.length) compose(built.match, score);
        add(built, score);
      }
      return out;
    }
    const first = top[0] && matchAt(top[0]);
    compose(first?.match, top[0]);
    for (const s of top) {
      if (full(s)) break;
      add(s === top[0] ? first! : matchAt(s), s);
    }
    return out;
  };
  const finish = (hits: Match[]) => {
    const p = standardReading(standard, hits, o);
    return p ? includeStandard(hits, results(p, scoring(p, use, n, index.priors)), p, o) : hits;
  };
  const choices: Candidate[] = [];
  const glosses = new Map<string, Plan>();
  if (check?.covered && !check.styles.size) {
    const out = results(standard, scoring(standard, use, n, index.priors));
    const hit = candidate('en', out, false);
    if (hit.best >= WEAK_P) return out;
    choices.push(hit);
  }
  // A strong standard result needed no translated text. Only now confirm literal ties.
  if (routes && check) {
    check.exact = use.clues?.(exactKey(standard)) ?? [];
    if (check.covered && !check.exact.length && !check.styles.size) return choices[0]!.out;
  }
  const decision = check ? identify(hintsFor(check.han), check) : undefined;
  if (routes && decision?.codes.includes('en') && !choices.length) {
    choices.push(candidate('en', results(standard, scoring(standard, use, n, index.priors)), false));
  }
  for (const raw of searchPlans(query, standard, lang, decision)) {
    if (!raw.ns && choices[0]?.code === 'en') continue;
    const code = raw.ns?.slice(0, -1);
    if (routes && code && LATIN_LANGS.includes(code) && choices[0]?.code === 'en' && !decision?.style &&
        !couldBeat(raw, routes, index.priors.own, choices[0].best)) continue;
    const dict = code && index.dictionaries?.[code];
    const map = code && dict ? vocabulary(dict, code) : undefined;
    const gloss = map && glossPlan(raw, map, themes, use);
    if (gloss && code) glosses.set(code, gloss);
    const p = gloss && (!decision || decision.codes.length === 1) ? gloss : map ? translate(raw, map, themes) : raw;
    const ranking = p.tokens.length ? scoring(p, p.gloss ? { get: use.get } : use, n, index.priors) : { top: [], hits: [] };
    if (!ranking.top.length && p.ns && !p.gloss) continue;
    const out = results(p, ranking);
    if (!decision) return finish(out);
    choices.push(candidate(code ?? 'en', out, !p.gloss && !!use.get(exactKey(p))));
  }
  if (decision && choices.length) {
    const chosen = choose(decision, choices);
    const gloss = decision.codes.length > 1 && glosses.get(chosen[0]?.lang ?? '');
    return finish(gloss ? results(gloss, scoring(gloss, { get: use.get }, n, index.priors)) : chosen);
  }
  return results(standard, scoring(standard, use, n, index.priors));
}

// ---------------------------------------------------------------- the split index

/** File groups of a split index: t buckets of postings, e pages of effects, l pages of links. */
export type FileGroup = 't' | 'e' | 'l';
/** A group with more files than this lists their hashes in table files of TABLE hashes each, not in the manifest. */
export const INLINE_HASHES = 512;
export const TABLE = 256;

/** manifest.json of a split keyword index (registry/k/v1/). */
export interface FindManifest {
  hints?: string;
  slices?: Record<string, string>;
  /** Optional language -> content hash. Old v1 indexes have no dictionary files. */
  dict?: Record<string, string>;
  format: number;
  /** This index's revision: a hash of every file it names. m/<revision>.json is a copy of this manifest. */
  revision: string;
  /** The registry revision it was built from. */
  registry: string;
  effects: number;
  links: number;
  /** Bucket files t/<n>.<hash>.json, n < buckets. */
  buckets: number;
  /** Rows per page file: e/<n>.<hash>.json (effects), l/<n>.<hash>.json (links). */
  page: number;
  themes: string[];
  elements: string[];
  cap: number;
  priors: Priors;
  /** [id, lead effect number, word stems, optional mode phrases]. Older indexes omit the last field. */
  kinds: [string, number, string[], string[]?][];
  /** Earlier ids by the live id. */
  aliases: Record<string, string>;
  /**
   * The content hash of every file by group: `files` lists them in order when a group is small; otherwise `tables`
   * lists the hashes of x/<group>/<n>.<hash>.json, each the hashes of TABLE files.
   */
  files: Partial<Record<FileGroup, string[]>>;
  tables: Partial<Record<FileGroup, string[]>>;
}

/** Where a split index's files are read from. `get` returns the parsed JSON of a path inside the index folder. */
export interface FindStore {
  manifest: FindManifest;
  get(path: string): Promise<unknown>;
}

/** The path of a file of a group with its content hash, and of a table of hashes. */
export const filePath = (group: FileGroup | `x/${FileGroup}`, n: number, hash: string): string => `${group}/${n}.${hash}.json`;
/** The page a number is on. */
export const pageOf = (ord: number, page: number): number => Math.floor(ord / page);
/** An effect page row: [id, title, timing, duration, needs, elemental 0|1, variants, target 0|1, quality]. */
export type EffectPageRow = [string, string, string, number, string[], 0 | 1, string[], 0 | 1, number, Readonly<Record<string, string>>?];
/** A link page row: [keyword ref, effect numbers, options per effect, title, p, 'j' judged | 'c' compiled]. */
export type LinkPageRow = [string, number[], PlainStyle[], string, number, 'j' | 'c'];

export const effectRow = (e: EffectEntry): EffectPageRow => {
  const row: EffectPageRow = [e.id, e.title, e.timing, e.duration, e.needs, e.elemental ? 1 : 0, e.variants, e.target ? 1 : 0, e.q];
  if (e.aliasVariants) row[9] = e.aliasVariants;
  return row;
};
export const linkRow = (l: LinkEntry): LinkPageRow => [l.id, l.e, l.o, l.title, l.p, l.level === 'judged' ? 'j' : 'c'];
const fromEffectRow = (r: EffectPageRow): EffectEntry => ({ id: r[0], title: r[1], timing: r[2], duration: r[3], needs: r[4], elemental: r[5] === 1, variants: r[6], target: r[7] === 1, q: r[8] ?? 1, ...(r[9] ? { aliasVariants: r[9] } : {}) });
const fromLinkRow = (r: LinkPageRow): LinkEntry => ({ id: r[0], e: r[1], o: r[2], title: r[3], p: r[4], level: r[5] === 'j' ? 'judged' : 'compiled' });

/** Bucket count for an index: a power of two giving buckets of about `target` posting numbers each, at least 16. */
export function bucketsFor(index: FindIndex, target = 2048): number {
  let numbers = 0;
  for (const list of index.postings.values()) numbers += list.length;
  let n = 16;
  while (numbers / n > target && n < 65536) n *= 2;
  return n;
}

/**
 * Every file of a split index, by path inside its folder, as JSON text: manifest.json and its copy m/<revision>.json,
 * t/<bucket>.<hash>.json ({ key: [number, value, ...] }), e/<page>.<hash>.json (effect rows), l/<page>.<hash>.json
 * (link rows) and, for a large group, x/<group>/<n>.<hash>.json (hash tables). Every name but the manifest's carries
 * a hash of its content, so a file never changes once written and an unchanged one is never written again. Empty
 * buckets are written as {} so a reader never meets a missing file.
 */
export function splitIndex(index: FindIndex, o: { registry: string; themes: readonly string[]; elements: readonly string[]; buckets?: number; page?: number }): Map<string, string> {
  // A caller may pass the partial index returned by memoryIndex. Serialize in
  // original row/key order regardless of the order in which it was queried.
  const partial = pending.get(index);
  if (partial) index = buildParts(partial.sorted, partial.input, true);
  const buckets = o.buckets ?? bucketsFor(index);
  const page = o.page ?? 64;
  const out = new Map<string, string>();
  const groups: Record<FileGroup, string[]> = { t: [], e: [], l: [] };
  const write = (group: FileGroup, value: unknown): void => {
    const text = JSON.stringify(value);
    const hash = hex8(fnv1a(text));
    out.set(filePath(group, groups[group].length, hash), text);
    groups[group].push(hash);
  };
  const byBucket: Record<string, number[] | string[]>[] = Array.from({ length: buckets }, () => ({}));
  for (const key of [...index.postings.keys()].sort()) {
    if (key[2] === ':' && index.dictionaries?.[key.slice(0, 2)] && Object.hasOwn(LOCAL_STOP, key.slice(0, 2))) continue;
    byBucket[bucketOf(key, buckets)]![key] = index.postings.get(key)!;
  }
  for (const [key, clues] of index.clues ?? []) byBucket[bucketOf(key, buckets)]!['?' + key] = clues;
  for (const b of byBucket) write('t', b);
  for (let i = 0; i < index.effects.length; i += page) write('e', index.effects.slice(i, i + page).map(effectRow));
  for (let i = 0; i < index.links.length; i += page) write('l', index.links.slice(i, i + page).map(linkRow));
  const files: FindManifest['files'] = {};
  const tables: FindManifest['tables'] = {};
  for (const group of ['t', 'e', 'l'] as const) {
    const hashes = groups[group];
    if (hashes.length <= INLINE_HASHES) {
      files[group] = hashes;
      continue;
    }
    tables[group] = [];
    for (let i = 0; i < hashes.length; i += TABLE) {
      const text = JSON.stringify(hashes.slice(i, i + TABLE));
      const hash = hex8(fnv1a(text));
      out.set(filePath(`x/${group}`, i / TABLE, hash), text);
      tables[group].push(hash);
    }
  }
  const slices = splitDictionaries(index, out);
  const hintText = index.hints && JSON.stringify(index.hints);
  const hints = hintText && hex8(fnv1a(hintText));
  if (hints && hintText) out.set(`dict/id.${hints}.json`, hintText);
  const body = {
    ...(hints ? { hints } : {}),
    ...(Object.keys(slices).length ? { slices } : {}),
    effects: index.effects.length, links: index.links.length, buckets, page, themes: [...o.themes], elements: [...o.elements], cap: LINK_CAP,
    priors: index.priors, kinds: index.kinds.map((k): FindManifest['kinds'][number] =>
      k.modes ? [k.id, k.lead, k.words, k.modes] : [k.id, k.lead, k.words]), aliases: index.aliases, files, tables,
  };
  // Pin grades with the answers, without adding a field or a group to the v1 manifest. An ungraded index
  // keeps its original revision and files byte for byte. Only profiled readers ask for the optional file.
  const fit = index.fit ? JSON.stringify(index.fit) : '';
  const text = JSON.stringify(body) + fit;
  const revision = hex8(fnv1a(text)) + hex8(fnv1a(text, 0x01000193));
  if (fit) out.set(`fit/${revision}.json`, fit);
  const manifest: FindManifest = { format: FIND_FORMAT, revision, registry: o.registry, ...body };
  const json = JSON.stringify(manifest);
  out.set('manifest.json', json);
  out.set(`m/${revision}.json`, json);
  return out;
}

/** The path of file n of a group in a split index: read from the manifest, or from the hash table holding it. */
export async function pathIn(store: FindStore, group: FileGroup, n: number): Promise<string> {
  const m = store.manifest;
  const inline = m.files?.[group];
  if (inline) {
    if (n >= inline.length) throw new Error(`OpenVFX: the keyword index has no file ${group}/${n}.`);
    return filePath(group, n, inline[n] as string);
  }
  const t = Math.floor(n / TABLE);
  const tableHash = m.tables?.[group]?.[t];
  if (!tableHash) throw new Error(`OpenVFX: the keyword index has no file ${group}/${n}.`);
  const table = (await store.get(filePath(`x/${group}`, t, tableHash))) as string[];
  const hash = table[n % TABLE];
  if (!hash) throw new Error(`OpenVFX: the keyword index has no file ${group}/${n}.`);
  return filePath(group, n, hash);
}

// Translated searches use small, independently pinned tables. English word postings
// are shared between languages, not duplicated in every dictionary. A table holds
// the hashes of its slices so ordinary English clients need no extra manifest data.
// Lists are ordered by weight, then ordinal. Store a run length and weight once,
// then unsigned ordinal deltas as printable base-32 varints (bit 5 continues).
function packList(list: number[]): string {
  let text = '';
  const put = (n: number) => {
    while (n >= 32) { text += ALPHABET[(n & 31) + 32]; n >>>= 5; }
    text += ALPHABET[n];
  };
  for (let i = 0; i < list.length;) {
    const weight = list[i + 1]!;
    let end = i + 2;
    while (end < list.length && list[end + 1] === weight && list[end]! >= list[end - 2]!) end += 2;
    put((end - i) / 2);
    put(weight);
    let prev = 0;
    for (; i < end; i += 2) { put(list[i]! - prev); prev = list[i]!; }
  }
  return text;
}
function unpackList(text: string): number[] {
  let at = 0;
  const get = () => {
    let n = 0;
    for (let shift = 0; shift <= 30 && at < text.length; shift += 5) {
      const digit = ALPHABET.indexOf(text[at++]!);
      if (digit < 0) break;
      n |= (digit & 31) << shift;
      if (digit < 32) return n >>> 0;
    }
    throw new Error('Invalid posting number');
  };
  const list: number[] = [];
  while (at < text.length) {
    const count = get(), weight = get();
    let ord = 0;
    for (let j = 0; j < count; j++) list.push(ord += get(), weight);
  }
  return list;
}
type Slice = { words: Record<string, string[]>; keys: Record<string, string>; senses?: Record<string, string> };
const slicePath = (lang: string, hash: string, n?: number) => `dict/${lang}${n === undefined ? '' : '/' + n}.${hash}.json`;
function sliceOf(lang: string, key: string, count: number, map: Map<string, string[]>): number {
  // A pair belongs with its first word. Accented spellings and inflections share a slice.
  // Reserve the second half for incidental Japanese substrings. They are numerous,
  // but not needed to look up most dictionary entries or short words.
  if (lang === 'ja' && count > 1) {
    count = Math.floor(count / 2);
    if (/^[zZ]:/.test(key) && !map.get(key.slice(2))?.length) return count + fnv1a(key.slice(2)) % count;
  }
  if (lang === 'en' || key.startsWith('=')) return fnv1a(key) % count;
  const word = key.replace(/^[zZ]:/, '').split(' ')[0]!;
  const form = word.startsWith('~') ? word.slice(1) : formOf(word, lang);
  if (lang === 'ja' || lang === 'ko') return fnv1a(form.charAt(0)) % count;
  return fnv1a(lang === 'ar' ? form.slice(-2) : lang === 'de' ? form.slice(0, 3) : form) % count;
}
function splitDictionaries(index: FindIndex, out: Map<string, string>): Record<string, string> {
  const tables: Record<string, string> = {};
  const languages = Object.keys(index.dictionaries ?? {}).filter((l) => Object.hasOwn(LOCAL_STOP, l)).sort();
  if (!languages.length) return tables;
  const byLang = new Map<string, [string, number[]][]>();
  for (const [key, list] of index.postings) {
    const lang = /^[a-z0-9]+$/.test(key) ? 'en' : key[2] === ':' ? key.slice(0, 2) : '';
    if (!lang || (lang !== 'en' && !languages.includes(lang))) continue;
    if (!byLang.has(lang)) byLang.set(lang, []);
    byLang.get(lang)!.push([lang === 'en' ? key : key.slice(3), list]);
  }
  for (const lang of ['en', ...languages]) {
    const entries = byLang.get(lang) ?? [];
    const map = lang === 'en' ? new Map<string, string[]>() : vocabulary(index.dictionaries![lang]!, lang);
    const bundle = lang === 'es' || lang === 'pt';
    const n = Math.min(lang === 'ja' || bundle ? 2048 : 1024, Math.max(1, Math.ceil((entries.length + map.size) / (bundle ? 24 : 48))));
    const slices: Slice[] = Array.from({ length: n }, () => ({ words: Object.create(null), keys: Object.create(null) }));
    // Store a token's English postings alongside its vocabulary entry. The reader
    // needs no per-sense requests, even when one entry has many interpretations.
    if (bundle) for (const slice of slices) slice.senses = Object.create(null);
    for (const [key, words] of map) {
      const slice = slices[sliceOf(lang, key, n, map)]!;
      slice.words[key] = words;
      if (slice.senses) for (const word of words) for (const alt of altsOf(word)) {
        if (alt.prefix || Object.hasOwn(slice.senses, alt.key)) continue;
        const list = index.postings.get(alt.key);
        if (list) slice.senses[alt.key] = packList(list);
      }
    }
    for (const [key, list] of entries) slices[sliceOf(lang, key, n, map)]!.keys[key] = packList(list);
    const hashes = slices.map((slice, i) => {
      const text = JSON.stringify(slice);
      const hash = hex8(fnv1a(text));
      out.set(slicePath(lang, hash, i), text);
      return hash;
    });
    const text = JSON.stringify(hashes);
    const hash = hex8(fnv1a(text));
    out.set(slicePath(lang, hash), text);
    tables[lang] = hash;
  }
  return tables;
}

/** Fetch vocabulary first, then only the postings the translated plan actually reads. */
async function translatedPlan(store: FindStore, raw: Plan, tables: Record<string, string>): Promise<{ p: Plan; lookup: Lookup; gloss?: Plan }> {
  const lang = raw.ns!.slice(0, -1);
  const cache = new Map<string, Promise<string[]>>();
  const loaded = new Set<string>();
  let bundled = false;
  const map = new Map<string, string[]>();
  const postings = new Map<string, number[]>();
  const lookup: Lookup = { get: (key) => postings.get(key) };
  const load = async (code: string, keys: string[]) => {
    if (!keys.length) return;
    let table = cache.get(code);
    if (!table) {
      const hash = tables[code];
      if (!hash || !/^[0-9a-f]{8}$/.test(hash)) throw new Error('Invalid dictionary table');
      cache.set(code, table = store.get(slicePath(code, hash)) as Promise<string[]>);
    }
    const hashes = await table;
    await Promise.all([...new Set(keys.map((k) => sliceOf(code, k, hashes.length, map)))].map(async (i) => {
      const hash = hashes[i];
      if (!hash || !/^[0-9a-f]{8}$/.test(hash)) throw new Error('Invalid dictionary slice');
      const path = slicePath(code, hash, i);
      if (loaded.has(path)) return;
      loaded.add(path);
      const slice = await store.get(path) as Slice;
      if (slice.senses) {
        bundled = true;
        for (const [k, v] of Object.entries(slice.senses)) postings.set(k, unpackList(v));
      }
      for (const [k, v] of Object.entries(slice.words)) map.set(k, v);
      for (const [k, v] of Object.entries(slice.keys)) postings.set(code === 'en' ? k : raw.ns! + k, unpackList(v));
    }));
  };
  const parts = raw.phrase.split(' ');
  const terms = lang === 'ja' ? parts.flatMap((w) => w.split('')) : [...parts];
  if (lang === 'ar') for (const word of parts) {
    if (word.length <= 4 && /^(?:ال|وال|فال|بال|كال|لل|و|ف|ب|ل|ك)/.test(formOf(word, lang))) terms.push(word.slice(-1));
  }
  await load(lang, ['=' + raw.phrase, ...terms]);
  if (lang === 'de') {
    // A linking suffix can shorten a three-letter prefix below the routing width.
    const short: string[] = [];
    for (const word of parts) if (!map.has(word) && word.length >= 6) {
      if (/[ns]/.test(word[2]!)) short.push(word.slice(0, 2));
      if (word.slice(1, 3) === 'en') short.push(word[0]!);
      if (word.slice(2, 4) === 'en') short.push(word.slice(0, 2));
    }
    await load(lang, short);
    const right: string[] = [];
    for (const word of parts) if (!map.has(word)) {
      for (let i = 3; i <= word.length - 3; i++) {
        const left = word.slice(0, i);
        if ([left, left.replace(/[ns]$/, ''), left.replace(/en$/, '')].some((base) => map.has(base))) right.push(word.slice(i));
      }
    }
    await load(lang, right);
  }
  const p = translate(raw, map, store.manifest.themes);
  const gloss = bundled && glossPlan(raw, map, store.manifest.themes, lookup);
  const keys = keysOf(p);
  await Promise.all([load(lang, keys.filter((k) => k.startsWith(raw.ns!)).map((k) => k.slice(3))),
    bundled ? undefined : load('en', keys.filter((k) => !k.startsWith(raw.ns!)))]);
  return { p, lookup, ...(gloss ? { gloss } : {}) };
}

/** Old stores need not serve grades. Only failure of this optional read is neutral. */
async function readFit(store: FindStore): Promise<FitTable | undefined> {
  const { revision } = store.manifest;
  if (!/^[0-9a-f]{16}$/.test(revision)) return undefined;
  try {
    const data = await store.get(`fit/${revision}.json`);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as FitTable;
  } catch { /* This revision or store has no fit table. */ }
  return undefined;
}

/**
 * Rank a query against a split index: the bucket of every key the query reads, then the pages of the top matches.
 * Gives exactly what rank() gives over the same rows and input with prefix: false. A failed required fetch rejects.
 */
export async function findIndexed(query: string, store: FindStore, o: FindOptions = {}): Promise<Match[]> {
  const [subject, standard] = read(query, o, store.manifest.themes);
  query = subject;
  const request = stages(query, o, standard, store.manifest.themes);
  if (!request) return withFirstElement(await indexedSingle(query, store, o, standard));
  // The full query and its clauses share buckets, dictionary slices, fit table and effect pages.
  const cache = new Map<string, Promise<unknown>>();
  const shared: FindStore = { manifest: store.manifest, get(path) {
    if (!cache.has(path)) cache.set(path, store.get(path));
    return cache.get(path)!;
  } };
  const whole = await indexedSingle(query, shared, o, standard, request.orders);
  if (!whole.length || whole[0]?.lang) return withFirstElement(whole);
  const parts = await Promise.all(request.clauses.map((q, i) =>
    indexedSingle(q, shared, { ...o, limit: undefined }, request.plans[i]!)));
  return withFirstElement(compoundAnswer(request, whole, parts, store.manifest.themes, o, o.profile ? await readFit(shared) : undefined));
}

async function indexedSingle(query: string, store: FindStore, o: FindOptions, standard: Plan, orders?: Map<Match, Order>): Promise<Match[]> {
  const m = store.manifest;
  if (m.format !== FIND_FORMAT) throw new Error(`OpenVFX: this keyword index is format ${m.format}; this runtime reads format ${FIND_FORMAT}.`);
  const pages = new Map<string, Promise<unknown[]>>();
  const page = (group: FileGroup, n: number): Promise<unknown[]> => {
    const at = `${group}${n}`;
    let got = pages.get(at);
    if (!got) pages.set(at, (got = pathIn(store, group, n).then((path) => store.get(path) as Promise<unknown[]>)));
    return got;
  };
  const effectAt = async (ord: number): Promise<EffectEntry> => fromEffectRow((await page('e', pageOf(ord, m.page)))[ord % m.page] as EffectPageRow);
  type Bucket = Record<string, number[] | string[]>;
  const buckets = new Map<number, Bucket>();
  const lookup: Lookup = { clues(key) {
    return buckets.get(bucketOf(key, m.buckets))?.[`?${key}`] as string[] | undefined;
  }, get(key) {
    const bucket = buckets.get(bucketOf(key, m.buckets));
    return bucket && Object.hasOwn(bucket, key) ? bucket[key] as number[] : undefined;
  } };
  const fetchKeys = async (keys: string[]): Promise<void> => {
    const wanted = new Set(keys.map((k) => bucketOf(k, m.buckets)));
    await Promise.all([...wanted].filter((n) => !buckets.has(n)).map(async (n) => {
      const path = await pathIn(store, 't', n);
      buckets.set(n, await store.get(path) as Bucket);
    }));
  };
  const lang = o.lang ?? scriptLanguage(query);
  let decision: Decision | undefined;
  const choices: Candidate[] = [];
  const fit = o.profile ? await readFit(store) : undefined;
  const results = async (p: Plan, ranking: Ranking): Promise<Match[]> => {
    await ranking.titles?.apply(await Promise.all(ranking.titles.candidates.map((s) => effectAt(s.ord))));
    const { hits } = ranking;
    const replay = replayPlans(p, ranking, standard, m.themes, m.elements);
    if (replay) {
      const code = p.ns?.slice(0, -1);
      for (const row of replay.plans) {
        if (code && m.slices?.[code]) {
          const local = await translatedPlan(store, row.plan, m.slices);
          row.plan = (p.gloss && local.gloss) || local.p;
          row.lookup = row.plan.gloss ? { get: (k) => k.startsWith('=') ? lookup.get(k) : local.lookup.get(k) } : local.lookup;
        } else if (code && p.translated && m.dict?.[code]) {
          const dict = await store.get(`dict/${code}.${m.dict[code]}.json`) as Dictionary;
          row.plan = translate(row.plan, vocabulary(dict, code), m.themes);
        }
      }
      await fetchKeys(replay.plans.flatMap((row) => keysOf(row.plan).filter((key) => !row.lookup || key.startsWith('='))));
    }
    const replayed = replay?.score(lookup, m.effects, m.priors);
    if (replayed?.titles.length) {
      await Promise.all(replayed.titles.map(async (t) => t.apply(await Promise.all(t.candidates.map((s) => effectAt(s.ord))))));
    }
    const groups = replayed?.groups();
    const top = groups?.[0] ?? ranking.top;
    const matchAt = async (s: AnswerScore): Promise<BuiltMatch> => {
      if (s.ord < m.effects) return matchOf(s, p, m.priors, [await effectAt(s.ord)], undefined, m.themes, m.elements, hits);
      const n = s.ord - m.effects;
      const link = fromLinkRow((await page('l', pageOf(n, m.page)))[n % m.page] as LinkPageRow);
      return matchOf(s, p, m.priors, await Promise.all(link.e.map(effectAt)), link, m.themes, m.elements, hits);
    };
    // As rank(): each answer once. Fetch the pages of a few more candidates at a time until the list is full.
    const limit = o.limit ?? 10;
    const { out, add, full } = answers(standard.all, o, fit, orders);
    const compose = async (first?: Match, score?: Scored) => {
      const kinds = (m.kinds ?? []).map(([id, lead, w, modes]) => ({ id, lead, words: w, modes }));
      const near = score?.preserved ? null : fallback(p, kinds, first);
      if (near) add(kindMatch(p, near, await effectAt(near.kind.lead), m.priors, m.themes, m.elements), score);
    };
    if (groups && groups.length > 1) {
      const merge = replayMatches(groups);
      while (!merge.done(full)) {
        await Promise.all(merge.needed().map(async (s) => merge.heads.set(s, await matchAt(s))));
        const { built, score } = merge.take();
        if (!out.length) await compose(built.match, score);
        add(built, score);
      }
      return out;
    }
    if (!top.length) await compose();
    for (let i = 0; i < top.length && !full(top[i]!);) {
      const batch = top.slice(i, i + Math.max(1, limit - out.length) + (p.ns ? 0 : 2));
      const matches = await Promise.all(batch.map(matchAt));
      if (i === 0) await compose(matches[0]?.match, top[0]);
      i += batch.length;
      matches.forEach((match, j) => add(match, batch[j]!));
    }
    return out;
  };
  if (lang === undefined && m.hints && /^[0-9a-f]{8}$/.test(m.hints)) {
    if (standard.tokens.length) await fetchKeys(keysOf(standard));
    const check = languageCheck(query, standard, lookup, m.themes, m.elements);
    if (check?.covered && !check.styles.size) {
      const out = await results(standard, scoring(standard, lookup, m.effects, m.priors));
      const hit = candidate('en', out, false);
      if (hit.best >= WEAK_P) return out;
      choices.push(hit);
    }
    if (check) decision = identify(await store.get(`dict/id.${m.hints}.json`) as LanguageHints, check);
  }
  const finish = async (hits: Match[]) => {
    const p = standardReading(standard, hits, o);
    if (!p) return hits;
    await fetchKeys(keysOf(p));
    return includeStandard(hits, await results(p, scoring(p, lookup, m.effects, m.priors)), p, o);
  };
  const glosses = new Map<string, { p: Plan; lookup: Lookup }>();
  const glossResults = async (p: Plan, local: Lookup) => {
    await fetchKeys(keysOf(p).filter((k) => k.startsWith('=')));
    const use: Lookup = { get: (k) => k.startsWith('=') ? lookup.get(k) : local.get(k) };
    return finish(await results(p, scoring(p, use, m.effects, m.priors)));
  };
  for (let p of searchPlans(query, standard, lang, decision)) {
    if (!p.ns && choices[0]?.code === 'en') continue;
    let use = lookup;
    if (p.ns) {
      const code = p.ns.slice(0, -1);
      if (m.slices?.[code]) {
        const local = await translatedPlan(store, p, m.slices);
        p = local.p;
        use = local.lookup;
        if (local.gloss) {
          if (!decision || decision.codes.length === 1) return glossResults(local.gloss, use);
          glosses.set(code, { p: local.gloss, lookup: use });
        }
      } else {
        const hash = m.dict?.[code];
        if (hash && /^[0-9a-f]{8}$/.test(hash)) {
          p = translate(p, vocabulary(await store.get(`dict/${code}.${hash}.json`) as Dictionary, code), m.themes);
        }
      }
    }
    if (p.tokens.length && use === lookup) await fetchKeys(keysOf(p));
    const ranking = p.tokens.length ? scoring(p, use, m.effects, m.priors) : { top: [], hits: [] };
    if (!ranking.top.length && p.ns && !p.gloss) continue;
    const out = await results(p, ranking);
    if (!decision) return finish(out);
    choices.push(candidate(p.ns?.slice(0, -1) ?? 'en', out, !p.gloss && !!use.get(exactKey(p))));
  }
  if (decision && choices.length) {
    const chosen = choose(decision, choices);
    const gloss = glosses.get(chosen[0]?.lang ?? '');
    return gloss ? glossResults(gloss.p, gloss.lookup) : finish(chosen);
  }
  return results(standard, scoring(standard, lookup, m.effects, m.priors));
}

/** A live id for an id that may be an earlier one, by a manifest's alias table. */
export const liveId = (id: string, aliases: Readonly<Record<string, string>> | undefined): string => (aliases && Object.hasOwn(aliases, id) ? (aliases[id] as string) : id);

// ---------------------------------------------------------------- playing a match

function targetOffset(rotation: unknown): [number, number] {
  const angle = typeof rotation === 'number' ? rotation : 0;
  return [Math.round(120 * Math.cos(angle)), Math.round(120 * Math.sin(angle))];
}

/**
 * The options to play one effect of a match with at a place: its plain options with the theme and element ids turned
 * into the library's objects, a target to fly at when the effect needs one and a text when it shows one. `extra` wins.
 */
export function playOptions<T extends { id: string }, E extends { id: string }>(
  match: Pick<Match, 'options' | 'needs' | 'target'>, extra: Record<string, unknown> = {}, themes: readonly T[] = [], elements: readonly E[] = [],
): Record<string, unknown> {
  const o: Record<string, unknown> = { ...match.options };
  if (typeof o.theme === 'string') {
    const theme = themes.find((t) => t.id === o.theme);
    if (theme) o.theme = theme;
    else delete o.theme;
  }
  if (typeof o.element === 'string') {
    const element = elements.find((e) => e.id === o.element);
    if (element) o.element = element;
    else delete o.element;
  }
  const x = typeof extra.x === 'number' ? extra.x : 0;
  const y = typeof extra.y === 'number' ? extra.y : 0;
  if (match.target && extra.target === undefined) {
    const [dx, dy] = targetOffset(extra.rotation ?? o.rotation);
    o.target = [x + dx, y + dy];
  }
  if (match.needs.includes('text') && extra.text === undefined) o.text = '+10';
  return { ...o, ...extra };
}

// Search direction words are in canvas coordinates (y down). In three.js use a world
// vector in the vertical XY plane; keep Z for depth, in world units rather than pixels.
function worldDirection(angle: number): [number, number, number] {
  return [Number(Math.cos(angle).toFixed(6)), -Number(Math.sin(angle).toFixed(6)), 0];
}

function worldOptions(options: PlainStyle): PlainStyle {
  if (typeof options.rotation !== 'number') return options;
  const { rotation, ...rest } = options;
  return { direction: worldDirection(rotation), ...rest };
}

const safeJsString = (s: string): string =>
  s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n')
    .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
const safeJson = (v: unknown): string =>
  JSON.stringify(v).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

const optionCode = (options: PlainStyle, three: boolean): string[] => Object.entries(three ? worldOptions(options) : options).map(([k, v]) => (
  (k === 'theme' || k === 'element') && typeof v === 'string'
  ? `${k}: ${three ? '' : 'OpenVFX.'}${k === 'theme' ? 'ALL_THEMES' : 'ELEMENTS'}.find((t) => t.id === '${safeJsString(v)}')`
  : `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : safeJson(k)}: ${safeJson(v)}`));

/**
 * The line of code that plays a match with everything inline (no index needed at run time): what `vfx.mjs find
 * --code` and the docs print. A pair plays as one combination through fx.compose. With a profile include the
 * setup too: the profile belongs on the host, not the play. Supply canvas, x and y, and use a fresh player name.
 * For three.js supply scene, camera, THREE, mountThree, neon, EFFECTS, x, y and z; install ALL_THEMES/ELEMENTS as needed.
 * `setup` replaces that mount text with the caller's own statements, which must define `fx`; '' gives the play alone.
 */
export function playCode(match: Pick<Match, 'effect' | 'options' | 'needs' | 'target' | 'profile' | 'chain'> & { steps?: MatchStep[] }, fx = 'fx', profile = match.profile, host: 'canvas' | 'three' = 'canvas', setup?: string): string {
  const three = host === 'three';
  const mount = profile && three ? `const host = mountThree(THREE, { scene, camera, theme: neon, effects: EFFECTS, profile: ${safeJson(profile)} });\nconst ${fx} = host.vfx;\n`
    : profile ? `const host = OpenVFX.mountCanvas(canvas, { theme: OpenVFX.neon, effects: OpenVFX.EFFECTS, profile: ${safeJson(profile)} });\nhost.start();\nconst ${fx} = host.vfx;\n` : '';
  const before = setup === undefined ? mount : setup && `${setup.replace(/\n$/, '')}\n`;
  const place = three ? ['x', 'y', 'z'] : ['x', 'y'];
  if (match.target) {
    const angle = match.options.rotation;
    const [dx, dy] = three ? worldDirection(typeof angle === 'number' ? angle : 0) : targetOffset(angle);
    const shift = (d: number) => d ? ` ${d > 0 ? '+' : '-'} ${Math.abs(d)}` : '';
    const units = three ? 3 : 1;
    place.push(`target: [x${shift(dx * units)}, y${shift(dy * units)}${three ? ', z' : ''}]`);
  }
  if (match.needs.includes('text')) place.push("text: '+10'");
  if (match.steps && match.steps.length > 1) {
    const steps = match.steps.map((s) => {
      const after = match.chain && s.after !== undefined && s.after !== 'end' ? [`after: ${safeJson(s.after)}`] : [];
      const anchor = three && !match.chain && s.q && s.placement !== 'screen'
        ? [s.at === 'target' ? 'x: x + 3' : 'x', s.placement === 'floor' ? 'y: 0' : 'y', 'z'] : [];
      return `{ ${[`effect: '${safeJsString(s.effect)}'`, ...anchor, ...optionCode(s.options, three), ...after].join(', ')} }`;
    });
    return `${before}${fx}.${match.chain ? 'sequence' : 'compose'}([${steps.join(', ')}], { ${place.join(', ')} });`;
  }
  return `${before}${fx}.play('${safeJsString(match.effect)}', { ${[...place, ...optionCode(match.options, three)].join(', ')} });`;
}
