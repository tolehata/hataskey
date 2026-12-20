/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ページを並べる画面（モック ui/ring-editor.js と index.html 977〜987 行の写し）。
// 輪に出ているページは本物の「ホームを並べ替える」の点線の枠と帯（_v-reorder.scss）に縮小を入れて縦に並べ、帯をつかんで動かす（reorder-drag.ts）。
// 先頭（1F は焚き火・2F は書斎）はつかむ所も隠すボタンもない。足せるページ（隠したもの・もう 1 枚・新しい種類）は 2 列に並び、＋ で後ろに入る。
// 変えるのは下書きだけ。✓ で apply（変えたときだけ）と close、× で close。開け閉めとEsc は virtual.vue（data/ring-edit.ts）が持つ。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import locales from '../../../../../../locales/index.js';
import { glassSkinClass, realContentClass } from '../glass/index.js';
import { favoriteCardNames } from '../data/favorites-cards.js';
import VRingEditor from './VRingEditor.vue';
import type { App } from 'vue';
import type { VRingEditSession } from '../data/ring-edit.js';
import type { VFloor, VRingEntry } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

// タイムラインの絵（@/timelines.js）が読む、本物のアカウント・サーバー・設定
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/instance.js', () => ({ instance: { policies: {} } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {}, r: {} } }));

const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const RING: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	{ uid: 'favorites', kind: 'favorites', cards: null },
	{ uid: 'timeline', kind: 'timeline', tl: 'local' },
	{ uid: 'home', kind: 'home' },
];
const STUDY_RING: VRingEntry[] = [
	{ uid: 'study', kind: 'study' },
	{ uid: 'todo', kind: 'todo' },
	{ uid: 'cal', kind: 'cal' },
];
/** 16 枚の輪（焚き火・お気に入り 4・タイムライン 4・ホームのアプリ 6・Hatady） */
const FULL: VRingEntry[] = [
	{ uid: 'fire', kind: 'fire' },
	...['favorites', 'favorites-2', 'favorites-3', 'favorites-4'].map(uid => ({ uid, kind: 'favorites', cards: null })),
	...['timeline', 'timeline-2', 'timeline-3', 'timeline-4'].map((uid, i) => ({ uid, kind: 'timeline', tl: ['local', 'home', 'social', 'global'][i] })),
	...['home', 'cal', 'todo', 'mood', 'meal', 'flowers', 'hatady'].map(kind => ({ uid: kind, kind })),
];

const state = reactive({ session: null as VRingEditSession | null });
const events: Array<['apply', VRingEntry[]] | ['close']> = [];
let app: App | undefined;
let host: HTMLElement;
let serial = 0;

async function mount(ring: VRingEntry[] | null = RING, floor: VFloor = 1) {
	state.session = ring ? { ring, floor, serial: ++serial } : null;
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({ render: () => h(VRingEditor, { session: state.session, onApply: (next: VRingEntry[]) => events.push(['apply', next]), onClose: () => events.push(['close']) }) });
	app.mount(host);
	await flush();
}

const flush = async () => { for (let i = 0; i < 3; i++) await nextTick(); };
const panel = () => host.querySelector<HTMLElement>('.ring-ed');
const scrim = () => host.querySelector<HTMLElement>('.ring-ed-scrim');
const head = (cls: string) => host.querySelector<HTMLButtonElement>(`.re-head .${cls}`)!;
const slots = () => [...host.querySelectorAll<HTMLElement>('.re-rows > .home-slot')];
const slotUids = () => slots().map(s => s.dataset.uid);
const slot = (uid: string) => host.querySelector<HTMLElement>(`.re-rows > [data-uid="${uid}"]`)!;
const slotBtn = (uid: string, sel: string) => slot(uid).querySelector<HTMLButtonElement>(sel)!;
const adds = () => [...host.querySelectorAll<HTMLElement>('.re-tray > .re-add')];
const addItem = (kind: string) => host.querySelector<HTMLElement>(`.re-tray > [data-kind="${kind}"]`)!;
const text = (el: Element | null) => el?.textContent.trim() ?? '';

