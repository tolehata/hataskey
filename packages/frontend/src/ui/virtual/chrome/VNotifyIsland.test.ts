/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 右上の島に浮かぶ通知（VNotifyIsland。モック notifications.js の face・sync・open と logic/notify-stack.js）。
// VChrome の #float の口に置き、偽の景色のコマと、偽の届いた通知の入れ物で確かめる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, inject, nextTick, reactive } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_CHROME, V_WORLD, createVActions } from '../inject.js';
import { notifyText } from '../data/notify-text.js';
import VChrome from './VChrome.vue';
import VNotifyIsland from './VNotifyIsland.vue';
import type * as Misskey from 'cherrypick-js';
import type { App } from 'vue';
import type { VChromeApi } from '../inject.js';
import type { VEmitter, VFrame, VPerson, VWorldEvents } from '../world-types.js';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';

// 顔は景色の drawAvatar で描く（描き手がないので、呼ばれた人と大きさだけを控える）
const faces = vi.hoisted(() => ({ calls: [] as Array<{ id: string; size: number; image: unknown }> }));
vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string; image?: unknown }, size: number, canvas: HTMLCanvasElement) => {
		faces.calls.push({ id: person.id, size, image: person.image ?? null });
		return canvas;
	},
}));
const avatars = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: avatars.load }));
// 名前の helper（filters/user.ts）が読む設定。本物を単独で読むと、設定の読み込みが輪になって落ちる（ほかの試しと同じく差し替える）
vi.mock('@/preferences.js', () => ({ prefer: { s: { nicknameEnabled: false }, r: { nicknameMap: { value: {} } } } }));

class FakeResizeObserver {
	public observe() {}
	public unobserve() {}
	public disconnect() {}
}

type Incoming = VEmitter<{ notification: { notification: Misskey.entities.Notification } }>;

const state = reactive({ floating: true });
const opened: Misskey.entities.Notification[] = [];
let moreClicks = 0;
let api: VChromeApi;
let world: { events: VEmitter<VWorldEvents> };
let incoming: Incoming;
let app: App | undefined;
let host: HTMLElement;
const ui = reactive({ island: true });
/** 島の部品（greet を呼ぶ） */
let islandVm: { greet: (text: string, person: VPerson | null) => boolean } | null = null;

