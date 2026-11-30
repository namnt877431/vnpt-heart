import type { QuizQuestion } from '../../../../shared/quiz';
import { API_MODE } from '../../data/api';
import { myRole } from '../../data/player';
import { getQuiz, saveQuiz } from '../../data/quiz';
import { toast } from '../components/overlay';
import { $, esc, onAction } from '../dom';
import { icon } from '../icons';
import type { ScreenModule } from './types';

/**
 * Author/edit one quiz, Kahoot-style: a rail of question thumbnails on the left,
 * the selected question (colored answer tiles) in the middle. Editor+ only.
 * Works in both modes (API: /admin/quizzes; demo: in-memory bank).
 */

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];
const MAX_OPTS = 6;
/** Downscale uploaded pictures to this longest edge before embedding them. */
const MAX_IMG_DIM = 1280;

type Q = { text: string; options: string[]; correct: number; correctList: number[]; multi: boolean; explain: string; image?: string };

const newQuestion = (): Q => ({ text: '', options: ['', '', '', ''], correct: 0, correctList: [], multi: false, explain: '' });
const cloneQ = (q: Q): Q => ({ text: q.text, options: [...q.options], correct: q.correct, correctList: [...q.correctList], multi: q.multi, explain: q.explain, image: q.image });

/** Trim, drop empty options (reindexing answers), drop invalid questions. */
const clean = (questions: Q[]): QuizQuestion[] =>
  questions
    .map((q): QuizQuestion | null => {
      const keep = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      if (!q.text.trim() || keep.length < 2) return null;
      const remap = (orig: number) => keep.findIndex((x) => x.i === orig); // -1 if that option was empty
      const out: QuizQuestion = { text: q.text.trim(), options: keep.map((x) => x.o), correct: 0, explain: q.explain.trim() };
      if (q.image) out.image = q.image;
      if (q.multi) {
        const set = [...new Set(q.correctList.map(remap).filter((i) => i >= 0))].sort((a, b) => a - b);
        if (!set.length) return null;
        out.correct = set[0];
        out.multi = true;
        out.correctList = set;
      } else {
        const c = remap(q.correct);
        out.correct = c >= 0 ? c : 0;
      }
      return out;
    })
    .filter((q): q is QuizQuestion => q !== null);

