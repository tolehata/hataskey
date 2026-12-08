/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 右上の砂時計と集中タイマーの板（VFocusTimer。モック ui/focus-timer-ui.js と index.html 109〜169 行）。
// VChrome の #focus の口に置き、板は右上の島の胴（openSheet）。記録は本物の utility/hatagoes-focus-timer.ts（hatagoes:state:<id>:focus-timer）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import locales from '../../../../../../locales/index.js';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_WORLD, createVActions, registerActions } from '../inject.js';
import VChrome from './VChrome.vue';
import VFocusTimer from './VFocusTimer.vue';
import type { App } from 'vue';
import type { VEmitter, VWorldEvents } from '../world-types.js';
import { updateI18n } from '@/i18n.js';
import { configureHatagoesFocusTimer, createHatagoesFocusTimer, hatagoesFocusTimerKey, readHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';

const mocks = vi.hoisted(() => ({ me: { id: 'me' } as { id: string } | null }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));

class FakeResizeObserver {
	public observe() {}
	public unobserve() {}
	public disconnect() {}
}

const JAPANESE = /[぀-ヿ㐀-鿿]/;
const T0 = new Date(2026, 11, 8, 9, 0, 0).getTime();

const events: string[] = [];
const toasts: string[] = [];
let app: App | undefined;
let host: HTMLElement;
let offToast: () => void;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	const actions = createVActions({ goToPage: () => true });
	app = createApp({
		render: () => h(VChrome, { calm: true }, {
			focus: () => h(VFocusTimer, { onDone: () => events.push('done'), onRecord: () => events.push('record') }),
		}),
	});
	app.provide(V_WORLD, { events: createEmitter<VWorldEvents>() } as { events: VEmitter<VWorldEvents> } as never);
	app.provide(V_ACTIONS, actions);
	app.mount(host);
	offToast = registerActions(actions, { toast: text => { toasts.push(text); } });
}

const chrome = () => host.querySelector<HTMLElement>('#v-chrome')!;
const btn = () => chrome().querySelector<HTMLButtonElement>('.top-right > button.focus-btn');
const box = () => chrome().querySelector<HTMLElement>('.ni-sheet')!;
const sheet = () => box().querySelector<HTMLElement>('.ns-rows > .fp-sheet');
const primary = () => sheet()!.querySelector<HTMLButtonElement>('.fp-acts > button.fp-primary')!;
const seg = (key: string) => sheet()!.querySelector<HTMLElement>(`.fp-seg[data-key="${key}"]`);
const segBtn = (key: string, text: string) => [...seg(key)!.querySelectorAll<HTMLButtonElement>('button.fp-seg-btn')].find(b => b.textContent === text)!;
const gear = () => box().querySelector<HTMLButtonElement>('.ns-tools > button')!;
const time = () => sheet()!.querySelector('.fp-dial > .fp-time')!.textContent;
/** 素の class 名だけ（CSS モジュールの名前を除く） */
const plain = (el: Element) => [...el.classList].filter(n => !n.startsWith('_')).join('.');
const stored = () => readHatagoesFocusTimer('me', Date.now());
const flush = async () => {
	for (let i = 0; i < 4; i++) await nextTick();
};
/** 時計を進め、描き直しを待つ */
const advance = async (ms: number) => {
	vi.advanceTimersByTime(ms);
	await flush();
};

