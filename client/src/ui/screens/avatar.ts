import { getAvatar, setAvatar } from '../../core/avatar-store';
import { PART_GROUPS, optionOf, randomAvatar, type AvatarConfig, type PartGroup } from '../../data/avatar';
import { avatarInner, avatarSvg, avatarToPng } from '../components/avatar-build';
import { toast } from '../components/overlay';
import { $, $$, esc, onAction } from '../dom';
import { icon } from '../icons';
import type { ScreenModule } from './types';

/**
 * "Tạo nhân vật": layered character builder. 100% client-side, no AI — picks
 * compose a stack of placeholder parts (swap for real art via data/avatar.ts).
 */
export const avatarScreen: ScreenModule = {
  id: 'avatar',
  scene: 'Map',
  mount(root, { go }) {
    let cfg: AvatarConfig = getAvatar();
    let activeTab: PartGroup['key'] = PART_GROUPS[0].key;

    const chip = (group: PartGroup, optId: string): string => {
      const preview: AvatarConfig = { ...cfg, [group.key]: optId };
      const active = cfg[group.key] === optId;
      return `
        <button class="part-chip ${active ? 'is-active' : ''}" data-action="pick" data-key="${group.key}" data-id="${esc(optId)}">
          ${avatarSvg(preview, 72, 'part-chip__av')}
          <span>${esc(optionOf(group.options, optId).label)}</span>
        </button>`;
    };

    const gridHtml = (): string => {
      const group = PART_GROUPS.find((g) => g.key === activeTab)!;
      const chips = group.options.map((o) => chip(group, o.id)).join('');
      const colors =
        group.colors && group.colorKey
          ? `<div class="color-row">${group.colors
              .map(
                (c) =>
                  `<button class="color-dot ${cfg[group.colorKey!] === c.id ? 'is-active' : ''}" data-action="pick-color" data-key="${group.colorKey}" data-id="${esc(c.id)}" style="--c:${c.value}" title="${esc(c.label)}" aria-label="${esc(c.label)}"></button>`,
              )
              .join('')}</div>`
          : '';
      return `<div class="part-grid">${chips}</div>${colors}`;
    };

    root.innerHTML = `
      <div class="avatar-build">
        <header class="avatar-build__head">
          <button class="btn btn--ghost btn--sm" data-action="back">${icon('chevronLeft', 18)} Quay lại</button>
          <h1 class="panel__ribbon">TẠO NHÂN VẬT</h1>
        </header>

        <div class="avatar-build__body">
          <section class="panel avatar-build__preview">
            <div class="avatar-stage">
              <svg viewBox="0 0 200 200" role="img" aria-label="Xem trước nhân vật" data-preview>${avatarInner(cfg)}</svg>
            </div>
            <div class="avatar-build__actions">
              <button class="btn btn--blue btn--sm" data-action="random">${icon('bolt', 18)} Ngẫu nhiên</button>
              <button class="btn btn--gold" data-action="save">${icon('check', 18)} Lưu nhân vật</button>
            </div>
          </section>

          <section class="panel avatar-build__picker">
            <nav class="seg seg--wrap" role="tablist">
              ${PART_GROUPS.map(
                (g) => `<button class="seg__btn ${g.key === activeTab ? 'is-active' : ''}" data-action="tab" data-key="${g.key}" role="tab">${esc(g.label)}</button>`,
              ).join('')}
            </nav>
            <div class="avatar-build__options" data-options>${gridHtml()}</div>
          </section>
        </div>
      </div>`;

    const screen = $(root, '.avatar-build');
    const preview = $(screen, '[data-preview]');
    const options = $(screen, '[data-options]');

    const refreshPreview = () => (preview.innerHTML = avatarInner(cfg));
    const refreshOptions = () => (options.innerHTML = gridHtml());

    const setTab = (key: string) => {
      activeTab = key as PartGroup['key'];
      $$(screen, '[data-action="tab"]').forEach((b) => b.classList.toggle('is-active', b.dataset.key === key));
      refreshOptions();
    };

    const stop = onAction(screen, {
      back: () => go('home'),
      tab: (el) => setTab(el.dataset.key!),
      pick: (el) => {
        cfg = { ...cfg, [el.dataset.key!]: el.dataset.id! };
        refreshPreview();
        refreshOptions();
      },
      'pick-color': (el) => {
        cfg = { ...cfg, [el.dataset.key!]: el.dataset.id! };
        refreshPreview();
        refreshOptions();
      },
      random: () => {
        cfg = randomAvatar();
        refreshPreview();
        refreshOptions();
      },
      save: async (el) => {
        const btn = el as HTMLButtonElement;
        btn.disabled = true;
        const png = await avatarToPng(cfg, 256);
        setAvatar(cfg, png || undefined);
        toast('Đã lưu nhân vật của bạn', 'check');
        go('home');
      },
    });

    return () => stop();
  },
};
