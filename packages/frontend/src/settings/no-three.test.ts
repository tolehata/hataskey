/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

// 設定は UI V を使わない人も開くので、3D の景色（three と world.js）を読み込まない。動的な import も、押せば読み込むのでたどる

const src = resolve(process.cwd(), 'src');
const shared = resolve(process.cwd(), '../frontend-shared');

/** 設定の側から読んでよい UI V のファイル。DOM も GPU も使わない */
const allowed = [
	'data/live.ts', 'data/prefs.ts',
	'logic/capsule-timeline.js', 'logic/floors.js', 'logic/page-ring.js', 'logic/prefs.js', 'logic/quality.js', 'logic/timeline-kinds.js',
];

type Import = { specifier: string; dynamic: boolean };

/**
 * たどらない import。スポンジ工房は three を使うページで、設定からはルーターの表を通って届くが、/sponge-studio を開くまで読み込まれない。
 * 除くのはルーターの表からの動的な import だけ。静的な import に変わったときや、ほかの所から読み込んだときは、たどって落ちる
 */
const isSpongeStudioRoute = (from: string, { specifier, dynamic }: Import) =>
	dynamic && from === join(src, 'router.definition.ts') && specifier === '@/pages/sponge-studio/index.vue';

function isFile(path: string): boolean {
	return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}

function locate(from: string, specifier: string): string | null {
	const path = specifier.split('?')[0];
	const base = path.startsWith('@/') ? join(src, path.slice(2)) : path.startsWith('@@/') ? join(shared, path.slice(3)) : path.startsWith('.') ? normalize(join(dirname(from), path)) : null;
	if (base == null) return null;
	return [base, base.replace(/\.js$/, '.ts'), `${base}.ts`, `${base}.vue`, join(base, 'index.ts')].find(isFile) ?? null;
}

/** 実行するときに残る import の先（import type は消えるので除く） */
function importsOf(path: string): Import[] {
	if (!/\.(ts|js|vue)$/.test(path)) return [];
	const file = readFileSync(path, 'utf8');
	const code = (path.endsWith('.vue') ? [...file.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).join('\n') : file)
		.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
	return [
		...[...code.matchAll(/\b(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g)].map(match => ({ specifier: match[1], dynamic: false })),
		...[...code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]/g)].map(match => ({ specifier: match[1], dynamic: true })),
	];
}

function trace(roots: readonly string[]): { files: Set<string>; packages: Set<string> } {
	const files = new Set(roots);
	const packages = new Set<string>();
	// Set は、回している間に足した物も回る
	for (const file of files) {
		for (const item of importsOf(file)) {
			if (isSpongeStudioRoute(file, item)) continue;
			const found = locate(file, item.specifier);
			if (found != null) files.add(found); else packages.add(item.specifier);
		}
	}
	return { files, packages };
}

const usesThree = ({ packages }: ReturnType<typeof trace>) => [...packages].some(name => name === 'three' || name.startsWith('three/'));

test('設定から読み込む物をたどっても、three と UI V の景色が出てこない', () => {
	const roots = ['settings', 'components/settings-hub', 'pages/settings-hub'].flatMap(dir =>
		readdirSync(join(src, dir), { recursive: true, encoding: 'utf8' }).map(name => join(src, dir, name)))
		.filter(path => /\.(ts|vue)$/.test(path) && !/\.test\.ts$|test-fixtures\.ts$/.test(path));
	const traced = trace(roots);
	expect(traced.files.size).toBeGreaterThan(500);
	expect(usesThree(traced)).toBe(false);
	const virtual = [...traced.files].filter(path => path.startsWith(join(src, 'ui/virtual'))).map(path => relative(join(src, 'ui/virtual'), path));
	expect(virtual.sort()).toEqual(allowed);
});

test('たどり方は、UI V の画面からなら three を見つける', () => {
	expect(usesThree(trace([join(src, 'ui/virtual.vue')]))).toBe(true);
});
