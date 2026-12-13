import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../reader/dist/', import.meta.url));
const files = ['index.html', 'icon.svg', 'app.webmanifest', 'dictionary-notice.md'];
for (const dir of ['assets', 'content']) {
  for (const file of await readdir(path.join(dist, dir), { recursive: true, withFileTypes: true })) {
    if (file.isFile()) files.push(path.relative(dist, path.join(file.parentPath, file.name)).split(path.sep).join('/'));
  }
}
// The dictionary manages its own verified, resumable installation in IndexedDB.
const worker = await readFile(new URL('./offline-worker.js', import.meta.url), 'utf8');
const hash = createHash('sha256').update(worker);
for (const name of files.sort()) hash.update(name).update(await readFile(path.join(dist, name)));
const header = 'const revision = "' + hash.digest('hex').slice(0, 20) + '";\nconst files = ' + JSON.stringify(files) + ';\n';
await writeFile(path.join(dist, 'sw.js'), header + worker);
console.log('Offline library:', files.length, 'files');