/** 口を受け取り、板 a の中身を描く（板を開いている間の確かめに使う） */
const Probe = defineComponent({
	setup() {
		api = inject(V_CHROME)!;
		return () => null;
	},
});

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	incoming = createEmitter();
	app = createApp({
		render: () => h(VChrome, {}, {
			default: () => h(Probe),
			float: () => (ui.island ? h(VNotifyIsland, {
				ref: (el: unknown) => { islandVm = el as typeof islandVm; },
				incoming,
				floating: state.floating,
				onPick: (n: Misskey.entities.Notification) => opened.push(n),
				onMore: () => { moreClicks++; },
			}) : null),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, createVActions({ goToPage: () => true }));
	app.mount(host);
	// 島を測る（happy-dom は大きさを 0 で返すが、測れば島が開ける）
	window.dispatchEvent(new Event('resize'));
}

const akari = { id: 'u1', username: 'akari', name: 'あかり', host: null, avatarUrl: 'https://example.test/a.webp' };
let seq = 0;
const follow = () => ({ id: `n${++seq}`, createdAt: 't', type: 'follow', user: akari, userId: 'u1' }) as unknown as Misskey.entities.Notification;
const notif = (o: Record<string, unknown>) => ({ id: `n${++seq}`, createdAt: 't', ...o }) as unknown as Misskey.entities.Notification;

async function send(n: Misskey.entities.Notification) {
	incoming.emit('notification', { notification: n });
	await nextTick();
	return n;
}

const float = () => host.querySelector<HTMLElement>('.notify-float')!;
const allCards = () => [...float().querySelectorAll<HTMLButtonElement>(':scope > button.nf-card')];
const cards = () => allCards().filter(c => !c.classList.contains('leave'));
const more = () => float().querySelector<HTMLButtonElement>(':scope > button.nf-more')!;
const island = () => host.querySelector<HTMLElement>('.notify-island')!;
const frameOf = (dt: number): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };
const nextFrame = () => new Promise<void>(r => window.requestAnimationFrame(() => r()));

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	state.floating = true;
	ui.island = true;
	opened.length = 0;
	moreClicks = 0;
	faces.calls.length = 0;
	avatars.load.mockReset().mockResolvedValue(null);
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('浮かぶ札の形（モック notifications.js の sync と face）', () => {
	test('札はボタンで、顔と字（題と本文は notifyText）。入ってから 2 コマで enter が外れる', async () => {
		mount();
		const n = await send(follow());
		const [card] = allCards();
		expect(card.type).toBe('button');
		expect(card.classList.contains('nf-card')).toBe(true);
		expect(card.classList.contains('enter')).toBe(true);
		expect(card.style.getPropertyValue('--i')).toBe('0');
		expect([...card.children].map(child => child.className.split(' ').filter(name => !name.startsWith('_')).join(' '))).toEqual(['nf-face', 'nf-text']);
		const face = card.querySelector<HTMLElement>(':scope > .nf-face')!;
		expect(face.querySelector(':scope > canvas')).not.toBeNull();
		// 人の通知には、種類の絵の小さな印（モックの TYPE_ICON）
		const badge = face.querySelector<HTMLElement>(':scope > span.nf-badge.ti-badge')!;
		expect(badge.querySelector(':scope > i')!.className).toBe('ti ti-user-plus');
		const text = card.querySelector<HTMLElement>(':scope > .nf-text')!;
		const want = notifyText(n);
		expect(text.querySelector(':scope > .nf-title')!.textContent).toBe(want.title);
		expect(text.querySelector(':scope > .nf-body')!.textContent).toBe(want.body);
		// 顔は景色と同じ drawAvatar で 72 の大きさに描く
		expect(faces.calls.at(-1)).toMatchObject({ id: 'u1', size: 72 });
		await nextFrame();
		await nextFrame();
		await nextTick();
		expect(card.classList.contains('enter')).toBe(false);
	});

	test('顔の絵が読めたら、その絵で描き直す', async () => {
		const img = new Image();
		avatars.load.mockResolvedValue(img);
		mount();
		await send(follow());
		await Promise.resolve();
		await nextTick();
		expect(avatars.load).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: 'https://example.test/a.webp' }));
		expect(faces.calls.at(-1)).toMatchObject({ id: 'u1', size: 72, image: img });
	});

	test('人のいない通知は種類の絵（Hatask は checkbox、知らない種類は bell）。印は付けない', async () => {
		mount();
		await send(notif({ type: 'app', header: 'Hatask', body: '期限です', icon: null, link: '/hatask?notice=todo' }));
		await send(notif({ type: 'test' }));
		const [hatask, other] = allCards().map(c => c.querySelector<HTMLElement>(':scope > .nf-face')!);
		expect(hatask.classList.contains('icon')).toBe(true);
		const i = hatask.querySelector(':scope > i')!;
		expect(i.className).toBe('ti ti-checkbox');
		expect(i.getAttribute('aria-hidden')).toBe('true');
		expect(hatask.querySelector('.nf-badge')).toBeNull();
		expect(hatask.querySelector('canvas')).toBeNull();
		expect(other.querySelector(':scope > i')!.className).toBe('ti ti-bell');
	});

	test('リアクションの印：Unicode の絵文字は字（モック）、カスタム絵文字は絵。本文は投稿の要約だけ（絵文字を重ねない）', async () => {
		mount();
		const note = { id: 'note1', text: '焚き火', user: akari, userId: 'u1' };
		await send(notif({ type: 'reaction', user: akari, userId: 'u1', reaction: '🔥', note }));
		await send(notif({ type: 'reaction', user: akari, userId: 'u1', reaction: ':blobcat@.:', note }));
		// 要素は届いた順（並びの位置は --i）
		const [unicode, custom] = allCards();
		const charBadge = unicode.querySelector<HTMLElement>(':scope > .nf-face > span.nf-badge')!;
		expect(charBadge.textContent).toBe('🔥');
		expect(charBadge.classList.contains('ti-badge')).toBe(false);
		expect(charBadge.querySelector('img')).toBeNull();
		const imageBadge = custom.querySelector<HTMLElement>(':scope > .nf-face > span.nf-badge')!;
		expect(imageBadge.classList.contains('ti-badge')).toBe(false);
		expect(imageBadge.textContent).toBe('');
		const img = imageBadge.querySelector<HTMLImageElement>(':scope > img')!;
		expect(img.getAttribute('src')).toBe('/emoji/blobcat.webp');
		expect(img.getAttribute('alt')).toBe(':blobcat:');
		expect(allCards().map(c => c.querySelector('.nf-body')!.textContent)).toEqual(['焚き火', '焚き火']);
	});

	test('カスタム絵文字の絵が読めなければ /emoji/名前.webp を、それも読めなければ ti の絵にする', async () => {
		mount();
		const remoteUrl = 'https://example.test/files/blob_fire.png';
		const note = { id: 'note1', text: '焚き火', user: akari, userId: 'u1', reactionEmojis: { 'blob_fire@example.test': remoteUrl } };
		await send(notif({ type: 'reaction', user: akari, userId: 'u1', reaction: ':blob_fire@example.test:', note }));
		const face = () => allCards()[0].querySelector<HTMLElement>(':scope > .nf-face')!;
		const img = () => face().querySelector<HTMLImageElement>(':scope > span.nf-badge > img');
		// まずは投稿の reactionEmojis の絵（本物の画面と同じくプロキシを通す）
		expect(img()!.getAttribute('src')).toBe(getProxiedImageUrl(remoteUrl, 'emoji', false, true));
		img()!.dispatchEvent(new Event('error'));
		await nextTick();
		expect(img()!.getAttribute('src')).toBe('/emoji/blob_fire@example.test.webp');
		img()!.dispatchEvent(new Event('error'));
		await nextTick();
		expect(img()).toBeNull();
		const fallback = face().querySelector<HTMLElement>(':scope > span.nf-badge.ti-badge')!;
		expect(fallback.querySelector(':scope > i')!.className).toBe('ti ti-mood-plus');
	});
});

