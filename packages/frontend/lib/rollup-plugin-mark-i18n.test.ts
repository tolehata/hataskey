/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import MagicString from 'magic-string';
import { parseAst } from 'vite';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { applyWithLocale } from '../../frontend-builder/locale-inliner/apply-with-locale.js';
import { collectModifications } from '../../frontend-builder/locale-inliner/collect-modifications.js';
import { LocaleInliner } from '../../frontend-builder/locale-inliner.js';
import { blankLogger } from '../../frontend-builder/logger.js';
import { markI18n } from '../../frontend-builder/rollup-plugin-mark-i18n.js';
import type { Program } from 'estree';
import type { Locale } from '../../../locales/index.js';

const locale = {
	ok: 'わかった', '2fa': '二段階認証', pair: '{a}{b}', bye: 'またね {default} さん',
	_group: { one: '一', two: '二', _deep: { left: '残り {n} 件' } },
} as unknown as Locale;

function mark(code: string): string | null {
	return markI18n(code, parseAst(code) as unknown as Program, source => source === './real.js')?.toString() ?? null;
}

function inline(code: string) {
	const logger = { ...blankLogger, error: vi.fn(), warn: vi.fn() };
	const inliner = new LocaleInliner({
		outputDir: '.', scriptsDir: 'scripts', i18nFile: 'src/i18n.ts', logger,
		manifest: { 'src/i18n.ts': { file: 'scripts/relay.js', name: 'i18n', imports: ['_real.js', '_vue.js'] }, '_real.js': { file: 'scripts/real.js', name: 'i18n' }, '_vue.js': { file: 'scripts/vue.js', name: 'vue' } },
	});
	const output = new MagicString(code);
	applyWithLocale(output, collectModifications(code, 'entry.js', logger, inliner), 'ja-JP', locale, logger);
	return { logger, code: output.toString() };
}

/** 印を付けて訳を埋めたあとの式の値 */
function run(expression: string, args: Record<string, unknown> = {}) {
	const marked = mark(`import { t as i18n } from "./real.js"; const value = [${expression}][0];`)!;
	expect(marked).not.toContain('import');
	const { code, logger } = inline(marked);
	expect(logger.error).not.toHaveBeenCalled();
	return new Function(...Object.keys(args), `${code} return value;`)(...Object.values(args));
}

describe('圧縮の前に印を付ける', () => {
	test('訳を引く所だけを書き換え、使わなくなった import を外す', () => {
		expect(mark('import { n as other, t as i18n } from "./real.js"; f(i18n.ts.ok, i18n.tsx._group.x({ n }), { i18n: 1 }, o.i18n);'))
			.toBe('import { n as other } from "./real.js"; f(__HATA_I18N__.ts.ok, __HATA_I18N__.tsx._group.x({ n }), { i18n: 1 }, o.i18n);');
		expect(mark('import { t as i18n$1 } from "./real.js"; i18n$1.locale._group.one;')).toBe(' __HATA_I18N__.locale._group.one;');
	});

	test.each([['そのまま渡す', 'f(i18n)'], ['省略した書き方', 'f({ i18n })'], ['ts を丸ごと', 'f(i18n.ts)'], ['決まらない鍵', 'i18n.ts[key]'], ['t()', 'i18n.t("ok")'], ['外へ出す', 'export { i18n }']])('%s使い方が残る塊は、import を残す', (_, rest) => {
		const code = mark(`import { t as i18n } from "./real.js"; a(i18n.ts.ok); ${rest};`)!;
		expect(code).toContain('import { t as i18n } from "./real.js"');
		expect(code).toContain('a(__HATA_I18N__.ts.ok)');
		expect(code).toContain(rest);
	});

	test('同じ名前の別の変数は触らない', () => {
		expect(mark('import { t as i18n } from "./real.js"; const f = (n, i18n) => i18n.ts.ok; i18n.ts.ok;')).toBe(' const f = (n, i18n) => i18n.ts.ok; __HATA_I18N__.ts.ok;');
		expect(mark('import { t as i18n } from "./real.js"; { const i18n = {}; i18n.ts.ok; } i18n.ts.ok;')).toBe(' { const i18n = {}; i18n.ts.ok; } __HATA_I18N__.ts.ok;');
		expect(mark('import { i18n } from "./other.js"; i18n.ts.ok;')).toBeNull();
	});

	test('まとまりを入れた変数は、使う訳だけに開く', () => {
		expect(mark('import { t as i18n } from "./real.js"; function setup() { const t = i18n.ts._group; return () => [t.one, unref(t)._deep.left, ((t) => t.x)(1), { t: 1 }]; } const t = 5; f(t);'))
			.toBe(' function setup() {  return () => [__HATA_I18N__.ts._group.one, __HATA_I18N__.ts._group._deep.left, ((t) => t.x)(1), { t: 1 }]; } const t = 5; f(t);');
	});

	test.each(['t[key]', 'f(t)', '({ ...t })', '({ t })', 't?.one', 't = 1'])('まとまりのままで使う所（%s）があれば、変数を残す', use => {
		expect(mark(`import { t as i18n } from "./real.js"; let t = i18n.ts._group; t.one; (${use});`)).toBe(` let t = __HATA_I18N__.ts._group; t.one; (${use});`);
	});

	test('外へ出している変数は残す', () => {
		expect(mark('import { t as i18n } from "./real.js"; const t = i18n.ts._group; t.one; export { t };')).toBe(' const t = __HATA_I18N__.ts._group; t.one; export { t };');
	});
});

