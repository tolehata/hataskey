/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import fs from 'node:fs';
import { createApp, h } from 'vue';
import { load } from 'js-yaml';
import { afterEach, describe, expect, test } from 'vitest';
import HataskRecapText from './HataskRecapText.vue';
import { hataskRecapTextTokens } from '@/utility/hatask-recap.js';

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(props: { src: string; values?: Record<string, string>; class?: string }): HTMLElement {
	const container = window.document.createElement('div');
	const app = createApp({ render: () => h(HataskRecapText, props) });
	app.mount(container);
	cleanups.push(() => app.unmount());
	return container;
}

// 訳の木の字（値）をすべて平らに集める
function flatten(tree: unknown): string[] {
	if (typeof tree === 'string') return [tree];
	if (typeof tree === 'object' && tree !== null) return Object.values(tree).flatMap(flatten);
	return [];
}

describe('HataskRecapText', () => {
	test('塊は箱に、名前は折れる span に、字はエスケープして出す', () => {
		const el = mount({ src: '今年、/{server}に\n来てくれた人', values: { server: '<img src=x onerror=alert(1)>' } });
		expect([...el.querySelectorAll('.box')].map(b => b.textContent)).toEqual(['今年、', '来てくれた人']);
		expect(el.querySelector('.name')!.textContent).toBe('<img src=x onerror=alert(1)>');
		expect(el.querySelector('img')).toBeNull();
		expect(el.querySelectorAll('br')).toHaveLength(1);
	});

	test('親の class は根の span に届く', () => {
		const el = mount({ src: 'a/b', class: 'from-parent' });
		expect(el.children).toHaveLength(1);
		expect(el.firstElementChild!.tagName).toBe('SPAN');
		expect(el.firstElementChild!.classList.contains('from-parent')).toBe(true);
		expect(el.firstChild).toBe(el.firstElementChild);
	});

	test('slotAt の差し込みの所には中身（slot）を置き、文節の箱の中ならその箱の中に置く', () => {
		const mountWith = (src: string, n: string): HTMLElement => {
			const container = window.document.createElement('div');
			const app = createApp({ render: () => h(HataskRecapText, { src, slotAt: 'n' }, { default: () => h('b', n) }) });
			app.mount(container);
			cleanups.push(() => app.unmount());
			return container;
		};
		const boxed = mountWith('うち /{n} 件が/解決しました', '7');
		expect([...boxed.querySelectorAll('.box')].map(b => b.innerHTML)).toEqual(['うち', '<b>7</b> 件が', '解決しました']);
		const plain = mountWith('Longest streak: {n} days', '86');
		expect(plain.querySelectorAll('.box')).toHaveLength(0);
		expect(plain.firstElementChild!.innerHTML).toBe('Longest streak: <b>86</b> days');
		// slotAt が無ければ、今までどおり values の字を入れる
		expect(mount({ src: '{n} days', values: { n: '3' } }).textContent).toBe('3 days');
	});

	test('区切りの無い文は箱にしない', () => {
		const el = mount({ src: 'Notes written on {server}', values: { server: 'Hataskey' } });
		expect(el.querySelectorAll('.box')).toHaveLength(0);
		expect(el.textContent).toBe('Notes written on Hataskey');
	});

	test('ja-JP のほかの訳には、Recap の文に区切りの / が無い', () => {
		for (const lang of ['en-US', 'zh-CN', 'zh-TW']) {
			const doc = load(fs.readFileSync(`../../locales/${lang}.yml`, 'utf8')) as { _hata: { _hatask: { _recap: object } } };
			const strings = flatten(doc._hata._hatask._recap);
			expect(strings.length, lang).toBeGreaterThan(100);
			expect(strings.filter(s => s.includes('/')), lang).toEqual([]);
		}
	});

	test('ja-JP の Recap の文で、和文の箱と英数字の箱が空白なしで隣り合わない', () => {
		const doc = load(fs.readFileSync('../../locales/ja-JP.yml', 'utf8')) as { _hata: { _hatask: { _recap: object } } };
		// 句読点・括弧は、英数字との間に空白が要らないので和文に数えない
		const isJa = (c: string) => c.charCodeAt(0) > 0x2E7F && !/[、。，．！？「」『』（）【】〔〕]/.test(c);
		const isAscii = (c: string) => /^[A-Za-z0-9]$/.test(c);
		const bad: string[] = [];
		for (const s of flatten(doc._hata._hatask._recap).filter(x => x.includes('/'))) {
			const values: Record<string, string> = {};
			for (const m of s.matchAll(/\{([A-Za-z0-9_]+)\}/g)) {
				values[m[1]] = m[1] === 'server' ? 'example.com' : m[1] === 'name' ? 'test' : '12';
			}
			const tokens = hataskRecapTextTokens(s, values);
			for (let i = 1; i < tokens.length; i++) {
				const a = tokens[i - 1];
				const b = tokens[i];
				if (a.kind !== 'box' || b.kind !== 'box') continue;
				const last = a.text.slice(-1);
				const first = b.text.charAt(0);
				if ((isJa(last) && isAscii(first)) || (isAscii(last) && isJa(first))) {
					bad.push(s);
					break;
				}
			}
		}
		expect(bad).toEqual([]);
	});
});
