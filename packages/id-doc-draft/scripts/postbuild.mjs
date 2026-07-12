#!/usr/bin/env node
// Mark the compiled dist/ output as an ES module.
//
// tsconfig (via ../../tsconfig.base.json) sets "module": "esnext", so tsc emits import/export
// syntax into dist/*.js. The package's own package.json intentionally has no "type" field
// (its main/exports point at src/*.ts for bundler-based consumers, which don't care), so
// without this file plain `node` would default dist/*.js to CommonJS and fail to parse the
// ESM syntax. This nested package.json scopes "type": "module" to dist/ only.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const distDir = path.resolve(fileURLToPath(import.meta.url), '../../dist');
writeFileSync(path.join(distDir, 'package.json'), JSON.stringify({ type: 'module' }, null, 2) + '\n');
console.log(`[postbuild] wrote ${path.join(distDir, 'package.json')}`);
