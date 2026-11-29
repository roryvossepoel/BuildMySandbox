import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Match Vite's ?raw imports when exercising the generators outside the browser.
const rawImports = {
  name: 'raw-imports',
  setup(builder) {
    builder.onResolve({ filter: /^virtual:bms-toolbox-icon$/ }, () => ({
      path: path.resolve('src/assets/toolbox.ico'),
      namespace: 'base64',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'base64' }, async (args) => ({
      contents: (await readFile(args.path)).toString('base64'),
      loader: 'text',
    }));
    builder.onResolve({ filter: /^virtual:bms-chrome-installer$/ }, () => ({
      path: path.resolve('public/installers/install-google-chrome.ps1'),
      namespace: 'raw',
    }));
    builder.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path.slice(0, -4)),
      namespace: 'raw',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'raw' }, async (args) => ({
      contents: await readFile(args.path, 'utf8'),
      loader: 'text',
    }));
  },
};

export async function bundleTypeScript(entryPoints, outdir) {
  await build({
    entryPoints,
    outdir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outExtension: { '.js': '.mjs' },
    plugins: [rawImports],
    logLevel: 'warning',
  });
}
