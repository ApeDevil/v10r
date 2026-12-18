#!/usr/bin/env bun
/**
 * Writes the Three.js build the animated-explanations starter folder ships with.
 *
 * The learner opens `preview.html` by double-click, from `file://`, offline. Browsers refuse
 * module scripts from `file://`, and Three.js publishes only modules, so the installed
 * `three` is bundled into one classic script that defines `window.THREE`. Run it after
 * upgrading `three`:
 *
 *   bun run scripts/content/vendor-three.ts
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build, type Rolldown } from 'vite';

const ENGINE = 'content/workflows/office/animated-explanations/starter/any-locale/explainer/engine';
const THREE = 'node_modules/three';

const { version } = JSON.parse(await readFile(join(THREE, 'package.json'), 'utf8')) as { version: string };
const result = (await build({
	configFile: false,
	logLevel: 'warn',
	build: {
		write: false,
		minify: true,
		lib: { entry: join(THREE, 'build/three.module.js'), formats: ['iife'], name: 'THREE', fileName: () => 'three.js' },
	},
})) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
const [chunk] = (Array.isArray(result) ? result[0] : result).output;
if (chunk.type !== 'chunk') throw new Error('expected one script chunk');

const banner = `/*! three.js ${version} | MIT License | https://threejs.org | see three-LICENSE.txt */\n`;
await writeFile(join(ENGINE, 'three.min.js'), banner + chunk.code);
await copyFile(join(THREE, 'LICENSE'), join(ENGINE, 'three-LICENSE.txt'));
console.log(`three ${version}: ${ENGINE}/three.min.js (${(chunk.code.length / 1024).toFixed(0)} KB)`);
