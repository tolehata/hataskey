/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋の追加メニューの板（モック ui/add-sheet.js と index.html 935〜949 行の写し）を、親の代わりの reactive な props で確かめる。
// 開け閉めの決まり（いつ開く・閉じる・選んだあと）は data/add-flow.ts。ここは DOM・印・フォーカス・CSS。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createApp, h, nextTick, reactive, shallowRef } from 'vue';
import locales from '../../../../../../locales/index.js';
import { addItems } from '../data/add-flow.js';
import VAddSheet from './VAddSheet.vue';
import type { App } from 'vue';
import type { VAddItem } from '../data/add-flow.js';
import { updateI18n } from '@/i18n.js';

const JAPANESE = /[぀-ヿ㐀-鿿]/;

const state = reactive({ open: false, focusBack: false });
const items = shallowRef<VAddItem[]>([]);
const events: Array<[string, ...unknown[]]> = [];
let app: App | undefined;
let host: HTMLElement;
let button: HTMLButtonElement;

async function mount() {
	host = window.document.createElement('div');
	host.id = 'v-chrome';
	window.document.body.append(host);
	button = window.document.createElement('button');
	app = createApp({
		render: () => h(VAddSheet, {
			open: state.open,
			items: items.value,
			focusBack: state.focusBack,
			button,
			onPick: (id: string) => events.push(['pick', id]),
			onClose: () => events.push(['close']),
		}),
	});
	app.mount(host);
	// ＋ は板のあと（モックは ＋ の前に幕と板を差し込む）
	host.append(button);
	await flush();
}

const flush = async () => {
	await nextTick();
	await nextTick();
};
const scrim = () => host.querySelector<HTMLButtonElement>(':scope > button.add-scrim')!;
const sheet = () => host.querySelector<HTMLElement>(':scope > div.add-sheet')!;
const rows = () => [...sheet().querySelectorAll<HTMLButtonElement>('.add-list > button.add-row')];
/** 素の class 名だけ（CSS モジュールの名前を除く） */
const plain = (el: Element) => [...el.classList].filter(n => !n.startsWith('_')).join('.');

