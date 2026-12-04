export const MAX_SKILLS = 10;
export const MAX_SKILL_LENGTH = 40;
export const normalizeSkill = (value) => value.normalize('NFC').trim().replace(/\s+/gu, ' ');
export function normalizeSkills(values) {
  const seen = new Set();
  return values.map(normalizeSkill).filter((value) => {
    const key = value.toLocaleLowerCase('vi');
    if (!value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