describe('印の所に訳を埋める', () => {
	test('字・まとまり・字の持つ関数・足りない鍵', () => {
		expect(run('[i18n.ts.ok, i18n.ts["2fa"], i18n.locale._group._deep.left]')).toEqual(['わかった', '二段階認証', '残り {n} 件']);
		expect(run('(() => i18n.ts._group)()')).toEqual(locale._group);
		expect(run('i18n.ts._group[key]', { key: 'two' })).toBe('二');
		expect(run('[i18n.ts.ok.replace("わ", "は"), i18n.ts.ok.length, i18n.ts._group.hasOwnProperty("one"), i18n.ts._group?.one]')).toEqual(['はかった', 4, true, '一']);
		expect(run('i18n.ts.missing')).toBeUndefined();
	});

	test('値を入れる訳は、いつも文字列を返す', () => {
		expect(run('i18n.tsx.pair({ a: 1, b: 2 })')).toBe('12');
		expect(run('i18n.tsx.bye({ default: "旗" })')).toBe('またね 旗 さん');
		expect(run('i18n.tsx._group._deep.left({ n: 3 })')).toBe('残り 3 件');
		expect(run('i18n.tsx._group')._deep.left({ n: 4 })).toBe('残り 4 件');
	});

	test('埋められない印が残ったら、誤りとして知らせる', () => {
		expect(inline('f(__HATA_I18N__);').logger.error).toHaveBeenCalledOnce();
	});

	test('名前を取り込まずに実体の塊を読むだけの import は外す', () => {
		const { code, logger } = inline('import "./real.js";import "./other.js";import "./vue.js";f();');
		expect(code).toBe('import "./other.js";import "./vue.js";f();');
		expect(logger.error).not.toHaveBeenCalled();
	});

	test('先読みの一覧からは、入口のファイルも実体の塊も外す', () => {
		expect(inline('const deps = ["scripts/relay.js", "scripts/real.js", "scripts/vue.js"];').code)
			.toBe('const deps = ["ja-JP/entry.js", "ja-JP/entry.js", "ja-JP/vue.js"];');
	});
});

describe('書き出すファイル', () => {
	const files: Record<string, string> = {
		'relay.js': 'export { t as i18n } from "./real.js";',
		'real.js': 'export const t = 1;',
		'entry.js': 'import "./real.js";f(__HATA_I18N__.ts.ok);',
		'whole.js': 'import { t } from "./real.js";g(t);',
		'plain.js': 'h(1);',
	};
	let outputDir: string;

	async function build() {
		for (const [name, code] of Object.entries(files)) await writeFile(join(outputDir, 'scripts', name), code);
		const chunk = (name: string, imports: string[] = []) => ({ file: `scripts/${name}.js`, name, imports });
		const inliner = new LocaleInliner({
			outputDir, scriptsDir: 'scripts', i18nFile: 'src/i18n.ts', logger: { ...blankLogger, error: message => { throw new Error(message); } },
			manifest: { 'src/i18n.ts': { ...chunk('relay', ['_real.js']), name: 'i18n' }, '_real.js': { ...chunk('real'), name: 'i18n' }, entry: chunk('entry', ['_real.js']), whole: chunk('whole', ['_real.js']), plain: chunk('plain') },
		});
		await inliner.loadFiles();
		inliner.collectsModifications();
		await inliner.updateManifest('entry');
		await inliner.saveAllLocales({ 'ja-JP': locale, 'en-US': { ...locale, ok: 'OK' } as unknown as Locale });
	}

	beforeEach(async () => {
		outputDir = await mkdtemp(join(tmpdir(), 'locale-inliner-'));
		await mkdir(join(outputDir, 'scripts'));
	});
	afterEach(() => rm(outputDir, { recursive: true, force: true }));

	test('外す import は一覧からも外し、起動で全部の訳を読む誤りにしない', async () => {
		await build();
		const manifest = JSON.parse(await readFile(join(outputDir, 'manifest.json'), 'utf8'));
		expect(manifest.entry.imports).toEqual([]);
		expect(manifest.whole.imports).toEqual(['_real.js']);
	});

	test('訳の入らない塊は言語のあいだで 1 つのファイルを分け合い、作り直しても元のファイルを壊さない', async () => {
		await build();
		await build();
		const inode = async (path: string) => (await stat(join(outputDir, path))).ino;
		expect(await inode('ja-JP/plain.js')).toBe(await inode('scripts/plain.js'));
		expect(await inode('en-US/plain.js')).toBe(await inode('scripts/plain.js'));
		expect(await inode('ja-JP/entry.js')).not.toBe(await inode('en-US/entry.js'));
		expect(await readFile(join(outputDir, 'ja-JP/entry.js'), 'utf8')).toBe('f("わかった");');
		expect(await readFile(join(outputDir, 'en-US/entry.js'), 'utf8')).toBe('f("OK");');
		for (const [name, code] of Object.entries(files)) expect(await readFile(join(outputDir, 'scripts', name), 'utf8')).toBe(code);
	});
});