describe('並び方（logic/notify-stack.js：3 件まで・ほか N 件・6 秒）', () => {
	test('3 件まで新しい順に並び（--i）、4 件目からは古い札が抜けて「ほか N 件」に束ねる', async () => {
		mount();
		expect(more().hidden).toBe(true);
		const sent: Misskey.entities.Notification[] = [];
		for (let k = 0; k < 3; k++) sent.push(await send(follow()));
		expect(cards().map(c => c.style.getPropertyValue('--i'))).toEqual(['2', '1', '0']);
		expect(more().hidden).toBe(true);
		sent.push(await send(follow()));
		sent.push(await send(follow()));
		// 古い 2 枚は鐘へ吸い込まれる動き（leave）で抜け、新しい 3 枚が残る
		expect(allCards().filter(c => c.classList.contains('leave'))).toHaveLength(2);
		expect(cards().map(c => c.querySelector('.nf-title')!.textContent)).toHaveLength(3);
		expect(cards().map(c => c.style.getPropertyValue('--i'))).toEqual(['2', '1', '0']);
		expect(more().hidden).toBe(false);
		expect(more().type).toBe('button');
		expect(more().textContent).toBe('ほか 2 件');
		expect(more().style.getPropertyValue('--i')).toBe('3');
		// 島の胴の高さは、浮かんでいる数と「ほか N 件」から（setFloats）
		frames(16);
		expect(island().classList.contains('open')).toBe(true);
	});

	test('6 秒で閉じる（leave を付け、400ms の動きのあとで外す）。全部閉じたら島も閉じる', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		mount();
		await send(follow());
		frames(5984);
		await nextTick();
		expect(cards()).toHaveLength(1);
		frames(32);
		await nextTick();
		expect(cards()).toHaveLength(0);
		expect(allCards()).toHaveLength(1);
		expect(allCards()[0].classList.contains('leave')).toBe(true);
		vi.advanceTimersByTime(399);
		await nextTick();
		expect(allCards()).toHaveLength(1);
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(allCards()).toHaveLength(0);
		frames(16);
		expect(island().classList.contains('open')).toBe(false);
	});

	test('なぞっている指の下の札は、指が離れるまで外さない（モックの removeLater）', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		mount();
		await send(follow());
		const [card] = allCards();
		card.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		frames(6016);
		await nextTick();
		vi.advanceTimersByTime(400);
		await nextTick();
		expect(card.isConnected).toBe(true);
		window.dispatchEvent(new Event('pointerup'));
		await nextTick();
		expect(card.isConnected).toBe(false);
	});
});

