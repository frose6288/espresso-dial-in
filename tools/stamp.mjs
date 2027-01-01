// Writes a fingerprint of the app's files into sw.js, so phones notice a new version.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root));

export function fingerprint() {
  const sw = read('sw.js').toString();
  const files = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  const hash = createHash('sha256').update(sw.replace(/VERSION = '[^']*'/, ''));
  for (const f of files) hash.update(f).update(read(f));
  return hash.digest('hex').slice(0, 10);
}
export const current = () => read('sw.js').toString().match(/VERSION = '([^']*)'/)[1];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = fingerprint();
  writeFileSync(new URL('sw.js', root), read('sw.js').toString().replace(/VERSION = '[^']*'/, `VERSION = '${version}'`));
  console.log(`sw.js stamped ${version}`);
}