async function press(el: HTMLElement) {
	el.click();
	await flush();
}

beforeEach(() => {
	events.length = 0;
	state.session = null;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	updateI18n(locales['ja-JP']);
	vi.useRealTimers();
});

describe('VRingEditor：形', () => {
	test('閉じているときは何も描かない', async () => {
		await mount(null);
		expect(panel()).toBeNull();
		expect(scrim()).toBeNull();
	});

	test('幕と、真ん中のガラスの板（role=dialog・aria-modal・名前）。見出しは絵と字、右に × と ✓（絵のボタン）', async () => {
		await mount();
		expect(scrim()!.hasAttribute('data-swipe-ignore')).toBe(true);
		const p = panel()!;
		expect(p.classList.contains('panel')).toBe(true);
		expect(p.classList.contains('glass')).toBe(true);
		expect(p.getAttribute('role')).toBe('dialog');
		expect(p.getAttribute('aria-modal')).toBe('true');
		expect(p.getAttribute('aria-label')).toBe('ページを並べる');
		expect(p.hasAttribute('data-swipe-ignore')).toBe(true);
		// 幕と板は、手前の板の層の直下に置く（層の pointer-events: none を子が戻す）
		expect(scrim()!.parentElement).toBe(host);
		expect(p.parentElement).toBe(host);
		const title = p.querySelector('.re-head > .fp-title')!;
		expect(title.querySelector(':scope > i.ti.ti-layout-cards')?.getAttribute('aria-hidden')).toBe('true');
		expect(text(title)).toBe('ページを並べる');
		expect(head('re-cancel').getAttribute('aria-label')).toBe('やめる');
		expect(head('re-cancel').title).toBe('やめる');
		expect(head('re-cancel').classList.contains('glass-btn')).toBe(true);
		expect(head('re-cancel').classList.contains('icon-btn')).toBe(true);
		expect(head('re-cancel').querySelector('i.ti.ti-x')).not.toBeNull();
		expect(head('re-ok').getAttribute('aria-label')).toBe('決める');
		expect(head('re-ok').querySelector('i.ti.ti-check')).not.toBeNull();
		// 中身は暗い既定のテーマの値とガラスの層の中（モックは写しの外枠とガラスの層を Shadow DOM に入れていた）
		const inside = p.querySelector<HTMLElement>('.re-scroll > .re-host')!;
		expect(inside.classList.contains(glassSkinClass)).toBe(true);
		expect(inside.style.getPropertyValue('--MI_THEME-fg')).not.toBe('');
		// 中はモックでも写しの CSS で描いていた（Shadow DOM）ので、本物の部品の入れ物の印を付け、UI V の部品の土台を外す。頭の段は UI V の部品のまま
		expect(inside.classList.contains(realContentClass)).toBe(true);
		expect(p.querySelector('.re-head')!.closest(`.${realContentClass}`)).toBeNull();
		expect(inside.querySelector(':scope > .re')).not.toBeNull();
	});

	test('並びの字：見出し・最後のページの置き場・足せるページ・Tips', async () => {
		await mount();
		const caps = [...host.querySelectorAll('.re > .re-cap')].map(c => c.firstChild?.textContent);
		expect(caps).toEqual(['輪に出ているページ', '足せるページ']);
		expect(text(host.querySelector('.re > .re-note'))).toBe('最後のページは、焚き火の左どなりに並びます');
		const tip = host.querySelector('.re > .re-tip')!;
		expect(tip.querySelector(':scope > i.ti.ti-bulb')).not.toBeNull();
		expect(text(tip.querySelector('.re-tip-text > b'))).toBe('Tips');
		expect(text(tip.querySelector('.re-tip-text > span'))).toBe('ページの点を長く押しても、この画面を開けます');
		// 上限の字はふだん隠れている
		const full = host.querySelector<HTMLElement>('.re-cap > .re-full')!;
		expect(full.getAttribute('role')).toBe('status');
		expect(full.hidden).toBe(true);
		expect(text(full)).toBe('16 枚まで');
	});

	test('1F の輪の先頭は焚き火：つかむ所も隠すボタンもなく、「いつも最初」', async () => {
		await mount();
		expect(slotUids()).toEqual(['fire', 'favorites', 'timeline', 'home']);
		const fire = slot('fire');
		expect(fire.hasAttribute('data-fixed')).toBe(true);
		expect(fire.dataset.editing).toBe('true');
		const bar = fire.querySelector<HTMLElement>('.home-slot-head > .card-bar')!;
		expect(bar.querySelector(':scope > i.ti.ti-campfire.re-lead')).not.toBeNull();
		expect(bar.querySelector('.ti-grip-vertical')).toBeNull();
		expect(bar.querySelectorAll('button')).toHaveLength(0);
		expect(text(bar.querySelector('.card-bar-label'))).toBe('焚き火');
		expect(text(bar.querySelector('.re-fixed'))).toBe('いつも最初');
		const thumb = fire.querySelector('.home-slot-body > .re-thumb')!;
		expect(thumb.classList.contains('fire')).toBe(true);
		expect(thumb.querySelector('i.ti.ti-campfire.re-big')).not.toBeNull();
	});

	test('2F の輪の先頭は書斎（最後のページの置き場の字も書斎）', async () => {
		await mount(STUDY_RING, 2);
		const study = slot('study');
		expect(study.hasAttribute('data-fixed')).toBe(true);
		expect(study.querySelector('.card-bar > i.ti.ti-books.re-lead')).not.toBeNull();
		expect(study.querySelectorAll('button')).toHaveLength(0);
		expect(text(study.querySelector('.card-bar-label'))).toBe('書斎');
		expect(text(host.querySelector('.re-note'))).toBe('最後のページは、書斎の左どなりに並びます');
	});

	test('3F の先頭は空中庭園。1F と同じ uid でも焚き火の絵や説明を出さない', async () => {
		await mount(RING, 3);
		const anchor = slot('fire');
		expect(anchor.hasAttribute('data-fixed')).toBe(true);
		expect(anchor.querySelectorAll('button')).toHaveLength(0);
		expect(anchor.querySelectorAll('.ti-plant-2')).toHaveLength(2);
		expect(text(anchor.querySelector('.card-bar-label'))).toBe('空中庭園');
		expect(text(host.querySelector('.re-note'))).toBe('最後のページは、空中庭園の左どなりに並びます');
	});

	test('ほかのページの帯：つまみ・名前・前へ・後ろへ・隠す。先頭のすぐ後ろは前へ行けず、最後は後ろへ行けない', async () => {
		await mount();
		const bar = slot('favorites').querySelector<HTMLElement>('.card-bar')!;
		expect(bar.hasAttribute('data-home-card-bar')).toBe(true);
		expect(bar.querySelector(':scope > i.ti.ti-grip-vertical')).not.toBeNull();
		expect(text(bar.querySelector('.card-bar-label'))).toBe('お気に入り');
		const btns = [...bar.querySelectorAll<HTMLButtonElement>('button.card-bar-move')];
		expect(btns.map(b => b.getAttribute('aria-label'))).toEqual(['お気に入りを前へ', 'お気に入りを後ろへ', 'お気に入りを隠す']);
		expect(btns.map(b => b.querySelector('i')!.className)).toEqual(['ti ti-arrow-up', 'ti ti-arrow-down', 'ti ti-minus']);
		expect(btns.map(b => b.type)).toEqual(['button', 'button', 'button']);
		expect(btns.map(b => b.disabled)).toEqual([true, false, false]);
		expect(slotBtn('timeline', '[data-move="up"]').disabled).toBe(false);
		expect(slotBtn('home', '[data-move="down"]').disabled).toBe(true);
		expect(text(slot('timeline').querySelector('.card-bar-label'))).toBe('タイムライン（ローカル）');
	});

	test('縮小の絵（写真は持たない）：種類の絵と札。タイムラインは種類の名前、お気に入りは選んだカードの名前', async () => {
		await mount([...RING, { uid: 'favorites-2', kind: 'favorites', cards: ['todo', 'calendar', 'feeling', 'flowers', 'stats'] }]);
		const chips = (uid: string) => [...slot(uid).querySelectorAll('.re-thumb > .re-chips > .re-chip')].map(text);
		expect(slot('timeline').querySelector('.re-thumb > i.ti.ti-planet.re-big')).not.toBeNull();
		expect(chips('timeline')).toEqual(['ローカル']);
		expect(slot('favorites').querySelector('.re-thumb > i.ti.ti-star.re-big')).not.toBeNull();
		expect(chips('favorites')).toEqual(favoriteCardNames(null));
		expect(chips('favorites-2')).toEqual(favoriteCardNames(['todo', 'calendar', 'feeling', 'flowers', 'stats']).slice(0, 4));
		expect(slot('home').querySelector('.re-thumb > i.ti.ti-home.re-big')).not.toBeNull();
		expect(slot('home').querySelector('.re-chips')).toBeNull();
		expect(slot('home').querySelector('.re-thumb')!.classList.contains('fire')).toBe(false);
	});

	test('足せるページ：隠したもの → もう 1 枚 → 新しい種類（Hatady・HataFeed・通知も）。名前・印・＋、縮小は絵だけ', async () => {
		await mount();
		expect(adds().map(a => a.dataset.kind)).toEqual(['cal', 'todo', 'mood', 'meal', 'flowers', 'favorites', 'timeline', 'hatady', 'hatafeed', 'notifications']);
		const why = (kind: string) => text(addItem(kind).querySelector('.card-bar > .re-why'));
		expect([why('cal'), why('favorites'), why('hatady')]).toEqual(['隠したページ', 'もう 1 枚', '新しい']);
		const cal = addItem('cal');
		expect(cal.getAttribute('aria-disabled')).toBe('false');
		expect(text(cal.querySelector('.card-bar > .card-bar-label'))).toBe('カレンダー');
		const plus = cal.querySelector<HTMLButtonElement>('.card-bar > button.card-bar-move[data-add="cal"]')!;
		expect(plus.getAttribute('aria-label')).toBe('カレンダーを足す');
		expect(plus.querySelector('i')!.className).toBe('ti ti-plus');
		expect(cal.querySelector(':scope > .re-thumb > i.ti.ti-calendar.re-big')).not.toBeNull();
		expect(addItem('favorites').querySelector('.re-chips')).toBeNull();
		// 1F に書斎は足せない
		expect(addItem('study')).toBeNull();
	});

	test('2F に焚き火は足せない（2F の既定の輪の隠したものと、新しい種類）', async () => {
		await mount(STUDY_RING, 2);
		expect(adds().map(a => a.dataset.kind)).toEqual(['hatady', 'hatafeed', 'notifications']);
		expect(addItem('fire')).toBeNull();
		expect(text(addItem('hatady').querySelector('.re-why'))).toBe('隠したページ');
	});
});

