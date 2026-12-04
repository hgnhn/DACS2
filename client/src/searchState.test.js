import { describe, expect, test } from 'vitest';
import {
  appliedSearchCriteria,
  hasUnappliedSearchChanges,
  readSearch,
  readSearchPoint,
  removeSearchCriterion,
  searchFilterKey,
} from './searchState.js';

describe('applied search criteria and independent draft state', () => {
  test('page, sort and query ordering do not change the filter identity', () => {
    const first = new URLSearchParams('q=designer&cityId=1&sort=newest&page=1');
    const reordered = new URLSearchParams('page=4&sort=salary_desc&cityId=1&q=designer');
    expect(searchFilterKey(first)).toBe(searchFilterKey(reordered));
    reordered.set('cityId', '2');
    expect(searchFilterKey(first)).not.toBe(searchFilterKey(reordered));
  });

  test('only meaningful applied criteria count; salary and a radius center each form one criterion', () => {
    const params = new URLSearchParams(
      'q=designer&cityId=1&categoryId=2&employmentType=full_time&workMode=remote&maxRequiredExperience=0&salaryMin=0&salaryMax=20000000&radiusKm=5&lat=10&lng=106&sort=distance_asc&page=3',
    );
    expect(appliedSearchCriteria(params, null).map(({ key }) => key)).toEqual([
      'q',
      'cityId',
      'categoryId',
      'employmentType',
      'workMode',
      'maxRequiredExperience',
      'salary',
      'radius',
    ]);
    expect(
      appliedSearchCriteria(new URLSearchParams('q=+&radiusKm=5&page=2&sort=newest'), null),
    ).toEqual([]);
  });

  test('unapplied radius and center edits never change the applied summary', () => {
    const params = new URLSearchParams('radiusKm=5&lat=10&lng=106');
    const draft = { ...readSearch(params), radiusKm: '50' };
    const point = { lat: 11, lng: 107, source: 'manual' };
    expect(hasUnappliedSearchChanges(draft, point, params, null)).toBe(true);
    expect(appliedSearchCriteria(params, null)[0]).toMatchObject({
      key: 'radius',
      radius: '5',
      point: { lat: 10, lng: 106 },
    });
    expect(
      hasUnappliedSearchChanges(readSearch(params), readSearchPoint(params), params, null),
    ).toBe(false);
  });

  test('salary removal preserves other applied criteria and resets pagination', () => {
    const params = new URLSearchParams(
      'q=design&cityId=1&salaryMin=0&salaryMax=20000000&page=4&sort=salary_desc',
    );
    const next = removeSearchCriterion(params, 'salary');
    expect(next.get('q')).toBe('design');
    expect(next.get('cityId')).toBe('1');
    expect(next.get('sort')).toBe('salary_desc');
    expect(next.get('page')).toBe('1');
    expect(next.has('salaryMin') || next.has('salaryMax')).toBe(false);
    expect(params.get('page')).toBe('4');
  });

  test('removing radius also removes manual coordinates and dependent distance ordering', () => {
    const params = new URLSearchParams(
      'q=design&radiusKm=5&lat=10&lng=106&sort=distance_asc&page=4',
    );
    const next = removeSearchCriterion(params, 'radius');
    expect([...next.keys()].sort()).toEqual(['page', 'q']);
    expect(next.get('q')).toBe('design');
    expect(next.get('page')).toBe('1');
  });

  test('GPS summary uses only the ephemeral point and manual URL center takes precedence', () => {
    const gps = { lat: 10.5, lng: 106.5, source: 'gps' };
    const params = new URLSearchParams('radiusKm=3');
    expect(appliedSearchCriteria(params, gps)[0]).toMatchObject({ point: gps, radius: '3' });
    expect(params.has('lat') || params.has('lng')).toBe(false);
    expect(appliedSearchCriteria(new URLSearchParams('lat=11&lng=107'), gps)[0].point.source).toBe(
      'manual',
    );
    const draft = readSearch(params);
    expect(hasUnappliedSearchChanges(draft, gps, params, gps)).toBe(false);
    expect(hasUnappliedSearchChanges(draft, null, params, gps)).toBe(true);
  });

  test('invalid manual points do not create a radius criterion', () => {
    for (const query of [
      'lat=&lng=106',
      'lat=91&lng=106',
      'lat=10&lng=181',
      'lat=ten&lng=106',
      'lat=10',
    ]) {
      expect(readSearchPoint(new URLSearchParams(query))).toBe(null);
      expect(appliedSearchCriteria(new URLSearchParams(query), null)).toEqual([]);
    }
  });
});
