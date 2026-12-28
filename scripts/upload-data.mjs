// Copies the local data folder to R2, once: npm run subir-datos
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { read, usesR2, write } from '../src/lib/storage.ts';

const root = path.resolve(process.env.DATA_DIR || 'data');

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!usesR2()) stop('Faltan R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY en el .env.');
if (await read('tree.json')) stop('En R2 ya hay un árbol. No se ha subido nada, para no pisarlo.');

const entries = await readdir(root, { recursive: true, withFileTypes: true });
const keys = entries
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && !entry.name.endsWith('.tmp'))
  .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
  // The tree goes last: if something fails half-way, the script can simply run again.
  .sort((a, b) => Number(a === 'tree.json') - Number(b === 'tree.json'));

for (const key of keys) {
  await write(key, await readFile(path.join(root, key)));
  console.log(`Subido ${key}`);
}
console.log(`Listo: ${keys.length} archivos en R2. La carpeta local sigue intacta.`);
