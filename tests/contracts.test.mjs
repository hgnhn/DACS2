import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import YAML from 'yaml';
const api = YAML.parse(readFileSync(new URL('../docs/openapi.yaml', import.meta.url), 'utf8'));
const source = [
  'app',
  'adminAuth',
  'shifts',
  'recovery',
  'identity',
  'phone',
  'documents',
  'talent',
  'governance',
  'billing',
]
  .map((f) => readFileSync(new URL('../server/src/' + f + '.js', import.meta.url), 'utf8'))
  .join('\n');
test('OpenAPI bao phủ đúng mọi route API đã triển khai', () => {
  const actual = [...source.matchAll(/api\.(get|post|patch|put|delete)\(\s*'([^']+)'/g)]
    .map(([, method, path]) => `${method.toUpperCase()} ${path.replace(/:([A-Za-z]+)/g, '{$1}')}`)
    .sort();
  const documented = Object.entries(api.paths)
    .flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
    )
    .sort();
  assert.deepEqual(documented, actual);
});
test('OpenAPI references and path parameters resolve', () => {
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.$ref) {
      assert.ok(node.$ref.startsWith('#/'));
      let target = api;
      for (const part of node.$ref.slice(2).split('/')) target = target?.[part];
      assert.ok(target, `Unresolved ${node.$ref}`);
    }
    for (const value of Object.values(node)) visit(value);
  };
  visit(api);
  for (const [path, methods] of Object.entries(api.paths))
    for (const operation of Object.values(methods)) {
      for (const [, name] of path.matchAll(/\{([^}]+)\}/g))
        assert.ok(
          operation.parameters.some((p) => p.in === 'path' && p.name === name && p.required),
        );
    }
});
test('OpenAPI documents withdrawal privacy, CSRF and role boundaries', () => {
  const fields = Object.keys(api.components.schemas.WithdrawnApplication.properties);
  for (const forbidden of [
    'cv',
    'cvId',
    'candidateId',
    'candidateSnapshot',
    'jobSnapshot',
    'coverLetter',
    'events',
  ])
    assert.ok(!fields.includes(forbidden));
  for (const [path, methods] of Object.entries(api.paths))
    for (const [method, operation] of Object.entries(methods)) {
      if (method !== 'get')
        assert.ok(
          operation.parameters.some((p) => p.name === 'X-CSRF-Token' && p.required),
          `${method} ${path} missing CSRF`,
        );
      if (path.startsWith('/admin') || path.startsWith('/employer') || path.startsWith('/me'))
        assert.deepEqual(operation.security, [{ sessionCookie: [] }]);
      assert.ok(
        !path.startsWith('/admin') || !path.includes('/cv'),
        'Admin CV endpoint is outside scope',
      );
    }
  assert.deepEqual(api.components.schemas.ApplicationStatus.required, ['status', 'expectedStatus']);
  assert.deepEqual(api.components.schemas.Withdraw.required, ['expectedStatus']);
});
