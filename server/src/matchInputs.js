// Keep extracted sections in the worker only. The CV itself is immutable and
// the owner, selection, consent and archive state are checked on each scan.
import { readOwned } from './resume.js';

const cache = new Map();
const cleanText = (value) =>
  String(value || '')
    .normalize('NFC')
    .replace(/\S+@\S+|(?:https?:\/\/|www\.)\S+|(?:\+?\d[ .()-]*){8,}/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 6500);

export function sectionsFrom(fields) {
  const list = {};
  for (const key of [
    'experience',
    'education',
    'bio',
    'headline',
    'projects',
    'objective',
    'activities',
    'languages',
    'credentials',
    'achievements',
  ]) {
    const entries =
      fields.history
        ?.filter((row) => row.kind === key)
        .map((row) => [row.title, row.description].filter(Boolean).join(' ')) || [];
    const value = cleanText([fields[key], ...entries].filter(Boolean).join(' '));
    if (value) list[key] = value;
  }
  return list;
}
export function cvSections({ fields, text, scanned, truncated }) {
  const sections = sectionsFrom(fields);
  if (fields.skills?.length) sections.cvSkills = cleanText(fields.skills.join(', '));
  if (!Object.keys(sections).length) {
    const body = cleanText(
      text
        .split('\n')
        .filter(
          (line) =>
            line.trim() !== fields.name &&
            !/^(họ (và )?tên|name|address|địa chỉ|date of birth|ngày sinh|liên hệ|contact)\s*:/i.test(
              line.trim(),
            ),
        )
        .join(' '),
    );
    if (body) sections.cvText = body;
  }
  return { sections, scanned, truncated, unreadable: !Object.keys(sections).length };
}
export async function prepareInputs(db, p, dir) {
  const inputs = {};
  p.inputs = inputs;
  p.sections = {};
  if (p.recommendations && p.use_profile_match) {
    if (!p.active_cv_id) p.sections = sectionsFrom(p);
    else if (p.archived !== false) inputs.archived = true;
    else {
      const key = p.user_id + '/' + p.active_cv_id;
      let item = cache.get(key);
      if (!item || item.until < Date.now()) {
        try {
          const result = cvSections(await readOwned(db, dir, { id: p.user_id }, p.active_cv_id));
          item = { ...result, until: Date.now() + 15 * 60000 };
          if (cache.size >= 128) cache.delete(cache.keys().next().value);
          cache.set(key, item);
        } catch (err) {
          if (!['NO_TEXT', 'FILE_UNAVAILABLE', 'NOT_FOUND'].includes(err.code)) throw err;
          item = { sections: {}, unreadable: true };
        }
      }
      p.sections = item.sections;
      inputs.scanned = !!item.scanned;
      inputs.truncated = !!item.truncated;
      inputs.unreadable = !!item.unreadable;
    }
  }
  p.cvOnly = !!(p.active_cv_id && p.recommendations && p.use_profile_match);
  inputs.sources = [
    ...(!p.cvOnly && p.skills.length ? ['skills'] : []),
    ...Object.keys(p.sections),
  ];
  inputs.cvId = p.active_cv_id;
}
