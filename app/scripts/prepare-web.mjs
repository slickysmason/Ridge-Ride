// Copies the Ridge Ride game (repo root) into app/www for the Android app and adds the native
// bridge. Run from app/:  npm run prepare-web
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(app, '..');
const www = join(app, 'www');
// Server code, repo tooling and docs stay out of the app.
const skip = new Set(['app', '.git', '.github', 'functions', 'node_modules', 'sf.jsonc', '_headers', '.gitignore', 'README.md', 'sw.js']);

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
for (const entry of readdirSync(root)) {
  // Hidden folders (.well-known is only for the website) are dropped by Android's packaging anyway.
  if (skip.has(entry) || entry.startsWith('.') || entry.endsWith('.md') || entry.endsWith('.apk')) continue;
  cpSync(join(root, entry), join(www, entry), { recursive: true });
}

// Android's packaging tool unpacks and renames *.gz assets (tile.json.gz -> tile.json), so the
// game's requests for them would 404. Ship them as *.gz.bin (left untouched); native-bridge.js
// maps the game's .gz requests onto those names.
let packed = 0;
(function rename(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) rename(path);
    else if (entry.name.endsWith('.gz')) { renameSync(path, path + '.bin'); packed++; }
  }
})(www);
console.log(`Packed ${packed} .gz files as .gz.bin`);

await build({
  entryPoints: [join(app, 'src', 'native-bridge.js')],
  bundle: true, format: 'iife', target: 'chrome100', minify: true,
  outfile: join(www, 'native-bridge.js')
});

// The bridge must run before every game script, so it goes first in <head>, not deferred.
const indexPath = join(www, 'index.html');
const html = readFileSync(indexPath, 'utf8');
if (!/<head[^>]*>/i.test(html)) throw new Error('index.html has no <head>');
writeFileSync(indexPath, html.replace(/<head[^>]*>/i, match => match + '\n<script src="native-bridge.js"></script>'));
console.log('Prepared app/www');
