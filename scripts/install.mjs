#!/usr/bin/env node
/**
 * Install the built plugin into an Obsidian vault.
 *   node scripts/install.mjs <vaultPath> [--enable]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'dist', 'shion-writer');

const args = process.argv.slice(2);
const vaultArg = args.find((a) => !a.startsWith('--'));
const enable = args.includes('--enable');

if (!vaultArg) {
  console.error('Usage: node scripts/install.mjs <vaultPath> [--enable]');
  process.exit(1);
}
if (!fs.existsSync(SRC)) {
  console.error('dist/shion-writer not found. Run `npm run build` first.');
  process.exit(1);
}

const vault = path.resolve(vaultArg);
const pluginDir = path.join(vault, '.obsidian', 'plugins', 'shion-writer');
fs.mkdirSync(pluginDir, { recursive: true });
for (const file of fs.readdirSync(SRC)) {
  fs.copyFileSync(path.join(SRC, file), path.join(pluginDir, file));
}
console.log(`Installed shion-writer into ${pluginDir}`);

if (enable) {
  const configPath = path.join(vault, '.obsidian', 'community-plugins.json');
  let list = [];
  if (fs.existsSync(configPath)) {
    try {
      list = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) list = [];
  if (!list.includes('shion-writer')) list.push('shion-writer');
  fs.writeFileSync(configPath, JSON.stringify(list, null, 2), 'utf8');
  console.log('Enabled in .obsidian/community-plugins.json');
}
