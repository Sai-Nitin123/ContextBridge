import { execSync } from 'child_process';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');
const distPath = resolve(rootDir, 'dist');
const zipPath = resolve(rootDir, 'contextbridge.zip');

console.log('Packaging ContextBridge extension for Web Store...');

try {
  // Use PowerShell Compress-Archive on Windows with progress suppressed for clean output
  const cmd = `powershell -Command "$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${distPath}\\*' -DestinationPath '${zipPath}' -Force"`;
  execSync(cmd, { stdio: 'inherit' });
  console.log(`\nSuccessfully created package: contextbridge.zip`);
  console.log(`Ready to upload to Chrome Web Store Developer Dashboard!`);
} catch (err) {
  console.error('Failed to create zip package:', err);
}
