/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色の軽い押しでまわりを隠す決まり（createChromeHide。モック main.js 141〜161・1373〜1375・1399・1440 行）を、
// 窓の押し・キーと、手で切り替える「開いているもの」で確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POPUP_SELECTORS, createChromeHide } from './chrome-hide.js';

const root = window.document.documentElement;
const flags = { idle: false, popup: false, composing: false };
const made: Array<{ dispose(): void }> = [];
const added: HTMLElement[] = [];

function setup() {
	const hide = createChromeHide({ idle: () => flags.idle, popups: [() => flags.popup], composing: () => flags.composing });
	made.push(hide);
	return hide;
}

const press = (target: EventTarget = window.document.body) => target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
const key = () => window.document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
const hidden = () => root.classList.contains('chrome-hidden');
const quick = () => root.classList.contains('chrome-quick');
/** 押してから、景色の空いた所の押し（sceneTap）が届く */
const tap = (hide: ReturnType<typeof setup>, light = true) => {
	press();
	hide.sceneTap(light);
};

function addEl(html: string) {
	const box = window.document.createElement('div');
	box.innerHTML = html;
	window.document.body.append(box);
	added.push(box);
	return box;
}

beforeEach(() => {
	vi.useFakeTimers();
	Object.assign(flags, { idle: false, popup: false, composing: false });
});
afterEach(() => {
	for (const h of made.splice(0)) h.dispose();
	for (const el of added.splice(0)) el.remove();
	(window.document.activeElement as HTMLElement | null)?.blur?.();
	root.classList.remove('chrome-hidden', 'chrome-quick');
	vi.useRealTimers();
});

describe('隠す・戻す', () => {
	test('軽い押しで html に chrome-hidden を付け、chrome-quick を 300ms だけ付ける', () => {
		const hide = setup();
		tap(hide);
		expect(hidden()).toBe(true);
		expect(hide.hidden).toBe(true);
		expect(quick()).toBe(true);
		vi.advanceTimersByTime(299);
		expect(quick()).toBe(true);
		vi.advanceTimersByTime(1);
		expect(quick()).toBe(false);
	});

	test('軽くない押し（長い・動いた）では隠さない', () => {
		const hide = setup();
		tap(hide, false);
		expect(hidden()).toBe(false);
		expect(quick()).toBe(false);
	});

	test('隠している間は、どこを押しても戻す（その押しでは隠し直さない）', () => {
		const hide = setup();
		tap(hide);
		vi.advanceTimersByTime(300);
		press();
		expect(hidden()).toBe(false);
		expect(quick()).toBe(true);
		expect(hide.pressBusy).toBe(true);
		hide.sceneTap(true);
		expect(hidden()).toBe(false);
		// 次の押しは、また隠す
		tap(hide);
		expect(hidden()).toBe(true);
	});

	test('キーを押すと戻す', () => {
		const hide = setup();
		tap(hide);
		key();
		expect(hidden()).toBe(false);
	});

	test('同じ向きに切り替えるときは何もしない（chrome-quick も付け直さない）', () => {
		const hide = setup();
		hide.setHidden(false);
		expect(quick()).toBe(false);
		hide.setHidden(true);
		vi.advanceTimersByTime(300);
		hide.setHidden(true);
		expect(quick()).toBe(false);
	});
});