describe('VRingEditor：下書きを変える', () => {
	test('開くと、焚き火の次の枠の押せる最初のボタン（後ろへ）にフォーカス', async () => {
		await mount();
		expect(window.document.activeElement).toBe(slotBtn('favorites', '[data-move="down"]'));
	});

	test('後ろへ・前へ：動かしたら同じボタンへフォーカスを戻し、押せなくなったら押せるボタンへ', async () => {
		await mount();
		await press(slotBtn('favorites', '[data-move="down"]'));
		expect(slotUids()).toEqual(['fire', 'timeline', 'favorites', 'home']);
		expect(window.document.activeElement).toBe(slotBtn('favorites', '[data-move="down"]'));
		await press(slotBtn('favorites', '[data-move="down"]'));
		expect(slotUids()).toEqual(['fire', 'timeline', 'home', 'favorites']);
		// 最後になって後ろへは押せないので、押せる最初のボタン（前へ）
		expect(window.document.activeElement).toBe(slotBtn('favorites', '[data-move="up"]'));
		await press(slotBtn('timeline', '[data-move="up"]'));
		expect(slotUids()).toEqual(['fire', 'timeline', 'home', 'favorites']);
		expect(events).toEqual([]);
	});

	test('隠すと、足せるページへ移り、フォーカスは次の枠の −（なければ前の枠の −、それもなければ足せるページの ＋）', async () => {
		await mount();
		await press(slotBtn('favorites', '[data-remove]'));
		expect(slotUids()).toEqual(['fire', 'timeline', 'home']);
		expect(addItem('favorites')).not.toBeNull();
		expect(text(addItem('favorites').querySelector('.re-why'))).toBe('隠したページ');
		expect(window.document.activeElement).toBe(slotBtn('timeline', '[data-remove]'));
		await press(slotBtn('home', '[data-remove]'));
		expect(window.document.activeElement).toBe(slotBtn('timeline', '[data-remove]'));
		await press(slotBtn('timeline', '[data-remove]'));
		expect(slotUids()).toEqual(['fire']);
		expect(window.document.activeElement).toBe(adds()[0].querySelector('[data-add]'));
	});

	test('＋ で後ろに入り、入った枠の − にフォーカス。もう 1 枚は番号付きの名前で、新しい種類は足すと足せるページから消える', async () => {
		await mount();
		await press(addItem('hatady').querySelector<HTMLButtonElement>('[data-add]')!);
		expect(slotUids()).toEqual(['fire', 'favorites', 'timeline', 'home', 'hatady']);
		expect(window.document.activeElement).toBe(slotBtn('hatady', '[data-remove]'));
		expect(addItem('hatady')).toBeNull();
		// 札のどこを押しても入る
		await press(addItem('favorites'));
		expect(slotUids()).toEqual(['fire', 'favorites', 'timeline', 'home', 'hatady', 'favorites-2']);
		expect(text(slot('favorites-2').querySelector('.card-bar-label'))).toBe('お気に入り 2');
		await press(addItem('timeline'));
		expect(text(slot('timeline-2').querySelector('.card-bar-label'))).toBe('タイムライン（ホーム）');
	});

	test('帯をつかんで動かす。先頭（焚き火）より前へは入らない', async () => {
		await mount();
		const drag = async (uid: string, y: number) => {
			const bar = slot(uid).querySelector<HTMLElement>('.card-bar')!;
			bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientY: 0 }));
			expect(slot(uid).hasAttribute('data-dragging')).toBe(true);
			bar.dispatchEvent(new PointerEvent('pointermove', { clientY: y }));
			bar.dispatchEvent(new PointerEvent('pointerup', {}));
			await flush();
		};
		// 枠の大きさはどれも 0 なので、下へ動かせば最後、上へ動かせば先頭の次まで
		await drag('favorites', 50);
		expect(slotUids()).toEqual(['fire', 'timeline', 'home', 'favorites']);
		expect(window.document.activeElement).toBe(slotBtn('favorites', '[data-move="up"]'));
		await drag('home', -50);
		expect(slotUids()).toEqual(['fire', 'home', 'timeline', 'favorites']);
		// 焚き火の帯はつかめない
		slot('fire').querySelector<HTMLElement>('.card-bar')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientY: 0 }));
		expect(slot('fire').hasAttribute('data-dragging')).toBe(false);
	});

	test('上限（16 枚）に届くと、足すボタンはなく「16 枚まで並べられます」、見出しの右に「16 枚まで」', async () => {
		await mount(FULL.slice(0, 15));
		const full = host.querySelector<HTMLElement>('.re-full')!;
		expect(full.hidden).toBe(true);
		expect(adds().every(a => a.getAttribute('aria-disabled') === 'false')).toBe(true);
		await press(addItem('hatafeed').querySelector<HTMLButtonElement>('[data-add]')!);
		expect(slots()).toHaveLength(16);
		expect(full.hidden).toBe(false);
		expect(host.querySelectorAll('.re-tray [data-add]:not(:disabled)')).toHaveLength(0);
		expect(text(host.querySelector('.re-tray > .re-empty'))).toBe('16 枚まで並べられます');
	});

	test('足せるページがないときの字', async () => {
		await mount(STUDY_RING.concat(['hatady', 'hatafeed', 'notifications'].map(kind => ({ uid: kind, kind }))), 2);
		expect(adds()).toHaveLength(0);
		expect(text(host.querySelector('.re-tray > .re-empty'))).toBe('足せるページはありません');
		expect(host.querySelector<HTMLElement>('.re-full')!.hidden).toBe(true);
	});
});

