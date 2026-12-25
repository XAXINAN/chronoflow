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

/** 解析 import { a, b as c } from '...'，返回本地名 -> { imported, from } 列表。 */
function namedImports(source) {
  const result = [];
  const re = /import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(re)) {
    const from = m[2];
    for (const part of m[1].split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const [imported, alias] = trimmed.split(/\s+as\s+/);
      result.push({ local: (alias || imported).trim(), imported: imported.trim(), from });
    }
  }
  return result;
}

/** 解析 import * as ns from '...'。 */
function namespaceImports(source) {
  const result = [];
  const re = /import\s*\*\s*as\s+(\w+)\s+from\s*['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(re)) {
    result.push({ local: m[1], from: m[2] });
  }
  return result;
}

/** 收集指向 shared/services/api 的 api 绑定（含别名与命名空间），供调用点检测。 */
function apiAliases(source) {
  const aliases = new Set();
  for (const { local, imported, from } of namedImports(source)) {
    if (imported === 'api' && (from.includes('services/api') || from.endsWith('/api'))) aliases.add(local);
  }
  for (const { local, from } of namespaceImports(source)) {
    if (from.includes('services/api')) aliases.add(`${local}.api`);
  }
  return aliases;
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

  // 组件（features 与 shared/components 的 .tsx）不得直接调用 api/fetch。
  // 不再只看字面量 api( / fetch(：也识别 `import { api as x }` 后的别名调用。
  const isComponent = (isFeature || rel.startsWith('shared/components/')) && rel.endsWith('.tsx');
  if (isComponent) {
    if (/\bapi\s*(?:<[^()]*>)?\s*\(/.test(source) || source.includes('api(`')) {
      violations.push(`${rel}: component calls api directly`);
    }
    const aliases = apiAliases(source);
    if (aliases.size) {
      const aliasNames = [...aliases].map(a => a.replace('.', '\\.'));
      const aliasCall = new RegExp(`\\b(?:${aliasNames.join('|')})\\s*(?:<[^()]*>)?\\s*\\(`);
      if (aliasCall.test(source)) violations.push(`${rel}: component calls api via alias`);
    }
    if (/\bfetch\s*\(/.test(source)) {
      violations.push(`${rel}: component calls fetch directly`);
    }
  }

  // 网络出口只允许在 shared/services：任何位置的裸 HTTP fetch（字符串 URL）都要拦，
  // 覆盖 .ts controller 绕过 shared/services 直接请求的情况（本地 file:// 读取不在其列）。
  if (!rel.startsWith('shared/services/') && /\bfetch\s*\(\s*['"]https?:\/\//.test(source)) {
    violations.push(`${rel}: direct HTTP fetch outside shared/services`);
  }
}
assert.deepEqual(violations, [], `architecture boundary violations:\n${violations.join('\n')}`);
console.log('architecture boundary tests passed');
