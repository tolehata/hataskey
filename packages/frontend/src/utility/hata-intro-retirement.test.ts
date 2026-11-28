/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-11-27 利用者の指示): HataIntro と、同じ部品で動いていた Hata Docs（/hata-docs）を撤去した。
// 古いアドレスは転送せず「ページなし」にする（利用者の裁定）。保存済みのピンからは黙って外れる。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { describe, expect, test } from 'vitest';
import { getHatagoesAppPinCandidates, normalizeHatagoesAppPins } from './hatagoes-app-pins.js';
import { getHatagoesScreen, HATAGOES_CATALOG, normalizeHatagoesPins } from './hatagoes-catalog.js';
import { normalizeHatagoesHataskPins, normalizeHatagoesHataskPinsDesktop } from './hatagoes-hatask-pins.js';

const frontendRoot = process.cwd();
const sourceRoot = resolve(frontendRoot, 'src');
const thisFile = 'src/utility/hata-intro-retirement.test.ts';

function filesIn(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const path = resolve(directory, entry.name);
		if (entry.isDirectory()) return filesIn(path);
		return /\.(?:ts|vue|js|css)$/u.test(entry.name) ? [path] : [];
	});
}

const retiredReference = /HataIntro|hata-intro|hataintro|\/hatask\/intro|\/hata-docs|hatask\.intro|hatask\.hata-docs|isHatagoesIntroPath|Hata Docs/iu;

describe('HataIntro と Hata Docs の撤去', () => {
	test('検出器は撤去した導線の書き方を見つける（陽性対照）', () => {
		for (const sample of [
			"import HataIntro from '@/components/hata-intro/HataIntro.vue';",
			"path: '/hatask/intro',",
			"route('docs', 'bulb', 'ドキュメント', 'Documentation', '/hata-docs')",
			"{ id: 'hatask.intro', app: 'hatask', label: 'HataIntro' }",
			"'hatask.hata-docs': 'docs',",
			"[data-app-wordmark='hataintro']",
			'isHatagoesIntroPath(fullPath)',
		]) expect(retiredReference.test(sample), sample).toBe(true);
		expect(retiredReference.test("path: '/hatask/emotion-analysis',")).toBe(false);
	});

	test('部品・ページ・その試験のファイルが残っていない', () => {
		for (const path of ['src/components/hata-intro', 'src/pages/hata-intro.vue', 'src/pages/hata-intro.exit.test.ts', 'src/pages/hata-docs.vue']) {
			expect(existsSync(resolve(frontendRoot, path)), path).toBe(false);
		}
	});

	test('src のどこにも撤去した導線への参照が残っていない', () => {
		const files = filesIn(sourceRoot);
		// 陽性対照：走査が本当にファイルを読んでいる
		expect(files.length).toBeGreaterThan(500);
		expect(files.some(path => path.endsWith(`${sep}router.definition.ts`))).toBe(true);
		const offenders = files
			.map(path => relative(frontendRoot, path).split(sep).join('/'))
			.filter(path => path !== thisFile)
			.filter(path => retiredReference.test(readFileSync(resolve(frontendRoot, path), 'utf8')));
		expect(offenders).toEqual([]);
	});

	test('カタログから消え、保存済みの古いピンは黙って外れる', () => {
		expect(getHatagoesScreen('hatask.intro')).toBeUndefined();
		expect(getHatagoesScreen('hatask.hata-docs')).toBeUndefined();
		// 型の上でも消えている（カタログの path はリテラルの型なので、string に広げてから比べる）
		const paths: string[] = HATAGOES_CATALOG.map(screen => screen.path);
		expect(paths.length).toBeGreaterThan(10);
		expect(paths.filter(path => path === '/hatask/intro' || path === '/hata-docs')).toEqual([]);
		expect(normalizeHatagoesPins(['hatask.hata-docs', 'hatask.todo', 'hatask.intro'])).toEqual(['hatask.todo']);
		// Hatask のナビのピン（スマホ・PC）と、＋のアプリのピンも同じく外れて、枠を使わない
		const saved = ['hatask.hata-docs', 'hatask.cal', 'hatask.intro', 'hatask.todo'];
		expect(normalizeHatagoesHataskPins(saved)).toEqual(['hatask.today', 'hatask.cal', 'hatask.todo']);
		expect(normalizeHatagoesHataskPinsDesktop(saved)).toEqual(['hatask.today', 'hatask.cal', 'hatask.todo']);
		expect(normalizeHatagoesHataskPinsDesktop(undefined, saved)).toEqual(['hatask.today', 'hatask.cal', 'hatask.todo']);
		expect(normalizeHatagoesAppPins(['hatask.hata-docs', 'hatask.recipe', 'hatask.intro'])).toEqual(['hatask.recipe']);
		expect(getHatagoesAppPinCandidates().some(item => item.id === 'hatask.intro' || item.id === 'hatask.hata-docs')).toBe(false);
	});
});
