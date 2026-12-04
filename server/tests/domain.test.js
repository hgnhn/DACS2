import { describe, it, expect } from 'vitest';
import {
  checkTransition,
  validateJob,
  applicationObject,
  parse,
  jobSchema,
  schemas,
} from '../src/domain.js';
import { searchInput, buildSearch, escapeLike } from '../src/search.js';
describe('business invariants', () => {
  it('normalizes ordered skills without losing punctuation, diacritics or existing PATCH semantics', () => {
    expect(
      parse(schemas.profile, {
        skills: ['  React  ', 'react', 'Giao\u0020  tiếp', 'Giao tiếp', 'C++', 'C#', '.NET'],
      }).skills,
    ).toEqual(['React', 'Giao tiếp', 'C++', 'C#', '.NET']);
    expect(parse(schemas.profile, { skills: [] }).skills).toEqual([]);
    expect(parse(schemas.profile, { bio: 'Update only' })).not.toHaveProperty('skills');
    for (const skills of [
      [' '],
      ['a'.repeat(41)],
      Array.from({ length: 11 }, (_, i) => `Skill ${i}`),
      [null],
      'SQL',
    ])
      expect(() => parse(schemas.profile, { skills })).toThrow();
  });
  it('rejects stale statuses before evaluating the next transition', () => {
    expect(() => checkTransition('accepted', 'withdrawn', 'submitted')).toThrow(/reload/);
    expect(() => checkTransition('accepted', 'reviewing', 'accepted')).toThrow(/not allowed/);
    expect(() => checkTransition('reviewing', 'interview_invited', 'reviewing')).not.toThrow();
  });
  it('redacts every personal field and snapshot in withdrawn employer views', () => {
    const row = {
      id: 'a',
      job_id: 'j',
      status: 'withdrawn',
      candidate_id: 'person',
      cv_id: 'cv',
      cover_letter: 'PII',
      candidate_snapshot: { email: 'private' },
      job_snapshot: { description: 'snapshot' },
      events: [{ note: 'PII' }],
    };
    const result = applicationObject(row, true);
    expect(Object.keys(result).sort()).toEqual([
      'companyName',
      'createdAt',
      'id',
      'jobId',
      'jobTitle',
      'status',
      'updatedAt',
    ]);
    expect(JSON.stringify(result)).not.toMatch(/private|PII|person|snapshot/);
    expect(applicationObject(row, false).candidateSnapshot.email).toBe('private');
  });
  it('allows incomplete drafts but rejects publication and broken paired data', () => {
    const draft = { status: 'draft', salary_min: null, salary_max: null, lat: null, lng: null };
    expect(() => validateJob(draft)).not.toThrow();
    expect(() => validateJob({ ...draft, status: 'published' })).toThrow(/incomplete/);
    expect(() => validateJob({ ...draft, salary_min: 5, salary_max: null })).toThrow();
    expect(() => validateJob({ ...draft, lat: 0, lng: null })).toThrow();
  });
  it('forbids public admin signup and mass assignment', () => {
    expect(() =>
      parse(schemas.register, {
        name: 'Admin',
        email: 'a@example.com',
        password: 'Password12345!',
        role: 'admin',
      }),
    ).toThrow();
    expect(() => parse(jobSchema, { ownerId: 'invented', title: 'x' })).toThrow();
  });
});
describe('shared search contract', () => {
  it('requires complete geographic search and rejects inconsistent wage ranges', () => {
    expect(() => searchInput({ lat: '0', lng: '0' })).toThrow();
    expect(() => searchInput({ sort: 'distance_asc' })).toThrow();
    expect(() => searchInput({ lat: '0', lng: '0', radiusKm: '4' })).toThrow();
    expect(() => searchInput({ salaryMin: '20', salaryMax: '10' })).toThrow();
    expect(searchInput({ lat: '0', lng: '0', radiusKm: '3' }).lat).toBe(0);
  });
  it('escapes SQL LIKE metacharacters and parameterizes all filter values', () => {
    expect(escapeLike('50%_\\')).toBe('50\\%\\_\\\\');
    const result = buildSearch(
      searchInput({ q: "x%' OR true --", salaryMin: '10', salaryMax: '20', workMode: 'remote' }),
    );
    expect(result.where).not.toContain('OR true');
    expect(result.values).toContain("%x\\%' OR true --%");
    expect(result.where).toContain('j.salary_max>=');
    expect(result.where).toContain('j.salary_min<=');
    expect(result.where).toContain('j.salary_min IS NOT NULL');
  });
  it('clamps Haversine floating point error and has a stable tie breaker', () => {
    const r = buildSearch(searchInput({ lat: '0', lng: '0', radiusKm: '3', sort: 'distance_asc' }));
    expect(r.distance).toMatch(/LEAST\(1\.0,GREATEST\(0\.0/);
    expect(r.order).toBe('distance_km ASC NULLS LAST,published_at DESC NULLS LAST,id ASC');
  });
});
