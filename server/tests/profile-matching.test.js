import { expect, it } from 'vitest';
import { parseResume } from '../src/parseResume.js';
import { rank } from '../src/matching.js';
import { cvSections } from '../src/matchInputs.js';

it.each([
  ['bio', 'Có kinh nghiệm giảng dạy tiếng Anh', 'English teacher'],
  ['experience', 'Đã làm kế toán và hạch toán', 'Accountant'],
  ['education', 'Chuyên ngành điều dưỡng', 'Nursing'],
  ['experience', 'Đã quản lý kho cho siêu thị', 'Thủ kho'],
  ['education', 'Ngành thiết kế đồ họa', 'Graphic designer'],
  ['experience', 'Bảo trì điện tại nhà máy', 'Điện công nghiệp'],
  ['bio', 'Tôi có kinh nghiệm lồng tiếng phim', 'Nhân viên lồng tiếng phim'],
])('matches %s to %s without skills or E5', (key, text, title) => {
  const result = rank({ [key]: text, skills: [] }, { title });
  expect(result?.sources).toContain(key);
  expect(result?.score).toBeGreaterThanOrEqual(70);
  expect(rank({ [key]: text, skills: [] }, { title: 'Nhân viên thu ngân' })).toBeNull();
});
it('keeps a career goal separate from experience when reading volunteer work', () => {
  const text = 'Summary\nGiao tiếp tốt\nCareer objective\nKế toán\nVolunteer experience\nDạy tiếng Anh';
  const { fields } = parseResume(text);
  expect(fields).toMatchObject({
    bio: 'Giao tiếp tốt',
    objective: 'Kế toán',
    activities: 'Dạy tiếng Anh',
  });
  const { sections } = cvSections({ fields, text });
  expect(rank({ sections }, { title: 'English teacher' }).sources).toContain('activities');
  const job = { title: 'Accountant' };
  const goal = rank({ sections }, job);
  expect(goal.sources).toContain('objective');
  expect(goal.score).toBeLessThan(rank({ experience: 'Kế toán' }, job).score);
});

it('scores structured history without publishing it or inferring verified qualifications', () => {
  const p = {
    history: [
      { kind: 'education', title: 'Kế toán', description: 'Công ty riêng', organization: 'secret' },
    ],
  };
  const r = rank(p, { title: 'Accountant', required_certificate: 'CPA' });
  expect(r.sources).toContain('education');
  expect(r.score).toBeLessThan(70);
  expect(r.missing).toContain('CPA');
  expect(JSON.stringify(r)).not.toContain('riêng');
});
it('handles unlabelled CV text and strips obvious contact details', () => {
  const { sections } = cvSections({
    fields: { name: 'An' },
    text: 'An\ncontact@example.com\n0901234567\nLàm vườn',
  });
  expect(sections.cvText).toBe('Làm vườn');
  expect(rank({ sections }, { title: 'Tưới nước cho cây' }).sources).toContain('cvText');
});