describe('VRingEditor：決める・やめる・消える', () => {
	test('✓：変えていれば下書きを apply してから close。変えていなければ close だけ', async () => {
		await mount();
		await press(head('re-ok'));
		expect(events).toEqual([['close']]);
		events.length = 0;
		await press(slotBtn('home', '[data-remove]'));
		await press(head('re-ok'));
		expect(events).toEqual([['apply', [RING[0], RING[1], RING[2]]], ['close']]);
	});

	test('× は close だけ（下書きは捨てる）', async () => {
		await mount();
		await press(slotBtn('home', '[data-remove]'));
		await press(head('re-cancel'));
		expect(events).toEqual([['close']]);
	});

	test('閉じたら（session が null）、消える動き（closing）の 220ms のあとに外す。開き直すと新しい下書き', async () => {
		vi.useFakeTimers();
		await mount();
		await press(slotBtn('home', '[data-remove]'));
		state.session = null;
		await flush();
		expect(panel()!.classList.contains('closing')).toBe(true);
		expect(scrim()!.classList.contains('closing')).toBe(true);
		vi.advanceTimersByTime(219);
		await flush();
		expect(panel()).not.toBeNull();
		vi.advanceTimersByTime(1);
		await flush();
		expect(panel()).toBeNull();
		expect(scrim()).toBeNull();
		state.session = { ring: RING, floor: 1, serial: ++serial };
		await flush();
		expect(panel()!.classList.contains('closing')).toBe(false);
		expect(slotUids()).toEqual(['fire', 'favorites', 'timeline', 'home']);
	});

	test('消えている途中に開き直しても、外さずに新しい画面を出す', async () => {
		vi.useFakeTimers();
		await mount();
		state.session = null;
		await flush();
		state.session = { ring: STUDY_RING, floor: 2, serial: ++serial };
		await flush();
		vi.advanceTimersByTime(500);
		await flush();
		expect(panel()!.classList.contains('closing')).toBe(false);
		expect(slotUids()).toEqual(['study', 'todo', 'cal']);
	});
});

