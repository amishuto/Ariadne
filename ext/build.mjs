import { build } from 'esbuild';
import { mkdir, cp } from 'node:fs/promises';

const common = {
  bundle: true,
  sourcemap: true,
  format: 'esm',
  target: 'chrome115',
  loader: { '.ts': 'ts' }
};

async function main() {
  await mkdir('dist', { recursive: true });
  await cp('manifest.json', 'dist/manifest.json');
  await mkdir('dist/options', { recursive: true });
  await mkdir('dist/popup', { recursive: true });
  await cp('src/options/index.html', 'dist/options/index.html');
  await cp('src/popup/index.html', 'dist/popup/index.html');
  await Promise.all([
    build({ ...common, entryPoints: ['src/background/service_worker.ts'], outfile: 'dist/background/service_worker.js' }),
    build({ ...common, entryPoints: ['src/content/content_script.ts'], outfile: 'dist/content/content_script.js' }),
    build({ ...common, entryPoints: ['src/options/index.ts'], outfile: 'dist/options/index.js' }),
    build({ ...common, entryPoints: ['src/popup/index.ts'], outfile: 'dist/popup/index.js' }),
    build({ ...common, entryPoints: ['src/content/hud.ts'], outfile: 'dist/content/hud.js' })
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
