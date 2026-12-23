/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, markRaw, nextTick, reactive } from 'vue';
import { createEmitter } from '../world-events.js';
import { V_ACTIONS, V_LEFT_ISLAND, V_WORLD, createVActions, createVLeftIsland, registerActions } from '../inject.js';
import { escStack, listenEsc } from '../esc.js';
import locales from '../../../../../../locales/index.js';
import { personLook } from '../person-look.js';
import VChrome from './VChrome.vue';
import VLeftIsland from './VLeftIsland.vue';
import VPeople from './VPeople.vue';
import type { App } from 'vue';
import type { VLeftIsland as VLeftIslandHub } from '../inject.js';
import type { VEmitter, VFloor, VFrame, VPerson, VWorldEvents } from '../world-types.js';
import { updateI18n } from '@/i18n.js';

// 顔は景色の drawAvatar で描く（描き手がないので、呼ばれた人と大きさだけを控える）
const faces = vi.hoisted(() => ({ calls: [] as Array<{ id: string; size: number; image: unknown; canvas: HTMLCanvasElement }> }));
vi.mock('../scene/presence.js', () => ({
	drawAvatar: (person: { id: string; image?: unknown }, size: number, canvas: HTMLCanvasElement) => {
		faces.calls.push({ id: person.id, size, image: person.image ?? null, canvas });
		return canvas;
	},
}));
const avatars = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/avatar.js', () => ({ loadAvatarImage: avatars.load }));
// 名前の Mfm は実物を使う。リンクから開くウィンドウと画面遷移はここで扱わない（VPersonCard.test と同じ）
vi.mock('@/os.js', () => ({}));
vi.mock('@/router.js', () => ({}));
vi.mock('@/components/global/MkCustomEmoji.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({
		props: { name: String, url: String, host: String, normal: Boolean },
		setup: p => () => el('img', { src: p.url ?? `/emoji/${p.name}${p.host ? `@${p.host}` : ''}.webp`, alt: `:${p.name}:` }),
	}) };
});

// ── happy-dom は大きさを測らないので、ResizeObserver は手で呼ぶ偽物、getBoundingClientRect は class ごとの決まった値にする ──
class FakeResizeObserver {
	public targets = new Set<Element>();
	constructor(public cb: ResizeObserverCallback) {}
	public observe(el: Element) { this.targets.add(el); }
	public unobserve(el: Element) { this.targets.delete(el); }
	public disconnect() { this.targets.clear(); }
}
type Box = { left: number; top: number; width: number; height: number };
const BOXES: Array<[string, Box]> = [
	['lc-row', { left: 12, top: 12, width: 250, height: 50 }],
	['lc-cap', { left: 11, top: 11, width: 0, height: 0 }],
	['top-right', { left: 800, top: 16, width: 208, height: 42 }],
];
const rectOf = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b }) as DOMRect;

const person = (id: string, name = id): VPerson => ({ id, name, handle: `@${id}`, avatarUrl: `https://example.test/${id}.webp`, muted: false, ...personLook(id) });
type Online = VPerson & { place: 'lounge' | 'other-fire' | 'upper' | 'other-study' | 'roof' | 'other-roof' | 'hataskey' };
const ME = person('me', 'わたし');

const state = reactive({
	fire: [] as VPerson[],
	online: null as number | null,
	onlinePeople: [] as Online[],
	floor: 1 as VFloor,
	/** 入力バーの上の段（お知らせの帯）の高さ */
	annHeight: 0,
});
/** 人の所を出しているか（人の所だけを外したときの片付けを確かめる） */
const ui = reactive({ people: true });
const emitted: Array<[string, ...unknown[]]> = [];
const openProfile = vi.fn();
let app: App | undefined;
let host: HTMLElement;
let world: { events: VEmitter<VWorldEvents> };
let island: VLeftIslandHub;
let unlistenEsc: () => void;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	world = { events: createEmitter<VWorldEvents>() };
	island = createVLeftIsland();
	const actions = createVActions({ goToPage: () => true });
	registerActions(actions, { openProfile });
	app = createApp({
		render: () => h(VChrome, {}, {
			left: () => h(VLeftIsland),
			people: () => (ui.people ? h(VPeople, {
				me: ME,
				...state,
				onWave: () => emitted.push(['wave']),
				onRoster: (open: boolean) => emitted.push(['roster', open]),
				onPerson: (p: unknown) => emitted.push(['person', p]),
			}) : null),
		}),
	});
	app.provide(V_WORLD, world as never);
	app.provide(V_ACTIONS, actions);
	app.provide(V_LEFT_ISLAND, island);
	app.mount(host);
}

