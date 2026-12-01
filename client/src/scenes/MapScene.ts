import Phaser from 'phaser';
import { ASSETS, ISLAND_ART, ISLAND_ART_ANCHOR_Y } from '../config/assets';
import { MAP_LAYOUTS, fitMapLayout, type MapLayout, type MapLayoutMode } from '../config/layout';
import { COLORS, FONT_BODY, outlinedText } from '../config/theme';
import { DPR, fitWorldToRect } from '../core/display';
import { bus } from '../core/events';
import { chapterStars, currentChapter, isChapterDone, isChapterUnlocked } from '../core/progress';
import { CHAPTERS, type Chapter } from '../data/content';

type IslandStatus = 'done' | 'current' | 'open' | 'locked';

interface Island {
  chapter: Chapter;
  status: IslandStatus;
  stars: { earned: number; max: number };
}

interface PathSegment {
  from: Phaser.Math.Vector2;
  ctrl: Phaser.Math.Vector2;
  to: Phaser.Math.Vector2;
  active: boolean;
}

interface Drifter {
  img: Phaser.GameObjects.Image;
  speed: number;
}

/** Island scale: the island texture is rendered at 2x (800×600), so 0.36 ≈ 288px wide in world units. */
const ISLAND_SCALE = 0.36;
/** Width of a painted island (island + buildings in one picture), in world units. */
const PAINTED_ISLAND_WIDTH = 320;
/** The player's robot standing on the current island, in world units. */
const ROBOT_HEIGHT = 112;

/**
 * Name plates stay readable however far the map is zoomed out (laptops with side panels zoom to
 * ~0.36): a plate grows until its title is at least MIN_TITLE_PX on screen, and when even the full
 * plate's subtitle would drop below MIN_SUBTITLE_PX it switches to a compact plate (number + title).
 */
const TITLE_PX = 21;
const COMPACT_TITLE_PX = 25;
const SUBTITLE_PX = 14;
const MIN_TITLE_PX = 14;
const MIN_SUBTITLE_PX = 9;
const MAX_LABEL_SCALE = 1.8;

/** Plate style and scale for a camera showing `cssPerWorld` CSS px per world unit. */
const plateFit = (cssPerWorld: number, baseScale: number): { compact: boolean; scale: number } => {
  const compact = SUBTITLE_PX * baseScale * cssPerWorld < MIN_SUBTITLE_PX;
  const font = compact ? COMPACT_TITLE_PX : TITLE_PX;
  const scale = Math.min(MAX_LABEL_SCALE, Math.max(baseScale, MIN_TITLE_PX / (font * cssPerWorld)));
  return { compact, scale };
};

/**
 * World map: floating islands (one per chapter) linked by light bridges,
 * drifting clouds and the player's robot on the current chapter. Pure
 * presentation — it only emits `chapter:select`; the UI decides what to open.
 * Rebuilds itself on `progress:changed`.
 */
export class MapScene extends Phaser.Scene {
  private pathGfx!: Phaser.GameObjects.Graphics;
  private segments: PathSegment[] = [];
  private drifters: Drifter[] = [];
  private phase = 0;
  private mode: MapLayoutMode = 'landscape';
  private layout: MapLayout = MAP_LAYOUTS.landscape;
  private islands: Island[] = [];
  /** Outer container per chapter order: positioned by the layout (its child bobs). */
  private islandNodes = new Map<number, Phaser.GameObjects.Container>();
  /** What a tap on an island does (shared by canvas taps and `map:tap` from the DOM). */
  private islandSelect = new Map<number, () => void>();
  private cloudSea: Phaser.GameObjects.Image[] = [];
  private sparkles: Phaser.GameObjects.Image[] = [];
  private labels: Phaser.GameObjects.Container[] = [];
  /** Plate style the labels were built with (a change rebuilds the scene). */
  private compactLabels = false;

  constructor() {
    super('Map');
  }