beforeEach(() => {
	vi.useFakeTimers({ now: T0 });
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	updateI18n(locales['ja-JP']);
	mocks.me = { id: 'me' };
	window.localStorage.clear();
	events.length = 0;
	toasts.length = 0;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	offToast();
	host.remove();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('VFocusTimer：右上の砂時計', () => {
	test('右上の並び（焚き火へ戻るのあと）に絵のボタン。札と棒を持ち、名前は「Focus（集中タイマー）」', async () => {
		mount();
		await flush();
		const b = btn()!;
		expect(b).not.toBeNull();
		expect(plain(b.previousElementSibling!)).toContain('cap-home');
		expect(plain(b)).toBe('glass-btn.icon-btn.focus-btn');
		expect(b.type).toBe('button');
		expect(b.getAttribute('aria-haspopup')).toBe('dialog');
		expect(b.getAttribute('aria-label')).toBe('Focus（集中タイマー）');
		expect(b.title).toBe('Focus（集中タイマー）');
		expect([...b.children].map(plain)).toEqual(['ti.ti-hourglass', 'focus-btn-time', 'focus-btn-bar']);
		expect(b.children[0].getAttribute('aria-hidden')).toBe('true');
		expect(b.children[1].getAttribute('aria-hidden')).toBe('true');
	});

	test('ログインしていなければ出さない（記録は人ごと。既定の砂時計も出さない）', async () => {
		mocks.me = null;
		mount();
		await flush();
		expect(chrome().querySelector('.top-right .focus-btn')).toBeNull();
	});
});

describe('VFocusTimer：板（右上の島の胴）', () => {
	test('押すと島の胴が板になり、砂時計が × に変わる。頭は砂時計と「Focus」、歯車。フォーカスは開始へ', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		expect(box().getAttribute('aria-label')).toBe('集中タイマー');
		expect(btn()!.getAttribute('aria-expanded')).toBe('true');
		expect(btn()!.getAttribute('aria-label')).toBe('集中タイマーを閉じる');
		expect(btn()!.querySelector(':scope > .morph-x')).not.toBeNull();
		const title = box().querySelector('h2 > .fp-title')!;
		expect([...title.children].map(plain)).toEqual(['ti.ti-hourglass', '']);
		expect(title.children[1].textContent).toBe('Focus');
		const g = gear();
		expect(plain(g)).toBe('glass-btn.icon-btn.small');
		expect(g.getAttribute('aria-label')).toBe('集中と休憩の時間を変える');
		expect(g.getAttribute('aria-expanded')).toBe('false');
		expect(g.querySelector('i')!.className).toBe('ti ti-settings');
		expect(window.document.activeElement).toBe(primary());
		btn()!.click();
		await flush();
		expect(btn()!.getAttribute('aria-expanded')).toBe('false');
		expect(btn()!.getAttribute('aria-label')).toBe('Focus（集中タイマー）');
	});

	test('中身は文字盤（輪・残り・モード）と、モードの選び・開始・リセット（モックの renderPanel）', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		const s = sheet()!;
		expect([...s.children].map(plain)).toEqual(['fp-body']);
		const body = s.firstElementChild!;
		expect([...body.children].map(plain)).toEqual(['fp-dial.focus', 'fp-side']);
		const svg = body.querySelector('.fp-dial > svg')!;
		expect(svg.getAttribute('viewBox')).toBe('0 0 132 132');
		expect(svg.getAttribute('aria-hidden')).toBe('true');
		const [track, arc] = [...svg.children];
		expect(plain(track)).toBe('fr-track');
		expect(['cx', 'cy', 'r', 'fill', 'stroke-width'].map(k => track.getAttribute(k))).toEqual(['66', '66', '58', 'none', '7']);
		expect(plain(arc)).toBe('fr-arc');
		expect(['cx', 'cy', 'r', 'fill', 'stroke-width', 'stroke-linecap', 'stroke-dasharray', 'transform', 'stroke-dashoffset'].map(k => arc.getAttribute(k)))
			.toEqual(['66', '66', '58', 'none', '7', 'round', '364.4', 'rotate(-90 66 66)', '364.4']);
		const t = body.querySelector('.fp-dial > .fp-time')!;
		expect(t.textContent).toBe('25:00');
		expect(t.getAttribute('role')).toBe('timer');
		expect(t.getAttribute('aria-live')).toBe('off');
		expect(body.querySelector('.fp-dial > .fp-mode')!.textContent).toBe('集中');
		const side = body.querySelector('.fp-side')!;
		expect([...side.children].map(plain)).toEqual(['fp-seg', 'fp-acts']);
		const m = seg('mode')!;
		expect(m.getAttribute('role')).toBe('group');
		expect(m.getAttribute('aria-label')).toBe('モード');
		expect(m.style.getPropertyValue('--n')).toBe('2');
		expect([...m.children].map(plain)).toEqual(['fp-seg-thumb', 'fp-seg-btn', 'fp-seg-btn']);
		expect(m.children[0].getAttribute('aria-hidden')).toBe('true');
		expect([...m.querySelectorAll('button')].map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['集中', 'true'], ['休憩', 'false']]);
		expect(m.dataset.empty).toBe('false');
		const acts = side.querySelector('.fp-acts')!;
		expect([...acts.children].map(plain)).toEqual(['fp-primary', 'glass-btn.icon-btn.fp-reset']);
		expect([...primary().children].map(plain)).toEqual(['ti.ti-player-play', '']);
		expect(primary().textContent).toBe('Start');
		const reset = acts.children[1] as HTMLButtonElement;
		expect(reset.getAttribute('aria-label')).toBe('タイマーをリセット');
		expect(reset.title).toBe('リセット');
		expect(reset.querySelector('i')!.className).toBe('ti ti-refresh');
	});

	test('開始すると本物の記録に書き、板の数字と輪が進む。砂時計は残り時間の札（live）になり、名前に残りが入る', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		primary().click();
		await flush();
		expect(stored().status).toBe('running');
		expect(primary().textContent).toBe('Pause');
		expect(primary().querySelector('i')!.className).toBe('ti ti-player-pause');
		expect(sheet()!.querySelector('.fp-dial')!.classList.contains('running')).toBe(true);
		expect(btn()!.classList.contains('live')).toBe(true);
		await advance(61_000);
		expect(time()).toBe('23:59');
		const arc = sheet()!.querySelector('.fr-arc')!;
		expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeLessThan(364.4);
		// 開いている間は「閉じる」の名前のまま
		expect(btn()!.getAttribute('aria-label')).toBe('集中タイマーを閉じる');
		btn()!.click();
		await flush();
		expect(btn()!.getAttribute('aria-label')).toBe('Focus（集中 残り 23:59）');
		expect(btn()!.querySelector('.focus-btn-time')!.textContent).toBe('23:59');
		expect(Number(btn()!.style.getPropertyValue('--p'))).toBeCloseTo(61 / 1500, 3);
		await advance(1000);
		expect(btn()!.getAttribute('aria-label')).toBe('Focus（集中 残り 23:58）');
	});

	test('一時停止は paused の印と名前。リセットで今のモードの最初の時間へ戻し、札をしまう', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		primary().click();
		await advance(5000);
		primary().click();
		await flush();
		expect(stored().status).toBe('paused');
		expect(primary().textContent).toBe('Resume');
		expect(btn()!.classList.contains('paused')).toBe(true);
		btn()!.click();
		await flush();
		expect(btn()!.getAttribute('aria-label')).toBe('Focus（集中 残り 24:55・一時停止）');
		btn()!.click();
		await flush();
		sheet()!.querySelector<HTMLButtonElement>('.fp-reset')!.click();
		await flush();
		expect(stored().status).toBe('idle');
		expect(time()).toBe('25:00');
		expect(btn()!.classList.contains('live')).toBe(false);
	});

	test('モードを替えると、そのモードの最初の時間へ（つまみが滑る）。止まっている同じモードを選んでも何もしない', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		const before = window.localStorage.getItem(hatagoesFocusTimerKey('me')!);
		segBtn('mode', '集中').click();
		await flush();
		expect(window.localStorage.getItem(hatagoesFocusTimerKey('me')!)).toBe(before);
		segBtn('mode', '休憩').click();
		await flush();
		expect(stored().mode).toBe('break');
		expect(time()).toBe('05:00');
		expect(plain(sheet()!.querySelector('.fp-dial')!)).toBe('fp-dial.break');
		expect(sheet()!.querySelector('.fp-dial > .fp-mode')!.textContent).toBe('休憩');
		expect(seg('mode')!.querySelector<HTMLElement>('.fp-seg-thumb')!.style.transform).toBe('translateX(100%)');
		expect(segBtn('mode', '休憩').getAttribute('aria-pressed')).toBe('true');
		// 押したボタンにフォーカスが残る（描き直してもボタンは同じ）
		segBtn('mode', '休憩').focus();
		await advance(250);
		expect(window.document.activeElement).toBe(segBtn('mode', '休憩'));
	});

	test('歯車で長さの欄を出し、選ぶと本物の記録の長さを変える。動いている間は選べない。選べる中にない長さならつまみを出さない', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		gear().click();
		await flush();
		expect(gear().getAttribute('aria-expanded')).toBe('true');
		const lengths = sheet()!.querySelector('.fp-side > .fp-lengths')!;
		expect([...lengths.children].map(plain)).toEqual(['fp-len-label', 'fp-seg', 'fp-len-label', 'fp-seg']);
		expect(lengths.children[0].textContent).toBe('集中');
		expect(lengths.children[2].textContent).toBe('休憩');
		expect(seg('len-focus')!.getAttribute('aria-label')).toBe('集中する時間');
		expect(seg('len-break')!.getAttribute('aria-label')).toBe('休憩する時間');
		expect([...seg('len-focus')!.querySelectorAll('button')].map(b => b.textContent)).toEqual(['15分', '25分', '45分', '60分']);
		expect([...seg('len-break')!.querySelectorAll('button')].map(b => b.textContent)).toEqual(['5分', '10分', '15分', '20分']);
		expect(seg('len-focus')!.style.getPropertyValue('--n')).toBe('4');
		segBtn('len-focus', '45分').click();
		await flush();
		expect(stored().durationsMinutes.focus).toBe(45);
		expect(time()).toBe('45:00');
		primary().click();
		await flush();
		expect(segBtn('len-focus', '15分').disabled).toBe(true);
		app?.unmount();
		host.remove();
		writeHatagoesFocusTimer('me', configureHatagoesFocusTimer(createHatagoesFocusTimer(), { focus: 30, break: 5 }, T0), T0);
		mount();
		await flush();
		btn()!.click();
		await flush();
		gear().click();
		await flush();
		expect(seg('len-focus')!.dataset.empty).toBe('true');
	});

	test('Hatask（同じタブの板の中・別のタブ）で始めた集中も映す', async () => {
		mount();
		await flush();
		// 同じタブ（板の中の本物の Hatask が書いた）：storage の知らせは来ないので、記録を読み直して気づく
		writeHatagoesFocusTimer('me', startHatagoesFocusTimer(createHatagoesFocusTimer(), Date.now()), Date.now());
		await advance(250);
		expect(btn()!.classList.contains('live')).toBe(true);
		// 別のタブ：storage の知らせ
		writeHatagoesFocusTimer('me', createHatagoesFocusTimer('break'), Date.now());
		window.dispatchEvent(new StorageEvent('storage', { key: hatagoesFocusTimerKey('me') }));
		await flush();
		expect(btn()!.classList.contains('live')).toBe(false);
	});
});

