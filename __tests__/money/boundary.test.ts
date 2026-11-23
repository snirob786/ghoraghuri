import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

// The web version imports src/money and src/summary as they are, so they must stay plain TypeScript:
// no React or React Native, and nothing from the rest of the app except type-only imports (erased at build).
const SHARED = ['src/money', 'src/summary'];
const root = join(__dirname, '../..');

const files = SHARED.flatMap((dir) =>
  readdirSync(join(root, dir)).filter((f) => f.endsWith('.ts')).map((f) => `${dir}/${f}`));

it.each(files)('%s imports only shared code or types', (file) => {
  const src = readFileSync(join(root, file), 'utf8');
  const runtimeImports = [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  const outside = runtimeImports.filter((p) => !/^(\.\/|\.\.\/(money|summary)\/)[\w.]+$/.test(p));
  expect(outside).toEqual([]);
});
