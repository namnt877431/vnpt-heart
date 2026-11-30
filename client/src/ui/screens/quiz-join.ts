import type { QuizQuestionEvent, QuizRevealEvent, QuizStreamEvent } from '../../../../shared/quiz';
import { API_MODE } from '../../data/api';
import { me, myRole } from '../../data/player';
import { joinQuiz, type PlayerController } from '../../data/quiz';
import { renderAnswers, type AnswerGrid } from '../components/quiz-answer';
import { toast } from '../components/overlay';
import { $, esc, fmt, onAction } from '../dom';
import { icon } from '../icons';
import type { ScreenModule } from './types';

/** Player side of the live quiz: enter a PIN, then answer each question. */
export const quizJoinScreen: ScreenModule = {
  id: 'quiz-join',
  scene: 'Map',
  mount(root, { go }) {
    let controller: PlayerController | null = null;
    let unsub: (() => void) | null = null;
    let grid: AnswerGrid | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cur: QuizQuestionEvent | null = null;
    let picked: number[] | null = null;
    const sameSet = (a: number[], b: number[]) => a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

    root.innerHTML = `
      <div class="screen screen--center">
        <section class="panel quiz-player" data-stage></section>
      </div>`;
    const stage = $(root, '[data-stage]');

    const clearTimer = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    const joinForm = (note = '') => {
      clearTimer();
      stage.innerHTML = `
        <header class="panel__ribbon">${icon('gamepad', 26)} VÀO QUIZ</header>
        <form class="quiz-join" data-join>
          <label class="quiz-join__field"><span>Mã PIN</span>
            <input name="pin" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="6 chữ số" autocomplete="off" required />
          </label>
          <label class="quiz-join__field"><span>Tên hiển thị</span>
            <input name="nickname" maxlength="40" value="${esc(me.name)}" autocomplete="off" />
          </label>
          ${note ? `<p class="quiz-join__note">${esc(note)}</p>` : ''}
          <button class="btn btn--gold btn--block" type="submit">Tham gia ${icon('chevronRight', 18)}</button>
          ${!API_MODE || myRole !== 'player' ? `<button class="btn btn--blue btn--sm btn--block" type="button" data-action="host">${icon('gamepad', 16)} Mở quiz (người dẫn)</button>` : ''}
          <button class="btn btn--ghost btn--sm" type="button" data-action="back">${icon('chevronLeft', 16)} Về trang chủ</button>
        </form>`;
    };

    const lobby = (title: string, count: number) => {
      clearTimer();
      stage.innerHTML = `
        <header class="panel__ribbon">${icon('users', 26)} ${esc(title)}</header>
        <div class="quiz-wait">
          <div class="quiz-wait__spin">${icon('gamepad', 44)}</div>
          <h2>Đã vào phòng!</h2>
          <p>Chờ người dẫn bắt đầu… <b>${count}</b> người đang chờ.</p>
          <p class="quiz-wait__me">Bạn: <b>${esc(controller?.info.nickname ?? me.name)}</b></p>
        </div>`;
    };

    const startCountdown = (e: QuizQuestionEvent) => {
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
      picked = null;
      stage.innerHTML = `
        <div class="quiz-q">
          <div class="quiz-q__top"><span class="quiz-q__no">Câu ${e.index + 1}/${e.total}</span><span class="quiz-q__timer" data-count>${e.perQuestionSec}</span></div>
          <p class="quiz-q__text">${esc(e.text)}</p>
          ${e.image ? `<img class="quiz-q__media" src="${esc(e.image)}" alt="" />` : ''}
          <div data-answers></div>
          <p class="quiz-q__hint" data-hint>${e.multi ? 'Chọn tất cả đáp án đúng rồi bấm Gửi.' : 'Chọn đáp án bạn cho là đúng.'}</p>
        </div>`;
      grid?.destroy();
      grid = renderAnswers($(stage, '[data-answers]'), e.options, !!e.multi, (choice) => {
        picked = choice;
        const hint = stage.querySelector('[data-hint]');
        if (hint) hint.textContent = 'Đã gửi! Chờ mọi người trả lời…';
        controller?.answer(e.index, choice).catch((err: Error) => toast(err.message, 'x'));
      });
      startCountdown(e);
    };

    const reveal = (e: QuizRevealEvent) => {
      clearTimer();
      if (grid && cur && e.index === cur.index) grid.reveal(e.correctList);
      const mine = e.leaderboard.find((r) => r.userId === me.id);
      const right = picked != null && sameSet(picked, e.correctList);
      const verdict = picked == null ? 'Bạn chưa trả lời câu này.' : right ? 'Chính xác! 🎉' : 'Chưa đúng.';
      const banner = stage.querySelector('[data-hint]');
      if (banner) {
        banner.textContent = `${verdict}${mine ? ` +${fmt(mine.lastGain ?? 0)} điểm` : ''}`;
        banner.classList.add(right ? 'is-ok' : 'is-bad');
      }
      if (mine) {
        const top = document.createElement('div');
        top.className = 'quiz-q__score';
        top.innerHTML = `${icon('trophy', 18, 'c-gold')} Hạng <b>#${mine.rank}</b> · <b>${fmt(mine.score)}</b> điểm`;
        stage.querySelector('.quiz-q')?.appendChild(top);
      }
    };

    const ended = (e: { podium: QuizRevealEvent['leaderboard'] }) => {
      clearTimer();
      grid?.destroy();
      grid = null;
      const mine = e.podium.find((r) => r.userId === me.id);
      stage.innerHTML = `
        <header class="panel__ribbon">${icon('trophy', 26, 'c-gold')} KẾT THÚC</header>
        <div class="quiz-end">
          ${mine ? `<p class="quiz-end__me">Bạn về <b>#${mine.rank}</b> với <b>${fmt(mine.score)}</b> điểm 🎉</p>` : '<p class="quiz-end__me">Cảm ơn bạn đã tham gia!</p>'}
          <ol class="quiz-podium">
            ${e.podium.slice(0, 5).map((r) => `<li class="${r.userId === me.id ? 'is-me' : ''}"><span class="quiz-podium__rank">#${r.rank}</span><span class="quiz-podium__name">${esc(r.nickname)}</span><span class="quiz-podium__score">${fmt(r.score)}</span></li>`).join('')}
          </ol>
          <button class="btn btn--gold btn--block" data-action="back">${icon('check', 18)} Xong</button>
        </div>`;
    };

    const onEvent = (e: QuizStreamEvent) => {
      switch (e.kind) {
        case 'lobby':
          return lobby(e.title, e.players.length);
        case 'question':
          return question(e);
        case 'count':
          return; // host cares about the count; player view ignores it
        case 'reveal':
          return reveal(e);
        case 'ended':
          return ended(e);
      }
    };

    const doJoin = async (pin: string, nickname: string) => {
      try {
        controller = await joinQuiz(pin, nickname);
        unsub = controller.subscribe(onEvent);
      } catch (err) {
        joinForm((err as Error).message);
      }
    };

    joinForm();

    const stopSubmit = (ev: SubmitEvent) => {
      const form = (ev.target as HTMLElement).closest<HTMLFormElement>('[data-join]');
      if (!form) return;
      ev.preventDefault();
      const data = new FormData(form);
      const pin = String(data.get('pin') ?? '').trim();
      if (!/^\d{6}$/.test(pin)) return toast('Mã PIN gồm 6 chữ số', 'x');
      void doJoin(pin, String(data.get('nickname') ?? '').trim());
    };
    root.addEventListener('submit', stopSubmit);
    const stopActions = onAction(root, { back: () => go('home'), host: () => go('quiz-host') });

    return () => {
      clearTimer();
      grid?.destroy();
      unsub?.();
      controller?.close();
      root.removeEventListener('submit', stopSubmit);
      stopActions();
    };
  },
};