beforeEach(() => {
	updateI18n(locales['ja-JP']);
	events.length = 0;
	Object.assign(state, { open: false, focusBack: false });
	items.value = addItems('cal');
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('VAddSheet：形（モック ui/add-sheet.js）', () => {
	test('幕と板を ＋ の前に置く。幕は閉じている間は押せず読まれない、板は inert で横のスワイプを受けない', async () => {
		await mount();
		expect([...host.children].map(plain)).toEqual(['add-scrim', 'add-sheet.glass', '']);
		const s = scrim();
		expect(s.type).toBe('button');
		expect(s.tabIndex).toBe(-1);
		expect(s.getAttribute('aria-label')).toBe('記録メニューを閉じる');
		expect(s.getAttribute('aria-hidden')).toBe('true');
		const box = sheet();
		expect(box.id).toBe('add-sheet');
		expect(box.getAttribute('role')).toBe('group');
		expect(box.getAttribute('aria-label')).toBe('記録する');
		expect(box.inert).toBe(true);
		expect(box.hasAttribute('data-swipe-ignore')).toBe(true);
		expect([...box.children].map(plain)).toEqual(['add-head', 'add-list']);
		const title = box.querySelector(':scope > .add-head > span.add-title')!;
		expect(title.textContent).toBe('記録する');
	});

	test('行は絵・太字の名前・小さな説明・›（今いるページの項目が先頭）', async () => {
		await mount();
		expect(rows().map(row => row.dataset.add)).toEqual(['event', 'todo', 'mood', 'meal', 'cooking', 'flower', 'note']);
		const row = rows()[0];
		expect(row.type).toBe('button');
		expect([...row.children].map(plain)).toEqual(['ti.ti-calendar-plus', 'add-copy', 'ti.ti-chevron-right']);
		expect(row.children[0].getAttribute('aria-hidden')).toBe('true');
		expect(row.children[2].getAttribute('aria-hidden')).toBe('true');
		const copy = row.querySelector('.add-copy')!;
		expect([...copy.children].map(node => node.tagName)).toEqual(['STRONG', 'SMALL']);
		expect(copy.querySelector('strong')!.textContent).toBe('予定を追加');
		expect(copy.querySelector('small')!.textContent).toBe('カレンダーに 1 件');
	});

	test('英語の設定では、題・幕の名前・行が日本語にならない', async () => {
		updateI18n(locales['en-US']);
		items.value = addItems('cal');
		await mount();
		expect(sheet().getAttribute('aria-label')).toBe('Record');
		expect(scrim().getAttribute('aria-label')).toBe('Close the record menu');
		expect(sheet().textContent).not.toMatch(JAPANESE);
	});
});

describe('VAddSheet：開け閉め', () => {
	test('開くと #v-chrome に add-open が付き、板が動き、幕が押せて読まれる。先頭の行にフォーカスが移る', async () => {
		await mount();
		state.open = true;
		await flush();
		expect(host.classList.contains('add-open')).toBe(true);
		expect(sheet().inert).toBe(false);
		expect(scrim().tabIndex).toBe(0);
		expect(scrim().getAttribute('aria-hidden')).toBe('false');
		expect(window.document.activeElement).toBe(rows()[0]);
	});

	test('閉じると印を戻す。フォーカスが板の中にあったら ＋ へ返す', async () => {
		await mount();
		state.open = true;
		await flush();
		state.open = false;
		await flush();
		expect(host.classList.contains('add-open')).toBe(false);
		expect(sheet().inert).toBe(true);
		expect(scrim().tabIndex).toBe(-1);
		expect(window.document.activeElement).toBe(button);
	});

	test('focusBack なら、フォーカスが板の外にあっても ＋ へ返す。そうでなければ動かさない', async () => {
		const other = window.document.createElement('input');
		window.document.body.append(other);
		await mount();
		state.open = true;
		await flush();
		other.focus();
		state.open = false;
		await flush();
		expect(window.document.activeElement).toBe(other);
		state.open = true;
		await flush();
		other.focus();
		state.focusBack = true;
		state.open = false;
		await flush();
		expect(window.document.activeElement).toBe(button);
		other.remove();
	});

	test('行を押すと pick、幕を押すと close。板の中の Esc は外へ伝えずに close', async () => {
		await mount();
		state.open = true;
		await flush();
		rows()[2].click();
		expect(events).toEqual([['pick', 'mood']]);
		scrim().click();
		expect(events.at(-1)).toEqual(['close']);
		let outside = 0;
		const listen = () => { outside++; };
		window.addEventListener('keydown', listen);
		rows()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		window.removeEventListener('keydown', listen);
		expect(events.at(-1)).toEqual(['close']);
		expect(events.length).toBe(3);
		expect(outside).toBe(0);
	});
});

describe('VAddSheet：CSS（モック index.html 935〜949 行）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VAddSheet.vue'), 'utf8');

	test('幕と板の位置・時間・イージング', () => {
		expect(src).toContain(':global(#v-chrome) > .add-scrim { position: absolute; inset: 0; z-index: 3; padding: 0; border: 0; background: rgba(4,6,12,.42); opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .2s, visibility .2s; }');
		expect(src).toContain(':global(#v-chrome) > .add-sheet { position: absolute; z-index: 3; right: max(14px, env(safe-area-inset-right)); bottom: calc(max(14px, env(safe-area-inset-bottom)) + 30px + 54px + 12px); width: min(440px, calc(100% - 28px)); max-height: calc(100% - 150px - env(safe-area-inset-bottom, 0px)); overflow: auto; overscroll-behavior: contain; border-radius: 28px; padding: 0; opacity: 0; visibility: hidden; pointer-events: none; transform: translateY(14px); transition: opacity .2s, transform .24s cubic-bezier(.2,0,0,1), visibility .24s; scrollbar-width: none; }');
		expect(src).toContain(':global(#v-chrome.add-open) > .add-scrim, :global(#v-chrome.add-open) > .add-sheet { opacity: 1; visibility: visible; pointer-events: auto; transform: none; }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { :global(#v-chrome) > .add-sheet { transform: none; } }');
	});

	test('＋ が板のすぐ右にあるとき（#v-chrome[data-post-placed]）は、＋ の右の縁にそろえて ＋ の上に開き、窓の中に収める。印がなければ今どおり右下', () => {
		expect(src).toContain(':global(#v-chrome[data-post-placed]) > .add-sheet { right: auto; left: clamp(14px, calc(var(--post-left) + 54px - min(440px, 100% - 28px)), calc(100% - min(440px, 100% - 28px) - 14px)); bottom: calc(var(--post-bottom) + 54px + 12px); max-height: calc(100% - var(--post-bottom) - 54px - 12px - 14px); }');
	});

	test('頭と行', () => {
		expect(src).toContain('.add-head { padding: 14px 18px 10px; border-bottom: 1px solid rgba(255,255,255,.12); }');
		expect(src).toContain('.add-title { font-size: 11.5px; font-weight: 800; letter-spacing: .08em; color: var(--ink-dim); }');
		expect(src).toContain('.add-row { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 13px; padding: 12px 18px; border: 0; border-bottom: 1px solid rgba(255,255,255,.07); background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .15s; }');
		expect(src).toContain('.add-row:last-child { border-bottom: 0; }');
		expect(src).toContain('.add-row:hover { background: rgba(255,190,120,.14); }');
		expect(src).toContain('.add-row:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }');
		expect(src).toContain('.add-row > :global(.ti):first-child { min-width: 24px; font-size: 21px; color: #ffc993; }');
		expect(src).toContain('.add-row > :global(.ti):last-child { font-size: 16px; color: var(--ink-dim); }');
		expect(src).toContain('.add-copy { flex: 1; min-width: 0; }');
		expect(src).toContain('.add-copy strong { display: block; font-size: 14px; font-weight: 800; }');
		expect(src).toContain('.add-copy small { display: block; margin-top: 2px; font-size: 11px; color: var(--ink-dim); }');
		expect(src).toContain('.glass { @include g.glass; }');
	});
});
