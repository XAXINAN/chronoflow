// 架构边界测试：shared 不依赖 features/app；features 不依赖 app；
// 直接 fetch 与共享 api 服务只能出现在 shared/services/api.ts 和各 feature 的 api.ts 控制器里。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const API_SERVICE = 'shared/services/api.ts';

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
  const isFeatureApi = /^features\/[^/]+\/api\.ts$/.test(rel);

  if (isShared && /from ['"](?:\.\.\/)+(?:features|app)\//.test(source)) {
    violations.push(`${rel}: shared imports features/app`);
  }
  if (isFeature && /from ['"](?:\.\.\/)+app\//.test(source)) {
    violations.push(`${rel}: features imports app`);
  }
  if (rel !== API_SERVICE && /\bfetch\s*\(/.test(source)) {
    violations.push(`${rel}: calls fetch directly (use shared/services/api.ts)`);
  }
  if (rel !== API_SERVICE && !isFeatureApi && /\bapi\.(?:get|post|postFile|put|patch|del)\b/.test(source)) {
    violations.push(`${rel}: calls shared api service outside a feature controller`);
  }
}
assert.deepEqual(violations, [], `architecture boundary violations:\n${violations.join('\n')}`);
console.log('architecture boundary tests passed');
