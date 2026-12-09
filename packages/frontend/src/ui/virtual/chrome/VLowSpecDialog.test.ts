/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 低スペックの警告の窓（モック ui/low-spec-dialog.js 全部と index.html 1126〜1141 行の .ls-* の写し）。
// いつ出すか・選んだあとは data/low-spec-flow.ts。ここは DOM・印・フォーカス・窓の外の inert・消える動き・CSS。
// 窓の形と強いボタン「ほかの UI に切り替える」は、描き手の失敗の窓（VRendererFailed）と VLsWindow を分け合う（台帳の R30）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import locales from '../../../../../../locales/index.js';
import VLowSpecDialog from './VLowSpecDialog.vue';
import type { App } from 'vue';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[぀-ヿ㐀-鿿]/;

let app: App | undefined;
let host: HTMLElement;
const events: Array<[string, ...unknown[]]> = [];
/** 窓を出しているか（親の v-if の代わり） */
const shown = ref(true);

/** 窓と、その前に置いた外のボタン（窓の外は inert になる） */
async function mount(o: { calm?: boolean } = {}) {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const before = window.document.createElement('button');
	before.id = 'outside-focus';
	window.document.body.append(before);
	before.focus();
	app = createApp({
		render: () => [
			h('div', { id: 'outside' }),
			shown.value ? h(VLowSpecDialog, {
				calm: o.calm ?? false,
				onChoose: (c: string) => events.push(['choose', c]),
				onDone: () => events.push(['done']),
			}) : null,
		],
	});
	app.mount(host);
	await nextTick();
	return before;
}

const veil = () => host.querySelector<HTMLElement>(':scope > div.ls-veil')!;
const box = () => veil().querySelector<HTMLElement>(':scope > div.ls-box')!;
const buttons = () => [...box().querySelectorAll<HTMLButtonElement>('.ls-acts > button')];
/** 素の class 名だけ（CSS モジュールの名前を除く） */
const plain = (el: Element) => [...el.classList].filter(n => !n.startsWith('_')).join('.');

beforeEach(() => {
	updateI18n(locales['ja-JP']);
	events.length = 0;
	shown.value = true;
});
afterEach(() => {
	vi.useRealTimers();
	app?.unmount();
	app = undefined;
	host.remove();
	window.document.getElementById('outside-focus')?.remove();
});

