#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist', 'shion-writer');

fs.mkdirSync(OUT, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(ROOT, 'src', 'main.ts')],
  bundle: true,
  outfile: path.join(OUT, 'main.js'),
  format: 'cjs',
  target: 'es2020',
  platform: 'browser',
  external: ['obsidian', 'electron', '@codemirror/*'],
  logLevel: 'info',
});

for (const file of ['manifest.json', 'versions.json']) {
  fs.copyFileSync(path.join(ROOT, file), path.join(OUT, file));
}
if (fs.existsSync(path.join(ROOT, 'README.md'))) {
  fs.copyFileSync(path.join(ROOT, 'README.md'), path.join(OUT, 'README.md'));
}
console.log('[build] bundled dist/shion-writer/main.js');
