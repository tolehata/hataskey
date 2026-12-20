/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const timeline = vi.hoisted(() => ({ reload: vi.fn(async () => {}), mounts: [] as string[], router: null as null | { pushByPath: (path: string, flag?: string | null) => unknown } }));
const composer = vi.hoisted(() => ({ adopt: vi.fn(() => true), focus: vi.fn() }));
vi.mock('@/components/hataskey3/Hk3DeckTimeline.vue', async () => {
	const { defineComponent: define, h: hh, onMounted, inject: take } = await import('vue');
	const { DI: keys } = await import('@/di.js');
	return { default: define({ props: ['src', 'list', 'antenna', 'channel'], setup(props, { expose }) { timeline.router = take(keys.router) as never; expose({ reload: timeline.reload }); onMounted(() => { timeline.mounts.push(props.src as string); }); return () => hh('div', { 'data-deck-timeline': props.src, 'data-target': props.list ?? props.antenna ?? props.channel ?? '' }); } }) };
});
vi.mock('@/components/hataskey3/Hk3Composer.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['compact', 'deck', 'menuPlacement', 'draftId'], emits: ['posted'], setup(props, { expose, emit }) { expose({ adopt: composer.adopt, focus: composer.focus }); return () => hh('button', { 'data-composer': props.draftId, onClick: () => emit('posted') }); } }) };
});
// 段階⑥：カラムの中のプロフィールと、ノートの中のリンク（MkA は useRouter().pushByPath で移る）
const swipePref = vi.hoisted(() => ({ value: true }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { get enableHorizontalSwipe() { return swipePref.value; } } } }));
// 旗鯖fork: スワイプの判定は、UI に合わせて保存先を選ぶ値を読む
vi.mock('@/utility/horizontal-swipe-preference.js', () => ({ horizontalSwipeEnabled: { get value() { return swipePref.value; } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', username: 'me', avatarUrl: 'https://example.invalid/me.webp' } }));
const outer = vi.hoisted(() => ({ pushByPath: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => outer }));
vi.mock('@/components/hatagoes/HatagoesProfilePanel.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['acct', 'selfId'], emits: ['close', 'navigate'], setup: (props, { emit }) => () => hh('div', { 'data-profile': props.acct ?? `self:${props.selfId}` }, [hh('button', { type: 'button', 'aria-label': 'Timelineにもどる', onClick: () => emit('close') })]) }) };
});
// 2026-11-19：細い欄の種類のプルダウン（Hatask のポップアップメニュー）
// 2026-11-19：リスト・アンテナ・チャンネルの一覧（カラムの中に開く）
const api = vi.hoisted(() => ({ call: vi.fn(async (endpoint: string) => ({
	'users/lists/list': [{ id: 'l1', name: '友だち' }],
	'antennas/list': [{ id: 'a1', name: '旗鯖' }],
	'channels/followed': [{ id: 'c1', name: '雑談' }],
	'channels/my-favorites': [{ id: 'c1', name: '雑談' }, { id: 'c2', name: 'お知らせ' }],
} as Record<string, unknown>)[endpoint] ?? []) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
import HatagoesTimelineCard from './HatagoesTimelineCard.vue';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; timeline.reload.mockClear(); timeline.mounts.length = 0; composer.adopt.mockClear(); composer.focus.mockClear(); api.call.mockClear(); });

function mount(layout: 'desktop' | 'mobile' = 'desktop') {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const navigate = vi.fn();
	let card!: InstanceType<typeof HatagoesTimelineCard>;
	const app = createApp(defineComponent({ render: () => h(HatagoesTimelineCard, { layout, onNavigate: navigate, ref: (el: unknown) => { if (el) card = el as InstanceType<typeof HatagoesTimelineCard>; } }) }));
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return { target, navigate, card: () => card };
}

describe('HataGoes timeline card', () => {
	test('switches between the four timelines', async () => {
		const { target } = mount();
		const kinds = target.querySelectorAll<HTMLButtonElement>('[aria-label="タイムラインの種類"] button');
		expect([...kinds].map(el => el.getAttribute('aria-label'))).toEqual(['ホーム', 'ローカル', 'ソーシャル', 'グローバル', 'リスト・アンテナ・チャンネル']);
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('home');
		kinds[2].click();
		await nextTick();
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('social');
		expect(kinds[2].getAttribute('aria-pressed')).toBe('true');
		expect(timeline.mounts).toEqual(['home', 'social']);
	});

	test('refresh reloads the shown timeline', async () => {
		const { target } = mount();
		target.querySelector<HTMLButtonElement>('[aria-label="タイムラインを更新"]')!.click();
		await nextTick();
		expect(timeline.reload).toHaveBeenCalledTimes(1);
	});

	test('PC: the + opens the UI S composer in place, and posting closes it', async () => {
		const { target } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		const collapse = target.querySelector('[data-composer]')!.closest('[inert]') as HTMLElement | null;
		expect(collapse).not.toBeNull();
		plus.click();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
		expect(target.querySelector('[data-composer]')!.closest('[inert]')).toBeNull();
		expect(composer.focus).toHaveBeenCalled();
		target.querySelector<HTMLButtonElement>('[data-composer]')!.click();
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('false');
	});

	// 利用者の指摘（2026-11-17）：PC の見出しで切り替えがはみ出さないよう、＋は右端に置く。
	// 段階⑥（キャンバス MergedPC）：自分のアイコン・真ん中に種類・更新・＋の順（更新は＋の左）
	test('PC: the head is avatar, centered kinds, refresh and then the + at the right end', async () => {
		const { target } = mount();
		const head = target.querySelector<HTMLElement>('[aria-label="投稿する"]')!.parentElement!;
		expect([...head.children].map(el => el.getAttribute('aria-label') ?? el.firstElementChild?.getAttribute('aria-label'))).toEqual(['自分のプロフィール', 'タイムラインの種類', 'タイムラインを更新', '投稿する']);
	});

	// 2026-11-19 利用者の指示：細い欄では種類をプルダウンで選ぶ。ポップアップではなく、カラムの中に一覧が開く（見た目の切り替えは CSS のコンテナクエリ）
	test('PC: the kind pulldown opens an inline list inside the column and switches', async () => {
		const { target } = mount();
		const select = target.querySelector<HTMLButtonElement>('[data-kind-select]')!;
		const panel = target.querySelector<HTMLElement>('[data-kind-panel]')!;
		expect(select.getAttribute('aria-label')).toBe('タイムラインの種類：ホーム');
		expect(select.getAttribute('aria-controls')).toBe(panel.id);
		expect(panel.dataset.open).toBe('false');
		expect(panel.hasAttribute('inert')).toBe(true);
		select.click(); await nextTick();
		expect(select.getAttribute('aria-expanded')).toBe('true');
		expect(panel.dataset.open).toBe('true');
		expect(panel.hasAttribute('inert')).toBe(false);
		expect(window.document.querySelector('[role="menu"]')).toBeNull();
		const global = [...panel.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'グローバル')!;
		global.click(); await nextTick();
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('global');
		expect(select.getAttribute('aria-label')).toBe('タイムラインの種類：グローバル');
		expect(panel.dataset.open).toBe('false');
	});

	// 2026-11-26 利用者の指摘：無いときは「〇〇はまだありません」ではなく、見出しの右の数を 0 にする（ある種類も数を出す）
	test('each group shows its count in the heading; an empty group shows 0 instead of a sentence', async () => {
		const original = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string) => endpoint === 'antennas/list' ? [] : original(endpoint));
		try {
			const { target } = mount('desktop');
			target.querySelector<HTMLButtonElement>('[data-kind-more]')!.click();
			await vi.waitFor(() => expect(target.textContent).toContain('友だち'));
			const panel = target.querySelector<HTMLElement>('[data-kind-panel]')!;
			const count = (label: string) => panel.querySelector(`section[aria-label="${label}"] h3 [data-kind-count]`)?.textContent;
			expect([count('リスト'), count('アンテナ'), count('チャンネル')]).toEqual(['1', '0', '2']);
			expect(panel.textContent).not.toContain('まだありません');
			expect(panel.querySelectorAll('section[aria-label="アンテナ"] button')).toHaveLength(0);
		} finally {
			api.call.mockImplementation(original);
		}
	});

	// 2026-11-19 利用者の指示：リスト・アンテナ・チャンネルも選べる（スマホも同じ。5つ目のボタンから）
	test.each(['desktop', 'mobile'] as const)('%s: lists, antennas and channels open in the column and become the timeline', async layout => {
		const { target } = mount(layout);
		const more = target.querySelector<HTMLButtonElement>('[data-kind-more]')!;
		more.click(); await vi.waitFor(() => expect(target.textContent).toContain('友だち'));
		expect(api.call.mock.calls.map(call => call[0]).sort()).toEqual(['antennas/list', 'channels/followed', 'channels/my-favorites', 'users/lists/list']);
		const panel = target.querySelector<HTMLElement>('[data-kind-panel]')!;
		expect([...panel.querySelectorAll('section')].map(section => section.getAttribute('aria-label'))).toEqual(['リスト', 'アンテナ', 'チャンネル']);
		// お気に入りとフォローの両方にあるチャンネルは1つだけ
		expect([...panel.querySelectorAll('section[aria-label="チャンネル"] button')].map(button => button.textContent)).toEqual(['雑談', 'お知らせ']);
		[...panel.querySelectorAll<HTMLButtonElement>('section[aria-label="アンテナ"] button')][0].click(); await nextTick();
		const deck = target.querySelector<HTMLElement>('[data-deck-timeline]')!;
		expect(deck.dataset.deckTimeline).toBe('antenna');
		expect(deck.dataset.target).toBe('a1');
		expect(more.getAttribute('aria-pressed')).toBe('true');
		expect(more.getAttribute('aria-label')).toBe('アンテナ：旗鯖');
		expect(panel.dataset.open).toBe('false');
		// ほかの種類に戻すと、5つ目のボタンは選ばれていない形に戻る
		target.querySelector<HTMLButtonElement>('[aria-label="タイムラインの種類"] button[aria-label="ホーム"]')!.click(); await nextTick();
		expect(target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline')).toBe('home');
		expect(more.getAttribute('aria-pressed')).toBe('false');
	});

	test('mobile: there is no kind pulldown button (the capsule is centered by the layout)', () => {
		const { target } = mount('mobile');
		expect(target.querySelector('[data-kind-select]')).toBeNull();
	});

	// 旗鯖fork: 段階6.5。シェルの見出しの「投稿する」から開く。開いたままもう一度呼んでも閉じない。
	test('openCompose from the shell header opens the composer and keeps it open', async () => {
		const { target, card } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		card().openCompose();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
		expect(composer.focus).toHaveBeenCalledOnce();
		card().openCompose();
		await nextTick(); await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
	});

	test('a reply handed over opens the composer; a refused one stays closed', async () => {
		const { target, card } = mount();
		const plus = target.querySelector<HTMLButtonElement>('[aria-label="投稿する"]')!;
		composer.adopt.mockReturnValueOnce(false);
		expect(card().adopt({ reply: { id: 'n' } as never })).toBe(false);
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('false');
		expect(card().adopt({ reply: { id: 'n' } as never })).toBe(true);
		await nextTick();
		expect(plus.getAttribute('aria-expanded')).toBe('true');
	});

	test('Open Timeline goes to the main timeline', () => {
		const { target, navigate } = mount();
		[...target.querySelectorAll('button')].find(el => el.textContent === 'Open Timeline')!.click();
		expect(navigate).toHaveBeenCalledWith('/');
	});

	test('phone: no title, no inline composer, no Open Timeline (the + at the bottom posts)', () => {
		const { target } = mount('mobile');
		expect(target.querySelector('h2')).toBeNull();
		expect(target.querySelector('[aria-label="投稿する"]')).toBeNull();
		expect(target.querySelector('[data-composer]')).toBeNull();
		expect(target.textContent).not.toContain('Open Timeline');
		expect(target.querySelector('[data-deck-timeline]')).not.toBeNull();
	});

	// 段階⑥：見出しの文字を外し、左に自分のアイコン。押すとカラムの中でプロフィール、← で戻る
	test('PC: the avatar opens my profile inside the column and the back button returns to the timeline', async () => {
		const { target } = mount();
		expect(target.querySelector('h2')).toBeNull();
		const me = target.querySelector<HTMLButtonElement>('[aria-label="自分のプロフィール"]')!;
		expect(me.querySelector('img')?.getAttribute('src')).toBe('https://example.invalid/me.webp');
		me.click();
		await nextTick();
		expect(target.querySelector('[data-profile]')?.getAttribute('data-profile')).toBe('self:me');
		target.querySelector<HTMLButtonElement>('[aria-label="Timelineにもどる"]')!.click();
		await nextTick();
		expect(target.querySelector('[data-profile]')).toBeNull();
		// 種類のアイコンは通常のタイムラインと同じ
		expect([...target.querySelectorAll('[aria-label="タイムラインの種類"] button i')].map(el => el.className)).toEqual(['ti ti-home', 'ti ti-planet', 'ti ti-universe', 'ti ti-whirl', 'ti ti-dots']);
	});

	test('PC: a profile link inside the column opens in place, other links and Ctrl+click go through the outer router', async () => {
		outer.pushByPath.mockClear();
		const { target } = mount();
		await nextTick();
		const router = timeline.router!;
		expect(router).not.toBeNull();
		router.pushByPath('/@alice@example.com', null);
		await nextTick();
		expect(target.querySelector('[data-profile]')?.getAttribute('data-profile')).toBe('alice@example.com');
		expect(outer.pushByPath).not.toHaveBeenCalled();
		router.pushByPath('/notes/abc', null);
		expect(outer.pushByPath).toHaveBeenLastCalledWith('/notes/abc', null);
		router.pushByPath('/@bob', 'forcePage');
		expect(outer.pushByPath).toHaveBeenLastCalledWith('/@bob', 'forcePage');
		router.pushByPath('/@bob/notes', null);
		expect(outer.pushByPath).toHaveBeenLastCalledWith('/@bob/notes', null);
	});

	test('phone: no avatar, and profile links keep their usual page', async () => {
		outer.pushByPath.mockClear();
		const { target } = mount('mobile');
		await nextTick();
		expect(target.querySelector('[aria-label="自分のプロフィール"]')).toBeNull();
		timeline.router!.pushByPath('/@alice', null);
		expect(outer.pushByPath).toHaveBeenCalledWith('/@alice', null);
		expect(target.querySelector('[data-profile]')).toBeNull();
	});

	// 段階⑥：左右のスワイプで種類を切り替える（本体の「横スワイプ」の設定と、指・ペンのときだけ）
	test('swipes between the timelines with a finger when horizontal swipe is on', async () => {
		const { target } = mount();
		const body = target.querySelector<HTMLElement>('[data-deck-timeline]')!.parentElement!;
		const swipe = (from: number, to: number, pointerType = 'touch', dy = 0) => {
			body.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: from, clientY: 100, pointerType }));
			body.dispatchEvent(Object.assign(new Event('pointerup'), { clientX: to, clientY: 100 + dy, pointerType }));
		};
		const shown = () => target.querySelector('[data-deck-timeline]')?.getAttribute('data-deck-timeline');
		swipe(300, 200);
		await nextTick();
		expect(shown()).toBe('local');
		swipe(200, 300);
		await nextTick();
		expect(shown()).toBe('home');
		swipe(200, 300);
		await nextTick();
		expect(shown()).toBe('global'); // 先頭から右へは最後へ回る
		swipe(300, 200, 'mouse');
		swipe(300, 270);
		swipe(300, 200, 'touch', 120); // 縦に大きく動いたのはスクロール
		await nextTick();
		expect(shown()).toBe('global');
		swipePref.value = false;
		swipe(300, 200);
		await nextTick();
		expect(shown()).toBe('global');
		swipePref.value = true;
	});
});
