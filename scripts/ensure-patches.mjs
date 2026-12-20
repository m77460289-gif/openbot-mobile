#!/usr/bin/env node
// Safety net for bun's patchedDependencies: on CI builders with a warm global cache,
// `bun install` can silently skip applying patches (oven-sh/bun#33520). This re-applies
// any missing patch from package.json#patchedDependencies and is a no-op when already applied.
// Uses GNU `patch` because `git apply` silently skips paths inside .gitignore'd node_modules.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const patches = pkg.patchedDependencies ?? {};

for (const [key, patchRel] of Object.entries(patches)) {
  const at = key.lastIndexOf('@');
  const name = at > 0 ? key.slice(0, at) : key;
  const patchFile = path.join(root, patchRel);
  const pkgDir = [
    path.join(root, 'apps/mobile/node_modules', name),
    path.join(root, 'node_modules', name),
  ].find((dir) => existsSync(path.join(dir, 'package.json')));
  if (!pkgDir) {
    console.warn(`[ensure-patches] package not found for ${key}; skipping`);
    continue;
  }
  const dry = spawnSync('patch', ['-p1', '--forward', '--dry-run', '-i', patchFile], {
    cwd: pkgDir,
    encoding: 'utf8',
  });
  const out = `${dry.stdout ?? ''}${dry.stderr ?? ''}`;
  if (dry.status === 0) {
    const res = spawnSync('patch', ['-p1', '--forward', '-i', patchFile], {
      cwd: pkgDir,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      console.error(`[ensure-patches] failed to apply ${patchRel}`);
      process.exit(1);
    }
    console.log(`[ensure-patches] ${key}: applied ${patchRel}`);
  } else if (/Reversed \(or previously applied\) patch detected/.test(out)) {
    console.log(`[ensure-patches] ${key}: already applied`);
  } else {
    console.error(`[ensure-patches] failed to apply ${patchRel}:\n${out}`);
    process.exit(1);
  }
}
