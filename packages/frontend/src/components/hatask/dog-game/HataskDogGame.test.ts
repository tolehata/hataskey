/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const mocks = vi.hoisted(() => ({
	api: vi.fn(async (endpoint: string) => endpoint === 'i/registry/get' ? { best: 3, machReached: false, plays: 1 } : undefined),
	claim: vi.fn(),
	speed: vi.fn(() => 0),
}));
vi.mock('@/os.js', () => ({ claimZIndex: () => 3000000 }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/achievements.js', () => ({ claimAchievement: mocks.claim }));
// 犬は止めておく（追いかけで結果が揺れないように）。捕まるのは矢印を犬に重ねたときだけ
vi.mock('@/utility/hatask-dog-game.js', async importOriginal => ({ ...await importOriginal<typeof import('@/utility/hatask-dog-game.js')>(), dogSpeed: mocks.speed }));

import HataskDogGame from '@/components/hatask/dog-game/HataskDogGame.vue';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

let cleanup: (() => void) | undefined;
beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'performance', 'Date'] }); });
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); vi.restoreAllMocks(); mocks.api.mockClear(); mocks.claim.mockClear(); window.document.body.innerHTML = ''; });

// 犬は (300, 300) から画面の真ん中（1024×768 の 512, 384）へ 320px 飛び出して止まる → 約 (597, 418)
const ORIGIN = { x: 300, y: 300 };
const DOG = { x: 597, y: 418 };

function makeHome(options: { buttons?: number; cardRect?: DOMRect; accent?: string } = {}) {
	const home = window.document.createElement('div');
	home.className = 'hg-new-home';
	home.style.setProperty('--hl-panel', 'rgb(1, 2, 3)');
	if (options.accent) home.style.setProperty('--hl-accent', options.accent);
	const main = window.document.createElement('div');
	main.setAttribute('data-hatask-home-main', '');
	const section = window.document.createElement('section');
	const card = window.document.createElement('div');
	card.style.transform = 'translateX(1px)';
	card.getBoundingClientRect = () => options.cardRect ?? rect(40, 40, 120, 120);
	section.append(card);
	const buttons: HTMLButtonElement[] = [];
	for (let i = 0; i < (options.buttons ?? 1); i++) {
		const button = window.document.createElement('button');
		button.textContent = `b${i}`;
		button.getBoundingClientRect = () => rect(900 + i * 60 - (i ? 0 : 0), 500 + i * 100, 40, 40);
		button.onclick = vi.fn();
		card.append(button);
		buttons.push(button);
	}
	main.append(section);
	home.append(main);
	window.document.body.append(home);
	return { home, card, buttons };
}

function mount(home: HTMLElement) {
	const closed = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataskDogGame, { home, origin: ORIGIN, onClosed: closed }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	const root = () => window.document.querySelector<HTMLElement>('[data-hatask-dog-game]')!;
	return { closed, root };
}

async function advance(ms: number) {
	vi.advanceTimersByTime(ms);
	for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); }
}

function pointer(root: HTMLElement, type: 'pointermove' | 'pointerdown', x: number, y: number) {
	root.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
}

const score = () => window.document.querySelector('[data-dog-score]')?.textContent;

// 光っている輪のまん中を押す（目標がどのボタンになっても押せるように）
function pressRing(root: HTMLElement) {
	const ring = window.document.querySelector<HTMLElement>('[data-dog-ring]')!;
	const left = parseFloat(ring.style.left), top = parseFloat(ring.style.top);
	pointer(root, 'pointerdown', left + parseFloat(ring.style.width) / 2, top + parseFloat(ring.style.height) / 2);
}

const result = () => window.document.querySelector('[role="dialog"][aria-label="犬の隠しゲームの結果"]');
// 直す演出（犬 1.8 秒・カード 0.9 秒）が終わるまで
const RESTORE = 2400;
// 目印が次のボタンへ移り終わるまで（0.42 秒）
const GLIDE = 500;
const ringRect = () => { const ring = window.document.querySelector<HTMLElement>('[data-dog-ring]')!; return { left: parseFloat(ring.style.left), top: parseFloat(ring.style.top), width: parseFloat(ring.style.width), height: parseFloat(ring.style.height) }; };

