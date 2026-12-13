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

function mount(props: Record<string, unknown>, mascot = false, dateCard = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const navigate = vi.fn();
	const state = ref(props);
	const app = createApp({ render: () => h(HatagoesTodayWindow, { theme: 'night', now: new Date(2026, 10, 15, 14, 1), ...state.value, onNavigate: navigate }, mascot ? { mascot: () => h('span', { 'data-mascot': '' }) } : dateCard ? { default: () => h('div', { 'data-date-card': '' }) } : undefined) });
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

	// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマでは、季節の木の枚を季節の景色にする
	test('seasonal theme turns tree slides into the scene', () => {
		const { target } = mount({ theme: 'holly', carousel: carousel({ greeting: { bg: 'tree', blur: 12 }, slides: [slide({ id: 't', bg: 'tree', pos: 'right' })] }) });
		const [greeting, notice] = target.querySelectorAll<HTMLElement>('[data-today-slide]');
		expect(greeting.querySelector('[data-season-scene="holly"]')).not.toBeNull();
		expect(greeting.getAttribute('data-season-scene')).toBe('holly');
		expect(greeting.querySelector('[data-tree]')).toBeNull();
		expect(greeting.querySelector('[data-today-meadow]')).toBeNull();
		expect(greeting.querySelector('[data-meadow-shade]')).toBeNull();
		// あいさつのぼかしが 0 より大きくても、景色の上にはぼかしも暗いベールも敷かない
		expect(greeting.querySelector('[data-today-blur]')).toBeNull();
		expect(greeting.querySelectorAll('[aria-hidden="true"][data-pos]').length).toBe(1);
		expect(greeting.querySelector('[data-season-scene]')?.hasAttribute('data-mirrored')).toBe(false);
		// 2 枚目からの季節の木の枚も景色にし、字が右寄りなら景色を左右反転する
		expect(notice.getAttribute('data-season-scene')).toBe('holly');
		expect(notice.querySelector('[data-tree]')).toBeNull();
		expect(notice.querySelector('svg[data-season-scene]')?.hasAttribute('data-mirrored')).toBe(true);
	});

	// 見直しで見つかった：字は景色の左半分の空きに載る前提だった。中央寄せ・長い題・長い名前では、富士や木の濃い色に濃い字が重なって読めない。
	// 景色の枚には、字の側に紙の色の薄いベールを敷く（暗いベールではない）
	test('scene slides lay a paper veil on the text side', () => {
		const { target } = mount({ theme: 'shogatsu', carousel: carousel({ greeting: { bg: 'tree', pos: 'center' }, slides: [slide({ id: 't', bg: 'tree', pos: 'right' }), slide({ id: 'img', bg: 'image', image: '/files/a.webp', blur: 8 })] }) });
		const [greeting, notice, image] = target.querySelectorAll<HTMLElement>('[data-today-slide]');
		for (const [slideEl, pos] of [[greeting, 'center'], [notice, 'right']] as const) {
			const veils = slideEl.querySelectorAll('[data-scene-veil]');
			expect(veils.length).toBe(1);
			expect(veils[0].getAttribute('data-pos')).toBe(pos);
			expect(veils[0].getAttribute('aria-hidden')).toBe('true');
		}
		// 管理者が選んだ画像の枚は今までどおり（暗いベールとぼかし）
		expect(image.querySelector('[data-scene-veil]')).toBeNull();
		expect(image.querySelector('[data-today-blur]')).not.toBeNull();
	});

	// 見直しで見つかった：白い点・白いフォーカスの輪・白いボタンが、雪や明るい空に溶けて見えない。
	// 今の枚が景色のときは窓に印を付け、点と輪をテーマの色にする
	test('controls follow the scene under them', async () => {
		vi.useFakeTimers();
		const { target } = mount({ theme: 'holly', carousel: carousel({ greeting: { bg: 'tree' }, slides: [slide({ id: 'img', bg: 'image', image: '/files/a.webp' })], settings: { interval: 3 } }) });
		const root = target.querySelector('section')!;
		await nextTick();
		expect(currentDot(target)).toBe('1枚目');
		expect(root.hasAttribute('data-scene-current')).toBe(true);
		vi.advanceTimersByTime(3000);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
		expect(root.hasAttribute('data-scene-current')).toBe(false);
	});

	test('other themes never mark the scene', () => {
		const { target } = mount({ theme: 'day', carousel: carousel({ greeting: { bg: 'tree' }, slides: [slide({ id: 't', bg: 'tree' })] }) });
		expect(target.querySelector('section')!.hasAttribute('data-scene-current')).toBe(false);
		expect(target.querySelector('[data-scene-veil]')).toBeNull();
	});

	test('keeps admin image slides as they are', () => {
		const { target } = mount({ theme: 'holly', carousel: carousel({ slides: [slide({ id: 'img', bg: 'image', image: '/files/a.webp' }), slide({ id: 'solid', bg: 'solid' })] }) });
		const [, image, solid] = target.querySelectorAll<HTMLElement>('[data-today-slide]');
		expect(image.querySelector('[data-season-scene]')).toBeNull();
		expect(image.hasAttribute('data-season-scene')).toBe(false);
		expect(image.querySelector('img')).not.toBeNull();
		expect(solid.querySelector('[data-season-scene]')).toBeNull();
	});

	test('other themes keep the tree', () => {
		const { target } = mount({ theme: 'day', carousel: carousel({ greeting: { bg: 'tree' }, slides: [slide({ id: 't', bg: 'tree' })] }) });
		expect(target.querySelector('[data-season-scene]')).toBeNull();
		const [greeting, notice] = target.querySelectorAll<HTMLElement>('[data-today-slide]');
		expect(greeting.querySelector('[data-tree], [data-today-meadow]')).not.toBeNull();
		expect(notice.querySelector('[data-tree]')).not.toBeNull();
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

	// 利用者の指摘（前からあったこと）：PC の Hatask のホームでは、1 枚目の日付カードの点が Next Task の紙の箱の字に重なっていた。
	// 日付カードの間だけ、点を右上の空き（空の上）へ上げ、空に溶けないようテーマの字の色にする
	test('the Hatask date card lifts the dots to the top corner', async () => {
		vi.useFakeTimers();
		const { target } = mount({ theme: 'day', layout: 'desktop', carousel: carousel({ settings: { interval: 3 } }) }, false, true);
		const root = target.querySelector('section')!;
		await nextTick();
		expect(target.querySelector('[data-date-card]')).not.toBeNull();
		expect(currentDot(target)).toBe('1枚目');
		expect(root.hasAttribute('data-slot-current')).toBe(true);
		expect(root.hasAttribute('data-scene-current')).toBe(true);
		vi.advanceTimersByTime(3000);
		await nextTick();
		expect(currentDot(target)).toBe('2枚目');
		expect(root.hasAttribute('data-slot-current')).toBe(false);
		expect(root.hasAttribute('data-scene-current')).toBe(false);
	});

	test('the date card keeps the dots where they are on phones and without a slot', () => {
		const phone = mount({ theme: 'day', layout: 'mobile', carousel: carousel() }, false, true);
		expect(phone.target.querySelector('section')!.hasAttribute('data-slot-current')).toBe(false);
		cleanup?.();
		const greeting = mount({ theme: 'day', layout: 'desktop', carousel: carousel() });
		expect(greeting.target.querySelector('section')!.hasAttribute('data-slot-current')).toBe(false);
	});

	test('dots on the date card sit in the top corner', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatagoes/HatagoesTodayWindow.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		const rule = style.match(/\.root\[data-slot-current\] \.dots \{([^}]*)\}/)?.[1] ?? '';
		expect(rule).toMatch(/top: var\(--hgt-slot-dots-top, \d+px\);/);
		expect(rule).toMatch(/right: var\(--hgt-slot-dots-right, \d+px\);/);
		expect(rule).toContain('left: auto;');
		expect(rule).toContain('bottom: auto;');
		expect(rule).toContain('transform: none;');
	});

	// 利用者の指摘（前からあったこと）：PC の 5 列のホームでは窓が小さく（幅 210〜285px・高さ 116〜145px）、お知らせの題がどのテーマでも上にはみ出していた。
	// 窓の幅で、見出しの上の小さな字を省き、題を 2 行までにし、ボタンを小さくして、点の上に収める
	test('small windows keep the notice inside', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatagoes/HatagoesTodayWindow.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		const root = style.match(/\n\.root \{([^}]*?)\n\t&\[data-layout='mobile'\]/)?.[1] ?? '';
		expect(root).toContain('container: hgt-window / inline-size;');
		const start = style.indexOf('@container hgt-window (max-width: 300px)');
		expect(start).toBeGreaterThan(0);
		let depth = 0;
		let end = start;
		for (let i = style.indexOf('{', start); i < style.length; i++) {
			if (style[i] === '{') depth++;
			else if (style[i] === '}' && --depth === 0) { end = i; break; }
		}
		const block = style.slice(start, end);
		const body = (name: string) => block.match(new RegExp(`\\.${name} \\{([^}]*)\\}`))?.[1] ?? '';
		// 点（下から 14〜22px）より上
		expect(Number(body('notice').match(/bottom: (\d+)px/)?.[1])).toBeGreaterThanOrEqual(28);
		expect(body('kicker')).toContain('display: none;');
		expect(Number(body('noticeTitle').match(/font-size: (\d+)px/)?.[1])).toBeLessThanOrEqual(16);
		expect(body('noticeTitle')).toContain('-webkit-line-clamp: 2;');
		expect(Number(body('cta').match(/height: (\d+)px/)?.[1])).toBeLessThanOrEqual(28);
	});

	// 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): 長い題は、中くらいの窓（PC の 2 段組み）やスマホでも上にはみ出していた。
	// 窓の高さに入る行数まで（中くらいの窓は 3 行、スマホは点の下に入る 2 行）にする
	test('medium windows and phones keep long notice titles inside', async () => {
		const source = (await import('node:fs')).readFileSync((await import('node:path')).resolve(process.cwd(), 'src/components/hatagoes/HatagoesTodayWindow.vue'), 'utf8');
		const style = source.slice(source.indexOf('<style'));
		const blockAt = (start: number) => {
			let depth = 0;
			for (let i = style.indexOf('{', start); i < style.length; i++) {
				if (style[i] === '{') depth++;
				else if (style[i] === '}' && --depth === 0) return style.slice(start, i);
			}
			return '';
		};
		const medium = style.indexOf('@container hgt-window (min-width: 301px) and (max-width: 480px)');
		expect(medium).toBeGreaterThan(0);
		const mediumTitle = blockAt(medium).match(/\.noticeTitle \{([^}]*)\}/)?.[1] ?? '';
		expect(mediumTitle).toContain('display: -webkit-box;');
		expect(mediumTitle).toContain('-webkit-line-clamp: 3;');
		expect(mediumTitle).toContain('overflow: hidden;');
		const phone = style.match(/\n\.root\[data-layout='mobile'\] \.noticeTitle \{([^}]*)\}/)?.[1] ?? '';
		expect(phone).toContain('display: -webkit-box;');
		expect(phone).toContain('-webkit-line-clamp: 2;');
		expect(phone).toContain('overflow: hidden;');
	});
});
