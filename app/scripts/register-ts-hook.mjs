// 注册 TS 扩展名解析钩子。用法：
//   node --experimental-strip-types --import ../../scripts/register-ts-hook.mjs --test tests/
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CANDIDATES = ['.ts', '.tsx', '/index.ts', '/index.tsx'];
const KNOWN_EXT = /\.(ts|tsx|js|mjs|cjs|json)$/;

// 同步 resolve 钩子：补全相对 import 省略的 .ts / .tsx 扩展名。
registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('.') || specifier.startsWith('/')) && context.parentURL?.startsWith('file:')) {
      const base = path.dirname(fileURLToPath(context.parentURL));
      const target = specifier.startsWith('/') ? specifier : path.resolve(base, specifier);
      if (!KNOWN_EXT.test(target)) {
        for (const ext of CANDIDATES) {
          const candidate = pathToFileURL(target + ext).href;
          try {
            return nextResolve(candidate, context);
          } catch { /* try next candidate */ }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