describe('VRingEditor：英語の設定', () => {
	test('種類の名前・見出し・印が日本語にならない', async () => {
		updateI18n(locales['en-US']);
		await mount();
		expect(panel()!.getAttribute('aria-label')).toBe('Arrange pages');
		const labels = [...host.querySelectorAll('.card-bar-label')].map(text);
		expect(labels).toEqual(['Campfire', 'Favorite', 'Timeline (Local)', 'Home', 'Calendar', 'ToDo', 'Mood', 'Meals', 'Flowers', 'Favorite', 'Timeline', 'Hatady', 'HataFeed', 'Notifications']);
		expect(slotBtn('favorites', '[data-move="down"]').getAttribute('aria-label')).toBe('Move Favorite later');
		expect(text(host.querySelector('.re-note'))).toBe('The last page sits just to the left of Campfire');
		// お気に入りの札（本物のホームのカードの名前。HATASK_HOME_SLOTS は読み込んだときの言葉で名前を持つ）は除いて見る
		const clone = panel()!.cloneNode(true) as HTMLElement;
		for (const chip of clone.querySelectorAll('.re-chip')) chip.remove();
		expect(clone.textContent).not.toMatch(JAPANESE);
		expect([...panel()!.querySelectorAll('[aria-label]')].map(node => node.getAttribute('aria-label')).join(' ')).not.toMatch(JAPANESE);
	});
});