describe('起動の歓迎（greet。おかえりなさい）', () => {
	const me = { id: 'self', name: '旗茶', handle: '@self', avatarUrl: 'https://example.test/me.webp', muted: false } as unknown as VPerson;
	const greetCard = () => float().querySelector<HTMLElement>(':scope > div.nf-greet');

	test('浮かぶ札の先頭に、自分の顔とあいさつの札を出す（押すものではないので button にはしない）。島が開く', async () => {
		mount();
		expect(islandVm!.greet('またお会いしましたね、旗茶さん', me)).toBe(true);
		await nextTick();
		const card = greetCard()!;
		expect(card).not.toBeNull();
		expect(card.classList.contains('nf-card')).toBe(true);
		expect(card.style.getPropertyValue('--i')).toBe('0');
		expect(card.querySelector('.nf-title')!.textContent).toBe('またお会いしましたね、旗茶さん');
		expect(card.querySelector('canvas')).not.toBeNull();
		expect(faces.calls.at(-1)).toMatchObject({ id: 'self', size: 72 });
		expect(avatars.load).toHaveBeenCalledWith(expect.objectContaining({ avatarUrl: 'https://example.test/me.webp' }));
		// 鐘の一覧へは入れない（通知の札ではない）
		expect(allCards()).toHaveLength(0);
		frames(16);
		expect(island().classList.contains('open')).toBe(true);
	});

	test('通知が届いても札は先頭に残り、通知の札は 1 つ下から並ぶ。札が消えたら詰める', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		mount();
		islandVm!.greet('おかえりなさい、旗茶さん', me);
		await send(follow());
		await send(follow());
		expect(greetCard()!.style.getPropertyValue('--i')).toBe('0');
		expect(cards().map(c => c.style.getPropertyValue('--i'))).toEqual(['2', '1']);
		greetCard()!.click();
		await nextTick();
		expect(greetCard()!.classList.contains('leave')).toBe(true);
		expect(cards().map(c => c.style.getPropertyValue('--i'))).toEqual(['1', '0']);
		vi.advanceTimersByTime(400);
		await nextTick();
		expect(greetCard()).toBeNull();
	});

	test('6 秒で鐘のほうへ消える（通知と同じ leave の動き）', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		mount();
		islandVm!.greet('気分はどうでしょう、旗茶さん', me);
		await nextTick();
		frames(5984);
		await nextTick();
		expect(greetCard()!.classList.contains('leave')).toBe(false);
		frames(32);
		await nextTick();
		expect(greetCard()!.classList.contains('leave')).toBe(true);
		vi.advanceTimersByTime(400);
		await nextTick();
		expect(greetCard()).toBeNull();
		frames(16);
		expect(island().classList.contains('open')).toBe(false);
	});

	test('浮かべない設定の間と、板が開いている間は出さずに false（呼んだ側が操作の知らせで出す）', async () => {
		mount();
		state.floating = false;
		await nextTick();
		expect(islandVm!.greet('おかえりなさい、旗茶さん', me)).toBe(false);
		await nextTick();
		expect(greetCard()).toBeNull();
		state.floating = true;
		await nextTick();
		api.openSheet({ key: 'a', label: 'メニュー', opener: host.querySelector<HTMLElement>('button.menu-btn')! });
		await nextTick();
		expect(islandVm!.greet('おかえりなさい、旗茶さん', me)).toBe(false);
		await nextTick();
		expect(greetCard()).toBeNull();
	});

	test('ページを離れたとき・板を開いたときは、通知の札と一緒にしまう', async () => {
		mount();
		islandVm!.greet('おかえりなさい、旗茶さん', me);
		await nextTick();
		world.events.emit('pageLeave', { uid: 'fire' });
		await nextTick();
		expect(greetCard()!.classList.contains('leave')).toBe(true);
	});

	test('自分の顔がない（ログインしていない）ときは、火の絵にする', async () => {
		mount();
		islandVm!.greet('おかえりなさい', null);
		await nextTick();
		expect(greetCard()!.querySelector('canvas')).toBeNull();
		expect(greetCard()!.querySelector('i')!.className).toBe('ti ti-flame');
	});
});

