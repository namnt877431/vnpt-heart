import { esc, onAction } from '../dom';
import { icon } from '../icons';

/** Kahoot-style answer grid for the player's device. Up to 6 colored options. */

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface AnswerGrid {
  /** Mark the correct option(s) (and dim the rest) once the host reveals. */
  reveal(correct: number[]): void;
  destroy(): void;
}

/**
 * Render the options as big colored buttons.
 * - Single-answer: the first click locks the choice and submits `[i]`.
 * - Multi-answer: clicks toggle a selection; a "Gửi" button submits the set.
 * Correctness is NOT shown until `reveal()` (host-driven).
 */
export const renderAnswers = (host: HTMLElement, options: string[], multi: boolean, onSubmit: (choice: number[]) => void): AnswerGrid => {
  host.innerHTML = `
    <div class="q-ans">
      ${options
        .map(
          (o, i) => `
        <button class="q-ans__btn q-ans--${i}" data-action="pick" data-i="${i}">
          <span class="q-ans__key">${KEYS[i] ?? i + 1}</span>
          <span class="q-ans__text">${esc(o)}</span>
        </button>`,
        )
        .join('')}
    </div>
    ${multi ? `<button class="btn btn--gold btn--block q-ans__submit" data-action="submit" disabled>${icon('check', 18)} Gửi đáp án</button>` : ''}`;

  const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('.q-ans__btn'));
  const submitBtn = host.querySelector<HTMLButtonElement>('.q-ans__submit');
  const selected = new Set<number>();
  let locked = false;

  const lockAll = () => {
    locked = true;
    buttons.forEach((b) => (b.disabled = true));
    if (submitBtn) submitBtn.disabled = true;
    host.classList.add('q-ans--locked');
  };

  const off = onAction(host, {
    pick: (el) => {
      if (locked) return;
      const i = Number(el.dataset.i);
      if (multi) {
        if (selected.has(i)) selected.delete(i);
        else selected.add(i);
        buttons[i]?.classList.toggle('is-picked', selected.has(i));
        if (submitBtn) submitBtn.disabled = selected.size === 0;
      } else {
        selected.add(i);
        buttons[i]?.classList.add('is-picked');
        lockAll();
        onSubmit([i]);
      }
    },
    submit: () => {
      if (locked || selected.size === 0) return;
      lockAll();
      onSubmit([...selected].sort((a, b) => a - b));
    },
  });

  return {
    reveal(correct) {
      const correctSet = new Set(correct);
      buttons.forEach((b, bi) => {
        b.classList.add('is-revealed');
        b.classList.toggle('is-correct', correctSet.has(bi));
        if (!correctSet.has(bi)) b.classList.add('is-dim');
      });
    },
    destroy: off,
  };
};