describe('VLowSpecDialog（DOM と印）', () => {
	test('モックの入れ子と class：幕・ガラスの窓・注意の絵・題・説明・ボタン 2 つ', async () => {
		await mount();
		expect(plain(veil())).toBe('ls-veil');
		expect(plain(box())).toBe('ls-box.glass');
		expect([...box().children].map(plain)).toEqual(['ti.ti-alert-triangle.ls-icon', 'ls-title', 'ls-text', 'ls-acts']);
		expect([...box().children].map(el => el.tagName)).toEqual(['I', 'H2', 'P', 'DIV']);
		expect(box().querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
		expect(buttons().map(plain)).toEqual(['glass-btn.ls-switch', 'glass-btn.ls-stay']);
		expect(buttons().map(b => b.type)).toEqual(['button', 'button']);
	});

	test('題は「この UI はお使いの端末では非推奨です」、説明は「端末が不安定になるおそれがあります」（文末の「。」なし）。文節の塊ごとに折り返す', async () => {
		await mount();
		const b = box();
		expect(b.getAttribute('role')).toBe('alertdialog');
		expect(b.getAttribute('aria-modal')).toBe('true');
		const title = window.document.getElementById(b.getAttribute('aria-labelledby')!)!;
		const text = window.document.getElementById(b.getAttribute('aria-describedby')!)!;
		expect(title.tagName).toBe('H2');
		expect(title.textContent).toBe('この UI はお使いの端末では非推奨です');
		expect(text.textContent).toBe('端末が不安定になるおそれがあります');
		expect(text.textContent!.endsWith('。')).toBe(false);
		// モックの phrases(title, [...])・phrases(text, [...]) と同じ塊（塊の中では割らない）
		expect([...title.children].map(s => [s.tagName, plain(s), s.textContent])).toEqual([
			['SPAN', 'ls-ph', 'この UI は'], ['SPAN', 'ls-ph', 'お使いの端末では'], ['SPAN', 'ls-ph', '非推奨です'],
		]);
		expect([...text.children].map(s => [plain(s), s.textContent])).toEqual([['ls-ph', '端末が不安定になる'], ['ls-ph', 'おそれがあります']]);
		// 題の id はモックと同じ形（ls-title-N、説明は ls-title-N-text）
		expect(title.id).toMatch(/^ls-title-\d+$/);
		expect(text.id).toBe(`${title.id}-text`);
		expect(buttons().map(btn => btn.textContent)).toEqual(['ほかの UI に切り替える', 'このまま使う']);
	});

	test('英語の設定では字が en-US になり、塊の間に空白が入る（日本語は詰めたまま）', async () => {
		updateI18n(locales['en-US']);
		await mount();
		const title = box().querySelector('h2')!;
		expect(title.textContent).toBe('This UI is not recommended on your device');
		expect(box().querySelector('p')!.textContent).toBe('Your device may become unstable');
		expect(box().textContent).not.toMatch(JAPANESE);
		expect(buttons().map(btn => btn.textContent)).toEqual(['Switch to another UI', 'Keep using it']);
	});
});

describe('VLowSpecDialog（フォーカス・窓の外・キー）', () => {
	test('開くと強いボタンにフォーカス。窓の外は押せない。Tab は 2 つのボタンの間だけを回り、Esc では閉じない', async () => {
		await mount();
		const [go, stay] = buttons();
		expect(window.document.activeElement).toBe(go);
		expect(host.querySelector<HTMLElement>('#outside')!.inert).toBe(true);
		go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
		expect(window.document.activeElement).toBe(stay);
		stay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
		expect(window.document.activeElement).toBe(go);
		// 窓の中のキーは外へ出さない（景色の矢印・窓の Esc の受け手に届かない）
		const outer = vi.fn();
		window.addEventListener('keydown', outer);
		go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		window.removeEventListener('keydown', outer);
		expect(outer).not.toHaveBeenCalled();
		await nextTick();
		expect(events).toEqual([]);
		expect(plain(veil())).toBe('ls-veil');
	});

	test('「ほかの UI に切り替える」：choose(switch) を出して消え始め（leaving）、240ms のあとに done。窓の外を戻し、前の所へフォーカスを返す', async () => {
		vi.useFakeTimers();
		const before = await mount();
		buttons()[0].click();
		await nextTick();
		expect(events).toEqual([['choose', 'switch']]);
		expect(plain(veil())).toBe('ls-veil.leaving');
		expect(host.querySelector<HTMLElement>('#outside')!.inert).toBe(false);
		expect(window.document.activeElement).toBe(before);
		vi.advanceTimersByTime(239);
		expect(events).toEqual([['choose', 'switch']]);
		vi.advanceTimersByTime(1);
		expect(events).toEqual([['choose', 'switch'], ['done']]);
	});

	test('「このまま使う」：choose(stay)。消えている間に押しても、もう選ばない', async () => {
		vi.useFakeTimers();
		await mount();
		const [go, stay] = buttons();
		stay.click();
		go.click();
		stay.click();
		await nextTick();
		expect(events).toEqual([['choose', 'stay']]);
		vi.advanceTimersByTime(240);
		expect(events).toEqual([['choose', 'stay'], ['done']]);
	});

	test('動きを減らす設定（calm）：幕に calm を付け、消える動きを待たずに done', async () => {
		vi.useFakeTimers();
		await mount({ calm: true });
		expect(plain(veil())).toBe('ls-veil.calm');
		buttons()[1].click();
		vi.advanceTimersByTime(0);
		expect(events).toEqual([['choose', 'stay'], ['done']]);
	});

	test('選ぶ前に外されたら、窓の外を戻す。消え終わる前に外されたら、done を出さない', async () => {
		vi.useFakeTimers();
		await mount();
		shown.value = false;
		await nextTick();
		expect(host.querySelector<HTMLElement>('#outside')!.inert).toBe(false);
		shown.value = true;
		await nextTick();
		expect(host.querySelector<HTMLElement>('#outside')!.inert).toBe(true);
		buttons()[0].click();
		shown.value = false;
		await nextTick();
		vi.advanceTimersByTime(1000);
		expect(events).toEqual([['choose', 'switch']]);
	});
});

describe('VLowSpecDialog（CSS。モック index.html 1126〜1141 行）', () => {
	const shell = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VLsWindow.vue'), 'utf8');
	const own = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VLowSpecDialog.vue'), 'utf8');

	test('窓は起動の画面（z-index 50）の上の 60。絵・題・説明は中央揃え', () => {
		expect(shell).toContain('.ls-veil { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); background: rgba(10, 8, 7, .5); animation: ls-veil-in .3s ease; }');
		expect(shell).toContain('.ls-box { width: min(100%, 380px); display: grid; gap: 10px; text-align: center; padding: 22px 22px 18px; border-radius: 22px; color: var(--ink); animation: ls-box-in .4s cubic-bezier(.2, .8, .2, 1); }');
		expect(shell).toContain('.ls-icon { justify-self: center; font-size: 26px; color: #ffcf8a; line-height: 1; }');
		expect(shell).toContain('.ls-title { margin: 2px 0 0; font-size: 16px; font-weight: 700; line-height: 1.5; letter-spacing: .02em; }');
		expect(shell).toContain('.ls-text { margin: 0; font-size: 13px; line-height: 1.75; color: var(--ink-dim); }');
	});

	test('ボタン・消える動き・動きを減らす設定の規則はモックのまま。文節の塊は折り返さない', () => {
		for (const rule of [
			'.ls-veil.leaving { opacity: 0; transition: opacity .24s ease; pointer-events: none; }',
			'.ls-acts { display: grid; gap: 8px; margin-top: 8px; }',
			'.ls-acts .glass-btn { min-height: 42px; padding: 9px 16px; font-size: 13.5px; }',
			'.ls-switch { font-weight: 700; background: rgba(255, 217, 168, .2); border-color: rgba(255, 217, 168, .5); }',
			'.ls-acts .glass-btn:focus-visible { outline: 2px solid rgba(255, 217, 168, .8); outline-offset: 2px; }',
			'@keyframes ls-veil-in { from { opacity: 0; } }',
			'@keyframes ls-box-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }',
			'.ls-veil.calm, .ls-veil.calm .ls-box { animation: none; }',
			'@media (prefers-reduced-motion: reduce) { .ls-veil, .ls-box { animation: none; } .ls-veil.leaving { transition: none; } }',
		]) expect(shell).toContain(rule);
		expect(shell).toMatch(/:global\(html\.no-blur\) \.ls-box\.glass \{ background: linear-gradient\(160deg, rgba\(38, 42, 54, \.97\), rgba\(18, 21, 30, \.97\)\); \}/);
		expect(own).toContain('.ls-ph { display: inline-block; white-space: nowrap; }');
	});
});
