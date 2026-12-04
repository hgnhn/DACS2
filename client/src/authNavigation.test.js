import { describe, expect, test } from 'vitest';
import { authSuccessPath, authSwitchPath, isJobNext, safeAuthNext } from './authNavigation.js';

describe('Authentication continuation routes', () => {
  test.each([
    '/jobs/123',
    '/jobs/123?source=map&city=ho-chi-minh#apply',
    '/candidate/applications/123',
    '/employer/jobs/new',
    '/admin/reports',
    '/jobs?keyword=k%E1%BA%BF%20to%C3%A1n',
    '/jobs?keyword=100%25',
  ])('preserves an internal route including query/hash: %s', (next) => {
    expect(safeAuthNext(next)).toBe(next);
    const registration = authSwitchPath(false, next);
    expect(registration.split('?')[0]).toBe('/register');
    const preserved = new URLSearchParams(registration.split('?')[1]).get('next');
    expect(preserved).toBe(next);
    expect(new URLSearchParams(authSwitchPath(true, preserved).split('?')[1]).get('next')).toBe(
      next,
    );
    expect(authSuccessPath({ role: 'candidate' }, preserved)).toBe(next);
  });

  test.each([
    null,
    '',
    'https://external.invalid/jobs',
    '//external.invalid/jobs',
    '/\\external.invalid/jobs',
    '\\external.invalid/jobs',
    ' /jobs/123',
    '/jobs/123\n',
    '/\texternal.invalid',
    '/%5cexternal.invalid',
    '/%255cexternal.invalid',
    '/%2fexternal.invalid',
    '/%252fexternal.invalid',
    '/%00/jobs/123',
    '/jobs/%250d%250a123',
    '/jobs/../../external.invalid',
    '/jobs/%252e%252e//external.invalid',
    '/jobs/%ff',
    '/%2525252525252525255cexternal.invalid',
  ])('drops unsafe or malformed continuation: %s', (next) => {
    expect(safeAuthNext(next)).toBeNull();
    expect(authSwitchPath(false, next)).toBe('/register');
    expect(authSwitchPath(true, next)).toBe('/login');
    expect(authSuccessPath({ role: 'candidate' }, next)).toBe('/jobs');
    expect(isJobNext(next)).toBe(false);
  });

  test('keeps existing role homes without a continuation', () => {
    expect(authSuccessPath({ role: 'employer' }, null)).toBe('/employer/jobs');
    expect(authSuccessPath({ role: 'admin' }, null)).toBe('/admin');
    expect(authSuccessPath(undefined, null)).toBe('/jobs');
  });

  test('application context is shown only for a job detail continuation', () => {
    expect(isJobNext('/jobs/123?source=list#apply')).toBe(true);
    expect(isJobNext('/jobs/123/')).toBe(true);
    expect(isJobNext('/jobs?keyword=123')).toBe(false);
    expect(isJobNext('/candidate/profile')).toBe(false);
  });
});
