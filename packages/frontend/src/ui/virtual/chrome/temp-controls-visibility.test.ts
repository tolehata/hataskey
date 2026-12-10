/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 上のナビの段の [拡大｜×] のカプセル（VTempControls）は、まわりのナビと一緒に隠れる（2026-12-10 の見直し）。
// - 景色の空いた所を軽く押してまわりを隠したとき（html.chrome-hidden）：左上・右上は隠れるのに、カプセルだけ上にぽつんと残っていた
// - 階を移る間（html.in-elevator）：板は扉の奥に隠れるのに、カプセルだけ扉の手前に残っていた（押せない）
// 組み上げた CSS を、本物と同じ入れ物の並び（#v-chrome の直下）に当てて確かめる。
// happy-dom は一度計算した見た目を覚えていて、html の class を後から変えても子を計算し直さないので、class を付けてから組み立てる
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';

async function compile(file: string, pick: 'module' | 'global') {
	const { compileStyleAsync, parse } = await import('@vue/compiler-sfc');
	const abs = resolve(process.cwd(), file);
	const { descriptor } = parse(readFileSync(abs, 'utf8'));
	const style = descriptor.styles.find(st => (pick === 'module' ? !!st.module : !st.module))!;
	const out = await compileStyleAsync({ source: style.content, filename: abs, id: 'data-v-vis-test', scoped: false, modules: pick === 'module', preprocessLang: 'scss' });
	expect(out.errors).toEqual([]);
	return { css: out.code, modules: (out.modules ?? {}) as Record<string, string> };
}

const cleanups: (() => void)[] = [];
afterEach(() => {
	while (cleanups.length) cleanups.pop()!();
	document.documentElement.className = '';
});

function mount(css: string, rootClass: string) {
	const styleEl = document.createElement('style');
	styleEl.textContent = css;
	document.head.appendChild(styleEl);
	const chrome = document.createElement('div');
	chrome.id = 'v-chrome';
	const el = document.createElement('div');
	el.className = `${rootClass} temp-ctrl`;
	chrome.appendChild(el);
	document.body.appendChild(chrome);
	cleanups.push(() => { chrome.remove(); styleEl.remove(); });
	return el;
}

describe('the top-row temp capsule hides together with the nav', () => {
	test('景色を軽く押してまわりを隠すと（html.chrome-hidden）、カプセルも消えて押せない', async () => {
		const { css, modules } = await compile('src/ui/virtual/chrome/VTempControls.vue', 'module');
		const shown = mount(css, modules.root);
		expect(getComputedStyle(shown).opacity).not.toBe('0');
		cleanups.pop()!();
		document.documentElement.classList.add('chrome-hidden');
		const hidden = mount(css, modules.root);
		expect(getComputedStyle(hidden).opacity).toBe('0');
		expect(getComputedStyle(hidden).pointerEvents).toBe('none');
	});

	test('3 秒操作がないとき（#v-chrome.idle）も今までどおり薄れる', async () => {
		const { css, modules } = await compile('src/ui/virtual/chrome/VTempControls.vue', 'module');
		const el = mount(css, modules.root);
		el.parentElement!.classList.add('idle');
		expect(getComputedStyle(el).opacity).toBe('0');
	});

	test('階を移る間（html.in-elevator）は、板と一緒に隠れて押せない', async () => {
		const { css } = await compile('src/ui/virtual.vue', 'global');
		const shown = mount(css, 'x');
		expect(getComputedStyle(shown).opacity).not.toBe('0');
		cleanups.pop()!();
		document.documentElement.classList.add('in-elevator');
		const hidden = mount(css, 'x');
		expect(getComputedStyle(hidden).opacity).toBe('0');
		expect(getComputedStyle(hidden).pointerEvents).toBe('none');
	});
});