const cap = () => host.querySelector<HTMLElement>('.lc-cap')!;
const row = () => cap().querySelector<HTMLElement>(':scope > .lc-row')!;
const peopleBtn = () => row().querySelector<HTMLButtonElement>(':scope > button.lc-people')!;
const roster = () => cap().querySelector<HTMLElement>('.li-body > #lc-roster')!;
const sections = () => [...roster().querySelectorAll<HTMLElement>(':scope > section.lc-sec')];
const frameOf = (dt: number, onFire = 1, dim = 0): VFrame => ({ dt, floor: 1, onFire, dim, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null });
const frames = (ms: number, dt = 16) => { for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(dt)); };
const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const pointerDown = (target: Element) => target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

async function openRoster() {
	peopleBtn().click();
	await nextTick();
	frames(16);
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', FakeResizeObserver);
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		const hit = BOXES.find(([cls]) => this.classList.contains(cls));
		return rectOf(hit ? hit[1] : { left: 0, top: 0, width: 0, height: 0 });
	});
	Object.assign(state, { fire: [], online: null, onlinePeople: [], floor: 1, annHeight: 0 });
	ui.people = true;
	emitted.length = 0;
	faces.calls.length = 0;
	openProfile.mockReset();
	avatars.load.mockReset().mockResolvedValue(null);
	unlistenEsc = listenEsc(window);
});
afterEach(() => {
	updateI18n(locales['ja-JP']);
	app?.unmount();
	app = undefined;
	host.remove();
	unlistenEsc();
	escStack.close('roster');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	window.document.body.replaceChildren();
});

