import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');
const manifestSrc = resolve(rootDir, 'extension/manifest.json');
const manifestDest = resolve(distDir, 'manifest.json');
const iconsSrc = resolve(rootDir, 'extension/icons');
const iconsDest = resolve(distDir, 'icons');

if (!existsSync(distDir)) {
  mkdirSync(distDir, { recursive: true });
}

if (existsSync(manifestSrc)) {
  cpSync(manifestSrc, manifestDest);
  console.log('Copied manifest.json to dist/');
}

if (existsSync(iconsSrc)) {
  cpSync(iconsSrc, iconsDest, { recursive: true });
  console.log('Copied icons/ to dist/');
}

// Ensure popup HTML is at dist/popup/index.html with correct relative paths
const nestedPopupHtml = resolve(distDir, 'extension/popup/index.html');
const targetPopupHtml = resolve(distDir, 'popup/index.html');

if (existsSync(nestedPopupHtml)) {
  let htmlContent = readFileSync(nestedPopupHtml, 'utf-8');
  // Adjust relative paths from depth 2 to depth 1
  htmlContent = htmlContent.replace(/\.\.\/\.\.\/popup\/popup\.js/g, './popup.js');
  htmlContent = htmlContent.replace(/\.\.\/\.\.\/assets\//g, '../assets/');
  writeFileSync(targetPopupHtml, htmlContent, 'utf-8');
  console.log('Normalized popup/index.html with valid relative asset paths in dist/popup/');

  // Clean up nested extension folder in dist
  const nestedExtensionDir = resolve(distDir, 'extension');
  if (existsSync(nestedExtensionDir)) {
    rmSync(nestedExtensionDir, { recursive: true, force: true });
  }
}
