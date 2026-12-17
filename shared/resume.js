// One allowlist for builder, import, snapshot and revision checks.
export const sectionLimits = {
  headline: 160,
  location: 160,
  portfolio: 500,
  objective: 1000,
  activities: 2000,
  projects: 3000,
  languages: 500,
  credentials: 1500,
  achievements: 1500,
};
export const extraSections = Object.keys(sectionLimits);
export const extraValues = (source) =>
  Object.fromEntries(extraSections.map((key) => [key, source[key] || '']));

export function normalizedPhone(value) {
  return (value || '').replace(/[\s.()-]/g, '').replace(/^\+84/, '0');
}
export function validMobile(value) {
  return /^0[35789]\d{8}$/.test(normalizedPhone(value));
}
export function validPhone(value) {
  return !value?.trim() || /^\+?\d{8,15}$/.test(normalizedPhone(value));
}
// Email is mandatory and is verified by the server. Permit an unaccented
// transcription, but do not merge two distinct accented spellings.
function sameName(a, b) {
  const clean = (s) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  const x = clean(a),
    y = clean(b);
  return x === y || ((x === fold(x) || y === fold(y)) && fold(x) === fold(y));
}
export function cvIssues({ fields, ambiguous = [] }, account, phone) {
  const different = contactDifferences(fields, account, phone);
  const missing = ['name', 'email'].filter((k) => !fields[k]?.trim());
  return {
    different,
    missing,
    ambiguous,
    blocked: !!(different.length || ambiguous.length || missing.length),
  };
}
export function contactDifferences(fields, account, phone) {
  return ['name', 'email', 'phone'].filter((key) => {
    const value = key === 'phone' ? phone : account[key];
    if (!fields[key] || !value) return false;
    return key === 'phone'
      ? normalizedPhone(fields[key]) !== normalizedPhone(value)
      : key === 'email'
        ? fields.email.toLowerCase() !== value.trim().toLowerCase()
        : !sameName(fields.name, value);
  });
}