describe('VRingEditor：CSS（モック ring-editor.js の RE_CSS・index.html 977〜987 行）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VRingEditor.vue'), 'utf8');

	test('幕と板と見出しの値・時間・イージング', () => {
		expect(src).toContain('.ring-ed-scrim { position: absolute; inset: 0; z-index: 35; background: radial-gradient(120% 90% at 50% 40%, rgba(8,10,16,.25), rgba(8,10,16,.6)); animation: fade-in .3s ease; }');
		expect(src).toContain('.ring-ed-scrim.closing { animation: fade-out .22s ease forwards; }');
		expect(src).toContain('.ring-ed { position: absolute; z-index: 36; left: 50%; top: 50%; width: min(560px, calc(100vw - 24px)); height: min(860px, calc(100dvh - max(24px, env(safe-area-inset-top)) - max(24px, env(safe-area-inset-bottom)))); transform: translate(-50%, -50%); display: grid; grid-template-rows: auto minmax(0, 1fr); padding: 0; overflow: hidden; border-radius: 26px; animation: pf-in .45s cubic-bezier(.2,.8,.2,1); }');
		expect(src).toContain('.ring-ed.closing { animation: pf-out .22s ease forwards; }');
		expect(src).toContain('.re-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 12px 10px 18px; border-bottom: 1px solid rgba(255,255,255,.08); }');
		expect(src).toContain('.ring-ed .re-ok, :global(html.no-blur) .ring-ed .re-ok { color: #2a1a0e; background: linear-gradient(#ffd9a8, #ffb878); border-color: rgba(255, 226, 190, .7); box-shadow: 0 0 16px rgba(255, 170, 90, .35); }');
		expect(src).toContain('.re-scroll { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 14px 0; scrollbar-width: thin; }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .ring-ed, .ring-ed-scrim { animation: none; } }');
		expect(src).toMatch(/@include g\.keyframes-pf-in;[\s\S]*@include g\.keyframes-pf-out;/);
	});

	test('並べ替えの枠と縮小・足せるページの値', () => {
		expect(src).toContain('@include r.kit;');
		expect(src).toContain('.re-rows > .home-slot { background: color-mix(in srgb, var(--hl-bg) 35%, transparent); transition: transform .22s cubic-bezier(.2,.75,.2,1), box-shadow .22s, opacity .2s; }');
		expect(src).toContain('.re-rows > .home-slot[data-fixed] { border-style: solid; border-color: color-mix(in srgb, var(--hl-accent) 45%, var(--hl-line2)); }');
		expect(src).toContain('.re-thumb.fire { background: radial-gradient(90% 120% at 50% 110%, rgba(255,140,60,.5), transparent 60%), linear-gradient(160deg, #1a1410, #0d0b0a); }');
		expect(src).toContain('.re-tray { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }');
		expect(src).toContain('.re-add[aria-disabled=true] { opacity: .45; cursor: default; transform: none; }');
		expect(src).toContain('.re-add .re-thumb { height: 56px; border-radius: 12px; }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .re-rows > .home-slot, .re-add { transition: none; } }');
	});
});