describe('VFocusTimer：終わったとき', () => {
	test('集中が終わったら done を出して板を開き、記録するかを聞く。「記録する」で record、聞くのをしまう', async () => {
		mount();
		await flush();
		btn()!.click();
		await flush();
		primary().click();
		btn()!.click();
		await flush();
		await advance(25 * 60_000 + 300);
		expect(events).toEqual(['done']);
		expect(btn()!.getAttribute('aria-expanded')).toBe('true');
		const done = sheet()!.querySelector<HTMLElement>(':scope > .fp-done')!;
		expect(done.getAttribute('role')).toBe('status');
		expect([...done.children].map(plain)).toEqual(['fp-done-title', 'fp-done-ask', 'fp-done-actions']);
		expect(done.children[0].tagName).toBe('P');
		expect(done.children[0].textContent).toBe('25分の集中、おつかれさま。');
		expect(done.children[1].textContent).toBe('Hatady に記録しますか？');
		const [rec, later] = [...done.querySelectorAll<HTMLButtonElement>('.fp-done-actions > button')];
		expect([plain(rec), rec.textContent]).toEqual(['fp-primary', '記録する']);
		expect([plain(later), later.textContent]).toEqual(['fp-secondary', 'あとで']);
		rec.click();
		await flush();
		expect(events).toEqual(['done', 'record']);
		expect(sheet()!.querySelector('.fp-done')).toBeNull();
	});

	test('「あとで」は聞くのをしまうだけ', async () => {
		writeHatagoesFocusTimer('me', startHatagoesFocusTimer(configureHatagoesFocusTimer(createHatagoesFocusTimer(), { focus: 15, break: 5 }, T0), T0), T0);
		mount();
		await flush();
		await advance(15 * 60_000 + 300);
		expect(events).toEqual(['done']);
		const later = sheet()!.querySelector<HTMLButtonElement>('.fp-done .fp-secondary')!;
		expect(sheet()!.querySelector('.fp-done-title')!.textContent).toBe('15分の集中、おつかれさま。');
		later.click();
		await flush();
		expect(sheet()!.querySelector('.fp-done')).toBeNull();
		expect(events).toEqual(['done']);
	});

	test('休憩が終わったら知らせる（記録するかは聞かない）', async () => {
		writeHatagoesFocusTimer('me', startHatagoesFocusTimer(createHatagoesFocusTimer('break'), T0), T0);
		mount();
		await flush();
		await advance(5 * 60_000 + 300);
		expect(events).toEqual([]);
		expect(toasts).toEqual(['休憩が終わりました']);
	});
});

