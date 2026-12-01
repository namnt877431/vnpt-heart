/**
 * Asset manifest — the ONLY place asset keys and file paths are declared.
 * PreloaderScene loads everything here; scenes and UI refer to assets by key.
 *
 * To swap placeholder art for final art (e.g. AI-generated PNG):
 *   1. Drop the file into public/assets/images/<category>/
 *   2. Change `url` (and `type` to 'image' for PNG/WebP). Keys stay the same.
 */
export type AssetType = 'svg' | 'image';

export interface AssetDef {
  key: string;
  url: string;
  type: AssetType;
  /** SVGs are rasterised at this multiple of their viewBox size for crispness. */
  svgScale?: number;
  /** Loaded by that scene when it starts instead of at boot (keeps the first load light). */
  scene?: 'BossFight';
}

const svg = (key: string, url: string, svgScale = 2): AssetDef => ({ key, url, type: 'svg', svgScale });
const img = (key: string, url: string): AssetDef => ({ key, url, type: 'image' });
const bossFight = (key: string, url: string): AssetDef => ({ key, url, type: 'image', scene: 'BossFight' });

export const ASSETS = {
  // robot mascot (ChatGPT, from the official model sheet): poses at one body height (600 px)
  robot: img('robot', 'assets/images/characters/robot-idle.webp'),
  robotWave: img('robot-wave', 'assets/images/characters/robot-wave.webp'),
  robotHappy: img('robot-happy', 'assets/images/characters/robot-happy.webp'),
  robotSad: img('robot-sad', 'assets/images/characters/robot-sad.webp'),
  robotThink: img('robot-think', 'assets/images/characters/robot-think.webp'),
  // boss fight only
  robotAim: bossFight('robot-aim', 'assets/images/characters/robot-aim.webp'),
  robotThrow: bossFight('robot-throw', 'assets/images/characters/robot-throw.webp'),
  robotHurt: bossFight('robot-hurt', 'assets/images/characters/robot-hurt.webp'),
  heartOrb: bossFight('heart-orb', 'assets/images/characters/heart-orb.webp'),
  boss: bossFight('boss', 'assets/images/characters/boss.webp'),
  bossAttack: bossFight('boss-attack', 'assets/images/characters/boss-attack.webp'),
  bossHurt: bossFight('boss-hurt', 'assets/images/characters/boss-hurt.webp'),
  bossDefeat: bossFight('boss-defeat', 'assets/images/characters/boss-defeat.webp'),
  bossOrb: bossFight('boss-orb', 'assets/images/characters/boss-orb.webp'),
  island: svg('island', 'assets/images/environment/island.svg'),
  cloud: img('cloud', 'assets/images/environment/cloud.webp'), // painted (ChatGPT); cloud.svg kept as the old drawing
  tree: svg('tree', 'assets/images/environment/tree.svg'),
  bldHeart: svg('bld-heart', 'assets/images/buildings/bld-heart.svg'),
  bldRule: svg('bld-rule', 'assets/images/buildings/bld-rule.svg'),
  bld5g: svg('bld-5g', 'assets/images/buildings/bld-5g.svg'),
  bldBoss: svg('bld-boss', 'assets/images/buildings/bld-boss.svg'),
  bldSafety: svg('bld-safety', 'assets/images/buildings/bld-safety.svg'),
  bldProcess: svg('bld-process', 'assets/images/buildings/bld-process.svg'),
  bldAi: svg('bld-ai', 'assets/images/buildings/bld-ai.svg'),
  // painted islands (ChatGPT, see docs/asset-prompts-chatgpt.md): island + buildings in one picture
  isleHeart: img('isle-heart', 'assets/images/islands/isle-heart.webp'),
  isleRule: img('isle-rule', 'assets/images/islands/isle-rule.webp'),
  isle5g: img('isle-5g', 'assets/images/islands/isle-5g.webp'),
  isleSafety: img('isle-safety', 'assets/images/islands/isle-safety.webp'),
  isleProcess: img('isle-process', 'assets/images/islands/isle-process.webp'),
  isleAi: img('isle-ai', 'assets/images/islands/isle-ai.webp'),
} as const satisfies Record<string, AssetDef>;

export type AssetKey = (typeof ASSETS)[keyof typeof ASSETS]['key'];

/**
 * Painted island for a chapter's `building` key. Chapters whose building has none (e.g. a new
 * chapter added in the admin page) fall back to the SVG island + building + trees.
 * Anchor: the grass rim sits at ISLAND_ART_ANCHOR_Y of the picture's height.
 */
export const ISLAND_ART: Record<string, string> = {
  'bld-heart': ASSETS.isleHeart.key,
  'bld-rule': ASSETS.isleRule.key,
  'bld-5g': ASSETS.isle5g.key,
  'bld-safety': ASSETS.isleSafety.key,
  'bld-process': ASSETS.isleProcess.key,
  'bld-ai': ASSETS.isleAi.key,
};
export const ISLAND_ART_ANCHOR_Y = 0.56;

/**
 * Poses whose picture holds more than the body (sparkles above the head, the orb or rainbow beside
 * the boss): draw them this much bigger so the body keeps the size of the base pose.
 */
export const POSE_SCALE: Record<string, number> = {
  'robot-happy': 1.1,
  'robot-hurt': 1.12,
  'boss-hurt': 1.22,
  'boss-attack': 1.3,
  'boss-defeat': 1.3,
};

/**
 * Pictures used only by the DOM (CSS backgrounds), not loaded by Phaser. main.ts exposes each
 * as a CSS variable `--bg-<name>` so stylesheets never hard-code a path.
 */
export const BACKDROPS = {
  // world map seen from above (same 3/4 angle as the islands): wide for landscape, tall for portrait
  mapWide: 'assets/images/environment/bg-map-wide.webp',
  mapTall: 'assets/images/environment/bg-map-tall.webp',
} as const;

/** Public URL of an asset by key, for DOM <img> tags (same files Phaser loads). */
export const assetUrlByKey = (key: string): string =>
  (Object.values(ASSETS) as AssetDef[]).find((a) => a.key === key)?.url ?? ASSETS.island.url;

/** Picture for a chapter in the DOM: its painted island, else its building. */
export const chapterArtUrl = (building: string): string => assetUrlByKey(ISLAND_ART[building] ?? building);
