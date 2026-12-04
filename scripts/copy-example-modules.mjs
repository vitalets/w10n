/**
 * Copies module sources into the example's consumer-style source tree.
 */
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceRoot = resolve(root, 'src');
const destinationRoot = resolve(root, 'example/src/w10n');

for (const module of await readdir(sourceRoot, { withFileTypes: true })) {
  if (module.isDirectory()) {
    await copyModuleSources(
      resolve(sourceRoot, module.name),
      resolve(destinationRoot, module.name),
    );
  }
}

console.log('Copied modules to example/src/w10n.');

/**
 * Copies TypeScript source files while preserving the module directory structure.
 */
async function copyModuleSources(source, destination) {
  const entries = await readdir(source, { withFileTypes: true });
  for (const entry of entries.filter((entry) => entry.name !== 'test')) {
    if (entry.isDirectory()) {
      await copyModuleSources(resolve(source, entry.name), resolve(destination, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      await mkdir(destination, { recursive: true });
      await copyFile(resolve(source, entry.name), resolve(destination, entry.name));
    }
  }
}
