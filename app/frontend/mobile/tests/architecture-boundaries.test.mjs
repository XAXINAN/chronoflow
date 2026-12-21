import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(ts|tsx)$/.test(name)) yield full;
  }
}

const violations = [];
for (const file of files(root)) {
  const rel = path.relative(root, file).replaceAll('\\', '/');
  const source = readFileSync(file, 'utf8');
  const isShared = rel.startsWith('shared/');
  const isFeature = rel.startsWith('features/');
  if (isShared && /from ['"](?:\.\.\/)+(?:features|app)\//.test(source)) {
    violations.push(`${rel}: shared imports features/app`);
  }
  if (isFeature && /from ['"](?:\.\.\/)+app\//.test(source)) {
    violations.push(`${rel}: features imports app`);
  }
  if (!rel.startsWith('shared/native/') && /\bNativeModules\b|\bDeviceEventEmitter\b/.test(source)) {
    violations.push(`${rel}: native bridge accessed outside shared/native`);
  }
  if ((isFeature || rel.startsWith('shared/components/')) && rel.endsWith('.tsx')) {
    if (/\bapi(?:<[^>]*>)?\(\s*['"]/.test(source) || source.includes('api(`')) {
      violations.push(`${rel}: component calls api directly`);
    }
    if (/\bfetch\s*\(/.test(source)) {
      violations.push(`${rel}: component calls fetch directly`);
    }
  }
}
assert.deepEqual(violations, [], `architecture boundary violations:\n${violations.join('\n')}`);
console.log('architecture boundary tests passed');
