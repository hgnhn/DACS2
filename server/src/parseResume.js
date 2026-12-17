import { normalizedPhone } from '../../shared/resume.js';
import { normalizeSkills } from '../../shared/skills.js';
import { sectionLimits } from '../../shared/resume.js';

const headings = {
  name: 'họ(?: và)? tên|(?:full )?name',
  headline: 'vị trí(?: ứng tuyển| mong muốn)?|chức danh|job title|headline',
  location: 'địa chỉ|nơi ở(?: hiện tại)?|location|address',
  portfolio: 'portfolio|website|trang cá nhân|linkedin|github',
  skills: 'kỹ năng(?: chuyên môn| mềm| nghề nghiệp)?|(?:technical |soft |key )?skills?',
  experience:
    'kinh nghiệm(?: làm việc| công tác)?|(?:work |professional )?experience|employment history',
  education: 'học vấn|trình độ học vấn|quá trình học tập|education(?:al background)?',
  bio: 'giới thiệu(?: bản thân)?|(?:professional )?summary|profile|about me',
  objective: 'mục tiêu(?: nghề nghiệp)?|(?:career |professional )?objectives?',
  activities:
    'hoạt động(?: xã hội| tình nguyện| ngoại khóa| và tình nguyện)?|tình nguyện|(?:extracurricular )?activities|volunteer(?:ing| work| experience)?',
  languages: 'ngoại ngữ|ngôn ngữ|languages?',
  projects: 'dự án(?: tiêu biểu| cá nhân| đã thực hiện)?|(?:personal |selected )?projects?',
  credentials: 'chứng chỉ(?: và bằng cấp)?|bằng cấp|certifications?|certificates?',
  achievements: 'thành tích|giải thưởng|achievements?|awards?',
  other:
    'người tham chiếu|người tham khảo|references?|sở thích|interests?|liên hệ|contact(?: information)?|thông tin cá nhân|thông tin liên hệ',
};
const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/giu, 'd');
const patterns = Object.entries(headings).map(([field, pattern]) => [
  field,
  new RegExp('^(?:' + fold(pattern) + ')(?:\\s*[:–-]\\s*|$)', 'iu'),
]);
export const isSectionLabel = (value) =>
  patterns.some(([, regex]) => regex.test(fold(value.trim()))) ||
  /^(?:e-?mail|điện thoại|phone|số điện thoại)$/iu.test(value.trim());
const email = /[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/i;
const phone = /(?:^|[^\p{L}\d])((?:\+84|0)(?:[ .()-]?\d){9,10})\b/u;
const limits = { name: 120, bio: 3000, experience: 6000, education: 6000, ...sectionLimits };
export function parseResume(text) {
  const contacts = { name: new Set(), email: new Set(), phone: new Set() };
  const fields = {},
    overflow = [];
  let key,
    possibleName,
    reference = false;
  for (const raw of text.split(/\n|(?<=\.)\s+(?=Skills:)/i)) {
    let value = raw.trim().replace(/^[•▪●]\s*/, '');
    if (!value) {
      key = null;
      continue;
    }
    const normalized = fold(value);
    // Local parts like "skills-team" are addresses, not section headings.
    const heading =
      value.search(email) === 0 ? null : patterns.find(([, pattern]) => pattern.test(normalized));
    if (heading) {
      key = heading[0];
      reference = key === 'other' && /tham (chiếu|khảo)|references?/iu.test(value);
      value = value.slice(normalized.match(heading[1])[0].length).trim();
      if (!value) continue;
    }
    if (!reference) {
      for (const m of value.matchAll(new RegExp(email, 'ig'))) {
        fields.email ||= m[0];
        contacts.email.add(m[0].toLowerCase());
      }
      for (const m of value
        .replace(new RegExp(email, 'ig'), ' ')
        .matchAll(new RegExp(phone, 'gu'))) {
        fields.phone ||= m[1];
        contacts.phone.add(normalizedPhone(m[1]));
      }
    }
    if (key !== 'portfolio' && (email.test(value) || phone.test(value))) continue;
    if (
      !key &&
      !possibleName &&
      value.length >= 4 &&
      /^[\p{L}.'’-]+(?: [\p{L}.'’-]+){1,5}$/u.test(value) &&
      !/^(?:curriculum vitae|sơ yếu lý lịch|cv |resume |hồ sơ )/iu.test(value)
    )
      possibleName = value;
    if (!key || key === 'other') continue;
    if (key === 'name') contacts.name.add(value.toLowerCase());
    fields[key] = [fields[key], value].filter(Boolean).join('\n');
    if (['name', 'headline', 'location', 'portfolio'].includes(key)) key = null;
  }
  fields.name ||= possibleName;
  if (fields.skills) {
    const all = fields.skills
      .split(/[,;\n•·|]/)
      .map((s) => s.trim().replace(/[.]$/, ''))
      .filter(Boolean);
    const valid = all.filter(
      (s) => s.length <= 40 && !/(@|https?:\/\/|[0-9][ .0-9+-]{7,})/i.test(s),
    );
    if (valid.length !== all.length || valid.length > 10) overflow.push('skills');
    fields.skills = normalizeSkills(valid.slice(0, 10));
  }
  for (const [k, limit] of Object.entries(limits)) {
    if (fields[k]?.length > limit) {
      overflow.push(k);
      fields[k] = fields[k].slice(0, limit);
    }
  }
  return {
    fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => v?.length)),
    overflow,
    ambiguous: Object.keys(contacts).filter((k) => contacts[k].size > 1),
  };
}
