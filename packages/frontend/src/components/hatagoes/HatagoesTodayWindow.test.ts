/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';

const animation = vi.hoisted(() => ({ value: true }));
vi.mock('@/components/MkSeasonalTree.vue', () => ({ default: { props: ['animated', 'fit', 'showCaption'], render(this: { animated: boolean }) { return h('div', { 'data-tree': '', 'data-animated': String(this.animated) }); } } }));
vi.mock('@/preferences.js', async () => {
	const { ref: vueRef } = await import('vue');
	const r = vueRef(animation.value);
	return { prefer: { r: { animation: r } }, __setAnimation: (v: boolean) => { r.value = v; } };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
import HatagoesTodayWindow from './HatagoesTodayWindow.vue';
import { defaultHataCarousel } from '@/utility/hata-carousel.js';
import type { HataCarousel, HataTodaySlide } from '@/utility/hata-carousel.js';
import { hataTodayBackdrop } from '@/utility/hata-today-window.js';

const slide = (fields: Partial<HataTodaySlide>): HataTodaySlide => ({
	id: 's', kind: 'info', kicker: '', title: 'お知らせ', button: '', link: '', bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: null, end: null, ...fields,
});
const slides: HataTodaySlide[] = [
	slide({ id: 'emoji', kind: 'link', color: '#3A2733', kicker: 'NEW EMOJI', title: '今月の新しい絵文字、12個とどきました。', button: '見てみる', link: '/emojis' }),
	slide({ id: 'out', title: 'お知らせ', button: '開く', link: 'https://example.com/' }),
];
const carousel = (fields: { settings?: Partial<HataCarousel['settings']>; greeting?: Partial<HataCarousel['greeting']>; slides?: HataTodaySlide[] } = {}): HataCarousel => {
	const d = defaultHataCarousel();
	return { settings: { ...d.settings, ...fields.settings }, greeting: { ...d.greeting, ...fields.greeting }, slides: fields.slides ?? slides };
};

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

function mount(props: Record<string, unknown>, mascot = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const navigate = vi.fn();
	const state = ref(props);
	const app = createApp({ render: () => h(HatagoesTodayWindow, { theme: 'night', now: new Date(2026, 10, 15, 14, 1), ...state.value, onNavigate: navigate }, mascot ? { mascot: () => h('span', { 'data-mascot': '' }) } : undefined) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, navigate, state };
}

const currentDot = (target: Element) => target.querySelector('[aria-label="スライドを選ぶ"] [aria-current="true"]')?.getAttribute('aria-label');

describe('HataGoes today window', () => {
	test('first slide shows the seasonal tree and the greeting broken after 、 (no settings yet = greeting only)', () => {
		const { target } = mount({ userName: '旗茶' });
		expect(target.querySelector('[data-tree]')).not.toBeNull();
		expect([...target.querySelectorAll('h1 span')].map(el => el.textContent)).toEqual(['こんにちは、', '旗茶さん']);
		expect(target.textContent).toContain('11月15日');
		// 1枚だけのときはドットを出さない
		expect(target.querySelector('[aria-label="スライドを選ぶ"]')).toBeNull();
	});

	test('the fade is on the slide track only, and differs between light and dark themes', async () => {
		const { target, state } = mount({ theme: 'night', layout: 'desktop' });
		const track = target.querySelector<HTMLElement>('[data-today-track]')!;
		const read = () => track.style.getPropertyValue('mask-image') || track.style.getPropertyValue('-webkit-mask-image');
		expect(read()).toContain('#000 9%, #000 91%');
		state.value = { theme: 'day', layout: 'desktop' };
		await nextTick();
		expect(read()).toContain('#000 7%, #000 93%');
		// ドットやマスコットの入れ物はトラックの外（フェードがかからない）
		const root = target.querySelector('section')!;
		expect(root.style.maskImage ?? '').toBe('');
	});

	test('extra slides add dots; an in-app button is handed to the parent, an outside one opens a new tab', () => {
		const { target, navigate } = mount({ carousel: carousel() });
		expect(target.querySelectorAll('[aria-label="スライドを選ぶ"] button')).toHaveLength(3);
		expect(target.querySelectorAll('[data-today-slide]')).toHaveLength(3);
		expect([...target.querySelectorAll('h2 span')].slice(0, 2).map(el => el.textContent)).toEqual(['今月の新しい絵文字、', '12個とどきました。']);
		const links = target.querySelectorAll<HTMLAnchorElement>('a');
		const inApp = new MouseEvent('click', { bubbles: true, cancelable: true });
		links[0].dispatchEvent(inApp);
		expect(inApp.defaultPrevented).toBe(true);
		expect(navigate).toHaveBeenCalledWith('/emojis');
		expect(['#3a2733', 'rgb(58, 39, 51)']).toContain(links[0].style.color.toLowerCase());
		expect(links[1].getAttribute('target')).toBe('_blank');
		expect(links[1].getAttribute('rel')).toContain('noopener');
		links[1].addEventListener('click', event => event.preventDefault(), { once: true });
		links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	test('a button needs both its words and a link; line breaks typed by the admin are kept', () => {
		const { target } = mount({ carousel: carousel({ slides: [slide({ id: 'a', title: '11月20日 2:00〜4:00、\nメンテナンスします。', button: 'くわしく', link: '' })] }) });
		expect(target.querySelector('a')).toBeNull();
		expect([...target.querySelectorAll('h2 span')].map(el => el.textContent)).toEqual(['11月20日 2:00〜4:00、', 'メンテナンスします。']);
	});

	test('slides outside their period are hidden, and one that ends while open goes away', async () => {
		const at = (h: number) => new Date(2026, 10, 15, h, 0);
		const timed = carousel({ slides: [
			slide({ id: 'now', end: at(15).toISOString() }),
			slide({ id: 'later', start: at(16).toISOString() }),
		] });
		const { target, state } = mount({ carousel: timed, now: at(14) });
		const ids = () => [...target.querySelectorAll('[data-today-slide]')].length;
		expect(ids()).toBe(2);
		state.value = { carousel: timed, now: at(15) };
		await nextTick();
		expect(ids()).toBe(1);
		state.value = { carousel: timed, now: at(16) };
		await nextTick();
		expect(ids()).toBe(2);
	});

	test('the greeting follows its settings: background, blur, text position and the mascot', async () => {
		const { target, state } = mount({ carousel: carousel({ greeting: { bg: 'solid', color: '#4A3A24', blur: 0, pos: 'right' } }) }, true);
		const greeting = target.querySelector<HTMLElement>('[data-today-slide="greeting"]')!;
		expect(target.querySelector('[data-tree]')).toBeNull();
		expect(['#4a3a24', 'rgb(74, 58, 36)']).toContain(greeting.style.background.toLowerCase());
		expect(greeting.querySelector('[data-pos][aria-hidden="true"]')).toBeNull();
		expect(greeting.querySelector('[data-today-blur]')).toBeNull();
		expect(greeting.querySelector('h1')!.parentElement!.getAttribute('data-pos')).toBe('right');
		// 文字を右に置いたときはマスコットを左へよける
		expect(target.querySelector('[data-mascot]')!.parentElement!.getAttribute('data-pos')).toBe('right');
		state.value = { carousel: carousel({ greeting: { blur: 20, mascot: false } }) };
		await nextTick();
		// 2026-11-30 利用者の裁定: ぼかしは絵の全体に同じ強さで（文字の側の暗い膜とは別の層）
		const blur = target.querySelector<HTMLElement>('[data-today-slide="greeting"] [data-today-blur]')!;
		expect(blur.style.getPropertyValue('--hg-veil-blur')).toBe('20px');
		expect(target.querySelector('[data-today-slide="greeting"] [aria-hidden="true"][data-pos]')).not.toBeNull();
		expect(target.querySelector('[data-mascot]')).toBeNull();
	});

	// 旗鯖fork(2026-11-27 利用者の指示): あいさつの背景が季節の木（既定）のときは、明るいテーマなら草原と日替わり
	test('a tree greeting turns into the meadow on meadow days with a light theme, and keeps a veil behind the white text', async () => {
		const day = (offset: number) => new Date(2026, 10, 15 + offset, 14, 1);
		const offsets = Array.from({ length: 30 }, (_, i) => i);
		const meadowDay = day(offsets.find(i => hataTodayBackdrop(day(i), true) === 'meadow')!);
		const treeDay = day(offsets.find(i => hataTodayBackdrop(day(i), true) === 'tree')!);
		const greeting = (target: Element) => target.querySelector<HTMLElement>('[data-today-slide="greeting"]')!;
		const { target, state } = mount({ theme: 'sprout', now: meadowDay, carousel: carousel({ greeting: { bg: 'tree', blur: 0 }, slides: [] }) });
		expect(greeting(target).querySelector('[data-today-meadow]')).not.toBeNull();
		expect(greeting(target).querySelector('[data-tree]')).toBeNull();
		// 管理者がぼかしを0にしていても、明るい草原の上の白い文字のために、文字の後ろのベールと文字の側の影は敷く
		// 2026-11-27：灰色だとくすむので、草原の日のベールは影と同じ深い緑（data-backdrop="meadow" で色を変える）
		expect(greeting(target).querySelector('[data-pos][aria-hidden="true"][data-backdrop]')?.getAttribute('data-backdrop')).toBe('meadow');
		// ぼかしが0なら、絵をぼかす層は敷かない
		expect(greeting(target).querySelector('[data-today-blur]')).toBeNull();
		expect(greeting(target).querySelector('[data-meadow-shade]')?.getAttribute('data-pos')).toBe('left');
		state.value = { theme: 'sprout', now: treeDay, carousel: carousel({ greeting: { bg: 'tree', blur: 0 }, slides: [] }) };
		await nextTick();
		expect(greeting(target).querySelector('[data-today-meadow]')).toBeNull();
		expect(greeting(target).querySelector('[data-tree]')).not.toBeNull();
		expect(greeting(target).querySelector('[data-pos][aria-hidden="true"]')).toBeNull();
		expect(greeting(target).querySelector('[data-meadow-shade]')).toBeNull();
		// 暗いテーマはいつも季節の木
		state.value = { theme: 'firefly', now: meadowDay, carousel: carousel({ greeting: { bg: 'tree' }, slides: [] }) };
		await nextTick();
		expect(greeting(target).querySelector('[data-today-meadow]')).toBeNull();
		expect(greeting(target).querySelector('[data-tree]')).not.toBeNull();
		// 管理者が単色・画像を選んでいたら、そのまま
		state.value = { theme: 'sprout', now: meadowDay, carousel: carousel({ greeting: { bg: 'solid', color: '#4A3A24' }, slides: [] }) };
		await nextTick();
		expect(greeting(target).querySelector('[data-today-meadow]')).toBeNull();
		expect(greeting(target).querySelector('[data-tree]')).toBeNull();
	});

	test('an image background without an image falls back to its colour', () => {
		const { target } = mount({ carousel: carousel({ slides: [slide({ id: 'img', bg: 'image', image: null, color: '#2B3A2E' }), slide({ id: 'img2', bg: 'image', image: '/files/a.webp' })] }) });
		const [, first, second] = target.querySelectorAll<HTMLElement>('[data-today-slide]');
		expect(['#2b3a2e', 'rgb(43, 58, 46)']).toContain(first.style.background.toLowerCase());
		expect(first.querySelector('img')).toBeNull();
		expect(second.querySelector('img')?.getAttribute('src')).toBe('/files/a.webp');
	});

	test('arrows and dots can be turned off', () => {
		const { target } = mount({ carousel: carousel({ settings: { arrows: false, dots: false } }) });
		expect(target.querySelector('[aria-label="前へ"]')).toBeNull();
		expect(target.querySelector('[aria-label="スライドを選ぶ"]')).toBeNull();
	});

	test('the tree stays visible with animation off; only its motion stops, and slides do not auto-advance', async () => {
		vi.useFakeTimers();
		const prefs = await import('@/preferences.js') as unknown as { __setAnimation: (v: boolean) => void };
		prefs.__setAnimation(false);
		const { target } = mount({ carousel: carousel({ settings: { interval: 3 } }) });
		await nextTick();
		expect(target.querySelector('[data-tree]')!.getAttribute('data-animated')).toBe('false');
		vi.advanceTimersByTime(10000);
		await nextTick();
		expect(currentDot(target)).toBe('1枚目');
		prefs.__setAnimation(true);
	});

	test('auto-advances at the set interval and stops while hovered', async () => {
		vi.useFakeTimers();
		const { target } = mount({ carousel: carousel({ settings: { interval: 3 } }) });
		await nextTick();
		vi.advanceTimersByTime(2999);
		await nextTick();
		expect(currentDot(target)).toBe('1枚目');
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
		target.querySelector('section')!.dispatchEvent(new Event('pointerenter'));
		await nextTick();
		vi.advanceTimersByTime(9000);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
	});

	test('with hover pause off it keeps going; with auto off it never moves', async () => {
		vi.useFakeTimers();
		const { target, state } = mount({ carousel: carousel({ settings: { interval: 3, pauseHover: false } }) });
		await nextTick();
		target.querySelector('section')!.dispatchEvent(new Event('pointerenter'));
		await nextTick();
		vi.advanceTimersByTime(3000);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
		state.value = { carousel: carousel({ settings: { interval: 3, auto: false } }) };
		await nextTick();
		vi.advanceTimersByTime(9000);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
	});

	// 利用者の指示（2026-11-26）：自動でどんどん前へ進み続ける（最後の次は1枚目へ巻き戻さず、前に進む）
	test('with loop it keeps moving forward: after the last slide it slides on to a copy of the first, then lands on the real first', async () => {
		vi.useFakeTimers();
		const { target } = mount({ carousel: carousel({ settings: { interval: 3 } }) });
		await nextTick();
		const track = target.querySelector<HTMLElement>('[data-today-track]')!;
		Object.defineProperty(track, 'clientWidth', { configurable: true, value: 600 });
		const moves: [number, string][] = [];
		track.scrollTo = ((options: ScrollToOptions) => { moves.push([options.left ?? 0, String(options.behavior)]); track.scrollLeft = options.left ?? 0; }) as never;
		const ghost = target.querySelector<HTMLElement>('[data-today-ghost]')!;
		expect(ghost.getAttribute('aria-hidden')).toBe('true');
		expect(ghost.inert).toBe(true);
		vi.advanceTimersByTime(9000);
		await nextTick();
		// 3枚（あいさつ＋お知らせ2枚）を進んだ次は、写し（4枚目の位置）へ前に進む。写しは1枚目と同じ中身
		expect(moves.map(([left]) => left)).toEqual([600, 1200, 1800]);
		expect(currentDot(target)).toBe('1枚目');
		expect(ghost.textContent).toBe(target.querySelector('[data-today-slide="greeting"]')!.textContent);
		// 写しに着いたら、見えない一瞬で本物の1枚目へ
		track.dispatchEvent(new Event('scroll'));
		expect(moves.at(-1)).toEqual([0, 'auto']);
		expect(currentDot(target)).toBe('1枚目');
		// 1枚目の前へ戻るときも巻き戻さない：写しへ移ってから最後へ
		target.querySelector<HTMLButtonElement>('[aria-label="前へ"]')!.click();
		await nextTick();
		expect(moves.slice(-2).map(([left]) => left)).toEqual([1800, 1200]);
		expect(currentDot(target)).toBe('3枚目');
	});

	// 旗鯖fork(2026-11-26 利用者の指示): 矢印は普段は隠す。マウスは乗せたとき、タブレット（指）はタップしたときだけ
	test('the arrows are hidden on every device until a mouse hovers or a finger taps the carousel', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatagoes/HatagoesTodayWindow.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		// 隠すのは端末を問わない（メディアクエリの外）
		const base = style.slice(0, style.indexOf('@media (hover: hover) and (pointer: fine) {'));
		expect(base).toContain('.arrow { opacity: 0; pointer-events: none;');
		expect(base).toContain('.root[data-touch-active] .arrow,');
		const hover = style.slice(style.indexOf('@media (hover: hover) and (pointer: fine) {'));
		expect(hover).toContain('.root:is(:hover, :focus-within) .arrow { opacity: 1; pointer-events: auto; }');
	});

	test('a finger tap shows the arrows for a few seconds; a mouse press does not', async () => {
		vi.useFakeTimers();
		const { target } = mount({ carousel: carousel() });
		const root = target.querySelector<HTMLElement>('section')!;
		const press = (pointerType: string) => root.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType }));
		press('mouse');
		await nextTick();
		expect(root.hasAttribute('data-touch-active')).toBe(false);
		press('touch');
		await nextTick();
		expect(root.hasAttribute('data-touch-active')).toBe(true);
		vi.advanceTimersByTime(3000);
		press('touch');
		await nextTick();
		// 最後のタップから数え直す
		vi.advanceTimersByTime(3000);
		await nextTick();
		expect(root.hasAttribute('data-touch-active')).toBe(true);
		vi.advanceTimersByTime(600);
		await nextTick();
		expect(root.hasAttribute('data-touch-active')).toBe(false);
	});

	test('without loop it stops at the last slide and the arrows stop at the ends', async () => {
		vi.useFakeTimers();
		const { target } = mount({ carousel: carousel({ settings: { interval: 3, loop: false } }) });
		await nextTick();
		expect(target.querySelector<HTMLButtonElement>('[aria-label="前へ"]')!.disabled).toBe(true);
		vi.advanceTimersByTime(30000);
		await nextTick();
		expect(currentDot(target)).toBe('3枚目');
		expect(target.querySelector<HTMLButtonElement>('[aria-label="次へ"]')!.disabled).toBe(true);
		target.querySelector<HTMLButtonElement>('[aria-label="次へ"]')!.click();
		await nextTick();
		expect(currentDot(target)).toBe('3枚目');
	});

	test('fade: slides stack, only the current one can be used, and the arrows change it', async () => {
		const { target } = mount({ carousel: carousel({ settings: { transition: 'fade' } }) });
		expect(target.querySelector('section')!.getAttribute('data-transition')).toBe('fade');
		const shown = () => [...target.querySelectorAll('[data-today-slide]')].map(el => `${el.getAttribute('data-current')}/${el.hasAttribute('inert')}`);
		expect(shown()).toEqual(['true/false', 'false/true', 'false/true']);
		target.querySelector<HTMLButtonElement>('[aria-label="次へ"]')!.click();
		await nextTick();
		expect(shown()).toEqual(['false/true', 'true/false', 'false/true']);
	});

	test('renders the mascot slot when given', () => {
		const { target } = mount({}, true);
		expect(target.querySelector('[data-mascot]')).not.toBeNull();
	});
});
