import type { QuizSummary } from '../../../../shared/api-types';
import type { QuizLeaderRow, QuizQuestionEvent, QuizRevealEvent, QuizStreamEvent } from '../../../../shared/quiz';
import { API_MODE } from '../../data/api';
import { myRole } from '../../data/player';
import { deleteQuiz, listQuizzes, startHost, type HostController } from '../../data/quiz';
import { openModal, toast } from '../components/overlay';
import { $, esc, fmt, onAction } from '../dom';
import { icon } from '../icons';
import type { ScreenModule } from './types';

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];

const board = (rows: QuizLeaderRow[]): string =>
  rows.length
    ? `<ol class="quiz-board">${rows
        .slice(0, 8)
        .map(
          (r) => `<li><span class="quiz-board__rank">#${r.rank}</span><span class="quiz-board__name">${esc(r.nickname)}</span>${
            r.lastGain ? `<span class="quiz-board__gain">+${fmt(r.lastGain)}</span>` : ''
          }<span class="quiz-board__score">${fmt(r.score)}</span></li>`,
        )
        .join('')}</ol>`
    : '<p class="async-note">Chưa có người chơi ghi điểm.</p>';

/** Host "big screen": pick a quiz, show the PIN, drive questions, show results. */
export const quizHostScreen: ScreenModule = {
  id: 'quiz-host',
  scene: 'Map',
  mount(root, { go }) {
    let controller: HostController | null = null;
    let unsub: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cur: QuizQuestionEvent | null = null;

    root.innerHTML = `
      <div class="screen screen--center">
        <section class="panel quiz-host" data-stage></section>
      </div>`;
    const stage = $(root, '[data-stage]');

    const clearTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const backBtn = `<button class="btn btn--ghost btn--sm quiz-host__back" data-action="back">${icon('chevronLeft', 16)} Bản đồ</button>`;

    if (API_MODE && myRole === 'player') {
      stage.innerHTML = `<header class="panel__ribbon">${icon('gamepad', 26)} HOST QUIZ</header>
        <p class="async-note">Chỉ Ban tổ chức mới mở được phiên quiz. Bạn có thể vào chơi bằng mã PIN.</p>
        <button class="btn btn--gold btn--block" data-action="join">Vào chơi bằng PIN</button>${backBtn}`;
      const stop = onAction(root, { back: () => go('home'), join: () => go('quiz-join') });
      return () => stop();
    }

    const picker = async () => {
      clearTimer();
      stage.innerHTML = `<header class="panel__ribbon">${icon('gamepad', 26)} CHỌN QUIZ
          <button class="btn btn--gold btn--sm quiz-pick__new" data-action="new-quiz">${icon('check', 14)} Tạo quiz</button></header>
        <div class="quiz-pick" data-list><p class="async-note">Đang tải danh sách quiz…</p></div>${backBtn}`;
      let quizzes: QuizSummary[] = [];
      try {
        quizzes = await listQuizzes();
      } catch (e) {
        $(stage, '[data-list]').innerHTML = `<p class="async-note">${esc((e as Error).message)}</p>`;
        return;
      }
      $(stage, '[data-list]').innerHTML = quizzes.length
        ? quizzes
            .map(
              (q) => `<div class="quiz-pick__row">
                <button class="quiz-pick__item" data-action="open" data-id="${esc(q.id)}" title="Mở phiên chơi">
                  <span class="quiz-pick__title">${esc(q.title)}</span>
                  <span class="quiz-pick__meta">${q.questionCount} câu · ${q.perQuestionSec}s/câu</span>
                  ${icon('gamepad', 18)}</button>
                <button class="f-icon quiz-pick__edit" data-action="edit-quiz" data-id="${esc(q.id)}" title="Sửa quiz" aria-label="Sửa quiz">${icon('pencil', 20)}</button>
                <button class="f-icon f-icon--danger" data-action="del-quiz" data-id="${esc(q.id)}" data-title="${esc(q.title)}" title="Xóa quiz" aria-label="Xóa quiz">${icon('trash', 20)}</button>
              </div>`,
            )
            .join('')
        : '<p class="async-note">Chưa có quiz nào. Bấm “Tạo quiz” để soạn (kiểu Kahoot).</p>';
    };

    const confirmDelete = (name: string): Promise<boolean> =>
      new Promise((resolve) =>
        openModal(
          `<p>Xóa quiz “${esc(name)}”? Thao tác này không thể hoàn tác.</p>
           <div class="qconfirm">
             <button class="btn btn--ghost" data-no>Hủy</button>
             <button class="btn btn--danger" data-yes>${icon('trash', 18)} Xóa</button>
           </div>`,
          {
            title: 'XÓA QUIZ',
            onMount: (el, closeIt) => {
              el.querySelector('[data-no]')?.addEventListener('click', () => (closeIt(), resolve(false)));
              el.querySelector('[data-yes]')?.addEventListener('click', () => (closeIt(), resolve(true)));
            },
          },
        ),
      );

    const lobby = (pin: string, title: string, players: { nickname: string }[]) => {
      clearTimer();
      stage.innerHTML = `
        <header class="panel__ribbon">${icon('users', 26)} ${esc(title)}</header>
        <div class="quiz-lobby">
          <div class="quiz-lobby__pin"><small>Vào bằng mã PIN</small><strong>${esc(pin)}</strong><span>Mở game → Vào quiz → nhập mã</span></div>
          <div class="quiz-lobby__players">
            <h3>${players.length} người đã vào</h3>
            <div class="quiz-chips">${players.map((p) => `<span class="quiz-chip">${esc(p.nickname)}</span>`).join('') || '<span class="async-note">Chờ người chơi…</span>'}</div>
          </div>
          <button class="btn btn--gold btn--block" data-action="next" ${players.length ? '' : 'disabled'}>${icon('gamepad', 18)} Bắt đầu</button>
        </div>${backBtn}`;
    };

    const countdown = (e: QuizQuestionEvent) => {
      clearTimer();
      const offset = Date.now() - e.serverNow;
      const endsAt = e.startedAt + offset + e.perQuestionSec * 1000;
      const tick = () => {
        const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        const el = stage.querySelector('[data-count]');
        if (el) el.textContent = String(left);
        if (left <= 0) clearTimer();
      };
      timer = setInterval(tick, 250);
      tick();
    };

    const question = (e: QuizQuestionEvent) => {
      cur = e;
      stage.innerHTML = `
        <div class="quiz-stage">
          <div class="quiz-stage__top">
            <span class="quiz-q__no">Câu ${e.index + 1}/${e.total}</span>
            <span class="quiz-q__timer" data-count>${e.perQuestionSec}</span>
            <span class="quiz-stage__answered"><b data-answered>${e.answered}</b>/${e.players} trả lời</span>
          </div>
          <p class="quiz-stage__q">${esc(e.text)}${e.multi ? ' <span class="quiz-stage__multi">chọn nhiều đáp án</span>' : ''}</p>
          ${e.image ? `<img class="quiz-stage__media" src="${esc(e.image)}" alt="" />` : ''}
          <div class="q-ans q-ans--host">
            ${e.options.map((o, i) => `<div class="q-ans__btn q-ans--${i}" data-opt="${i}"><span class="q-ans__key">${KEYS[i] ?? i + 1}</span><span class="q-ans__text">${esc(o)}</span><span class="q-ans__tally" data-tally="${i}"></span></div>`).join('')}
          </div>
          <button class="btn btn--blue btn--block" data-action="reveal">${icon('bulb', 18)} Hiện đáp án</button>
        </div>${backBtn}`;
      countdown(e);
    };

    const reveal = (e: QuizRevealEvent) => {
      clearTimer();
      if (cur && cur.index === e.index) {
        stage.querySelectorAll<HTMLElement>('[data-opt]').forEach((el) => {
          const i = Number(el.dataset.opt);
          el.classList.add('is-revealed');
          el.classList.toggle('is-correct', e.correctList.includes(i));
          if (!e.correctList.includes(i)) el.classList.add('is-dim');
          const t = el.querySelector('[data-tally]');
          if (t) t.textContent = String(e.tally[i] ?? 0);
        });
      }
      const last = e.index + 1 >= e.total;
      const controls = stage.querySelector('[data-action="reveal"]');
      if (controls)
        controls.outerHTML = `
          <div class="quiz-reveal">
            ${e.explain ? `<p class="quiz-reveal__explain">${icon('bulb', 16)} ${esc(e.explain)}</p>` : ''}
            ${board(e.leaderboard)}
            <button class="btn btn--gold btn--block" data-action="next">${last ? 'Xem kết quả' : 'Câu tiếp'} ${icon('chevronRight', 18)}</button>
            <button class="btn btn--ghost btn--sm" data-action="end">Kết thúc sớm</button>
          </div>`;
    };

    const ended = (podium: QuizLeaderRow[]) => {
      clearTimer();
      stage.innerHTML = `
        <header class="panel__ribbon">${icon('trophy', 26, 'c-gold')} KẾT QUẢ CHUNG CUỘC</header>
        <div class="quiz-podium quiz-podium--host">
          ${podium
            .slice(0, 3)
            .map((r, i) => `<div class="quiz-podium__step quiz-podium__step--${i}"><span class="quiz-podium__medal">${['🥇', '🥈', '🥉'][i]}</span><strong>${esc(r.nickname)}</strong><span>${fmt(r.score)} điểm</span></div>`)
            .join('')}
        </div>
        ${board(podium)}
        <button class="btn btn--gold btn--block" data-action="back">${icon('check', 18)} Xong</button>`;
    };

    const onEvent = (e: QuizStreamEvent) => {
      switch (e.kind) {
        case 'lobby':
          return lobby(e.pin, e.title, e.players);
        case 'question':
          return question(e);
        case 'count': {
          const el = stage.querySelector('[data-answered]');
          if (el && cur && e.index === cur.index) el.textContent = String(e.answered);
          return;
        }
        case 'reveal':
          return reveal(e);
        case 'ended':
          return ended(e.podium);
      }
    };

    const open = async (quizId: string) => {
      try {
        controller = await startHost(quizId);
        unsub = controller.subscribe(onEvent);
      } catch (e) {
        toast((e as Error).message, 'x');
        void picker();
      }
    };

    void picker();

    const stopActions = onAction(root, {
      back: () => go('home'),
      open: (el) => void open(el.dataset.id!),
      'new-quiz': () => go('quiz-edit'),
      'edit-quiz': (el) => go('quiz-edit', { quizId: el.dataset.id }),
      'del-quiz': async (el) => {
        if (!(await confirmDelete(el.dataset.title ?? ''))) return;
        try {
          await deleteQuiz(el.dataset.id!);
          toast('Đã xóa quiz', 'check');
          void picker();
        } catch (e) {
          toast((e as Error).message, 'x');
        }
      },
      next: () => controller?.advance().catch((e: Error) => toast(e.message, 'x')),
      reveal: () => controller?.reveal().catch((e: Error) => toast(e.message, 'x')),
      end: () => controller?.end().catch((e: Error) => toast(e.message, 'x')),
    });

    return () => {
      clearTimer();
      unsub?.();
      controller?.close();
      stopActions();
    };
  },
};