describe('浮かべないとき', () => {
	test('板（どの板でも）が開いている間に届いた通知は浮かべない。開くと、浮かんでいた札も鐘へしまう', async () => {
		mount();
		await send(follow());
		expect(cards()).toHaveLength(1);
		api.openSheet({ key: 'a', label: 'メニュー', opener: host.querySelector<HTMLElement>('button.menu-btn')! });
		await nextTick();
		expect(cards()).toHaveLength(0);
		await send(follow());
		expect(cards()).toHaveLength(0);
		api.closeSheet();
		await send(follow());
		expect(cards()).toHaveLength(1);
	});

	test('浮かべない設定（floating が false）の間は浮かべず、切ったときに浮かんでいた札もしまう', async () => {
		mount();
		await send(follow());
		state.floating = false;
		await nextTick();
		expect(cards()).toHaveLength(0);
		await send(follow());
		expect(cards()).toHaveLength(0);
		state.floating = true;
		await nextTick();
		await send(follow());
		expect(cards()).toHaveLength(1);
	});

	test('ページを離れたとき・扉が閉まり始めたときは、浮かんでいる札を鐘へしまう', async () => {
		mount();
		await send(follow());
		world.events.emit('pageLeave', { uid: 'fire' });
		await nextTick();
		expect(cards()).toHaveLength(0);
		await send(follow());
		world.events.emit('rideStarted', { to: 2, boot: false });
		await nextTick();
		expect(cards()).toHaveLength(0);
	});
});

describe('押したとき', () => {
	test('札を押すと pick でその通知を渡し、札が消える（ほかの札は残る）', async () => {
		mount();
		const a = await send(follow());
		await send(follow());
		const target = allCards()[0];
		target.click();
		await nextTick();
		expect(opened).toEqual([a]);
		expect(target.classList.contains('leave')).toBe(true);
		expect(cards()).toHaveLength(1);
		expect(cards()[0].style.getPropertyValue('--i')).toBe('0');
	});

	test('「ほか N 件」を押すと more を出す（鐘の一覧を開く）', async () => {
		mount();
		for (let k = 0; k < 4; k++) await send(follow());
		more().click();
		expect(moreClicks).toBe(1);
	});
});

describe('片付け', () => {
	test('外れたら、届いた通知を聞かず、島の胴の数を 0 に戻し、待っている時計を止める', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		mount();
		await send(follow());
		frames(6016);
		await nextTick();
		ui.island = false;
		await nextTick();
		expect(vi.getTimerCount()).toBe(0);
		incoming.emit('notification', { notification: follow() });
		await nextTick();
		expect(allCards()).toHaveLength(0);
		frames(16);
		expect(island().classList.contains('open')).toBe(false);
	});
});

