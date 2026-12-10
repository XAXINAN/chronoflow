/**
 * 零依赖的静态检查 —— 替代 ESLint 的"关键规则门禁"。
 *
 * 两个前端此前没有任何 lint，下面这些规则恰恰是本次评审中最严重缺陷的成因：
 *  - 原生阻塞式对话框（window.confirm/prompt/alert）
 *  - `any` / `@ts-ignore` 逃逸
 *  - 客户端携带服务端密钥（EXPO_PUBLIC_*SECRET/JSCODE）
 *  - 直接 import 已废弃的 `green` token（语义是近黑色）
 *
 * 运行：node scripts/check-rules.mjs <目录...>
 * 退出码非 0 表示存在违规，CI 会失败。
 */
import fs from 'node:fs';
import path from 'node:path';

const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'android', 'ios', '.expo', 'tests', 'scripts']);

const RULES = [
  {
    id: 'no-native-dialog',
    description: '禁止 window.confirm / window.prompt / window.alert，请使用确认弹窗原语',
    test: /\bwindow\.(confirm|prompt|alert)\s*\(/,
    // 允许在注释中提及
    allowIfLineMatches: /^\s*(\/\/|\*|\/\*)/,
  },
  {
    id: 'no-any',
    description: '禁止显式 any',
    test: /(?::\s*any\b|\bas\s+any\b|<any>)/,
    allowIfLineMatches: /^\s*(\/\/|\*)/,
  },
  {
    id: 'no-ts-ignore',
    description: '禁止 @ts-ignore / @ts-nocheck',
    test: /@ts-(ignore|nocheck)/,
  },
  {
    id: 'no-client-secret',
    description: '禁止把服务端密钥放进 EXPO_PUBLIC_* / VITE_* 变量（会被内联进前端 bundle）',
    test: /(EXPO_PUBLIC|VITE)_[A-Z0-9_]*(SECRET|JSCODE|SECURITY_CODE|PRIVATE_KEY)/,
    allowIfLineMatches: /^\s*(\/\/|\*)/,
  },
  {
    id: 'no-green-token',
    description: '`green` token 的值是近黑色，请使用 accent / success',
    test: /\bimport\s*\{[^}]*\bgreen\b[^}]*\}\s*from\s*['"][^'"]*theme['"]/,
  },
];

function* walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

const roots = process.argv.slice(2);
if (roots.length === 0) {
  console.error('usage: node scripts/check-rules.mjs <dir...>');
  process.exit(2);
}

const violations = [];
let scanned = 0;

for (const root of roots) {
  for (const file of walk(root)) {
    scanned += 1;
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    for (const rule of RULES) {
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (!rule.test.test(line)) continue;
        if (rule.allowIfLineMatches?.test(line)) continue;
        violations.push({ rule: rule.id, file, line: i + 1, text: line.trim().slice(0, 120) });
      }
    }
  }
}

if (scanned === 0) {
  console.error('✗ 未找到可扫描的源文件');
  process.exit(2);
}

if (violations.length === 0) {
  console.log(`✓ 规则检查通过（扫描 ${scanned} 个文件）`);
  process.exit(0);
}

console.error(`✗ 发现 ${violations.length} 处违规：\n`);
const byRule = new Map();
for (const v of violations) {
  if (!byRule.has(v.rule)) byRule.set(v.rule, []);
  byRule.get(v.rule).push(v);
}
for (const [ruleId, items] of byRule) {
  const rule = RULES.find(r => r.id === ruleId);
  console.error(`[${ruleId}] ${rule.description}`);
  for (const v of items.slice(0, 20)) {
    console.error(`  ${v.file}:${v.line}  ${v.text}`);
  }
  if (items.length > 20) console.error(`  … 另有 ${items.length - 20} 处`);
  console.error('');
}
process.exit(1);