describe('左上のカプセルの人の所（people.js）', () => {
	test('HATARIA では一覧の場所と見出しが庭園に替わり、書斎の一覧には影響しない', async () => {
		state.floor = 3;
		state.onlinePeople = [{ ...person('other'), place: 'other-roof' }];
		mount();
		expect(peopleBtn().getAttribute('aria-label')).toContain('この庭園');
		await openRoster();
		expect(roster().querySelector('#lc-fire')!.textContent).toBe('この庭園にいる人');
		expect(roster().querySelector('.lc-place span')!.textContent).toBe('この庭園');
		expect(roster().querySelector('.lc-wave')).not.toBeNull();
		expect(roster().querySelector('.other-roof span')!.textContent).toBe('ほかの庭園');
		state.floor = 2;
		state.onlinePeople = [{ ...person('other'), place: 'roof' }];
		await nextTick();
		expect(roster().querySelector('.roof span')!.textContent).toBe('3F 屋上 HATARIA');
		expect(roster().querySelector('.roof .ti-plant-2')).not.toBeNull();
		expect(roster().querySelector('#lc-study')!.textContent).toBe('この閲覧室にいる人');
		expect(roster().querySelector('.lc-wave')).toBeNull();
	});

	test('カプセルの並びは [ ≡ | ⇅ 1F ラウンジ | 👥 数 ]。数は届くまで「–」', async () => {
		state.fire = [person('a'), person('b')];
		mount();
		const kids = [...row().children];
		const kind = (e: Element) => (e.classList.contains('lc-side') ? '≡' : e.classList.contains('lc-floor') ? 'floor' : e.classList.contains('lc-people') ? 'people' : e.classList.contains('lc-floor-sep') ? '|f' : e.classList.contains('lc-sep') ? '|' : '?');
		expect(kids.map(kind)).toEqual(['≡', '|f', 'floor', '|', 'people']);
		expect(kids[3].tagName).toBe('I');
		expect(kids[3].getAttribute('aria-hidden')).toBe('true');
		const btn = peopleBtn();
		expect(btn.type).toBe('button');
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		expect(btn.getAttribute('aria-controls')).toBe('lc-roster');
		// 顔・緑のまると数・× の順
		expect([...btn.children].map(e => e.className.split(' ').find(c => ['faces', 'online', 'lc-people-x'].includes(c)))).toEqual(['faces', 'online', 'lc-people-x']);
		expect(btn.querySelector('.faces')!.getAttribute('aria-hidden')).toBe('true');
		expect(btn.querySelector('.online')!.getAttribute('aria-hidden')).toBe('true');
		expect(btn.querySelector('.online > .online-dot')).not.toBeNull();
		expect(btn.querySelector('.online > .online-n')!.textContent).toBe('–');
		const x = btn.querySelector(':scope > i.lc-people-x')!;
		expect(x.classList.contains('ti')).toBe(true);
		expect(x.classList.contains('ti-x')).toBe(true);
		expect(x.getAttribute('aria-hidden')).toBe('true');
		expect(btn.getAttribute('aria-label')).toBe('一緒にいる人（オンライン –・この火 3人）');
		expect(btn.title).toBe('一緒にいる人（オンライン –・この火 3人）');

		state.online = 12;
		await nextTick();
		expect(btn.querySelector('.online-n')!.textContent).toBe('12');
		expect(btn.getAttribute('aria-label')).toBe('一緒にいる人（オンライン 12人・この火 3人）');
		state.floor = 2;
		await nextTick();
		expect(btn.getAttribute('aria-label')).toBe('一緒にいる人（オンライン 12人・この閲覧室 3人）');
	});

	test('顔はこの火の人の先頭 3 人まで（44px で描き、付いてきた絵を使う）', async () => {
		// 試しの props は reactive なので、絵は包まずに渡す（本物は shallowRef の並びで包まれない）
		const img = markRaw({ name: 'a-img' });
		state.fire = [{ ...person('a'), image: img as unknown as HTMLImageElement }, person('b'), person('c'), person('d')];
		mount();
		const canvases = [...peopleBtn().querySelectorAll('.faces > canvas')];
		expect(canvases).toHaveLength(3);
		const chip = faces.calls.filter(c => c.size === 44);
		expect(chip.map(c => c.id)).toEqual(['a', 'b', 'c']);
		expect(chip[0].image).toBe(img);
		expect(chip.map(c => c.canvas)).toEqual(canvases);
		state.fire = [person('b')];
		await nextTick();
		expect(peopleBtn().querySelectorAll('.faces > canvas')).toHaveLength(1);
	});

	test('押すと左上の島の胴が一覧になり、ボタンそのものが × になる（aria-expanded="true"・「一覧を閉じる」）', async () => {
		state.fire = [person('a')];
		mount();
		expect(island.kind).toBeNull();
		await openRoster();
		const btn = peopleBtn();
		expect(btn.getAttribute('aria-expanded')).toBe('true');
		expect(btn.getAttribute('aria-label')).toBe('一覧を閉じる');
		expect(btn.title).toBe('一覧を閉じる');
		expect(btn.querySelector('.ti-x')).not.toBeNull();
		expect(island.kind).toBe('roster');
		expect(roster().inert).toBe(false);
		expect(cap().classList.contains('open')).toBe(true);
		expect(emitted).toEqual([['roster', true]]);
		// 一覧の幅は 320 まで（画面の左右に同じ余白）
		expect(roster().style.width).toBe('320px');
		// 置き場はモックの一覧の根と同じ形（li-panel は島が足す）
		expect(roster().classList.contains('lc-roster')).toBe(true);
		expect(roster().classList.contains('li-panel')).toBe(true);
		expect(roster().getAttribute('role')).toBe('region');
		expect(roster().getAttribute('aria-label')).toBe('一緒にいる人');
	});

	test('もう一度押すと閉じ、フォーカスはボタンのまま。名前は数の入った名前に戻る', async () => {
		state.fire = [person('a')];
		mount();
		await openRoster();
		peopleBtn().focus();
		peopleBtn().click();
		await nextTick();
		frames(16);
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		expect(peopleBtn().getAttribute('aria-label')).toBe('一緒にいる人（オンライン –・この火 2人）');
		expect(island.kind).toBeNull();
		expect(window.document.activeElement).toBe(peopleBtn());
		expect(emitted).toEqual([['roster', true], ['roster', false]]);
	});

	test('Esc で閉じ、フォーカスはボタンへ戻る（一覧の中にフォーカスがあっても、外にあっても）', async () => {
		state.fire = [person('a')];
		mount();
		await openRoster();
		const rowBtn = roster().querySelector<HTMLButtonElement>('button.lc-person')!;
		rowBtn.focus();
		press(rowBtn, 'Escape');
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(peopleBtn());

		// フォーカスがカプセルの外（本文）にあっても、窓の Esc で閉じる
		await openRoster();
		peopleBtn().blur();
		press(window.document.body, 'Escape');
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(peopleBtn());
	});

	test('外を押すと閉じる。一覧の中にフォーカスがあればボタンへ戻す（カプセルの中・人のカードの上は外に数えない）', async () => {
		state.fire = [person('a')];
		mount();
		await openRoster();
		pointerDown(roster());
		const card = window.document.createElement('div');
		card.className = 'person-card';
		window.document.body.append(card);
		pointerDown(card);
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('true');

		roster().querySelector<HTMLButtonElement>('button.lc-person')!.focus();
		pointerDown(window.document.body);
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(peopleBtn());
	});

	test('英語の設定では、一覧の見出しが英語になり、2F の書斎では「この閲覧室にいる人」の英語になる', async () => {
		updateI18n(locales['en-US']);
		state.fire = [person('a', 'あおい')];
		mount();
		await openRoster();
		expect(sections().map(sec => sec.querySelector('.lc-sec-head > h3')?.textContent)).toEqual(['People around this fire', 'Online']);
		app?.unmount();
		host.replaceChildren();
		state.floor = 2;
		mount();
		await openRoster();
		expect(sections().map(sec => sec.querySelector('.lc-sec-head > h3')?.textContent)).toEqual(['People in this reading room', 'Online']);
	});

	test('一覧は 2 つの節（「この火を囲んでいる人」とオンライン）。行は顔・名前・@ハンドル・いる所', async () => {
		state.fire = [person('a', 'あおい')];
		state.online = 9;
		state.onlinePeople = [
			{ ...person('u', 'うみ'), place: 'upper' },
			{ ...person('k', 'かい'), place: 'other-study' },
			{ ...person('h', 'はる'), place: 'hataskey' },
			{ ...person('o', 'おと'), place: 'other-fire' },
			{ ...person('l', 'るい'), place: 'lounge' },
			// この火にいる人は、オンラインの節から除く
			{ ...person('a', 'あおい'), place: 'hataskey' },
		];
		mount();
		await openRoster();
		const [fire, online] = sections();
		expect(sections()).toHaveLength(2);
		expect(fire.querySelector('.lc-sec-head > h3')!.textContent).toBe('この火を囲んでいる人');
		expect(fire.querySelector('.lc-sec-head > h3')!.id).toBe('lc-fire');
		expect(fire.querySelector('.lc-sec-head > .lc-n')!.textContent).toBe('2人');
		expect(fire.querySelector('ul.lc-rows')!.getAttribute('aria-labelledby')).toBe('lc-fire');
		expect(online.querySelector('.lc-sec-head > h3')!.textContent).toBe('オンライン');
		expect(online.querySelector('.lc-sec-head > .lc-n')!.textContent).toBe('9人');

		const rowsOf = (s: HTMLElement) => [...s.querySelectorAll<HTMLButtonElement>('ul.lc-rows > li > button.lc-person')];
		const [meRow, aRow] = rowsOf(fire);
		expect(meRow.type).toBe('button');
		expect(meRow.dataset.key).toBe('p-me');
		expect([...meRow.children].map(e => e.tagName === 'CANVAS' ? 'canvas' : e.className.split(' ').find(c => c.startsWith('lc-')))).toEqual(['canvas', 'lc-name', 'lc-handle', 'lc-place']);
		expect(meRow.querySelector('.lc-name')!.firstChild!.textContent).toBe('わたし');
		expect(meRow.querySelector('.lc-name > .lc-me')!.textContent).toBe('自分');
		expect(meRow.querySelector('.lc-handle')!.textContent).toBe('@me');
		const place = meRow.querySelector('.lc-place')!;
		expect(place.classList.contains('fire')).toBe(true);
		expect(place.querySelector('i')!.className).toBe('ti ti-campfire');
		expect(place.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
		expect(place.querySelector('span')!.textContent).toBe('この火');
		expect(aRow.querySelector('.lc-name')!.textContent).toBe('あおい');
		expect(aRow.querySelector('.lc-me')).toBeNull();

		// オンラインの節は名前順。いる所の名前と絵はモックの PLACES ＋ Task 9 の 2 つ
		const places = rowsOf(online).map(r => [r.querySelector('.lc-name')!.textContent, r.querySelector('.lc-place i')!.className, r.querySelector('.lc-place span')!.textContent, r.querySelector('.lc-place')!.classList.contains(r.dataset.key === 'p-l' ? 'lounge' : 'x')]);
		expect(places).toEqual([
			['うみ', 'ti ti-books', '2F 書斎', false],
			['おと', 'ti ti-flame', 'ほかの火', false],
			['かい', 'ti ti-books', 'ほかの閲覧室', false],
			['はる', 'ti ti-apps', 'Hataskey', false],
			['るい', 'ti ti-campfire', '1F ラウンジ', true],
		]);
		// 9 − (この火の 1 人＋自分) − 5 行
		expect(online.querySelector(':scope > p.lc-more')!.textContent).toBe('ほか 2人');
		expect(faces.calls.filter(c => c.size === 64).map(c => c.id)).toEqual(expect.arrayContaining(['me', 'a', 'u', 'k', 'h', 'o', 'l']));
	});

	test('名前のカスタム絵文字は絵にする（自分・この火の人・オンラインの人）', async () => {
		state.fire = [person('a', ':wave: あおい')];
		state.online = 3;
		state.onlinePeople = [{ ...person('u', 'うみ:sea:なみ'), place: 'hataskey' }];
		mount();
		await openRoster();
		const nameOf = (id: string) => roster().querySelector<HTMLElement>(`[data-key="p-${id}"] .lc-name`)!;
		expect(nameOf('a').textContent!.trim()).toBe('あおい');
		expect(nameOf('a').querySelector('img')!.getAttribute('src')).toBe('/emoji/wave.webp');
		expect(nameOf('u').textContent).toBe('うみなみ');
		expect(nameOf('u').querySelector('img')!.getAttribute('alt')).toBe(':sea:');
	});

	test('2F では最初の節が「この閲覧室にいる人」で、いる所は「この閲覧室」。手を振るはない', async () => {
		state.floor = 2;
		state.fire = [person('a')];
		mount();
		await openRoster();
		const [study] = sections();
		expect(study.querySelector('h3')!.textContent).toBe('この閲覧室にいる人');
		expect(study.querySelector('h3')!.id).toBe('lc-study');
		expect(study.querySelector('.lc-place')!.classList.contains('study')).toBe(true);
		expect(study.querySelector('.lc-place i')!.className).toBe('ti ti-books');
		expect(study.querySelector('.lc-place span')!.textContent).toBe('この閲覧室');
		expect(roster().querySelector('.lc-wave')).toBeNull();
	});

	test('手を振るボタン（ti-hand-stop）は 1F の節の見出しの横にあり、押すと wave を知らせる', async () => {
		mount();
		await openRoster();
		const [fire, online] = sections();
		const wave = fire.querySelector<HTMLButtonElement>(':scope > .lc-sec-head > button.lc-wave')!;
		expect(wave).not.toBeNull();
		expect(online.querySelector('.lc-wave')).toBeNull();
		expect(wave.classList.contains('glass-btn')).toBe(true);
		expect(wave.classList.contains('icon-btn')).toBe(true);
		expect(wave.dataset.key).toBe('wave');
		expect(wave.getAttribute('aria-label')).toBe('手を振る');
		expect(wave.title).toBe('手を振る');
		expect(wave.querySelector('i')!.className).toBe('ti ti-hand-stop');
		wave.click();
		expect(emitted).toContainEqual(['wave']);
		// 押しても一覧は閉じない
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('true');
	});

	test('行を押すと、その行の下に人の小さなカードを開くよう知らせる（モック people.js の openCard(…, below)。自分の行は isMe）', async () => {
		state.fire = [person('a')];
		mount();
		await openRoster();
		const btn = roster().querySelector<HTMLButtonElement>('button[data-key="p-a"]')!;
		btn.getBoundingClientRect = () => rectOf({ left: 20, top: 100, width: 300, height: 50 });
		btn.click();
		expect(emitted.at(-1)).toEqual(['person', { person: expect.objectContaining({ id: 'a' }), x: 170, y: 150, isMe: false }]);
		roster().querySelector<HTMLButtonElement>('button[data-key="p-me"]')!.click();
		expect(emitted.at(-1)).toEqual(['person', expect.objectContaining({ person: expect.objectContaining({ id: 'me' }), isMe: true })]);
		// プロフィールを開くのは人のカードのプロフィールのボタン（ここでは開かない）
		expect(openProfile).not.toHaveBeenCalled();
		// 押しても一覧は閉じない
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('true');
	});

	test('自分とオンラインの人の顔の絵は、一覧を開いたときに読み、届いたら描き直す（火の人は付いてきた絵のまま）', async () => {
		const img = { name: 'img' } as unknown as HTMLImageElement;
		avatars.load.mockResolvedValue(img);
		state.fire = [person('a')];
		state.onlinePeople = [{ ...person('u'), place: 'hataskey' }];
		mount();
		expect(avatars.load).not.toHaveBeenCalled();
		await openRoster();
		await vi.waitFor(() => expect(avatars.load).toHaveBeenCalledTimes(2));
		expect(avatars.load.mock.calls.map(c => (c[0] as VPerson).id).sort()).toEqual(['me', 'u']);
		await vi.waitFor(() => expect(faces.calls.some(c => c.id === 'me' && c.size === 64 && c.image === img)).toBe(true));
		expect(faces.calls.some(c => c.id === 'u' && c.image === img)).toBe(true);
		// 閉じて開き直しても読み直さない
		peopleBtn().click();
		await nextTick();
		await openRoster();
		expect(avatars.load).toHaveBeenCalledTimes(2);
	});

	test('開いている間に人が来た・数が変わったら描き直す', async () => {
		state.fire = [person('a')];
		mount();
		await openRoster();
		expect(sections()[0].querySelectorAll('li')).toHaveLength(2);
		state.fire = [person('a'), person('b')];
		state.online = 5;
		await nextTick();
		expect(sections()[0].querySelectorAll('li')).toHaveLength(3);
		expect(sections()[1].querySelector('.lc-n')!.textContent).toBe('5人');
	});

	test('焚き火から離れると人の所が縮み（カプセルに off-fire）、開いていた一覧は閉じ、人のボタンは押せない', async () => {
		mount();
		await openRoster();
		world.events.emit('frame', frameOf(16, 0.4));
		await nextTick();
		expect(cap().classList.contains('off-fire')).toBe(true);
		expect(peopleBtn().inert).toBe(true);
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		// 景色が暗いときも、焚き火にいる度合いに掛けて見る（お知らせのダイアログの間）
		world.events.emit('frame', frameOf(16, 1, 0));
		expect(cap().classList.contains('off-fire')).toBe(false);
		expect(peopleBtn().inert).toBe(false);
		world.events.emit('frame', frameOf(16, 1, 0.6));
		expect(cap().classList.contains('off-fire')).toBe(true);
	});

	test('ページを離れた・扉が閉まり始めたら一覧を閉じる', async () => {
		mount();
		await openRoster();
		world.events.emit('pageLeave', { uid: 'fire' });
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		await openRoster();
		world.events.emit('rideStarted', { from: 1, to: 2 } as never);
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
	});

	test('ほかの押して開くもの（左メニュー）を開くと、一覧は静かに閉じる（フォーカスは動かさない）', async () => {
		mount();
		await openRoster();
		const menu = island.panel('menu', { exclusive: true });
		const elsewhere = window.document.createElement('button');
		window.document.body.append(elsewhere);
		elsewhere.focus();
		menu.want({ w: 300, h: 400 });
		await nextTick();
		expect(peopleBtn().getAttribute('aria-expanded')).toBe('false');
		expect(window.document.activeElement).toBe(elsewhere);
		expect(emitted.at(-1)).toEqual(['roster', false]);
	});

	test('外れると一覧の置き場を返し、Esc の積み重ねを外す', async () => {
		mount();
		await openRoster();
		const node = roster();
		expect(escStack.size).toBe(1);
		ui.people = false;
		await nextTick();
		expect(node.isConnected).toBe(false);
		expect(cap().querySelector('.li-body > #lc-roster')).toBeNull();
		expect(escStack.size).toBe(0);
		expect(row().querySelector('.lc-people')).toBeNull();
		frames(16);
		expect(island.kind).toBeNull();
		expect(cap().classList.contains('open')).toBe(false);
	});

	test('外れるとカプセルの off-fire を外す', async () => {
		mount();
		world.events.emit('frame', frameOf(16, 0.4));
		expect(cap().classList.contains('off-fire')).toBe(true);
		ui.people = false;
		await nextTick();
		expect(cap().classList.contains('off-fire')).toBe(false);
	});

	test('入力バーにお知らせの段が出ている間は、その高さぶん上で一覧を切る（annHeight。モック people.js の rosterSize）', async () => {
		vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
			return this.id === 'lc-roster' ? 5000 : 0;
		});
		mount();
		await openRoster();
		const cut = () => parseFloat(roster().style.height);
		const h0 = cut();
		expect(h0).toBeGreaterThan(100);
		state.annHeight = 58;
		await nextTick();
		frames(16);
		expect(cut()).toBe(h0 - 58);
		state.annHeight = 0;
		await nextTick();
		frames(16);
		expect(cut()).toBe(h0);
	});
});
