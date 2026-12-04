import { describe, expect, test } from 'vitest';
import { messages, resources } from './i18n.js';
import { readFileSync, readdirSync } from 'node:fs';
import i18next from 'i18next';
describe('Complete Vietnamese and English UI dictionaries', () => {
  test('each user-visible message is nonempty in both languages', () => {
    expect(Object.keys(resources.vi.translation)).toEqual(Object.keys(resources.en.translation));
    for (const [key, pair] of Object.entries(messages)) {
      expect(pair, key).toHaveLength(2);
      expect(pair[0].trim(), key).not.toBe('');
      expect(pair[1].trim(), key).not.toBe('');
    }
  });
  test('translations preserve interpolation without overriding the selected language', async () => {
    const parameters = (text) =>
      [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
    for (const [key, pair] of Object.entries(messages)) {
      expect(parameters(pair[0]), key).toEqual(parameters(pair[1]));
      expect(parameters(pair[0]), `${key}: lng is a reserved i18next option`).not.toContain('lng');
    }
    const instance = i18next.createInstance();
    await instance.init({ resources, lng: 'en', fallbackLng: 'vi' });
    expect(instance.t('groupMarker', { count: 2, latitude: '21', longitude: '105' })).toBe('2 jobs at 21, 105');
    expect(instance.t('searchPointMarker', { latitude: '21', longitude: '105' })).toBe('Search point at 21, 105');
    await instance.changeLanguage('vi');
    expect(instance.t('groupMarker', { count: 2, latitude: '21', longitude: '105' })).toBe('2 công việc tại 21, 105');
    expect(instance.t('searchPointMarker', { latitude: '21', longitude: '105' })).toBe('Điểm tìm kiếm tại 21, 105');
  });
  test('literal translation references and all system status codes exist', () => {
    const files = readdirSync(new URL('.', import.meta.url)).filter((file) =>
      file.endsWith('.jsx'),
    );
    const references = files.flatMap((file) =>
      [
        ...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(/\bt\('([A-Za-z_]+)'/g),
      ].map((match) => match[1]),
    );
    const statuses = [
      'jobMarker',
      'groupMarker',
      'searchPointMarker',
      'zoomIn',
      'zoomOut',
      'resultView',
      'draft',
      'published',
      'closed',
      'submitted',
      'reviewing',
      'interview_invited',
      'accepted',
      'rejected',
      'withdrawn',
      'pending',
      'dismissed',
      'job_hidden',
      'active',
      'blocked',
      'full_time',
      'part_time',
      'internship',
      'onsite',
      'hybrid',
      'remote',
    ];
    for (const key of [...references, ...statuses])
      expect(messages[key], `missing ${key}`).toBeDefined();
  });
});
