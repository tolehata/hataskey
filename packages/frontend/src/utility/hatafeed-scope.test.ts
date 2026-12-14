/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _notificationGroup: text } } }, tsx: { _hata: { _hatafeed: { _shared: {}, _notificationGroup: {} } } } } };
})().i18n));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));

import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { HATA_LOOK_THEMES, HATA_LOOK_TOKENS } from '@/utility/hata-look.js';
import { hataFeedScopeAttrs, useHataFeedScope } from '@/utility/hatafeed-scope.js';
import { hfInitial, hfPlainName } from '@/utility/hatafeed.js';

let cleanup: (() => void) | undefined;
beforeEach(() => { api.call.mockReset().mockResolvedValue({ theme: 'sakura', chosenAt: '' }); });
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function settle() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(host: unknown) {
	const target = window.document.createElement('div');
	const app = createApp(defineComponent({ setup: () => { const scope = useHataFeedScope(); return () => h('section', scope.attrs.value); } }));
	if (host) app.provide(HATA_GOES_HOST, host as never);
	app.mount(target);
	cleanup = () => { app.unmount(); };
	await settle();
	return target.querySelector<HTMLElement>('section')!;
}

describe('HataFeed の配色（Hatask のテーマ）', () => {
	test('シェルの中ではシェルのテーマ。変えるとすぐ変わる。保存は読みにいかない', async () => {
		const newLook = ref('night');
		const root = await mount({ newLook });
		expect(root.getAttribute('data-hatady-theme')).toBe('look');
		expect(root.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.night.bg);
		newLook.value = 'day';
		await settle();
		expect(root.style.getPropertyValue('--hl-bg')).toBe(HATA_LOOK_TOKENS.day.bg);
		expect(api.call).not.toHaveBeenCalled();
	});

	test('シェルの外では、保存されている Hatask のテーマ', async () => {
		const root = await mount(null);
		expect(api.call).toHaveBeenCalledWith('i/registry/get', { scope: ['client', 'hatagoes'], key: 'look' });
		expect(root.style.getPropertyValue('--hl-accent')).toBe(HATA_LOOK_TOKENS.sakura.accent);
	});

	test('24種のどれでも、明暗をいっしょに決める', () => {
		expect(HATA_LOOK_THEMES).toHaveLength(24);
		expect(HATA_LOOK_THEMES.map(theme => hataFeedScopeAttrs(theme).style.colorScheme)).toEqual(HATA_LOOK_THEMES.map(theme => ['day', 'sakura', 'hinata', 'holly', 'shogatsu', 'latte', 'soda', 'paper', 'parchment', 'opal', 'sprout', 'rakugaki'].includes(theme) ? 'light' : 'dark'));
	});

	test('旧テーマが決めていた色は、すべて Hatask のテーマから決まる', () => {
		const css = readFileSync(resolve(process.cwd(), 'src/components/hatady-ui.css'), 'utf8');
		const block = (name: string) => css.match(new RegExp(`\\[data-hatady-theme='${name}'\\] \\{([^}]*)\\}`, 'u'))?.[1] ?? '';
		const names = (text: string) => [...text.matchAll(/(--hy-[a-z-]+):/gu)].map(match => match[1]);
		const look = block('look');
		// 陽性対照：比べる元が空ではない
		expect(names(block('dark')).length).toBeGreaterThan(8);
		expect(names(look)).toEqual(expect.arrayContaining(names(block('dark'))));
		expect(look.match(/#[0-9a-f]{3,8}/giu)).toBeNull();
	});

	test('書体はシェルと同じ（HataFeed の画面と、シェルの上に出る面で書体が違わない）', () => {
		const css = readFileSync(resolve(process.cwd(), 'src/components/hatady-ui.css'), 'utf8');
		// 陽性対照：もとの決まりでは Hatady の書体
		expect(css).toMatch(/\n\.hatady-scope \{[^}]*font-family: 'Hatady Body'/u);
		expect(css.match(/\.hatady-scope\[data-hatady-theme='look'\] \{([^}]*)\}/u)?.[1]).toContain('font-family: inherit;');
		expect(css).toMatch(/\.hatady-scope\[data-hatady-theme='look'\] :is\(h1, h2, h3, h4\) \{\s*font-family: inherit;/u);
	});

	test('HataFeed の新しい画面には、Hatady の要素への指定（字・輪・見出し・無効・寸法）を当てない', () => {
		const css = readFileSync(resolve(process.cwd(), 'src/components/hatady-ui.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
		const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(match => ({ selectors: match[1].trim().split(/,\r?\n/u).map(text => text.trim()), body: match[2] }));
		const selectorsOf = (declaration: string) => rules.filter(rule => rule.selectors.every(text => text.startsWith('.hatady-scope ')) && rule.body.includes(declaration)).flatMap(rule => rule.selectors);
		const outside = ':where(:not(.hatafeed-look-scope, .hatafeed-look-scope *), .hatafeed-look-scope .hatady-scope *)';
		for (const [declaration, targets] of [['font: inherit;', [':is(button, input, select, textarea)']], ['outline: 3px', [':is(button, a, input, select, textarea)']], ['line-height: 1.45;', [':is(h1, h2, h3, h4)']], ['opacity: 0.45;', ['button']], ['box-sizing: border-box;', ['', '', '']]] as const) {
			// 陽性対照：その指定が1つも見つからなければ落ちる
			expect(selectorsOf(declaration).map(text => text.slice('.hatady-scope '.length).replace(/::?(before|after|focus-visible|disabled)$/u, '')), declaration).toEqual(targets.map(target => target + outside));
		}
		// 二度押しの拡大を止める指定は、どこにも当てる
		expect(selectorsOf('touch-action: manipulation;')).toEqual(['.hatady-scope :is(button, input, select, textarea)']);
	});

	test('ガラスUI の全体向けの article の見た目は、シェルの中に当てない', () => {
		const note = readFileSync(resolve(process.cwd(), 'src/components/MkNote.vue'), 'utf8');
		const selectors = [...note.matchAll(/^html[^\n{]*\.hataGlassUi article:not\(:where\(([^)]*)\)\) \{/gmu)].map(match => match[1].split(', '));
		expect(selectors).toHaveLength(2);
		for (const excluded of selectors) expect(excluded).toEqual(expect.arrayContaining(['.hatady-scope *', '.htk-root *', '[data-hatagoes-root] *']));
	});
});

describe('名前の絵文字', () => {
	test('頭文字は絵文字を飛ばす', () => {
		expect(hfInitial({ name: ':nemui:みなと', username: 'minato' })).toBe('み');
		expect(hfInitial({ name: '🌸👩‍💻 旗茶:hata_wave:', username: 'hata' })).toBe('旗');
		expect(hfInitial({ name: ':a::b:', username: 'kota' })).toBe('k');
		expect(hfInitial({ name: '🎉', username: 'yu' })).toBe('y');
		expect(hfInitial({ name: null, username: 'x' })).toBe('x');
		expect(hfInitial(null)).toBe('?');
		// 陽性対照：絵文字でない「:」や数字・＃は残す
		expect(hfInitial({ name: '3:30の人', username: 'x' })).toBe('3');
		expect(hfInitial({ name: '#タグ', username: 'x' })).toBe('#');
	});

	test('絵文字を描けない場所の名前は、:name: を除く', () => {
		expect(hfPlainName({ name: 'こまち:yatta:', username: 'komachi' })).toBe('こまち');
		expect(hfPlainName({ name: ':nemui: みなと :hata_wave@example.com:', username: 'minato' })).toBe('みなと');
		expect(hfPlainName({ name: ':only:', username: 'kota' })).toBe('kota');
		// 前後が英数字のときは絵文字ではない（MFM と同じ）
		expect(hfPlainName({ name: '12:30:45', username: 'x' })).toBe('12:30:45');
		expect(hfPlainName({ name: '12:30: 集合', username: 'x' })).toBe('12:30: 集合');
	});
});
