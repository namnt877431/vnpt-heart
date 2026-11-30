import { CHAPTERS } from '../../../client/src/data/content';
import { badges as mockBadges, monthlyGroups } from '../../../client/src/data/mock';
import { hashPassword } from '../auth/password';
import type { Db } from './client';
import { badges, chapters, groups, levels, quizzes, seasons, users } from './schema';
import type { QuizQuestion } from '../../../shared/quiz';
import { vnDate } from '../services/time';

/** Password of every dev/test account. */
export const DEV_PASSWORD = 'vnpt@123';

/** Test accounts (AUTH_PROVIDER=dev only). */
const DEV_USERS = [
  { username: 'admin', name: 'Quản trị hệ thống', title: 'Quản trị', role: 'admin', groupId: null },
  { username: 'btc', name: 'Ban Tổ Chức', title: 'BTC Văn hóa', role: 'editor', groupId: null },
  { username: 'lan', name: 'Nguyễn Thị Lan', title: 'NV Kinh doanh', role: 'player', groupId: 'g-kd' },
  { username: 'dung', name: 'Lê Văn Dũng', title: 'NV Kỹ thuật', role: 'player', groupId: 'g-kt' },
  { username: 'hoang', name: 'Trần Minh Hoàng', title: 'NV Hạ tầng', role: 'player', groupId: 'g-ht' },
  { username: 'mai', name: 'Phạm Thị Mai', title: 'NV CSKH', role: 'player', groupId: 'g-cskh' },
  { username: 'anh', name: 'Hoàng Đức Anh', title: 'NV Văn phòng', role: 'player', groupId: 'g-vp' },
] as const;

/** Sample live quizzes (Kahoot mode) — BTC edits/adds more in the admin page. */
const SAMPLE_QUIZZES: { id: string; title: string; description: string; perQuestionSec: number; questions: QuizQuestion[] }[] = [
  {
    id: '00000000-0000-4000-8000-0000000000a1',
    title: 'Đố vui Văn hóa VNPT',
    description: 'Bộ câu hỏi mẫu về giá trị cốt lõi và ứng xử.',
    perQuestionSec: 20,
    questions: [
      { text: 'Giá trị cốt lõi "Tận tâm" của VNPT hướng tới điều gì?', options: ['Phục vụ khách hàng hết lòng', 'Tối đa lợi nhuận', 'Làm việc cầm chừng'], correct: 0, explain: 'Tận tâm là phục vụ khách hàng và đồng nghiệp hết lòng.' },
      { text: 'Khi khách hàng phàn nàn, việc nên làm đầu tiên là gì?', options: ['Lắng nghe và xin lỗi', 'Phân trần ngay', 'Chuyển máy cho người khác'], correct: 0, explain: 'Lắng nghe và đồng cảm trước, rồi mới xử lý.' },
      { text: 'Thông tin khách hàng là loại thông tin nào?', options: ['Bảo mật, không chia sẻ tùy tiện', 'Công khai', 'Dùng chung thoải mái'], correct: 0, explain: 'Thông tin khách hàng phải được bảo mật.' },
      { text: 'Trang phục khi tiếp khách tại điểm giao dịch nên thế nào?', options: ['Gọn gàng, đúng đồng phục', 'Tùy thích', 'Chỉ cần sạch'], correct: 0, explain: 'Đồng phục gọn gàng thể hiện hình ảnh chuyên nghiệp.' },
    ],
  },
  {
    id: '00000000-0000-4000-8000-0000000000a2',
    title: 'Đố vui An toàn - 5S',
    description: 'Câu hỏi mẫu về an toàn lao động và 5S.',
    perQuestionSec: 20,
    questions: [
      { text: '5S gồm những chữ S nào?', options: ['Sàng lọc, Sắp xếp, Sạch sẽ, Săn sóc, Sẵn sàng', 'Sạch, Sáng, Sang, Sẵn, Sâu', 'Sắp, Sửa, Sạch, Sẵn, Siêng'], correct: 0, explain: 'Đó là 5 bước của 5S.' },
      { text: 'Khi phát hiện dây điện hở, bạn nên làm gì?', options: ['Báo ngay và cô lập khu vực', 'Tự sửa bằng tay', 'Bỏ qua'], correct: 0, explain: 'Báo người có chuyên môn và cảnh báo khu vực nguy hiểm.' },
      { text: '"Sàng lọc" trong 5S nghĩa là gì?', options: ['Loại bỏ thứ không cần thiết', 'Lau dọn hằng ngày', 'Sắp theo màu'], correct: 0, explain: 'Sàng lọc = bỏ đi những thứ không cần dùng.' },
    ],
  },
];

/**
 * Initial data, safe to run again (existing rows are kept, never overwritten):
 * the 6 sample chapters from client/src/data/content (published), groups,
 * badges, a current season, sample live quizzes, and optionally the dev accounts.
 */
export const seed = async (db: Db, opts: { devUsers: boolean }) => {
  await db.insert(groups).values(monthlyGroups.map((g) => ({ id: g.groupId, name: g.name }))).onConflictDoNothing();

  await db
    .insert(badges)
    .values(mockBadges.map((b, i) => ({ id: b.id, name: b.name, description: b.description, icon: b.icon, order: i + 1 })))
    .onConflictDoNothing();

  for (const c of CHAPTERS) {
    await db
      .insert(chapters)
      .values({ id: c.id, order: c.order, title: c.title, subtitle: c.subtitle, building: c.building, intro: c.intro })
      .onConflictDoNothing();
    await db
      .insert(levels)
      .values(
        c.levels.map((l, i) => ({
          id: l.id,
          chapterId: c.id,
          position: i + 1,
          kind: l.kind,
          spec: l.spec ?? null,
          status: 'published' as const,
          locked: true,
        })),
      )
      .onConflictDoNothing();
  }

  await db
    .insert(quizzes)
    .values(SAMPLE_QUIZZES.map((q) => ({ id: q.id, title: q.title, description: q.description, perQuestionSec: q.perQuestionSec, questions: q.questions })))
    .onConflictDoNothing();

  const existingSeasons = await db.select().from(seasons).limit(1);
  if (!existingSeasons.length) {
    const start = new Date();
    const end = new Date(start.getTime() + 90 * 86_400_000);
    await db.insert(seasons).values({ name: 'Mùa 1', startsAt: vnDate(start), endsAt: vnDate(end) });
  }

  if (opts.devUsers) {
    const passwordHash = await hashPassword(DEV_PASSWORD);
    await db
      .insert(users)
      .values(DEV_USERS.map((u) => ({ ...u, passwordHash, unit: 'VNPT Đắk Lắk' })))
      .onConflictDoNothing();
  }
};