/** Read an image file, downscale it, and return a compressed JPEG data URL. */
const readImage = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Chỉ nhận tệp ảnh'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được tệp ảnh'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Ảnh không hợp lệ'));
      img.onload = () => {
        const scale = Math.min(1, MAX_IMG_DIM / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

const isValid = (q: Q): boolean => {
  if (q.text.trim().length === 0 || q.options.filter((o) => o.trim()).length < 2) return false;
  if (q.multi) return q.correctList.some((i) => q.options[i]?.trim());
  return true;
};

/** Bulk paste: blank line separates questions, * marks correct, # is the explanation. */
const parseBulk = (text: string): Q[] => {
  const out: Q[] = [];
  for (const block of text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const qtext = lines.shift() ?? '';
    const options: string[] = [];
    const correctIdxs: number[] = [];
    let explain = '';
    for (const line of lines) {
      if (line.startsWith('#')) {
        explain = line.slice(1).trim();
        continue;
      }
      let opt = line;
      if (opt.startsWith('*')) {
        correctIdxs.push(options.length);
        opt = opt.slice(1).trim();
      }
      if (opt) options.push(opt);
    }
    const multi = correctIdxs.length > 1;
    if (qtext && options.length >= 2) out.push({ text: qtext, options, correct: correctIdxs[0] ?? 0, correctList: correctIdxs, multi, explain });
  }
  return out;
};

export const quizEditScreen: ScreenModule = {
  id: 'quiz-edit',
  scene: 'Map',
  mount(root, { go, params }) {
    // Guard: players cannot author quizzes in API mode.
    if (API_MODE && myRole === 'player') {
      root.innerHTML = `<div class="screen screen--center"><section class="panel"><header class="panel__ribbon">${icon('gamepad', 24)} SOẠN QUIZ</header>
        <p class="async-note">Chỉ Ban tổ chức mới soạn được quiz.</p>
        <button class="btn btn--gold btn--block" data-action="back">Về bản đồ</button></section></div>`;
      return onAction(root, { back: () => go('home') });
    }

    let questions: Q[] = [newQuestion()];
    let sel = 0;
    let title = '';
    let desc = '';
    let secs = 20;
    let paste = false; // paste panel open?
    const editId = params.quizId ?? null;

    root.innerHTML = `<div class="screen qedit-screen"><div class="qedit" data-shell><p class="async-note qedit__loading">Đang tải…</p></div></div>`;
    const shell = $(root, '[data-shell]');

    // --------------------------------------------------------------- rendering
    const thumb = (q: Q, i: number) => `
      <button class="qedit__thumb ${i === sel ? 'is-active' : ''} ${isValid(q) ? '' : 'is-empty'}" data-action="pick" data-i="${i}">
        <span class="qedit__thumb-no">${i + 1}</span>
        <span class="qedit__thumb-q" data-thumb-q>${esc(q.text.trim() || 'Câu chưa có nội dung')}</span>
        <span class="qedit__thumb-mini">${q.options.map((_o, oi) => `<i class="q-ans--${oi}"></i>`).join('')}</span>
      </button>`;

    const renderRail = () => {
      $(shell, '[data-rail]').innerHTML = `
        ${questions.map(thumb).join('')}
        <button class="qedit__add" data-action="add">${icon('check', 16)} Thêm câu</button>`;
    };

    const tile = (o: string, oi: number, q: Q) => {
      const marked = q.multi ? q.correctList.includes(oi) : oi === q.correct;
      return `
      <div class="qtile q-ans--${oi}" data-opt="${oi}">
        <span class="qtile__key">${KEYS[oi] ?? oi + 1}</span>
        <input class="qtile__text" data-f="opt" value="${esc(o)}" maxlength="200" placeholder="Phương án ${KEYS[oi] ?? oi + 1}…" />
        <button class="qtile__mark ${marked ? 'is-on' : ''} ${q.multi ? 'qtile__mark--multi' : ''}" data-action="${q.multi ? 'toggle-correct' : 'correct'}" data-opt="${oi}" title="${q.multi ? 'Chọn/bỏ làm đáp án đúng' : 'Đặt làm đáp án đúng'}" type="button">${icon('check', 18)}</button>
        ${q.options.length > 2 ? `<button class="qtile__rm" data-action="rmopt" data-opt="${oi}" title="Bớt phương án" type="button">${icon('x', 14)}</button>` : ''}
      </div>`;
    };

    const renderMain = () => {
      const main = $(shell, '[data-main]');
      if (paste) {
        main.innerHTML = `
          <div class="qedit__paste">
            <h3>Dán nhiều câu một lúc</h3>
            <p class="qedit__paste-help">Mỗi câu cách nhau 1 dòng trống · dòng bắt đầu <b>*</b> là đáp án đúng (đánh <b>*</b> nhiều dòng = câu nhiều đáp án) · dòng bắt đầu <b>#</b> là giải thích.</p>
            <textarea class="qedit__paste-ta" data-paste placeholder="Câu hỏi?\n*Đáp án đúng\nĐáp án sai\n#Giải thích (tùy chọn)"></textarea>
            <div class="qedit__paste-foot">
              <span class="qedit__paste-count" data-paste-count>0 câu nhận diện được</span>
              <div>
                <button class="btn btn--ghost btn--sm" data-action="paste-cancel">Hủy</button>
                <button class="btn btn--blue btn--sm" data-action="paste-add">${icon('check', 14)} Thêm vào danh sách</button>
              </div>
            </div>
          </div>`;
        return;
      }
      const q = questions[sel];
      main.innerHTML = `
        <div class="qmain">
          <div class="qmain__head">
            <span class="qmain__count">Câu ${sel + 1} / ${questions.length}</span>
            <div class="qmain__tools">
              <button class="f-icon" data-action="up" title="Chuyển lên" type="button" ${sel === 0 ? 'disabled' : ''}>▲</button>
              <button class="f-icon" data-action="down" title="Chuyển xuống" type="button" ${sel === questions.length - 1 ? 'disabled' : ''}>▼</button>
              <button class="f-icon" data-action="dup" title="Nhân đôi câu" type="button">⧉</button>
              <button class="f-icon f-icon--danger" data-action="del" title="Xóa câu" type="button">${icon('x', 16)}</button>
            </div>
          </div>
          <textarea class="qmain__q" data-f="text" maxlength="300" placeholder="Nhập câu hỏi…">${esc(q.text)}</textarea>
          <div class="qmain__media">
            ${
              q.image
                ? `<div class="qmain__media-has">
                     <img src="${esc(q.image)}" alt="Ảnh minh họa câu hỏi" />
                     <div class="qmain__media-acts">
                       <label class="btn btn--ghost btn--sm"><input type="file" accept="image/*" data-f="image-file" hidden /> ${icon('pencil', 14)} Đổi ảnh</label>
                       <button class="btn btn--ghost btn--sm" data-action="img-remove" type="button">${icon('x', 14)} Bỏ ảnh</button>
                     </div>
                   </div>`
                : `<label class="qmain__media-add">
                     <input type="file" accept="image/*" data-f="image-file" hidden />
                     ${icon('book', 20)} <span>Thêm ảnh cho câu hỏi (tùy chọn)</span>
                   </label>`
            }
          </div>
          <div class="qmain__type">
            <label class="qmain__multi"><input type="checkbox" data-f="multi" ${q.multi ? 'checked' : ''} /> <span>Cho chọn nhiều đáp án đúng</span></label>
            <button class="btn btn--ghost btn--sm" data-action="preset-tf" type="button">Đặt dạng Đúng / Sai</button>
          </div>
          <div class="qmain__tiles">${q.options.map((o, oi) => tile(o, oi, q)).join('')}</div>
          ${q.multi ? '<p class="qmain__multi-hint">Bấm dấu ✓ ở các phương án đúng. Người chơi phải chọn đúng tất cả mới được điểm.</p>' : ''}
          ${q.options.length < MAX_OPTS ? `<button class="btn btn--ghost btn--sm qmain__addopt" data-action="addopt" type="button">${icon('check', 14)} Thêm phương án</button>` : ''}
          <label class="qmain__explain"><span>${icon('bulb', 14)} Giải thích (hiện khi chốt đáp án)</span>
            <input data-f="explain" value="${esc(q.explain)}" maxlength="300" placeholder="Tùy chọn" /></label>
        </div>`;
    };

    const renderShell = () => {
      shell.innerHTML = `
        <header class="qedit__top">
          <button class="qedit__back" data-action="back" type="button">${icon('chevronLeft', 16)} Thoát</button>
          <div class="qedit__meta">
            <input class="qedit__title" data-title value="${esc(title)}" maxlength="120" placeholder="Tên quiz…" />
            <div class="qedit__meta-row">
              <input class="qedit__desc" data-desc value="${esc(desc)}" maxlength="500" placeholder="Mô tả ngắn (tùy chọn)" />
              <label class="qedit__secs">Giây/câu <input type="number" data-secs min="5" max="120" value="${secs}" /></label>
            </div>
          </div>
          <button class="qedit__savebtn" data-action="save" type="button">${icon('check', 18)} Lưu quiz</button>
        </header>
        <div class="qedit__body">
          <aside class="qedit__rail" data-rail></aside>
          <main class="qedit__main" data-main></main>
        </div>
        <footer class="qedit__foot">
          <button class="btn btn--ghost btn--sm" data-action="paste-open" type="button">${icon('book', 14)} Dán nhiều câu</button>
          <span class="qedit__hint" data-count></span>
        </footer>`;
      renderRail();
      renderMain();
      updateCount();
    };

    const updateCount = () => {
      const el = shell.querySelector('[data-count]');
      if (el) el.textContent = `${clean(questions).length}/${questions.length} câu hợp lệ`;
    };

    // --------------------------------------------------------------- load/boot
    const start = () => {
      renderShell();
    };

    if (editId) {
      getQuiz(editId)
        .then((d) => {
          title = d.title;
          desc = d.description;
          secs = d.perQuestionSec;
          questions = d.questions.length
            ? d.questions.map((q) => ({
                text: q.text,
                options: [...q.options],
                correct: q.correct,
                correctList: q.correctList ? [...q.correctList] : q.multi ? [q.correct] : [],
                multi: !!q.multi,
                explain: q.explain ?? '',
                image: q.image,
              }))
            : [newQuestion()];
          start();
        })
        .catch((e: Error) => {
          shell.innerHTML = `<p class="async-note">${esc(e.message)}</p><button class="btn btn--gold" data-action="back">Quay lại</button>`;
        });
    } else {
      start();
    }

    // ------------------------------------------------------------------ events
    const onInput = (e: Event) => {
      const t = e.target as HTMLInputElement | HTMLTextAreaElement;
      const f = (t as HTMLElement).dataset;
      if (f.title !== undefined) title = t.value;
      else if (f.desc !== undefined) desc = t.value;
      else if (f.secs !== undefined) secs = Number(t.value) || 20;
      else if (f.paste !== undefined) {
        const n = parseBulk(t.value).length;
        const c = shell.querySelector('[data-paste-count]');
        if (c) c.textContent = `${n} câu nhận diện được`;
      } else if (f.f) {
        const q = questions[sel];
        if (!q) return;
        if (f.f === 'text') {
          q.text = t.value;
          const tq = shell.querySelector('.qedit__thumb.is-active [data-thumb-q]');
          if (tq) tq.textContent = q.text.trim() || 'Câu chưa có nội dung';
        } else if (f.f === 'explain') q.explain = t.value;
        else if (f.f === 'opt') {
          const row = t.closest<HTMLElement>('[data-opt]');
          if (row) q.options[Number(row.dataset.opt)] = t.value;
        }
        updateCount();
      }
    };
    root.addEventListener('input', onInput);

    // 'change' fires for the multi checkbox and for file pickers.
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.f === 'multi') {
        const q = questions[sel];
        q.multi = t.checked;
        if (q.multi) {
          if (!q.correctList.length) q.correctList = [q.correct];
        } else {
          q.correct = q.correctList[0] ?? 0;
        }
        renderMain();
        updateCount();
        return;
      }
      if (t.dataset.f !== 'image-file' || !t.files?.[0]) return;
      const q = questions[sel];
      readImage(t.files[0])
        .then((data) => {
          q.image = data;
          renderMain();
        })
        .catch((err: Error) => toast(err.message, 'x'));
      t.value = '';
    };
    root.addEventListener('change', onChange);

    const selectMain = () => {
      renderRail();
      renderMain();
      updateCount();
    };

    const doSave = async () => {
      if (!title.trim()) return toast('Hãy đặt tên cho quiz', 'x');
      const cleaned = clean(questions);
      if (!cleaned.length) return toast('Cần ít nhất 1 câu hỏi hợp lệ (nội dung + ≥2 phương án)', 'x');
      try {
        await saveQuiz(editId, { title: title.trim(), description: desc.trim(), perQuestionSec: secs, questions: cleaned });
        toast('Đã lưu quiz', 'check');
        go('quiz-host');
      } catch (err) {
        toast((err as Error).message, 'x');
      }
    };

    const stop = onAction(root, {
      back: () => go('quiz-host'),
      save: () => void doSave(),
      pick: (el) => {
        sel = Number(el.dataset.i);
        paste = false;
        selectMain();
      },
      add: () => {
        questions.push(newQuestion());
        sel = questions.length - 1;
        paste = false;
        selectMain();
      },
      del: () => {
        questions.splice(sel, 1);
        if (!questions.length) questions.push(newQuestion());
        if (sel >= questions.length) sel = questions.length - 1;
        selectMain();
      },
      dup: () => {
        questions.splice(sel + 1, 0, cloneQ(questions[sel]));
        sel += 1;
        selectMain();
      },
      up: () => {
        if (sel > 0) {
          [questions[sel - 1], questions[sel]] = [questions[sel], questions[sel - 1]];
          sel -= 1;
          selectMain();
        }
      },
      down: () => {
        if (sel < questions.length - 1) {
          [questions[sel + 1], questions[sel]] = [questions[sel], questions[sel + 1]];
          sel += 1;
          selectMain();
        }
      },
      correct: (el) => {
        questions[sel].correct = Number(el.dataset.opt);
        renderMain();
      },
      'toggle-correct': (el) => {
        const q = questions[sel];
        const oi = Number(el.dataset.opt);
        const pos = q.correctList.indexOf(oi);
        if (pos >= 0) q.correctList.splice(pos, 1);
        else q.correctList.push(oi);
        renderMain();
        updateCount();
      },
      'preset-tf': () => {
        const q = questions[sel];
        q.options = ['Đúng', 'Sai'];
        q.multi = false;
        q.correct = 0;
        q.correctList = [];
        renderMain();
        updateCount();
      },
      'img-remove': () => {
        questions[sel].image = undefined;
        renderMain();
      },
      addopt: () => {
        const q = questions[sel];
        if (q.options.length < MAX_OPTS) {
          q.options.push('');
          renderMain();
        }
      },
      rmopt: (el) => {
        const q = questions[sel];
        const oi = Number(el.dataset.opt);
        q.options.splice(oi, 1);
        if (oi === q.correct) q.correct = 0;
        else if (oi < q.correct) q.correct -= 1;
        q.correctList = q.correctList.filter((i) => i !== oi).map((i) => (i > oi ? i - 1 : i));
        renderMain();
        updateCount();
      },
      'paste-open': () => {
        paste = true;
        renderMain();
      },
      'paste-cancel': () => {
        paste = false;
        renderMain();
      },
      'paste-add': () => {
        const ta = shell.querySelector<HTMLTextAreaElement>('[data-paste]');
        const added = ta ? parseBulk(ta.value) : [];
        if (!added.length) return toast('Chưa nhận diện được câu nào', 'x');
        const wasBlank = questions.length === 1 && !isValid(questions[0]);
        if (wasBlank) questions = added;
        else questions.push(...added);
        sel = questions.length - 1;
        paste = false;
        selectMain();
        toast(`Đã thêm ${added.length} câu`, 'check');
      },
    });

    return () => {
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChange);
      stop();
    };
  },
};
