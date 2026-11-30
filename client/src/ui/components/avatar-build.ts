/**
 * Renders a built avatar (data/avatar.ts config) as layered SVG, and exports it
 * to PNG. This is the only file that *draws* parts.
 *
 * Layer order (back → front): outfit · head/skin · hair-back · eyes · mouth ·
 * hair-front. Each category layer uses the option's `src` image when present,
 * otherwise a procedural placeholder keyed by the option id. Drop final art by
 * setting `src` in the catalog — see data/avatar.ts.
 *
 * Coordinate space is a 200×200 viewBox; final art PNGs should assume the same.
 */
import { EYES, HAIR_COLORS, HAIRS, MOUTHS, OUTFITS, SKINS, optionOf, type AvatarConfig } from '../../data/avatar';

const VIEW = 200;

const img = (src: string): string => `<image href="${src}" x="0" y="0" width="${VIEW}" height="${VIEW}" />`;

// ---------------------------------------------------------------- placeholders

const outfitBody = (cfg: AvatarConfig): string => {
  const o = optionOf(OUTFITS, cfg.outfit);
  if (o.src) return img(o.src);
  const c = o.value;
  const collar =
    o.id === 'vest'
      ? `<path d="M88 150 L100 172 L112 150" fill="#ffffff"/><path d="M84 152 L100 176 L116 152" fill="none" stroke="#0e3a8c" stroke-width="3"/>`
      : `<path d="M82 150 L100 170 L118 150" fill="none" stroke="#ffffff" stroke-width="6" stroke-linejoin="round"/>`;
  return `
    <path d="M26 200 C26 166 56 150 100 150 C144 150 174 166 174 200 Z" fill="${c}"/>
    <path d="M26 200 C26 166 56 150 100 150 C144 150 174 166 174 200 Z" fill="none" stroke="#0a2266" stroke-width="3" opacity=".25"/>
    ${collar}
    <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"
          transform="translate(118 150) scale(0.9)" fill="#ffc629" stroke="#e08a00" stroke-width="1"/>`;
};

const head = (cfg: AvatarConfig): string => {
  const o = optionOf(SKINS, cfg.skin);
  if (o.src) return img(o.src);
  const sc = o.value;
  return `
    <rect x="88" y="128" width="24" height="26" rx="11" fill="${sc}"/>
    <circle cx="48" cy="96" r="12" fill="${sc}"/>
    <circle cx="152" cy="96" r="12" fill="${sc}"/>
    <ellipse cx="100" cy="92" rx="54" ry="58" fill="${sc}"/>`;
};

const blush = (): string =>
  `<ellipse cx="64" cy="108" rx="9" ry="5.5" fill="#ff8f99" opacity=".5"/><ellipse cx="136" cy="108" rx="9" ry="5.5" fill="#ff8f99" opacity=".5"/>`;

const eyes = (cfg: AvatarConfig): string => {
  const o = optionOf(EYES, cfg.eyes);
  if (o.src) return img(o.src);
  const c = o.value;
  const dot = (x: number) =>
    `<circle cx="${x}" cy="94" r="8.5" fill="${c}"/><circle cx="${x + 3}" cy="90.5" r="2.6" fill="#fff"/>`;
  const arc = (x: number) => `<path d="M${x - 9} 96 Q${x} 84 ${x + 9} 96" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  const calm = (x: number) => `<path d="M${x - 8} 92 Q${x} 100 ${x + 8} 92" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  switch (o.id) {
    case 'happy':
      return arc(80) + arc(120);
    case 'wink':
      return dot(80) + arc(120);
    case 'calm':
      return calm(80) + calm(120);
    default:
      return dot(80) + dot(120);
  }
};

const mouth = (cfg: AvatarConfig): string => {
  const o = optionOf(MOUTHS, cfg.mouth);
  if (o.src) return img(o.src);
  const c = o.value;
  switch (o.id) {
    case 'grin':
      return `<path d="M84 116 Q100 136 116 116 Z" fill="${c}"/><path d="M88 119 Q100 126 112 119" fill="#fff"/>`;
    case 'neutral':
      return `<path d="M90 121 L110 121" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
    case 'cat':
      return `<path d="M88 117 Q95 125 100 117 Q105 125 112 117" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    default:
      return `<path d="M88 117 Q100 128 112 117" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
  }
};

const hairColor = (cfg: AvatarConfig): string => optionOf(HAIR_COLORS, cfg.hairColor).value;

const hairBack = (cfg: AvatarConfig): string => {
  const o = optionOf(HAIRS, cfg.hair);
  if (o.src) return ''; // full-image hair is drawn in the front layer
  const hc = hairColor(cfg);
  switch (o.id) {
    case 'ponytail':
      return `<path d="M150 86 C176 96 180 140 160 160 C150 140 150 112 150 100 Z" fill="${hc}"/>`;
    case 'bun':
      return `<circle cx="100" cy="32" r="18" fill="${hc}"/>`;
    case 'bob':
      return `<path d="M44 92 C44 150 60 156 60 156 L60 100 Z M156 92 C156 150 140 156 140 156 L140 100 Z" fill="${hc}"/>`;
    default:
      return '';
  }
};

const hairFront = (cfg: AvatarConfig): string => {
  const o = optionOf(HAIRS, cfg.hair);
  if (o.src) return img(o.src);
  const hc = hairColor(cfg);
  const cap = `M46 94 C44 50 72 28 100 28 C128 28 156 50 154 94 C150 70 138 56 118 55 C118 70 110 77 100 77 C90 77 82 70 82 55 C62 56 50 70 46 94 Z`;
  switch (o.id) {
    case 'buzz':
      return `<path d="M48 88 C46 54 72 34 100 34 C128 34 154 54 152 88 C150 70 138 60 100 60 C62 60 50 70 48 88 Z" fill="${hc}"/>`;
    case 'bob':
      return `<path d="M44 96 C42 48 72 28 100 28 C128 28 158 48 156 96 C150 74 138 60 120 58 C122 70 110 72 100 72 C90 72 78 70 80 58 C62 60 50 74 44 96 Z" fill="${hc}"/>`;
    case 'bun':
    case 'ponytail':
    case 'short':
    default:
      return `<path d="${cap}" fill="${hc}"/>`;
  }
};

// ------------------------------------------------------------------ assemble

const layers = (cfg: AvatarConfig): string =>
  [outfitBody(cfg), head(cfg), hairBack(cfg), eyes(cfg), mouth(cfg), blush(), hairFront(cfg)].join('');

/** Inner SVG markup (no <svg> wrapper) — used by the big live preview. */
export const avatarInner = (cfg: AvatarConfig): string => layers(cfg);

/** A complete, standalone <svg> at the given pixel size (for inline display / lists). */
export const avatarSvg = (cfg: AvatarConfig, size = 96, className = 'built-avatar'): string =>
  `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="Nhân vật">${layers(cfg)}</svg>`;

/**
 * Rasterise the avatar to a PNG data URL (transparent background). Runs fully in
 * the browser — no AI, no network. Returns '' if the browser blocks canvas/img.
 */
export const avatarToPng = (cfg: AvatarConfig, size = 256): Promise<string> =>
  new Promise((resolve) => {
    try {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${VIEW}" height="${VIEW}" viewBox="0 0 ${VIEW} ${VIEW}">${layers(cfg)}</svg>`;
      const image = new Image();
      image.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve('');
          ctx.drawImage(image, 0, 0, size, size);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve('');
        }
      };
      image.onerror = () => resolve('');
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      resolve('');
    }
  });
