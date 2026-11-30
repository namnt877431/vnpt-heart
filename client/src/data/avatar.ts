/**
 * Character-builder catalog (DATA only — no drawing here).
 *
 * The avatar is a stack of layers: outfit → head/skin → eyes → mouth → hair.
 * Each option is a *slot*. Until real art exists, the renderer draws a
 * procedural placeholder for the slot's `id`. To drop in final Gunny art:
 *   1. Put the PNG (transparent, 400×400, same anchor as the others) in
 *      public/assets/images/avatar/<category>/<id>.png
 *   2. Set `src: 'assets/images/avatar/<category>/<id>.png'` on that option.
 * The renderer uses `src` when present and the placeholder otherwise — no other
 * code changes. See ui/components/avatar-build.ts for the layer order.
 *
 * TODO(content): replace placeholder options with the official character art.
 */

export interface AvatarConfig {
  skin: string; // SKINS id
  hair: string; // HAIRS id
  hairColor: string; // HAIR_COLORS id
  eyes: string; // EYES id
  mouth: string; // MOUTHS id
  outfit: string; // OUTFITS id
}

/** A selectable part. `swatch` colours its picker chip; `value` tints the placeholder. */
export interface PartOption {
  id: string;
  label: string;
  /** Picker chip colour (also the placeholder tint for skin/outfit). */
  value: string;
  /** Final art file, once available; overrides the procedural placeholder. */
  src?: string;
}

export const SKINS: PartOption[] = [
  { id: 'light', label: 'Sáng', value: '#ffdcb8' },
  { id: 'medium', label: 'Trung bình', value: '#f1b985' },
  { id: 'tan', label: 'Nâu', value: '#d79a68' },
  { id: 'deep', label: 'Nâu đậm', value: '#a9714a' },
];

export const HAIRS: PartOption[] = [
  { id: 'short', label: 'Ngắn' },
  { id: 'bob', label: 'Bob' },
  { id: 'ponytail', label: 'Đuôi ngựa' },
  { id: 'bun', label: 'Búi' },
  { id: 'buzz', label: 'Đinh' },
].map((o) => ({ ...o, value: '#3a2a22' }));

export const HAIR_COLORS: PartOption[] = [
  { id: 'black', label: 'Đen', value: '#262021' },
  { id: 'brown', label: 'Nâu', value: '#6b4327' },
  { id: 'chestnut', label: 'Hạt dẻ', value: '#9a5a2b' },
  { id: 'blonde', label: 'Vàng', value: '#e3b25a' },
  { id: 'blue', label: 'Xanh VNPT', value: '#1b5fd6' },
];

export const EYES: PartOption[] = [
  { id: 'round', label: 'Tròn' },
  { id: 'happy', label: 'Cười' },
  { id: 'wink', label: 'Nháy' },
  { id: 'calm', label: 'Hiền' },
].map((o) => ({ ...o, value: '#2a2320' }));

export const MOUTHS: PartOption[] = [
  { id: 'smile', label: 'Mỉm' },
  { id: 'grin', label: 'Toe toét' },
  { id: 'neutral', label: 'Bình thản' },
  { id: 'cat', label: 'Mèo' },
].map((o) => ({ ...o, value: '#a8303a' }));

export const OUTFITS: PartOption[] = [
  { id: 'polo', label: 'Áo polo', value: '#1b5fd6' },
  { id: 'shirt', label: 'Sơ mi', value: '#0e3a8c' },
  { id: 'vest', label: 'Gi-lê', value: '#2f7cf6' },
];

/** The picker, in display order. `color` rows show HAIR_COLORS under the part grid. */
export interface PartGroup {
  key: keyof AvatarConfig;
  label: string;
  options: PartOption[];
  /** A second swatch row (currently only hair colour). */
  colorKey?: keyof AvatarConfig;
  colors?: PartOption[];
}

export const PART_GROUPS: PartGroup[] = [
  { key: 'skin', label: 'Da', options: SKINS },
  { key: 'eyes', label: 'Mắt', options: EYES },
  { key: 'mouth', label: 'Miệng', options: MOUTHS },
  { key: 'hair', label: 'Tóc', options: HAIRS, colorKey: 'hairColor', colors: HAIR_COLORS },
  { key: 'outfit', label: 'Đồng phục', options: OUTFITS },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: 'medium',
  hair: 'short',
  hairColor: 'black',
  eyes: 'round',
  mouth: 'smile',
  outfit: 'polo',
};

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export const randomAvatar = (): AvatarConfig => ({
  skin: pick(SKINS).id,
  hair: pick(HAIRS).id,
  hairColor: pick(HAIR_COLORS).id,
  eyes: pick(EYES).id,
  mouth: pick(MOUTHS).id,
  outfit: pick(OUTFITS).id,
});

/** Resolve a part option (and its colour value) from a config. */
export const optionOf = (list: PartOption[], id: string): PartOption => list.find((o) => o.id === id) ?? list[0];