describe('VFocusTimer：英語の設定', () => {
	test('砂時計の名前・頭・中身・聞くのが日本語にならない', async () => {
		updateI18n(locales['en-US']);
		writeHatagoesFocusTimer('me', startHatagoesFocusTimer(createHatagoesFocusTimer(), T0), T0);
		mount();
		await flush();
		expect(btn()!.getAttribute('aria-label')).toBe('Focus (Focus, 25:00 left)');
		await advance(25 * 60_000 + 300);
		gear().click();
		await flush();
		expect(box().textContent).not.toMatch(JAPANESE);
		expect([...box().querySelectorAll('[aria-label]')].map(n => n.getAttribute('aria-label')).join(' ')).not.toMatch(JAPANESE);
		expect(btn()!.getAttribute('aria-label')).not.toMatch(JAPANESE);
	});
});

describe('VFocusTimer：CSS（モック index.html 109〜169 行）', () => {
	const src = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VFocusTimer.vue'), 'utf8');
	const segSrc = readFileSync(resolve(process.cwd(), 'src/ui/virtual/chrome/VFocusSeg.vue'), 'utf8');

	test('砂時計と札', () => {
		expect(src).toContain('.focus-btn { position: relative; overflow: hidden; transition: width .45s cubic-bezier(.2,.8,.2,1), padding .45s, background .3s; }');
		expect(src).toContain('.focus-btn :global(.ti) { transition: transform .6s ease; }');
		expect(src).toContain('.focus-btn.live :global(.ti):not(:global(.morph-x)) { color: var(--warm); animation: hourglass 6s ease-in-out infinite; }');
		expect(src).toContain('.focus-btn.live.paused :global(.ti):not(:global(.morph-x)) { animation: none; opacity: .7; }');
		expect(src).toContain('.focus-btn[aria-expanded="true"] :global(.ti):not(:global(.morph-x)) { animation: none; }');
		expect(src).toContain('.focus-btn.live[aria-expanded="true"] :is(.focus-btn-time, .focus-btn-bar), .focus-btn.live:not([aria-expanded="true"]) > :global(.morph-x) { display: none; }');
		expect(src).toContain('.focus-btn-time { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: .03em; display: none; }');
		expect(src).toContain('.focus-btn.live .focus-btn-time { display: inline; }');
		expect(src).toContain('.focus-btn-bar { position: absolute; left: 10px; right: 10px; bottom: 5px; height: 2px; border-radius: 1px; background: rgba(255,255,255,.12); display: none; }');
		expect(src).toContain('.focus-btn-bar::after { content: \'\'; position: absolute; inset: 0; width: calc(var(--p, 0) * 100%); border-radius: inherit; background: linear-gradient(90deg, #ffcf8a, #ff9a55); box-shadow: 0 0 6px rgba(255,160,80,.8); }');
		expect(src).toContain('.focus-btn.live .focus-btn-bar { display: block; }');
		expect(src).toContain('@keyframes hourglass { 0%, 70% { transform: rotate(0); } 85%, 100% { transform: rotate(180deg); } }');
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .focus-btn.live :global(.ti) { animation: none; } .focus-btn, .fr-arc { transition: none; } }');
	});

	test('板の中身', () => {
		expect(src).toContain('.fp-sheet { display: grid; gap: 12px; padding: 4px 14px 14px; container-type: inline-size; }');
		expect(src).toContain('.fp-title { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; letter-spacing: .08em; }');
		expect(src).toContain('.fp-body { display: grid; grid-template-columns: 132px 1fr; gap: 16px; align-items: center; }');
		expect(src).toContain('.fp-dial { position: relative; width: 132px; height: 132px; display: grid; place-items: center; }');
		expect(src).toContain('.fp-dial svg { position: absolute; inset: 0; width: 100%; height: 100%; }');
		expect(src).toContain('.fr-track { stroke: rgba(255,255,255,.1); }');
		expect(src).toContain('.fr-arc { stroke: #ffb46a; filter: drop-shadow(0 0 6px rgba(255,150,70,.55)); transition: stroke-dashoffset .3s linear, stroke .4s; }');
		expect(src).toContain('.fp-dial.break .fr-arc { stroke: var(--cool); filter: drop-shadow(0 0 6px rgba(140,220,255,.5)); }');
		expect(src).toContain('.fp-time { font-size: 30px; font-weight: 300; letter-spacing: .04em; font-variant-numeric: tabular-nums; margin-top: -10px; }');
		expect(src).toContain('.fp-mode { position: absolute; bottom: 34px; font-size: 11px; letter-spacing: .2em; color: var(--ink-dim); }');
		expect(src).toContain('.fp-dial.running .fp-time { text-shadow: 0 0 18px rgba(255,180,110,.35); }');
		expect(src).toContain('.fp-side { display: grid; gap: 10px; align-content: center; }');
		expect(src).toContain('.fp-primary:focus-visible, .fp-secondary:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }');
		expect(src).toContain('.fp-lengths { display: grid; gap: 6px; padding-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,.08); }');
		expect(src).toContain('.fp-len-label { font-size: 11px; color: var(--ink-dim); letter-spacing: .12em; }');
		expect(src).toContain('.fp-primary { font: inherit; font-size: 14px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 10px 16px; border-radius: 999px; border: 1px solid rgba(255,210,160,.5); color: #2a1406; background: linear-gradient(180deg, #ffd59a, #ffad5f); box-shadow: 0 6px 18px rgba(255,140,60,.28), inset 0 1px 0 rgba(255,255,255,.5); cursor: pointer; transition: transform .15s; }');
		expect(src).toContain('.fp-primary:active, .fp-secondary:active { transform: scale(.97); }');
		expect(src).toContain('.fp-acts { display: flex; gap: 8px; align-items: center; }');
		expect(src).toContain('.fp-acts .fp-primary { flex: 1 1 auto; }');
		expect(src).toContain('@container (max-width: 330px) { .fp-body { grid-template-columns: 116px minmax(0, 1fr); gap: 12px; } .fp-dial { width: 116px; height: 116px; } .fp-time { font-size: 27px; } .fp-mode { bottom: 29px; } }');
		expect(src).toContain('.fp-reset { width: 40px; height: 40px; }');
		expect(src).toContain('.fp-secondary { font: inherit; font-size: 13px; padding: 9px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.06); color: var(--ink); cursor: pointer; }');
		expect(src).toContain('.fp-done { border-radius: 16px; padding: 12px 14px; background: linear-gradient(160deg, rgba(255,200,140,.16), rgba(255,160,90,.06)); border: 1px solid rgba(255,200,140,.3); animation: rise .45s ease; }');
		expect(src).toContain('.fp-done p { margin: 0; }');
		expect(src).toContain('.fp-done-title { font-size: 14px; font-weight: 600; color: #ffe2bd; }');
		expect(src).toContain('.fp-done-ask { font-size: 12.5px; color: var(--ink-dim); margin-top: 3px !important; }');
		expect(src).toContain('.fp-done-actions { display: flex; gap: 8px; margin-top: 10px; }');
		expect(src).toContain('@media (max-width: 380px) { .fp-body { grid-template-columns: 1fr; justify-items: center; } .fp-side { width: 100%; } }');
	});

	test('つまみの選び（VFocusSeg）', () => {
		expect(segSrc).toContain('.fp-seg { position: relative; display: grid; grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr)); padding: 3px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); }');
		expect(segSrc).toContain('.fp-seg-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n, 2)); border-radius: 999px; background: linear-gradient(180deg, rgba(255,214,160,.28), rgba(255,160,90,.16)); border: 1px solid rgba(255,207,138,.45); pointer-events: none; transition: opacity .2s; }');
		expect(segSrc).toContain('.fp-seg[data-empty="true"] .fp-seg-thumb { opacity: 0; }');
		expect(segSrc).toContain('.fp-seg-btn { position: relative; z-index: 1; min-width: 0; font: inherit; font-size: 12.5px; color: var(--ink-dim); background: none; border: 0; border-radius: 999px; padding: 6px 4px; cursor: pointer; white-space: nowrap; transition: color .2s; }');
		expect(segSrc).toContain('.fp-seg-btn[aria-pressed="true"] { color: #ffe2bd; font-weight: 600; }');
		expect(segSrc).toContain('.fp-seg-btn:disabled { opacity: .4; cursor: default; }');
		expect(segSrc).toContain('.fp-seg-btn:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }');
		expect(segSrc).toContain('{ duration: 320, easing: \'cubic-bezier(.22,1,.36,1)\' }');
	});
});
