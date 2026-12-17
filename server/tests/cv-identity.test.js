import { it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { extract } from '../src/resume.js';
import { parseResume } from '../src/parseResume.js';
import { cvIssues } from '../../shared/resume.js';

const user = { name: 'Trần Hoài Linh', email: 'candidate2@demo.local' };
const check = (result) => cvIssues(result, user, '0900000000');
it.each([
  ['01-hai-cot', false],
  ['02-khac-chu', true],
  ['03-ban-scan', false],
  ['04-bang-song-ngu', false],
  ['05-thieu-email', true],
])(
  'checks contact identity and section isolation in %s',
  async (file, blocked) => {
    const data = await extract(
      await readFile(new URL('../../docs/cv-audit/' + file + '.pdf', import.meta.url)),
    );
    expect(data.scanned).toBe(file.startsWith('03'));
    expect(data.truncated).toBe(false);
    expect(check(data).blocked).toBe(blocked);
    if (file.startsWith('02')) expect(check(data).different).toEqual(['name', 'email', 'phone']);
    if (file.startsWith('05')) return expect(check(data).missing).toEqual(['email']);
    expect(data.fields.skills).toEqual(
      file.startsWith('04') ? ['SQL', 'Power BI', 'Excel'] : ['SQL', 'Power BI', 'Python', 'Excel'],
    );
    expect(data.fields.experience).toContain('Hạ Lam');
    expect(data.fields.experience).not.toContain('Power BI');
    expect(data.fields.education).toContain('Hòa Sơn');
    expect(data.fields.projects).toContain('tồn kho');
    expect(data.fields.credentials).toContain('PL-300');
    expect(data.fields.languages).toContain('B2');
  },
  60000,
);
it('rejects unidentifiable and conflicting identities even with a matching contact elsewhere', () => {
  const ok = 'Name: Trần Hoài Linh\nCANDIDATE2@demo.local\n+84 900 000 000';
  expect(check(parseResume(ok)).blocked).toBe(false);
  const address = 'skills-0900000000@demo.local';
  expect(parseResume(address).fields).toEqual({ email: address });
  for (const wrong of ['name: Someone Else', 'wrong@example.org', '0900000001']) {
    expect(check(parseResume(ok + '\n' + wrong)).blocked).toBe(true);
  }
  expect(check(parseResume('Skills: Excel\ncandidate2@demo.local')).missing).toContain('name');
  expect(check(parseResume(ok + '\nReferences\nreference@example.org\n0900000001')).blocked).toBe(
    false,
  );
});