  create(): void {
    this.segments = [];
    this.drifters = [];
    this.islandNodes.clear();
    this.islandSelect.clear();
    this.cloudSea = [];
    this.sparkles = [];
    this.labels = [];
    ({ mode: this.mode, layout: this.layout } = this.currentFit());
    this.compactLabels = plateFit(this.cssPerWorld(this.layout), this.layout.labelScale).compact;
    const current = currentChapter();
    this.islands = CHAPTERS.map((chapter) => ({
      chapter,
      status: !isChapterUnlocked(chapter) ? 'locked'
        : chapter.id === current.id ? 'current'
          : isChapterDone(chapter) ? 'done' : 'open',
      stars: chapterStars(chapter),
    }));

    // painted clouds read as bubbles when faded: fewer, smaller, nearly opaque
    this.createClouds(0, 6, { alpha: 0.92, scale: [0.3, 0.55], speed: [6, 12] });
    this.pathGfx = this.add.graphics().setDepth(2);
    this.buildPaths();
    this.createSparkles();
    this.islands.forEach((i) => this.createIsland(i));
    this.createCloudSea();
    this.createClouds(60, 5, { alpha: 0.85, scale: [0.6, 0.9], speed: [14, 22], edgeOnly: true });

    const offLayout = bus.on('layout:safe-area', () => this.fitCamera());
    const offProgress = bus.on('progress:changed', () => this.scene.isActive() && this.scene.restart());
    const offTap = bus.on('map:tap', ({ x, y }) => this.tapAt(x, y));
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offLayout();
      offProgress();
      offTap();
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    });
    this.fitCamera();
  }

  update(_time: number, delta: number): void {
    this.phase = (this.phase + delta * 0.0006) % 1;
    this.drawPaths();
    for (const d of this.drifters) {
      d.img.x += (d.speed * delta) / 1000;
      if (d.img.x > this.layout.view.x + this.layout.view.width + 1000) d.img.x = this.layout.view.x - 1000;
    }
  }

  /** Arrangement + spread layout for the current safe area (or the whole canvas). */
  private currentFit(): { mode: MapLayoutMode; layout: MapLayout } {
    const r = bus.latest('layout:safe-area');
    return r ? fitMapLayout(r.width, r.height) : fitMapLayout(this.scale.width, this.scale.height);
  }

  private fitCamera(): void {
    const fit = this.currentFit();
    if (fit.mode !== this.mode) {
      this.scene.restart(); // another arrangement (e.g. phone rotated): rebuild the islands
      return;
    }
    if (plateFit(this.cssPerWorld(fit.layout), fit.layout.labelScale).compact !== this.compactLabels) {
      this.scene.restart(); // plates switch between full and compact
      return;
    }
    if (fit.layout !== this.layout) this.applyLayout(fit.layout);
    fitWorldToRect(
      this.cameras.main, this.scale.width, this.scale.height,
      this.layout.view, bus.latest('layout:safe-area'),
    );
    const { scale } = plateFit(this.cameras.main.zoom / DPR, this.layout.labelScale);
    for (const label of this.labels) label.setScale(scale);
  }

  /** CSS px per world unit when `layout`'s view fits the safe area (same rule as fitWorldToRect). */
  private cssPerWorld(layout: MapLayout): number {
    const r = bus.latest('layout:safe-area') ?? { width: this.scale.width / DPR, height: this.scale.height / DPR };
    return Math.min((r.width - 16) / layout.view.width, (r.height - 16) / layout.view.height);
  }

  /** Same arrangement, new spacing: move islands, bridges and the cloud band (no rebuild). */
  private applyLayout(layout: MapLayout): void {
    const same = JSON.stringify(layout.positions) === JSON.stringify(this.layout.positions);
    this.layout = layout;
    if (same) return;
    for (const [order, node] of this.islandNodes) {
      const p = layout.positions[order];
      node.setPosition(p.x, p.y).setDepth(10 + p.y / 100);
    }
    this.segments = [];
    this.buildPaths();
    for (const img of [...this.cloudSea, ...this.sparkles]) {
      this.tweens.killTweensOf(img);
      img.destroy();
    }
    this.cloudSea = [];
    this.sparkles = [];
    this.createSparkles();
    this.createCloudSea();
  }

  /** A tap handed over by the DOM (viewport CSS px): select the island under it, if any. */
  private tapAt(x: number, y: number): void {
    const w = this.cameras.main.getWorldPoint(x * DPR, y * DPR);
    for (const [order, node] of this.islandNodes) {
      // island + building above it, name plate below
      if (Math.abs(w.x - node.x) < 160 && w.y > node.y - 260 && w.y < node.y + 210) {
        this.islandSelect.get(order)?.();
        return;
      }
    }
  }

  // ---------------------------------------------------------------- islands

  private createIsland(isl: Island): void {
    const { chapter } = isl;
    const pos = this.layout.positions[chapter.order];
    const locked = isl.status === 'locked';
    // outer: placed by the layout; c: the island itself, which bobs inside it
    const node = this.add.container(pos.x, pos.y).setDepth(10 + pos.y / 100);
    const c = this.add.container(0, 0);
    node.add(c);
    this.islandNodes.set(chapter.order, node);

    // painted island (one picture) when the chapter's building has one, else SVG island + building + trees
    const art = ISLAND_ART[chapter.building];
    const hits: Phaser.GameObjects.Image[] = [];
    let top: number; // world y of the art's top edge, for the pin
    if (art && this.textures.exists(art)) {
      const pic = this.add.image(0, 0, art).setOrigin(0.5, ISLAND_ART_ANCHOR_Y);
      pic.setScale(PAINTED_ISLAND_WIDTH / pic.width);
      if (locked) pic.setTint(0xc4cee4);
      // tap only the island itself, not the transparent corners of the picture
      const e = new Phaser.Geom.Ellipse(pic.width / 2, pic.height / 2, pic.width * 0.92, pic.height * 0.96);
      pic.setInteractive(e, Phaser.Geom.Ellipse.Contains);
      c.add(pic);
      hits.push(pic);
      top = -pic.displayHeight * ISLAND_ART_ANCHOR_Y;
    } else {
      const island = this.add.image(0, 0, ASSETS.island.key).setOrigin(0.5, 0.33).setScale(ISLAND_SCALE);
      const treeL = this.add.image(-105, 8, ASSETS.tree.key).setOrigin(0.5, 1).setScale(0.36);
      const treeR = this.add.image(108, 12, ASSETS.tree.key).setOrigin(0.5, 1).setScale(0.3);
      const building = this.add.image(0, 16, chapter.building).setOrigin(0.5, 1).setScale(0.52);
      if (locked) building.setTint(0xc4cee4);
      c.add([island, treeL, treeR, building]);
      island.setInteractive();
      building.setInteractive();
      hits.push(island, building);
      top = 16 - building.displayHeight;
    }

    if (isl.status === 'current') {
      const robot = this.add.image(art ? -120 : -70, art ? 36 : 22, ASSETS.robot.key).setOrigin(0.5, 1);
      robot.setScale(ROBOT_HEIGHT / robot.height);
      c.add(robot);
      this.tweens.add({ targets: robot, scaleY: robot.scaleY * 1.05, y: robot.y - 2, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      c.add(this.createPin(chapter.order, top - 30));
    }

    const label = this.createLabel(isl, 96, this.compactLabels).setScale(this.layout.labelScale);
    this.labels.push(label);
    c.add(label);

    // floating bob, staggered per island
    this.tweens.add({
      targets: c, y: -9, duration: 2100 + chapter.order * 260,
      yoyo: true, repeat: -1, ease: 'Sine.inOut', delay: chapter.order * 180,
    });

    const select = () => {
      if (locked) this.tweens.add({ targets: c, x: 8, duration: 50, yoyo: true, repeat: 3, ease: 'Sine.inOut' });
      bus.emit('chapter:select', { chapterId: chapter.id });
    };
    this.islandSelect.set(chapter.order, select);

    for (const hit of hits) {
      if (hit.input) hit.input.cursor = 'pointer';
      hit.on('pointerover', () => this.tweens.add({ targets: c, scale: 1.05, duration: 140 }));
      hit.on('pointerout', () => this.tweens.add({ targets: c, scale: 1, duration: 140 }));
      hit.on('pointerup', (p: Phaser.Input.Pointer) => {
        // Phaser also reports pointerup for releases over DOM UI on top of the canvas; ignore those.
        if (p.event?.target === this.game.canvas) select();
      });
    }
  }

  /**
   * Name plate under an island: number disc, title, subtitle, lock or star progress.
   * Compact plates (map zoomed far out) drop the subtitle and show a bigger title; the plate
   * is as wide as its title so it does not reach the neighbouring islands.
   */
  private createLabel(isl: Island, y: number, compact: boolean): Phaser.GameObjects.Container {
    const { chapter } = isl;
    const locked = isl.status === 'locked';
    const h = compact ? 54 : 64;
    const title = this.add.text(0, compact ? h / 2 : 7, chapter.title, outlinedText(compact ? COMPACT_TITLE_PX : TITLE_PX))
      .setOrigin(0, compact ? 0.5 : 0);
    const w = compact ? Math.max(170, 66 + title.width + (locked ? 52 : 18)) : 270;
    const label = this.add.container(0, y);
    const g = this.add.graphics();

    if (isl.status === 'current') {
      g.lineStyle(8, COLORS.cyan, 0.45).strokeRoundedRect(-w / 2 - 5, -5, w + 10, h + 10, 26);
    }
    g.fillStyle(0x061640, 0.35).fillRoundedRect(-w / 2 + 3, 6, w, h, 22);
    g.fillStyle(locked ? 0x31508f : COLORS.navy700, 1).fillRoundedRect(-w / 2, 0, w, h, 22);
    g.fillStyle(0xffffff, 0.14).fillRoundedRect(-w / 2 + 5, 4, w - 10, h / 2 - 4, 18);
    g.lineStyle(3, 0xffffff, 0.95).strokeRoundedRect(-w / 2, 0, w, h, 22);

    const nx = -w / 2 + 32;
    g.fillStyle(isl.status === 'done' ? COLORS.gold : 0xffffff, 1).fillCircle(nx, h / 2, 23);
    g.lineStyle(3, COLORS.navy900, 1).strokeCircle(nx, h / 2, 23);
    label.add(g);

    label.add(this.add.text(nx, h / 2 + 1, String(chapter.order), { ...outlinedText(30, '#0e3a8c'), strokeThickness: 0 }).setOrigin(0.5));
    label.add(title.setX(nx + 34));
    if (!compact) {
      label.add(this.add.text(nx + 35, 38, chapter.subtitle, {
        fontFamily: FONT_BODY, fontSize: `${SUBTITLE_PX}px`, fontStyle: '600', color: '#d6eaff', resolution: 2,
      }).setOrigin(0, 0));
    }

    if (locked) {
      const lx = w / 2 - 28;
      const ly = h / 2;
      const lock = this.add.graphics();
      lock.fillStyle(COLORS.navy900, 1).fillCircle(lx, ly, 19);
      lock.lineStyle(2, 0xffffff, 0.9).strokeCircle(lx, ly, 19);
      lock.fillStyle(0xffffff, 1).fillRoundedRect(lx - 8, ly - 2, 16, 12, 3);
      lock.lineStyle(3, 0xffffff, 1).beginPath().arc(lx, ly - 3, 5.5, Math.PI, 0).strokePath();
      label.add(lock);
    } else {
      // star progress pill sitting on the plate's top edge
      const text = `★ ${isl.stars.earned}/${isl.stars.max}`;
      const pill = this.add.graphics();
      pill.fillStyle(COLORS.navy900, 1).fillRoundedRect(-44, -16, 88, 26, 13);
      pill.lineStyle(2, COLORS.gold, 1).strokeRoundedRect(-44, -16, 88, 26, 13);
      label.add(pill);
      label.add(this.add.text(0, -3, text, { ...outlinedText(16, '#ffd84a'), strokeThickness: 0 }).setOrigin(0.5));
    }
    return label;
  }

  /** Bouncing map pin marking the player's current chapter. */
  private createPin(order: number, y: number): Phaser.GameObjects.Container {
    const pin = this.add.container(0, y);
    const g = this.add.graphics();
    g.fillStyle(0x061640, 0.3).fillEllipse(0, 58, 26, 8);
    g.fillStyle(COLORS.blue500, 1).fillCircle(0, 0, 28);
    g.fillTriangle(-20, 18, 20, 18, 0, 46);
    g.lineStyle(4, 0xffffff, 1).strokeCircle(0, 0, 28);
    g.fillStyle(0xffffff, 0.3).fillEllipse(-8, -12, 22, 10);
    pin.add(g);
    pin.add(this.add.text(0, 1, String(order), outlinedText(30)).setOrigin(0.5));
    this.tweens.add({ targets: pin, y: y - 14, duration: 520, yoyo: true, repeat: -1, ease: 'Quad.out' });
    return pin;
  }

  // ------------------------------------------------------------------ paths

  private buildPaths(): void {
    for (let i = 0; i < this.islands.length - 1; i++) {
      const a = this.layout.positions[this.islands[i].chapter.order];
      const b = this.layout.positions[this.islands[i + 1].chapter.order];
      const from = new Phaser.Math.Vector2(a.x, a.y + 30);
      const to = new Phaser.Math.Vector2(b.x, b.y + 30);
      const mid = from.clone().lerp(to, 0.5);
      const normal = to.clone().subtract(from).normalizeRightHand().normalize();
      const ctrl = mid.add(normal.scale(i % 2 === 0 ? 70 : -70));
      // a bridge glows (animated) when the island it leads to is open
      this.segments.push({ from, ctrl, to, active: this.islands[i + 1].status !== 'locked' });
    }
  }

  private drawPaths(): void {
    const g = this.pathGfx.clear();
    const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(), new Phaser.Math.Vector2(), new Phaser.Math.Vector2());
    for (const s of this.segments) {
      curve.p0.copy(s.from);
      curve.p1.copy(s.ctrl);
      curve.p2.copy(s.to);
      const count = Math.floor(curve.getLength() / 26);
      for (let i = 0; i < count; i++) {
        const t = s.active ? (i / count + this.phase) % 1 : i / count;
        const p = curve.getPoint(t);
        if (s.active) {
          g.fillStyle(COLORS.cyan, 0.25).fillCircle(p.x, p.y, 10);
          g.fillStyle(0xffffff, 1).fillCircle(p.x, p.y, 5);
        } else {
          g.fillStyle(0xffffff, 0.5).fillCircle(p.x, p.y, 4);
        }
      }
    }
  }

  // ------------------------------------------------------------- ambience

  private createClouds(
    depth: number,
    count: number,
    o: { alpha: number; scale: [number, number]; speed: [number, number]; edgeOnly?: boolean },
  ): void {
    const v = this.layout.view;
    for (let i = 0; i < count; i++) {
      const x = Phaser.Math.Between(v.x - 1000, v.x + v.width + 1000);
      const bottom = v.y + v.height;
      const y = o.edgeOnly
        ? (i % 2 === 0 ? Phaser.Math.Between(v.y - 60, v.y + 60) : Phaser.Math.Between(bottom - 40, bottom + 60))
        : Phaser.Math.Between(v.y + 40, bottom - 40);
      // edge clouds pass behind the islands, so they never hide a building or a name plate
      // (the cloud band along the bottom, createCloudSea, frames the map in front)
      const behind = o.edgeOnly;
      const img = this.add.image(x, y, ASSETS.cloud.key)
        .setScale(Phaser.Math.FloatBetween(o.scale[0], o.scale[1]))
        .setAlpha(o.alpha)
        .setDepth(behind ? 1 : depth);
      this.drifters.push({ img, speed: Phaser.Math.Between(o.speed[0], o.speed[1]) });
    }
  }

  /** A band of clouds under the islands so they read as floating in the sky. */
  private createCloudSea(): void {
    const v = this.layout.view;
    for (let x = v.x - 1200; x < v.x + v.width + 1200; x += 230) {
      // vary size and mirror every other cloud so the band does not repeat one shape
      const n = Math.round(Math.abs(x) / 230);
      const img = this.add.image(x, v.y + v.height + 110 + (n % 3) * 14, ASSETS.cloud.key)
        .setScale(0.8 + (n % 4) * 0.08).setFlipX(n % 2 === 1).setAlpha(1).setDepth(40);
      this.cloudSea.push(img);
      this.tweens.add({ targets: img, y: img.y - 10, duration: 3000 + (Math.abs(x) % 5) * 300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  private createSparkles(): void {
    for (let i = 0; i < 16; i++) {
      const s = this.add.image(
        Phaser.Math.Between(this.layout.view.x + 80, this.layout.view.x + this.layout.view.width - 80),
        Phaser.Math.Between(this.layout.view.y + 60, this.layout.view.y + this.layout.view.height - 60),
        'sparkle',
      ).setDepth(5).setAlpha(0).setScale(0.4).setTint(i % 3 === 0 ? COLORS.gold : 0xdff6ff);
      this.sparkles.push(s);
      this.tweens.add({
        targets: s, alpha: 0.9, scale: 0.8, duration: 900, yoyo: true, repeat: -1,
        delay: Phaser.Math.Between(0, 4000), repeatDelay: Phaser.Math.Between(1500, 4000),
      });
    }
  }
}

/** Points of a 5-point star centred on (cx, cy). */
function starPoints(cx: number, cy: number, outer: number, points: number): Phaser.Math.Vector2[] {
  const inner = outer * 0.45;
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return pts;
}