describe('押した瞬間に何かあれば、閉じる・起こすだけ（隠さない）', () => {
	test('薄れて眠っている（#v-chrome の idle）', () => {
		const hide = setup();
		flags.idle = true;
		tap(hide);
		expect(hidden()).toBe(false);
		expect(hide.pressBusy).toBe(true);
	});

	test('開いているもの（人の一覧・選び板など。popups のどれか）', () => {
		const hide = setup();
		flags.popup = true;
		tap(hide);
		expect(hidden()).toBe(false);
		// 押した瞬間で決める（押したあとに閉じても、その押しでは隠さない）
		flags.popup = false;
		hide.sceneTap(true);
		expect(hidden()).toBe(false);
		tap(hide);
		expect(hidden()).toBe(true);
	});

	test('右上の島の板・人のカード・投稿とプロフィールのカード・浮かぶ投稿欄の幕・ページを並べる画面・お知らせのダイアログ（モックの DOM）', () => {
		expect(POPUP_SELECTORS).toEqual(['#v-chrome .ni-sheet.on', '.person-card', '.note-card', '.pf-back', '.ring-ed', '.ann-dialog']);
		const hide = setup();
		for (const html of ['<div id="v-chrome"><div class="ni-sheet on"></div></div>', '<div class="person-card"></div>', '<div class="note-card"></div>', '<div class="pf-back"></div>', '<div class="ring-ed"></div>', '<div class="ann-dialog"></div>']) {
			const el = addEl(html);
			tap(hide);
			expect(hidden(), html).toBe(false);
			el.remove();
		}
		// 板を閉じている（on がない）島は数えない。浮かぶ通知・知らせで灯っている島（.notify-island.open）も数えない（モックの notifyUI.sheetOpen）
		addEl('<div id="v-chrome"><div class="notify-island open"><div class="ni-sheet"></div></div></div>');
		tap(hide);
		expect(hidden()).toBe(true);
	});

	test('popupOpen：今カードや板が開いているか（popups と DOM の見張り。Esc で臨時のページを閉じない条件にも使う）', () => {
		const hide = setup();
		expect(hide.popupOpen()).toBe(false);
		flags.popup = true;
		expect(hide.popupOpen()).toBe(true);
		flags.popup = false;
		const el = addEl('<div class="note-card"></div>');
		expect(hide.popupOpen()).toBe(true);
		el.remove();
		expect(hide.popupOpen()).toBe(false);
	});

	test('入力欄が開いている・書いている（フォーカスが入力欄・textarea・contentEditable）', () => {
		const hide = setup();
		flags.composing = true;
		tap(hide);
		expect(hidden()).toBe(false);
		flags.composing = false;
		for (const html of ['<input type="text">', '<textarea></textarea>', '<div contenteditable="true" tabindex="0"></div>']) {
			const box = addEl(html);
			const field = box.firstElementChild as HTMLElement;
			// happy-dom は contentEditable を属性から読まないことがあるので、ここで書く
			if (field.tagName === 'DIV') field.contentEditable = 'true';
			field.focus();
			expect(window.document.activeElement).toBe(field);
			tap(hide);
			expect(hidden(), html).toBe(false);
			field.blur();
		}
		tap(hide);
		expect(hidden()).toBe(true);
	});
});

test('dispose で html の class を外し、押し・キーを聞かなくなる', () => {
	const hide = setup();
	tap(hide);
	hide.dispose();
	expect(hidden()).toBe(false);
	expect(quick()).toBe(false);
	root.classList.add('chrome-hidden');
	press();
	key();
	expect(hidden()).toBe(true);
	vi.advanceTimersByTime(300);
	expect(quick()).toBe(false);
});

describe('景色の物（焚き火・人・カモメなど）の押しを止める判断（pressCloses）', () => {
	test('押した瞬間に、投稿欄が開いていれば true', () => {
		const hide = setup();
		flags.composing = true;
		press();
		expect(hide.pressCloses).toBe(true);
	});

	test('押した瞬間に、入力欄にフォーカスがあれば true', () => {
		const hide = setup();
		const box = addEl('<input id="w">');
		(box.querySelector('input') as HTMLInputElement).focus();
		press();
		expect(hide.pressCloses).toBe(true);
	});

	test('押した瞬間に、カードや板が開いていれば true（DOM で探すものも、popups も）', () => {
		const hide = setup();
		addEl('<div class="person-card"></div>');
		press();
		expect(hide.pressCloses).toBe(true);
		for (const el of added.splice(0)) el.remove();
		press();
		expect(hide.pressCloses).toBe(false);
		flags.popup = true;
		press();
		expect(hide.pressCloses).toBe(true);
	});

	test('火の選び板（tapExempt）だけが開いているときは数えない。ほかが開いていれば true', () => {
		const fire = { shown: true };
		const fireOpen = () => fire.shown;
		const hide = createChromeHide({ idle: () => false, popups: [fireOpen, () => flags.popup], tapExempt: [fireOpen], composing: () => flags.composing });
		made.push(hide);
		press();
		expect(hide.pressBusy).toBe(true);
		expect(hide.pressCloses).toBe(false);
		flags.popup = true;
		press();
		expect(hide.pressCloses).toBe(true);
	});

	test('隠している・薄れて眠っているだけなら false（その押しは焚き火などに届く）', () => {
		const hide = setup();
		flags.idle = true;
		press();
		expect(hide.pressBusy).toBe(true);
		expect(hide.pressCloses).toBe(false);
		flags.idle = false;
		hide.setHidden(true);
		press();
		expect(hide.pressBusy).toBe(true);
		expect(hide.pressCloses).toBe(false);
	});

	test('押した瞬間で決める（押したあとに閉じても、その押しは true のまま）', () => {
		const hide = setup();
		flags.composing = true;
		press();
		flags.composing = false;
		expect(hide.pressCloses).toBe(true);
		press();
		expect(hide.pressCloses).toBe(false);
	});
});