describe('CSS（モック index.html の .nf-*）', () => {
	const islandSrc = readFileSync(resolve(__dirname, 'VNotifyIsland.vue'), 'utf8');
	const faceSrc = readFileSync(resolve(__dirname, 'VNotifyFace.vue'), 'utf8');

	test('札と「ほか N 件」の値・時間・イージングはモックのまま', () => {
		expect(islandSrc).toContain('.nf-card, .nf-more { position: absolute; right: 0; top: 0; width: 100%; pointer-events: auto; color: inherit; transform: translate3d(0, calc(var(--i, 0) * 72px), 0); transition: transform .55s cubic-bezier(.2,.8,.2,1), opacity .35s ease .06s, background .2s; }');
		expect(islandSrc).toContain('.nf-card { display: flex; gap: 10px; align-items: center; text-align: left; padding: 9px 12px; border-radius: 17px; font: inherit; cursor: pointer; height: 64px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08); }');
		expect(islandSrc).toContain('.nf-card:hover { background: rgba(255,255,255,.1); }');
		expect(islandSrc).toContain('.nf-card:focus-visible, .nf-more:focus-visible { outline: 2px solid var(--cool); outline-offset: -2px; }');
		expect(islandSrc).toContain('.nf-card.enter { opacity: 0; transform: translate3d(0, calc(var(--i, 0) * 72px - 12px), 0) scale(.97); }');
		expect(islandSrc).toContain('.nf-card.leave { opacity: 0; transform: translate3d(0, calc(var(--i, 0) * 72px - 8px), 0) scale(.97); transition-duration: .3s; transition-delay: 0s; pointer-events: none; }');
		expect(islandSrc).toContain('.nf-more { height: 30px; width: auto; padding: 0 14px; border-radius: 999px; font: inherit; font-size: 12px; cursor: pointer; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.1); }');
		expect(islandSrc).toContain('.nf-more:hover { background: rgba(255,255,255,.12); }');
		expect(islandSrc).toContain('.nf-card, .nf-more { transition: opacity .2s ease; }');
		expect(islandSrc).toContain('.nf-card.enter, .nf-card.leave { transform: translate3d(0, calc(var(--i, 0) * 72px), 0); }');
		expect(islandSrc).toContain('@media (prefers-reduced-motion: reduce) { .nf-card, .nf-more { transition: none; animation: none; } }');
		expect(islandSrc).toContain('.nf-text { min-width: 0; flex: 1; }');
		expect(islandSrc).toContain('.nf-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }');
		expect(islandSrc).toContain('.nf-body { font-size: 12px; color: var(--ink-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }');
		// 人が書いた文は、今の字のまま（モック 48 行）
		expect(islandSrc).toContain('.nf-text { font-family: var(--font-content); }');
	});

	test('顔と印の値はモックのまま', () => {
		expect(faceSrc).toContain('.nf-face { position: relative; width: 38px; height: 38px; flex: none; }');
		expect(faceSrc).toContain('.nf-face canvas { width: 38px; height: 38px; border-radius: 50%; }');
		expect(faceSrc).toContain('.nf-face.icon { border-radius: 50%; display: grid; place-items: center; background: radial-gradient(circle at 35% 30%, rgba(159,232,255,.35), rgba(159,232,255,.08)); border: 1px solid rgba(159,232,255,.35); font-size: 19px; color: var(--cool); }');
		expect(faceSrc).toContain('.nf-badge { position: absolute; right: -5px; bottom: -4px; font-size: 14px; line-height: 1; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }');
		expect(faceSrc).toContain('.nf-badge.ti-badge { width: 18px; height: 18px; border-radius: 50%; background: rgba(20,24,34,.9); border: 1px solid rgba(255,255,255,.2); display: grid; place-items: center; font-size: 11px; color: var(--warm); }');
		// カスタム絵文字の絵は、印の箱（14px の字の高さ）に収める決まりだけを足す（顔の 38px をはみ出さない）
		expect(faceSrc).toContain('.nf-badge > img { display: block; height: 14px; width: auto; max-width: 28px; object-fit: contain; }');
	});
});
