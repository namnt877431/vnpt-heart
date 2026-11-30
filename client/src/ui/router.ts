import type Phaser from 'phaser';
import { bus } from '../core/events';
import type { SceneKey, ScreenId } from '../core/screens';
import { closeTopModal, useModalHistory } from './components/overlay';
import { SCREENS } from './screens';
import type { ScreenParams } from './screens/types';

export interface Router {
  /** `replace`: take the place of the current screen in history (e.g. a redirect). */
  go: (id: ScreenId, params?: ScreenParams, opts?: { replace?: boolean }) => void;
  current: () => ScreenId;
}

interface Entry {
  id: ScreenId;
  params: ScreenParams;
}

const sameEntry = (a: Entry | undefined, b: Entry) => !!a && a.id === b.id && JSON.stringify(a.params) === JSON.stringify(b.params);

/**
 * Screen router: swaps the DOM screen inside `root` and makes sure the Phaser
 * scene that screen needs is the one running. Sets body[data-screen] for CSS.
 *
 * Back button: every screen is a browser history entry, so Android Back (and
 * the Vtool webview's goBack) closes the open modal first, then steps back
 * through screens instead of leaving the game. A finished/abandoned level is
 * not kept in history: Back never drops the player into a level again, and
 * entries that would show the screen already on display are skipped.
 *
 * Battery: when the world map is only a blurred backdrop behind a screen, the
 * Phaser loop sleeps (the last frame stays on the canvas).
 */
export const createRouter = (game: Phaser.Game, root: HTMLElement): Router => {
  let current: ScreenId = 'home';
  let activeScene: SceneKey = 'Map'; // PreloaderScene starts Map
  let cleanup: (() => void) | null = null;

  // ---- render loop: sleep while the map is a static backdrop
  let sleepTimer = 0;
  const syncLoop = () => {
    window.clearTimeout(sleepTimer);
    game.loop.wake(true);
    // give the camera / layout a moment to settle before freezing the frame
    if (activeScene === 'Map' && current !== 'home') sleepTimer = window.setTimeout(() => game.loop.sleep(), 700);
  };
  // a resize clears the canvas: draw again, then sleep again
  window.addEventListener('resize', syncLoop);
  game.events.on('visible', () => window.setTimeout(syncLoop, 50));

  const show = ({ id, params }: Entry) => {
    const screen = SCREENS[id];
    cleanup?.();
    cleanup = null;

    const scene = typeof screen.scene === 'function' ? screen.scene(params) : screen.scene;
    if (scene !== activeScene) {
      game.loop.wake(true); // scene switches need running frames
      game.scene.stop(activeScene);
      game.scene.start(scene);
      activeScene = scene;
    } else if (scene === 'BossFight') {
      game.scene.getScene(scene)?.scene.restart(); // fresh arena for every boss attempt
    }

    current = id;
    document.body.dataset.screen = id;
    document.body.dataset.scene = scene;
    root.innerHTML = '';
    root.scrollTop = 0;
    cleanup = screen.mount(root, { go, params });
    bus.emit('screen:changed', { id });
    syncLoop();
  };

  // ---- history
  // entries[i] is the screen of history entry {vh: i}. Modals push their own entry
  // ({vh, modal: true}); a level is replaced by whatever comes after it.
  const entries: Entry[] = [];
  let index = -1;
  useModalHistory();

  const go = (id: ScreenId, params: ScreenParams = {}, opts: { replace?: boolean } = {}) => {
    const next: Entry = { id, params };
    const replace = index >= 0 && (opts.replace || entries[index].id === 'level' || sameEntry(entries[index], next) || id === current);
    if (replace) {
      entries.length = index;
      entries.push(next);
      history.replaceState({ vh: index }, '');
    } else {
      entries.length = index + 1;
      entries.push(next);
      index = entries.length - 1;
      if (index === 0) history.replaceState({ vh: 0 }, '');
      else history.pushState({ vh: index }, '');
    }
    show(next);
  };

  window.addEventListener('popstate', (e) => {
    if (closeTopModal()) return; // Back closed a modal (its entry was the one popped)
    const target = (e.state as { vh?: number } | null)?.vh;
    if (typeof target !== 'number' || !entries[target]) return;
    if (target === index || sameEntry(entries[target], entries[index])) {
      // a leftover entry (closed modal, replaced level) showing the same screen: skip it
      index = target;
      history.back();
      return;
    }
    index = target;
    show(entries[target]);
  });

  return { go, current: () => current };
};