// 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md)
describe('犬の隠しゲームの遊び場', () => {
	test('開くと画面いっぱいの層ができ、テーマの色をホームから写す', async () => {
		const { home } = makeHome();
		const { root } = mount(home);
		await advance(0);
		expect(root()).not.toBeNull();
		expect(root().getAttribute('style')).toContain('--hl-panel: rgb(1, 2, 3)');
	});

	test('目標のボタンを押すと点が入り、ボタン本来の click は呼ばれない', async () => {
		const { home, buttons } = makeHome();
		const { root } = mount(home);
		await advance(900);
		expect(window.document.querySelector('[data-dog-ring]')).not.toBeNull();
		pointer(root(), 'pointerdown', 920, 520);
		await advance(16);
		expect(score()).toBe('1');
		buttons[0].click();
		expect(buttons[0].onclick).not.toHaveBeenCalled();
	});

	test('Esc 以外のキーは止め（後ろのリスナーに届かない）、Esc で終わる', async () => {
		const { home } = makeHome();
		const { root } = mount(home);
		await advance(900);
		const behind = vi.fn();
		window.addEventListener('keydown', behind);
		try {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
			expect(behind).not.toHaveBeenCalled();
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await advance(RESTORE);
			expect(result()).not.toBeNull();
			expect(root().getAttribute('data-phase')).toBe('result');
		} finally {
			window.removeEventListener('keydown', behind);
		}
	});

	test('犬の近くのカードは散らかり、捕まると直す演出のあと結果の札。transform は開く前の値に戻る', async () => {
		// 乱数を 1 に固定：散らかしは1回ごとに +0.5°（上限 1.5° の 1/3）
		vi.spyOn(Math, 'random').mockReturnValue(1);
		const { home, card } = makeHome({ cardRect: rect(DOG.x - 40, DOG.y - 40, 80, 80) });
		const { root } = mount(home);
		await advance(900);
		pointer(root(), 'pointermove', 1000, 700);
		await advance(100);
		expect(card.style.transform).toContain('translateX(1px)');
		expect(card.style.transform).toContain('rotate(0.50deg)');
		pointer(root(), 'pointermove', DOG.x, DOG.y);
		await advance(16);
		expect(root().getAttribute('data-phase')).toBe('restore');
		await advance(RESTORE);
		expect(result()).not.toBeNull();
		expect(card.style.transform).toBe('translateX(1px)');
	});

	test('ホームが DOM から外れたら、すぐ全部元に戻して閉じる（結果の札は出さない）', async () => {
		const { home, card } = makeHome({ cardRect: rect(DOG.x - 40, DOG.y - 40, 80, 80) });
		const { closed } = mount(home);
		await advance(1000);
		home.remove();
		await advance(32);
		expect(closed).toHaveBeenCalledTimes(1);
		expect(result()).toBeNull();
		expect(card.style.transform).toBe('translateX(1px)');
	});

	test('タブが隠れたら、すぐ全部元に戻して閉じる', async () => {
		const { home, card } = makeHome({ cardRect: rect(DOG.x - 40, DOG.y - 40, 80, 80) });
		const { closed } = mount(home);
		await advance(1000);
		const original = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
		Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		try {
			window.document.dispatchEvent(new Event('visibilitychange'));
			await advance(16);
			expect(closed).toHaveBeenCalledTimes(1);
			expect(card.style.transform).toBe('translateX(1px)');
		} finally {
			delete (window.document as unknown as Record<string, unknown>).visibilityState;
			if (original) Object.defineProperty(Document.prototype, 'visibilityState', original);
		}
	});

	test('マッハ（40 秒）で claimAchievement(\'hataskDogMach\') を1回だけ呼び、MACH 1!! を出す', async () => {
		const { home } = makeHome();
		const { root } = mount(home);
		await advance(900);
		pointer(root(), 'pointermove', 1000, 700);
		await advance(39_000);
		expect(mocks.claim).not.toHaveBeenCalled();
		await advance(1_200);
		expect(mocks.claim).toHaveBeenCalledTimes(1);
		expect(mocks.claim).toHaveBeenCalledWith('hataskDogMach');
		expect(root().hasAttribute('data-mach')).toBe(true);
		expect(root().textContent).toContain('MACH 1!!');
		await advance(10_000);
		expect(mocks.claim).toHaveBeenCalledTimes(1);
	});

	test('押せるボタンが無くても動き続ける（輪は出さない）', async () => {
		const { home } = makeHome({ buttons: 0 });
		const { root } = mount(home);
		await advance(5_000);
		expect(root().getAttribute('data-phase')).toBe('play');
		expect(window.document.querySelector('[data-dog-ring]')).toBeNull();
	});

	test('結果の札：押せた数・自己ベストを registry に保存・もう一回で最初から・おわるで閉じる', async () => {
		const { home } = makeHome({ buttons: 2 });
		const { root, closed } = mount(home);
		await advance(900 + GLIDE);
		pressRing(root());
		await advance(16 + GLIDE);
		pressRing(root());
		await advance(16);
		expect(score()).toBe('2');
		pointer(root(), 'pointermove', DOG.x, DOG.y);
		await advance(16 + RESTORE);
		expect(result()?.textContent).toContain('2');
		expect(result()?.textContent).toContain('自己ベスト 3');
		expect(mocks.api).toHaveBeenCalledWith('i/registry/set', { scope: ['client', 'hatask'], key: 'dogGame', value: { best: 3, machReached: false, plays: 2 } });
		[...result()!.querySelectorAll('button')].find(b => b.textContent?.trim() === 'もう一回')!.click();
		await advance(16);
		expect(result()).toBeNull();
		expect(score()).toBe('0');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await advance(RESTORE);
		[...result()!.querySelectorAll('button')].find(b => b.textContent?.trim() === 'おわる')!.click();
		await advance(16);
		expect(closed).toHaveBeenCalledTimes(1);
	});

	// 旗鯖fork(2026-11-27 利用者の指摘): 上の表示はもっとシンプルに・押すボタンの枠は補色・次のボタンへはなめらかな軌跡
	test('上の表示は数字・帯・Esc だけ（「こ押せた」と時速の文字は出さない。時速は帯の読み上げに残す）', async () => {
		const { home } = makeHome();
		mount(home);
		await advance(900);
		const hud = window.document.querySelector<HTMLElement>('[data-dog-hud]')!;
		expect(hud).not.toBeNull();
		expect(hud.textContent).not.toContain('こ押せた');
		expect(hud.textContent).not.toContain('時速');
		expect(hud.textContent).not.toContain('マッハまで');
		expect(score()).toBe('0');
		expect(hud.querySelector('[data-dog-meter]')?.getAttribute('aria-label')).toContain('時速');
		const esc = hud.querySelector('button')!;
		expect(esc.textContent?.trim()).toBe('Esc');
		expect(esc.getAttribute('aria-label')).toBe('やめる（Esc）');
	});

	test('押すボタンの枠は、ホームのアクセントの補色', async () => {
		const { home } = makeHome({ accent: 'rgb(255, 0, 0)' });
		const { root } = mount(home);
		await advance(0);
		expect(root().getAttribute('style')).toContain('--dog-ring: rgb(0, 255, 255)');
		expect(root().getAttribute('style')).toContain('--dog-ring-on: rgb(17, 17, 17)');
	});

	test('押すと、目印は次のボタンへ弧を描いて移り、通った跡（軌跡）が残る', async () => {
		vi.spyOn(Math, 'random').mockReturnValue(0);
		const { home, buttons } = makeHome({ buttons: 2 });
		const { root } = mount(home);
		await advance(900 + GLIDE);
		const first = ringRect();
		pressRing(root());
		await advance(16);
		const next = buttons.find(b => Math.abs(b.getBoundingClientRect().left - 4 - first.left) > 1)!.getBoundingClientRect();
		// 移っている途中：前の場所でも次の場所でもなく、2つを結ぶまっすぐな線からも外れている
		await advance(160);
		const mid = ringRect();
		const a = { x: first.left + first.width / 2, y: first.top + first.height / 2 };
		const b = { x: next.left + next.width / 2, y: next.top + next.height / 2 };
		const p = { x: mid.left + mid.width / 2, y: mid.top + mid.height / 2 };
		expect(Math.hypot(p.x - a.x, p.y - a.y)).toBeGreaterThan(5);
		expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(5);
		const offLine = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);
		expect(offLine).toBeGreaterThan(5);
		const trail = window.document.querySelector('[data-dog-trail]');
		expect(trail?.getAttribute('d')).toMatch(/^M [\d.-]+ [\d.-]+ Q /);
		// 移り終わると、目印は次のボタンにぴったり重なる
		await advance(GLIDE);
		expect(ringRect()).toEqual({ left: next.left - 4, top: next.top - 4, width: next.width + 8, height: next.height + 8 });
	});
});
