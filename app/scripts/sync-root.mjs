// Copies the production build from app/dist to the repository root so the
// legacy "Deploy from a branch: main / (root)" GitHub Pages build serves the
// game directly at the repository's Pages URL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoRoot = path.resolve(appDir, '..');
const distDir = path.join(appDir, 'dist');

const copyDir = (name) => {
  const src = path.join(distDir, name);
  const dest = path.join(repoRoot, name);
  if (!fs.existsSync(src)) throw new Error(`Missing build output: ${src}`);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
  console.log(`  synced ${name}/`);
};

fs.copyFileSync(path.join(distDir, 'index.html'), path.join(repoRoot, 'index.html'));
console.log('  synced index.html');
for (const dir of ['bundle', 'models', 'ui']) copyDir(dir);
fs.writeFileSync(path.join(repoRoot, '.nojekyll'), '');
console.log('Production build synced to the repository root for GitHub Pages.');
