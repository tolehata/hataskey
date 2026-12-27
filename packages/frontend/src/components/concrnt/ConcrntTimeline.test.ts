/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, reactive } from 'vue';
import ConcrntTimeline from './ConcrntTimeline.vue';
import type { ConcrntMessage } from '@/utility/concrnt/types.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { concrntDestinations, concrntPostHome, concrntPostedRevision, refreshConcrntLists } from '@/utility/concrnt/composer.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { createHataskeyTimelineNewNotes, hataskeyTimelineNewNotesKey } from '@/utility/hataskey-timeline-new-notes.js';

const calls = vi.hoisted(() => ({
	initialize: vi.fn(), loadSelection: vi.fn(), saveSelection: vi.fn(), popup: vi.fn(), popupMenu: vi.fn(), confirm: vi.fn(), alert: vi.fn(), mediaLists: [] as unknown[][],
	client: { getLists: vi.fn(), getTimeline: vi.fn(), getCommunityTimeline: vi.fn(), getTimelineInfo: vi.fn(), getMessage: vi.fn(), addReaction: vi.fn(), removeReaction: vi.fn(), getReactionUsers: vi.fn() },
	streams: [] as Array<{ options: Record<string, any>; setTimelines: ReturnType<typeof vi.fn>; setSocket: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }>,
}));
vi.mock('@/utility/concrnt/realtime.js', () => ({
	CONCRNT_POLL_INTERVAL_MS: 30000,
	createConcrntTimelineStream: (options: Record<string, any>) => {
		const stream = { options, setTimelines: vi.fn(), setSocket: vi.fn(), pause: vi.fn(), resume: vi.fn(), dispose: vi.fn() };
		calls.streams.push(stream);
		return stream;
	},
}));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ initialized: true, busy: false, currentOwner: 'local.example/owner-one', status: 'connected', connection: { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' }, settings: { profile: 'main', enabled: true, notifications: true, popups: true, save: 'device' }, profiles: [], revision: 0, operations: [], read: [], error: null, realtime: 'idle' }),
		initializeConcrnt: calls.initialize,
		runConcrntAction: (action: (client: typeof calls.client) => Promise<unknown>) => action(calls.client),
		loadConcrntListSelection: calls.loadSelection, saveConcrntListSelection: calls.saveSelection,
	};
});
vi.mock('@/os.js', () => ({ popup: calls.popup, popupMenu: calls.popupMenu, confirm: calls.confirm, alert: calls.alert, toast: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { enableInfiniteScroll: false, newNoteReceivedNotificationBehavior: 'count' }, r: { 'simpleUi.deckMode': { value: false }, 'simpleUi.noteSpacing': { value: 'moderate' }, newNoteReceivedNotificationBehavior: { value: 'count' } } } }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`, getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}` }));
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	return { store: { r: { realtimeMode: ref(true) } } };
});
vi.mock('@/components/MkMediaList.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ props: ['mediaList'], setup: p => () => { calls.mediaLists.push(p.mediaList); return h('div', { 'data-media': p.mediaList.length }); } }) };
});
vi.mock('@@/js/config.js', async importOriginal => ({ ...await importOriginal<object>(), ui: 'simple' }));

const message: ConcrntMessage = {
	uri: 'cckv://con1author/concrnt.world/profiles/main/posts/one', key: 'one', schema: 'https://schema.concrnt.world/m/markdown.json', kind: 'markdown',
	author: 'con1author', authorName: '', authorProfile: 'main', createdAt: '2026-10-20T00:00:00Z',
	body: 'テスト投稿 ![図](https://cdn.example/inline.png)', emojis: {}, media: [{ url: 'https://cdn.example/a.png', type: 'image/png' }], distributes: ['target-timeline'], visibility: 'unknown',
	reactions: [{ imageUrl: 'https://cdn.example/like.png', shortcode: '', count: 2, ownAssociationUris: [] }], associationCounts: {}, webUrl: 'https://concrnt.world/post/one',
};
const cleanups: Array<() => void> = [];
const mediaLists = calls.mediaLists;

async function flush() {
	for (let tick = 0; tick < 10; tick++) { await Promise.resolve(); await nextTick(); }
}

async function mountTimeline(initial: { active?: boolean; newNotesNavbarKey?: string; listsInNavbar?: boolean; listUri?: string; communityUri?: string; glassBg?: boolean; hataskeyUi?: boolean } = {}, setup: (app: ReturnType<typeof createApp>) => void = () => {}, exposed?: { value: unknown }) {
	const props = reactive({ active: true, embedded: true, hataskeyUi: true, ...initial });
	// The shells scroll their content element; the timeline measures "at the top" against it.
	const target = window.document.createElement('main');
	target.style.overflowY = 'auto';
	window.document.body.append(target);
	const app = createApp({ render: () => h(ConcrntTimeline, { ...props, ref: (value: unknown) => { if (exposed) exposed.value = value; } }) });
	setup(app);
	app.directive('tooltip', {});
	app.directive('appear', {});
	app.component('MkTime', { render: () => h('time') });
	app.component('MkLoading', { render: () => h('p', '読み込み中') });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await flush();
	return { target, props };
}

beforeEach(() => {
	calls.streams.length = 0;
	store.r.realtimeMode.value = true;
	Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => 'visible' });
	for (const call of [calls.initialize, calls.loadSelection, calls.saveSelection, calls.popup, calls.popupMenu, calls.confirm, calls.alert, ...Object.values(calls.client)]) call.mockReset();
	mediaLists.length = 0;
	calls.initialize.mockResolvedValue(undefined);
	calls.loadSelection.mockResolvedValue(null);
	calls.saveSelection.mockResolvedValue(undefined);
	calls.popup.mockReturnValue({ dispose: vi.fn() });
	calls.client.getLists.mockResolvedValue([{ uri: 'list-main', name: 'いつものリスト', timelines: ['one'], pinned: true, excludeSelf: false, defaultPostHome: true, defaultPostTimelines: ['one'] }]);
	calls.client.getTimeline.mockResolvedValue({ items: [message], next: null, unavailable: 0, timelines: ['tl-home', 'one'] });
	calls.client.getMessage.mockResolvedValue({ ...message, reactions: [{ ...message.reactions[0], count: 3, ownAssociationUris: ['ccfs://mine'] }] });
	calls.client.addReaction.mockResolvedValue({ status: 'complete' });
	Object.assign(concrntState, { realtime: 'idle', currentOwner: 'local.example/owner-one', status: 'connected', settings: { profile: 'main', enabled: true, notifications: true, popups: true, save: 'device' }, revision: concrntState.revision + 1 });
	mediaLists.length = 0;
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	Reflect.deleteProperty(window.document, 'visibilityState');
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const fresh = (id: string, extra: Partial<ConcrntMessage> = {}): ConcrntMessage => ({ ...message, uri: `cckv://con1author/concrnt.world/profiles/main/posts/${id}`, key: id, body: `新着 ${id}`, media: [], reactions: [], createdAt: '2026-10-21T00:00:00Z', ...extra });
const bodies = (target: HTMLElement) => [...target.querySelectorAll('[data-concrnt-timeline-ui] > *')].map(note => note.textContent ?? '');

describe('CTL timeline', () => {
	test('an inactive retained timeline waits until activated before loading data', async () => {
		const { props, target } = await mountTimeline({ active: false });
		expect(calls.client.getTimeline).not.toHaveBeenCalled();
		props.active = true;
		await flush();
		expect(calls.client.getTimeline).toHaveBeenCalledWith('main', undefined, undefined, expect.anything());
		expect(target.textContent).toContain('テスト投稿');
	});

	test('a result arriving after deactivation cannot appear in the retained list', async () => {
		let complete!: (page: unknown) => void;
		calls.client.getTimeline.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
		const { props, target } = await mountTimeline();
		props.active = false;
		await flush();
		complete({ items: [{ ...message, body: '破棄する古い応答' }], next: null, unavailable: 0 });
		await flush();
		expect(target.textContent).not.toContain('破棄する古い応答');
		props.active = true;
		await flush();
		expect(target.textContent).toContain('テスト投稿');
	});

	test('notes use the Hataskey UI card contract and never show the raw CCID', async () => {
		const { target } = await mountTimeline();
		expect(target.querySelector('[data-concrnt-timeline-ui="hataskey"]')).not.toBeNull();
		expect(target.querySelector('[data-concrnt-note-mode="hataskey-normal"]')).not.toBeNull();
		expect(target.textContent).toContain('名前未設定のユーザー');
		expect(target.textContent).not.toContain('con1author');
		// No inline composer, reaction picker or notification list is placed in the timeline.
		expect(target.querySelector('textarea')).toBeNull();
		expect(target.querySelector('form')).toBeNull();
	});

	test('attached and inline images go to the in-app media list instead of links', async () => {
		const { target } = await mountTimeline();
		expect(target.querySelector('a[href="https://cdn.example/a.png"]')).toBeNull();
		expect(target.querySelector('a[href="https://cdn.example/inline.png"]')).toBeNull();
		const files = mediaLists.at(-1) as { url: string }[];
		expect(files.map(file => file.url)).toEqual(['a.png', 'inline.png'].map(name => `https://proxy.example/image?url=${encodeURIComponent(`https://cdn.example/${name}`)}`));
		expect(target.textContent).not.toContain('![図]');
	});

	test('clicking the author opens the profile popup without navigating away', async () => {
		const { target } = await mountTimeline();
		target.querySelector<HTMLButtonElement>('button[aria-label$="のプロフィール"]')!.click();
		await flush();
		expect(calls.popup).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ ccid: 'con1author', profileId: 'main' }), expect.anything());
	});

	test('reacting to an existing reaction updates only that post instead of reloading the timeline', async () => {
		const { target } = await mountTimeline();
		const before = calls.client.getTimeline.mock.calls.length;
		target.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click();
		await flush();
		expect(calls.client.addReaction).toHaveBeenCalledWith('one', expect.objectContaining({ imageUrl: 'https://cdn.example/like.png' }), 'main');
		expect(calls.client.getTimeline.mock.calls.length).toBe(before);
		expect(target.querySelector('button[aria-pressed="true"]')?.textContent).toContain('3');
	});

	test('hovering a reaction lists who reacted', async () => {
		vi.useFakeTimers();
		calls.client.getReactionUsers.mockResolvedValue({ shortcode: 'like', users: [{ ccid: 'con1a', profile: 'main', name: 'リアクションした人' }, { ccid: 'con1b', profile: 'main', name: '' }] });
		const { target } = await mountTimeline();
		target.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.dispatchEvent(new MouseEvent('mouseenter'));
		await vi.advanceTimersByTimeAsync(350);
		vi.useRealTimers();
		await flush();
		const tip = window.document.querySelector('.concrnt-reaction-tip');
		expect(calls.client.getReactionUsers).toHaveBeenCalledWith(message.uri, 'https://cdn.example/like.png', 10);
		expect(tip?.textContent).toContain('リアクションした人');
		expect(tip?.textContent).toContain(':like:');
		expect(tip?.textContent).not.toContain('con1a');
	});

	test('a confirmed post elsewhere refreshes an active timeline', async () => {
		await mountTimeline();
		const before = calls.client.getTimeline.mock.calls.length;
		concrntPostedRevision.value++;
		await flush();
		expect(calls.client.getTimeline.mock.calls.length).toBe(before + 1);
	});

	test('changing account generation clears the displayed messages', async () => {
		const { target } = await mountTimeline();
		calls.client.getTimeline.mockImplementation(() => new Promise(() => {}));
		concrntState.currentOwner = 'local.example/owner-two';
		concrntState.revision++;
		await flush();
		expect(target.textContent).not.toContain('テスト投稿');
	});
	test('there is no manual refresh button; pull-to-refresh stays exposed', async () => {
		const { target } = await mountTimeline();
		expect(target.querySelector('button[aria-label="更新"]')).toBeNull();
		expect(target.querySelector('.ti-refresh')).toBeNull();
	});
});

describe('CTL realtime', () => {
	test('listens to the timelines the page was read from and inserts a new post while at the top', async () => {
		const { target } = await mountTimeline();
		expect(calls.streams).toHaveLength(1);
		expect(calls.streams[0].options.timelines).toEqual(['tl-home', 'one']);
		calls.client.getMessage.mockResolvedValueOnce(fresh('two'));
		calls.streams[0].options.onNew([fresh('two').uri, message.uri]);
		await flush();
		// A post already shown is not fetched again.
		expect(calls.client.getMessage).toHaveBeenCalledTimes(1);
		expect(calls.client.getMessage).toHaveBeenCalledWith(fresh('two').uri);
		expect(bodies(target)[0]).toContain('新着 two');
		expect(bodies(target)[1]).toContain('テスト投稿');
		expect(target.textContent).not.toContain('件の新しい投稿');
	});

	test('two new timeline items that resolve to the same post show it once (W2)', async () => {
		const { target } = await mountTimeline();
		// 新着の行の href はタイムラインの項目の鍵。サーバーは転送で本当の投稿を返すので、別の項目が同じ投稿になることがある。
		calls.client.getMessage.mockImplementation(async (uri: string) => uri.endsWith('/message') ? message : fresh('two'));
		calls.streams[0].options.onNew(['cckv://con1author/concrnt.world/profiles/main/home-timeline/x', 'cckv://con1author/concrnt.world/profiles/main/home-timeline/y', 'cckv://con1author/concrnt.world/profiles/main/home-timeline/message']);
		await flush();
		expect(calls.client.getMessage).toHaveBeenCalledTimes(3);
		expect(bodies(target).filter(text => text.includes('新着 two'))).toHaveLength(1);
		expect(bodies(target).filter(text => text.includes('テスト投稿'))).toHaveLength(1);
	});

	test('while reading further down, new posts wait behind the banner with their count', async () => {
		const { target } = await mountTimeline();
		target.scrollTop = 600;
		calls.client.getMessage.mockImplementation(async (uri: string) => fresh(uri.split('/').at(-1)!));
		calls.streams[0].options.onNew([fresh('three').uri, fresh('two').uri]);
		await flush();
		expect(bodies(target)[0]).toContain('テスト投稿');
		const banner = [...target.querySelectorAll('button')].find(button => button.textContent?.includes('2件の新しい投稿'));
		expect(banner).toBeTruthy();
		expect(banner!.querySelector('.ti-arrow-up')).not.toBeNull();
		banner!.click();
		await flush();
		expect(bodies(target).slice(0, 3).map(text => text.match(/新着 \w+|テスト投稿/)?.[0])).toEqual(['新着 three', '新着 two', 'テスト投稿']);
		expect(target.textContent).not.toContain('件の新しい投稿');
	});

	test('scrolling back to the top releases waiting posts', async () => {
		const { target } = await mountTimeline();
		target.scrollTop = 600;
		calls.client.getMessage.mockResolvedValueOnce(fresh('two'));
		calls.streams[0].options.onNew([fresh('two').uri]);
		await flush();
		expect(bodies(target)[0]).toContain('テスト投稿');
		target.scrollTop = 0;
		target.dispatchEvent(new Event('scroll'));
		await flush();
		expect(bodies(target)[0]).toContain('新着 two');
	});

	test('in the Hataskey UI the waiting posts use the navbar notice instead of an in-list banner', async () => {
		const notices = createHataskeyTimelineNewNotes(() => 'main:ctl');
		const { target } = await mountTimeline({ newNotesNavbarKey: 'main:ctl' }, app => app.provide(hataskeyTimelineNewNotesKey, notices));
		target.scrollTop = 600;
		calls.client.getMessage.mockResolvedValueOnce(fresh('two', { authorAvatarUrl: 'https://cdn.example/face.png' }));
		calls.streams[0].options.onNew([fresh('two').uri]);
		await flush();
		expect(notices.notice.value).toMatchObject({ count: 1, icon: 'ti ti-arrow-up', avatars: [{ url: `https://proxy.example/avatar?url=${encodeURIComponent('https://cdn.example/face.png')}` }] });
		expect(notices.notice.value?.text).toContain('1件の新しい投稿');
		expect(target.textContent).not.toContain('件の新しい投稿');
		await notices.notice.value!.show();
		await flush();
		expect(bodies(target)[0]).toContain('新着 two');
		expect(notices.notice.value).toBeNull();
	});

	test('a deleted post leaves the list and the waiting queue', async () => {
		const { target } = await mountTimeline();
		calls.streams[0].options.onDeleted(message.uri);
		await flush();
		expect(target.textContent).not.toContain('テスト投稿');
	});

	test('a reaction elsewhere swaps in the refreshed post under the same URI without reloading', async () => {
		const { target } = await mountTimeline();
		const before = calls.client.getTimeline.mock.calls.length;
		calls.client.getMessage.mockResolvedValueOnce({ ...message, reactions: [{ ...message.reactions[0], count: 7 }] });
		calls.streams[0].options.onUpdated(message.uri);
		await flush();
		expect(calls.client.getMessage).toHaveBeenCalledWith(message.uri);
		expect(calls.client.getTimeline.mock.calls.length).toBe(before);
		expect(target.querySelector('button[aria-pressed="false"]')?.textContent).toContain('7');
		// Updates for posts not on screen are not fetched.
		calls.streams[0].options.onUpdated('cckv://elsewhere');
		await flush();
		expect(calls.client.getMessage).toHaveBeenCalledTimes(1);
	});

	test('the shared state mirrors the stream and goes idle while the CTL is not shown', async () => {
		const { props } = await mountTimeline();
		const stream = calls.streams[0];
		stream.options.onState('reconnecting');
		expect(concrntState.realtime).toBe('reconnecting');
		props.active = false;
		await flush();
		expect(stream.pause).toHaveBeenCalled();
		expect(concrntState.realtime).toBe('idle');
		props.active = true;
		await flush();
		expect(stream.resume).toHaveBeenCalled();
		stream.options.onState('live');
		expect(concrntState.realtime).toBe('live');
		// The stream stops itself when consent is withdrawn.
		stream.options.onState('polling');
		stream.options.onState('idle');
		expect(concrntState.realtime).toBe('idle');
	});

	test('a hidden browser tab pauses listening until it is visible again', async () => {
		await mountTimeline();
		const stream = calls.streams[0];
		let state: DocumentVisibilityState = 'hidden';
		Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => state });
		window.document.dispatchEvent(new Event('visibilitychange'));
		await flush();
		expect(stream.pause).toHaveBeenCalledTimes(1);
		state = 'visible';
		window.document.dispatchEvent(new Event('visibilitychange'));
		await flush();
		expect(stream.resume).toHaveBeenCalledTimes(1);
	});

	test('switching lists points the same stream at the new timelines, and unmounting disposes it', async () => {
		const { props } = await mountTimeline();
		calls.client.getTimeline.mockResolvedValueOnce({ items: [message], next: null, unavailable: 0, timelines: ['tl-other'] });
		concrntPostedRevision.value++;
		await flush();
		expect(calls.streams).toHaveLength(1);
		expect(calls.streams[0].setTimelines).toHaveBeenCalledWith(['tl-other']);
		props.active = false;
		cleanups.splice(0).forEach(cleanup => cleanup());
		expect(calls.streams[0].dispose).toHaveBeenCalled();
		expect(concrntState.realtime).toBe('idle');
	});

	test('changing account generation drops the stream', async () => {
		await mountTimeline();
		calls.client.getTimeline.mockImplementation(() => new Promise(() => {}));
		concrntState.realtime = 'live';
		concrntState.revision++;
		await flush();
		expect(calls.streams[0].dispose).toHaveBeenCalled();
		expect(concrntState.realtime).toBe('idle');
	});
	test('switching lists stops hearing the old list at once and drops its posts still being read', async () => {
		const { target } = await mountTimeline();
		const stream = calls.streams[0];
		let oldPost!: (message: ConcrntMessage) => void;
		calls.client.getMessage.mockImplementationOnce(() => new Promise(resolve => { oldPost = resolve; }));
		stream.options.onNew([fresh('old-list').uri]);
		await flush();
		let newPage!: (page: unknown) => void;
		calls.client.getTimeline.mockImplementationOnce(() => new Promise(resolve => { newPage = resolve; }));
		target.querySelector<HTMLButtonElement>('.list-trigger')!.click();
		await flush();
		[...window.document.querySelectorAll<HTMLButtonElement>('.concrnt-list-popup button')].find(button => button.textContent?.includes('いつものリスト'))!.click();
		await flush();
		expect(stream.setTimelines).toHaveBeenLastCalledWith([]);
		oldPost(fresh('old-list'));
		await flush();
		newPage({ items: [message], next: null, unavailable: 0, timelines: ['tl-new'] });
		await flush();
		expect(stream.setTimelines).toHaveBeenLastCalledWith(['tl-new']);
		expect(target.textContent).toContain('テスト投稿');
		expect(target.textContent).not.toContain('新着 old-list');
		expect(target.textContent).not.toContain('件の新しい投稿');
	});

	test('with the lists in the navbar, there is no list picker or toolbar and the shell switches lists via selectList', async () => {
		calls.client.getLists.mockResolvedValue([
			{ uri: 'list-main', name: 'いつものリスト', timelines: ['one'], pinned: true, excludeSelf: false, defaultPostHome: true, defaultPostTimelines: ['one'] },
			{ uri: 'list-other', name: 'ほかのリスト', timelines: ['two'], pinned: false, excludeSelf: false, defaultPostHome: false, defaultPostTimelines: [] },
		]);
		const exposed = { value: null as null | { selectList: (uri: string) => Promise<void> } };
		const { target } = await mountTimeline({ listsInNavbar: true }, () => {}, exposed as { value: unknown });
		expect(target.querySelector('.list-trigger')).toBeNull();
		expect(target.querySelector('button[aria-label="送信履歴"]')).toBeNull();
		expect(target.querySelector('[data-concrnt-lists-in-navbar]')).not.toBeNull();
		calls.client.getTimeline.mockClear();
		await exposed.value!.selectList('list-other');
		await flush();
		expect(calls.saveSelection).toHaveBeenCalledWith('list-other');
		expect(calls.client.getTimeline).toHaveBeenCalledWith('main', 'list-other', undefined, expect.anything());
		await exposed.value!.selectList('');
		await flush();
		expect(calls.saveSelection).toHaveBeenLastCalledWith(null);
		expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
	});

	describe('a column that owns its list (deck CTL column: listUri)', () => {
		const twoLists = [
			{ uri: 'list-main', name: 'いつものリスト', timelines: ['one'], pinned: true, excludeSelf: false, defaultPostHome: true, defaultPostTimelines: ['one'] },
			{ uri: 'list-other', name: 'ほかのリスト', timelines: ['two'], pinned: false, excludeSelf: false, defaultPostHome: false, defaultPostTimelines: [] },
		];

		test('reads the given list, not the shared selection, and never reads or writes the shared selection', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			calls.loadSelection.mockResolvedValue('list-main');
			const { target } = await mountTimeline({ listUri: 'list-other' });
			expect(calls.client.getTimeline).toHaveBeenCalledWith('main', 'list-other', undefined, expect.anything());
			expect(calls.saveSelection).not.toHaveBeenCalled();
			// 列の頭がリストを受け持つので、リスト選びと道具の列は出さない。
			expect(target.querySelector('.list-trigger')).toBeNull();
			expect(target.querySelector('button[aria-label="送信履歴"]')).toBeNull();
			expect(target.querySelector('[data-concrnt-column-list]')).not.toBeNull();
		});

		test('the empty string is home, and changing the prop retargets and reloads this timeline only', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			const { props } = await mountTimeline({ listUri: '' });
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
			props.listUri = 'list-other';
			await flush();
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', 'list-other', undefined, expect.anything());
			expect(calls.streams[0].setTimelines).toHaveBeenCalledWith([]);
			props.listUri = '';
			await flush();
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
			expect(calls.saveSelection).not.toHaveBeenCalled();
		});

		test('reply from a card in a column posts to the column list; from the navbar timeline, to the shared selection', async () => {
			calls.client.getLists.mockResolvedValue([{ ...twoLists[0], defaultPostHome: false }, twoLists[1]]);
			const column = await mountTimeline({ listUri: 'list-main' });
			column.target.querySelector<HTMLButtonElement>('button[aria-label="返信"]')!.click();
			await flush();
			expect(concrntDestinations.value).toEqual(['one']);
			expect(concrntPostHome.value).toBe(false);
			await vi.waitFor(() => expect(calls.popup).toHaveBeenCalled());
			calls.popup.mock.calls.at(-1)![2].closed();
			calls.popup.mockClear();
			cleanups.splice(0).forEach(cleanup => cleanup());
			const navbar = await mountTimeline({ listsInNavbar: true });
			navbar.target.querySelector<HTMLButtonElement>('button[aria-label="返信"]')!.click();
			await flush();
			// 共有の選びはホーム（保存なし）なので、ホームだけ。
			expect(concrntDestinations.value).toEqual([]);
			expect(concrntPostHome.value).toBe(true);
			await vi.waitFor(() => expect(calls.popup).toHaveBeenCalled());
			calls.popup.mock.calls.at(-1)![2].closed();
			calls.popup.mockClear();
		});

		test('selecting a list while becoming active loads once, not twice', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			const { props } = await mountTimeline({ listUri: '', active: false });
			calls.client.getTimeline.mockClear();
			props.listUri = 'list-other';
			props.active = true;
			await flush();
			expect(calls.client.getTimeline).toHaveBeenCalledTimes(1);
			expect(calls.client.getTimeline).toHaveBeenCalledWith('main', 'list-other', undefined, expect.anything());
		});

		test('when the list being read is deleted (lists re-read without it), the column reloads as home without saving', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			await mountTimeline({ listUri: 'list-other' });
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', 'list-other', undefined, expect.anything());
			calls.client.getTimeline.mockClear();
			calls.client.getLists.mockResolvedValue([twoLists[0]]);
			await refreshConcrntLists();
			await flush();
			expect(calls.client.getTimeline).toHaveBeenCalledTimes(1);
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
			expect(calls.saveSelection).not.toHaveBeenCalled();
		});

		test('once the deleted list has been reloaded as home, re-reading the lists again neither empties the column nor reads it again', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			const { target } = await mountTimeline({ listUri: 'list-other' });
			calls.client.getLists.mockResolvedValue([twoLists[0]]);
			await refreshConcrntLists();
			await flush();
			expect(target.textContent).toContain('テスト投稿');
			calls.client.getTimeline.mockClear();
			// デッキのほかの列などが一覧を読み直す（読む間は ready が false になる）。
			for (let round = 0; round < 2; round++) {
				const reading = refreshConcrntLists();
				expect(target.textContent).toContain('テスト投稿');
				await reading;
				await flush();
				expect(target.textContent).toContain('テスト投稿');
			}
			expect(calls.client.getTimeline).not.toHaveBeenCalled();
		});

		test('when the list is deleted while it is still being read, that read is dropped and the column reloads as home', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			let finish: (page: unknown) => void = () => {};
			calls.client.getTimeline.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
			const { target } = await mountTimeline({ listUri: 'list-other' });
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', 'list-other', undefined, expect.anything());
			calls.client.getLists.mockResolvedValue([twoLists[0]]);
			await refreshConcrntLists();
			await flush();
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
			finish({ items: [{ ...message, uri: 'cckv://con1author/concrnt.world/profiles/main/posts/old', key: 'old', body: '消えたリストの投稿' }], next: null, unavailable: 0, timelines: ['two'] });
			await flush();
			expect(target.textContent).toContain('テスト投稿');
			expect(target.textContent).not.toContain('消えたリストの投稿');
		});

		test('an inactive column whose list is deleted does not read then, and reloads as home once it becomes active', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			calls.client.getTimeline.mockResolvedValueOnce({ items: [{ ...message, body: '消えたリストの投稿' }], next: null, unavailable: 0, timelines: ['two'] });
			const { props, target } = await mountTimeline({ listUri: 'list-other' });
			expect(target.textContent).toContain('消えたリストの投稿');
			props.active = false;
			await flush();
			calls.client.getTimeline.mockClear();
			calls.client.getLists.mockResolvedValue([twoLists[0]]);
			await refreshConcrntLists();
			await flush();
			expect(calls.client.getTimeline).not.toHaveBeenCalled();
			expect(target.textContent).not.toContain('消えたリストの投稿');
			props.active = true;
			await flush();
			expect(calls.client.getTimeline).toHaveBeenCalledTimes(1);
			expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', undefined, undefined, expect.anything());
			expect(target.textContent).toContain('テスト投稿');
		});

		test('a list that no longer exists shows home without an error', async () => {
			calls.client.getLists.mockResolvedValue(twoLists);
			const { target } = await mountTimeline({ listUri: 'gone-list' });
			expect(calls.client.getTimeline).toHaveBeenCalledWith('main', undefined, undefined, expect.anything());
			expect(target.textContent).not.toContain('選択したリストが見つかりません');
			expect(target.textContent).toContain('テスト投稿');
		});
	});

	test('elsewhere (deck, UI S) the list picker and toolbar stay', async () => {
		const { target } = await mountTimeline();
		expect(target.querySelector('.list-trigger')).not.toBeNull();
		expect(target.querySelector('[data-concrnt-lists-in-navbar]')).toBeNull();
	});

	test('with the lists in the navbar, a saved list that no longer exists shows home without rewriting the saved choice', async () => {
		calls.loadSelection.mockResolvedValue('gone-list');
		const { target } = await mountTimeline({ listsInNavbar: true });
		expect(calls.client.getTimeline).toHaveBeenCalledWith('main', undefined, undefined, expect.anything());
		expect(target.textContent).not.toContain('選択したリストが見つかりません');
		expect(target.textContent).toContain('テスト投稿');
		expect(calls.saveSelection).not.toHaveBeenCalled();
	});
});

describe('CTL realtime: Hataskey の「リアルタイム」の切り替え', () => {
	const pollingSetting = prefer.s as unknown as { pollingInterval?: number };

	afterEach(() => { delete pollingSetting.pollingInterval; });

	test('切っている間は socket をつながず（取りに行くだけ）、点は出さない。引っぱって更新では読む', async () => {
		store.r.realtimeMode.value = false;
		const exposed: { value: unknown } = { value: null };
		const { target } = await mountTimeline({}, undefined, exposed);
		expect(calls.streams).toHaveLength(1);
		expect(calls.streams[0].options).toMatchObject({ socket: false, pollIntervalMs: 10000 });
		// 取りに行きの状態の知らせが来ても、点にはしない。
		calls.streams[0].options.onState('polling');
		expect(concrntState.realtime).toBe('idle');
		expect(target.textContent).toContain('テスト投稿');
		calls.client.getTimeline.mockClear();
		await (exposed.value as { refreshFromPull: () => Promise<void> }).refreshFromPull();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(1);
	});

	test('間隔は Hataskey の TL の設定（pollingInterval 1・2・3・既定）と同じ式', async () => {
		for (const [setting, expected] of [[1, 22500], [2, 15000], [3, 10000], [undefined, 10000]] as const) {
			store.r.realtimeMode.value = false;
			pollingSetting.pollingInterval = setting;
			calls.streams.length = 0;
			await mountTimeline();
			expect(calls.streams[0].options.pollIntervalMs).toBe(expected);
			cleanups.splice(0).forEach(cleanup => cleanup());
		}
	});

	test('途中で切ると socket をやめて取りに行きに替え、点を消す。入れ直すと socket に戻る。取りに行きで見つかった新着は差し込む', async () => {
		const { props, target } = await mountTimeline();
		const stream = calls.streams[0];
		stream.options.onState('polling');
		expect(concrntState.realtime).toBe('polling');
		store.r.realtimeMode.value = false;
		await flush();
		expect(stream.setSocket).toHaveBeenLastCalledWith(false, 10000);
		expect(stream.pause).not.toHaveBeenCalled();
		expect(concrntState.realtime).toBe('idle');
		calls.client.getMessage.mockResolvedValueOnce(fresh('two'));
		stream.options.onNew([fresh('two').uri]);
		await flush();
		expect(bodies(target)[0]).toContain('新着 two');
		store.r.realtimeMode.value = true;
		await flush();
		expect(stream.setSocket).toHaveBeenLastCalledWith(true, 30000);
		// 隠れている（CTL を出していない）間は、どちらでも止まる。
		props.active = false;
		await flush();
		expect(stream.pause).toHaveBeenCalledTimes(1);
		store.r.realtimeMode.value = false;
		await flush();
		props.active = true;
		await flush();
		expect(stream.setSocket).toHaveBeenLastCalledWith(false, 10000);
		expect(stream.resume).toHaveBeenCalledTimes(1);
		// socket を使う状態で隠して戻しても、つながらないときの取りに行きは 30 秒のまま（10 秒にしない）。
		store.r.realtimeMode.value = true;
		await flush();
		props.active = false;
		await flush();
		props.active = true;
		await flush();
		expect(stream.setSocket).toHaveBeenLastCalledWith(true, 30000);
	});
});

describe('CTL：探すから開いたコミュニティの TL', () => {
	const STARS = 'cckv://hoshizora.example/concrnt.world/communities/stars';

	// コミュニティの頭は同意があるときだけ TL の情報を読む。
	beforeEach(() => { (prefer.s as Record<string, unknown>)['hataConsent.externalTl'] = true; });
	afterEach(() => { Reflect.deleteProperty(prefer.s, 'hataConsent.externalTl'); });

	beforeEach(() => {
		calls.client.getCommunityTimeline.mockResolvedValue({ items: [message], next: null, unavailable: 0, timelines: [STARS] });
		calls.client.getTimelineInfo.mockResolvedValue({ uri: STARS, name: '夜空と星', restricted: false, schema: 'https://schema.concrnt.world/t/community.json', description: '星景の写真', banner: 'https://cdn.example/stars.png' });
	});

	test('そのコミュニティの TL だけを読み、頭にコミュニティの頭を置き、同じ所を聞く', async () => {
		const { target } = await mountTimeline({ listsInNavbar: true, communityUri: STARS });
		expect(calls.client.getCommunityTimeline).toHaveBeenCalledWith(STARS, undefined, expect.anything());
		expect(calls.client.getTimeline).not.toHaveBeenCalled();
		expect(target.querySelector('[data-concrnt-community-head]')!.textContent).toContain('夜空と星');
		expect(calls.streams.at(-1)!.options.timelines).toEqual([STARS]);
	});

	test('コミュニティを外すと、またリストの TL を読む', async () => {
		const { props } = await mountTimeline({ listsInNavbar: true, communityUri: STARS });
		(props as { communityUri?: string }).communityUri = undefined;
		await flush();
		expect(calls.client.getTimeline).toHaveBeenCalledWith('main', undefined, undefined, expect.anything());
	});

	test('コミュニティの TL のカードの返信・投稿のボタンは、そのコミュニティに送る（ナビバーの隠れた選びには送らない）', async () => {
		const exposed = { value: null as unknown };
		const { target } = await mountTimeline({ listsInNavbar: true, communityUri: STARS }, () => {}, exposed);
		target.querySelector<HTMLButtonElement>('button[aria-label="返信"]')!.click();
		await flush();
		expect(concrntDestinations.value).toEqual([STARS]);
		expect(concrntPostHome.value).toBe(true);
		await vi.waitFor(() => expect(calls.popup).toHaveBeenCalled());
		calls.popup.mock.calls.at(-1)![2].closed();
		calls.popup.mockClear();
		await (exposed.value as { focusComposer: () => Promise<void> }).focusComposer();
		expect(concrntDestinations.value).toEqual([STARS]);
		await vi.waitFor(() => expect(calls.popup).toHaveBeenCalled());
		calls.popup.mock.calls.at(-1)![2].closed();
	});
});

// 旗鯖fork: 読めないとき（つながらない）の帯。読めなかった投稿の帯と同じ場所を使い、再読み込みの絵のボタンを添える。
describe('CTL timeline when Concrnt is unreachable', () => {
	test('shows one banner with a refresh button, and the button reads the timeline again', async () => {
		const { ConcrntProtocolError } = await import('@/utility/concrnt/protocol.js');
		calls.client.getTimeline.mockRejectedValueOnce(new ConcrntProtocolError('network', undefined, undefined, undefined, 'unreachable'));
		const { target } = await mountTimeline();
		const banners = [...target.querySelectorAll('[role="alert"]')];
		expect(banners).toHaveLength(1);
		expect(banners[0].textContent).toContain('コンカレントに接続できません');
		const button = banners[0].querySelector<HTMLButtonElement>('[data-concrnt-timeline-refresh]')!;
		expect(button.querySelector('i')?.className).toContain('ti-refresh');
		expect(button.getAttribute('aria-label')).toBeTruthy();
		const reads = calls.client.getTimeline.mock.calls.length;
		button.click();
		await flush();
		expect(calls.client.getTimeline.mock.calls.length).toBe(reads + 1);
		expect(target.querySelector('[role="alert"]')).toBeNull();
		expect(target.textContent).toContain('テスト投稿');
	});
});

describe('CTL の読み方', () => {
	const page = (items: ConcrntMessage[], extra: object = {}) => ({ items, next: null, unavailable: 0, timelines: ['tl-home', 'one'], ...extra });

	/** 読めた分を途中で渡せて、終わりを自分で決められる getTimeline */
	function heldPage() {
		const held = { onItems: undefined as undefined | ((items: ConcrntMessage[]) => void), finish: (_page: unknown) => {} };
		calls.client.getTimeline.mockImplementationOnce((_profile: string, _list: unknown, _cursor: unknown, options: { onItems?: (items: ConcrntMessage[]) => void }) => new Promise(resolve => {
			held.onItems = options.onItems;
			held.finish = resolve;
		}));
		return held;
	}

	const ids = (target: HTMLElement) => bodies(target).map(text => text.match(/新着 [\w-]+|テスト投稿/)?.[0]);

	test('初めのページは、全部読み終えるのを待たずに、読めた分から並びのまま出す', async () => {
		const held = heldPage();
		const { target } = await mountTimeline();
		expect(target.textContent).toContain('読み込み中');
		held.onItems!([fresh('a')]);
		await flush();
		expect(ids(target)).toEqual(['新着 a']);
		expect(target.textContent).toContain('読み込み中');
		held.onItems!([fresh('b'), fresh('c')]);
		await flush();
		expect(ids(target)).toEqual(['新着 a', '新着 b', '新着 c']);
		held.finish(page([fresh('a'), fresh('b'), fresh('c')]));
		await flush();
		expect(ids(target)).toEqual(['新着 a', '新着 b', '新着 c']);
		expect(target.textContent).not.toContain('読み込み中');
	});

	test('続きは、出ている一覧の下に読めた分から足す', async () => {
		calls.client.getTimeline.mockResolvedValueOnce(page([message], { next: 'cursor-1' }));
		const { target } = await mountTimeline();
		const held = heldPage();
		[...target.querySelectorAll('button')].find(button => button.textContent?.includes('もっと見る'))!.click();
		await flush();
		held.onItems!([fresh('older')]);
		await flush();
		expect(ids(target)).toEqual(['テスト投稿', '新着 older']);
		held.finish(page([fresh('older'), fresh('oldest')]));
		await flush();
		expect(ids(target)).toEqual(['テスト投稿', '新着 older', '新着 oldest']);
	});

	test('読んでいる間にリアクションした投稿を、読み終えたときに前の中身へ戻さない', async () => {
		const held = heldPage();
		const { target } = await mountTimeline();
		held.onItems!([message]);
		await flush();
		target.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click();
		await flush();
		held.finish(page([message]));
		await flush();
		expect(target.querySelector('button[aria-pressed="true"]')?.textContent).toContain('3');
	});

	test('中身のある一覧の読み直しは、並びが動かないよう全部読めてから入れ替える', async () => {
		const exposed = { value: null as unknown };
		const { target } = await mountTimeline({}, () => {}, exposed);
		const held = heldPage();
		void (exposed.value as { reloadTimeline: () => Promise<void> }).reloadTimeline();
		await flush();
		expect(held.onItems).toBeUndefined();
		expect(ids(target)).toEqual(['テスト投稿']);
		held.finish(page([fresh('new'), message]));
		await flush();
		expect(ids(target)).toEqual(['新着 new', 'テスト投稿']);
	});

	test('途中まで出して離れたら、戻ったときに初めから読み直す', async () => {
		const held = heldPage();
		const { target, props } = await mountTimeline();
		held.onItems!([fresh('a')]);
		await flush();
		props.active = false;
		await flush();
		held.onItems!([fresh('late')]);
		props.active = true;
		await flush();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(2);
		expect(ids(target)).toEqual(['テスト投稿']);
	});

	test('初めのページの途中で読み直しが重なっても、読み直した分を初めから順に出す', async () => {
		const first = heldPage();
		const { target } = await mountTimeline();
		first.onItems!([fresh('a')]);
		await flush();
		const second = heldPage();
		concrntPostedRevision.value++;
		await flush();
		first.onItems!([fresh('late')]);
		second.onItems!([fresh('b')]);
		await flush();
		expect(ids(target)).toEqual(['新着 b']);
		second.finish(page([fresh('b'), fresh('a')]));
		await flush();
		expect(ids(target)).toEqual(['新着 b', '新着 a']);
	});

	test('引用先と返信先は、ページを読み終えてから読む。同じページにある投稿は読み直さない', async () => {
		const held = heldPage();
		const { target } = await mountTimeline();
		const parent = fresh('parent', { authorName: '返信先の人' });
		held.onItems!([fresh('reply', { kind: 'reply', targetUri: parent.uri }), fresh('reroute', { kind: 'reroute', body: '', targetUri: fresh('outside').uri })]);
		await flush();
		expect(calls.client.getMessage).not.toHaveBeenCalled();
		held.onItems!([parent]);
		held.finish(page([]));
		await flush();
		expect(calls.client.getMessage.mock.calls.map(([uri]) => uri)).toEqual([fresh('outside').uri]);
		expect(target.textContent).toContain('返信先の人');
	});

	test('読み終えたリストを渡し、続きでもリストを読み直さない', async () => {
		calls.loadSelection.mockResolvedValue('list-main');
		const { selectConcrntList } = await import('@/utility/concrnt/composer.js');
		calls.client.getTimeline.mockResolvedValue(page([message], { next: 'cursor-1' }));
		const { target } = await mountTimeline();
		await selectConcrntList('list-main');
		calls.client.getTimeline.mockClear();
		concrntPostedRevision.value++;
		await flush();
		expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', 'list-main', undefined, expect.objectContaining({ list: expect.objectContaining({ uri: 'list-main', timelines: ['one'], excludeSelf: false }) }));
		calls.client.getLists.mockClear();
		[...target.querySelectorAll('button')].find(button => button.textContent?.includes('もっと見る'))!.click();
		await flush();
		expect(calls.client.getTimeline).toHaveBeenLastCalledWith('main', 'list-main', 'cursor-1', expect.objectContaining({ list: expect.objectContaining({ uri: 'list-main' }) }));
		expect(calls.client.getLists).not.toHaveBeenCalled();
		await selectConcrntList('');
	});
});

describe('溜めておく新着の上限', () => {
	const uris = (from: number, count: number) => Array.from({ length: count }, (_, index) => fresh(`n${from + index}`).uri);

	async function readingDown() {
		const mounted = await mountTimeline();
		mounted.target.scrollTop = 600;
		calls.client.getMessage.mockImplementation(async (uri: string) => {
			const id = uri.split('/').at(-1)!;
			return fresh(id, { createdAt: new Date(Date.UTC(2026, 9, 21) + Number(id.slice(1)) * 1000).toISOString() });
		});
		const { onNew } = calls.streams[0].options;
		// socket と同じく 1 件ずつ届く
		const arrive = async (list: string[]) => { for (const uri of list) { onNew([uri]); await flush(); } };
		return { ...mounted, arrive };
	}

	const banner = (target: HTMLElement) => [...target.querySelectorAll('button')].find(button => button.textContent?.includes('件の新しい投稿'));
	const top = (target: HTMLElement, count: number) => bodies(target).slice(0, count).map(text => text.match(/新着 \w+|テスト投稿/)?.[0]);

	test('100 件を超えた分は中身を読まずに控え、件数には数え、上に戻ったときに間を空けずに出す', async () => {
		const { target, arrive } = await readingDown();
		await arrive(uris(0, 130));
		expect(calls.client.getMessage).toHaveBeenCalledTimes(100);
		expect(banner(target)?.textContent).toContain('130件');
		expect(bodies(target)).toHaveLength(1);
		target.scrollTop = 0;
		banner(target)!.click();
		await flush(); await flush(); await flush(); await flush();
		expect(calls.client.getMessage).toHaveBeenCalledTimes(130);
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(1);
		expect(bodies(target)).toHaveLength(131);
		expect(top(target, 2)).toEqual(['新着 n129', '新着 n128']);
		expect(banner(target)).toBeUndefined();
	});

	test('控えた分が 1 ページより多ければ、1 件ずつ読まずに先頭から読み直す', async () => {
		const { target, arrive } = await readingDown();
		await arrive(uris(0, 160));
		expect(calls.client.getMessage).toHaveBeenCalledTimes(100);
		calls.client.getTimeline.mockResolvedValueOnce({ items: [fresh('n159'), fresh('n158')], next: 'older', unavailable: 0, timelines: ['one'] });
		target.scrollTop = 0;
		banner(target)!.click();
		await flush();
		expect(calls.client.getMessage).toHaveBeenCalledTimes(100);
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(2);
		expect(top(target, 3)).toEqual(['新着 n159', '新着 n158']);
		// 古い側は続きから読み直せる
		expect(target.textContent).toContain('もっと見る');
		expect(banner(target)).toBeUndefined();
	});

	test('読み直す間に下へ読み進めたら、一覧を入れ替えず、読んでいる位置を保つ', async () => {
		const { target, arrive } = await readingDown();
		await arrive(uris(0, 160));
		let finish!: (page: unknown) => void;
		calls.client.getTimeline.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
		target.scrollTop = 0;
		banner(target)!.click();
		await flush();
		expect(bodies(target)).toHaveLength(101);
		target.scrollTop = 900;
		finish({ items: [fresh('n159')], next: 'older', unavailable: 0, timelines: ['one'] });
		await flush();
		expect(bodies(target)).toHaveLength(101);
		// 控えは残り、もう一度上に戻れば読み直す
		expect(banner(target)?.textContent).toContain('60件');
		target.scrollTop = 0;
		target.dispatchEvent(new Event('scroll'));
		await flush();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(3);
	});

	test('読み直しに失敗したら、スクロールでは繰り返さず、帯のボタンでだけやり直す。成功すれば自動の読み直しに戻る', async () => {
		const { target, arrive } = await readingDown();
		await arrive(uris(0, 160));
		const scrollAtTop = async () => { target.scrollTop = 0; target.dispatchEvent(new Event('scroll')); await flush(); };
		calls.client.getTimeline.mockRejectedValue(new Error('unavailable'));
		const lists = calls.client.getLists.mock.calls.length;
		for (let i = 0; i < 10; i++) await scrollAtTop();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(2);
		expect(calls.client.getLists).toHaveBeenCalledTimes(lists + 1);
		expect(banner(target)?.textContent).toContain('60件');
		calls.client.getTimeline.mockResolvedValue({ items: [fresh('n159')], next: 'older', unavailable: 0, timelines: ['one'] });
		banner(target)!.click();
		await flush();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(3);
		expect(banner(target)).toBeUndefined();
		target.scrollTop = 600;
		await arrive(uris(200, 160));
		await scrollAtTop();
		expect(calls.client.getTimeline).toHaveBeenCalledTimes(4);
	});
});

test('画面の外のカードの描画は、設定が入っているときの Hataskey UI のカードだけ省く', async () => {
	const skips = (target: HTMLElement) => target.querySelector('[class*="skipRender"]') != null;
	const { target: off } = await mountTimeline();
	expect(skips(off)).toBe(false);
	(prefer.s as unknown as { skipNoteRender: boolean }).skipNoteRender = true;
	try {
		expect(skips((await mountTimeline()).target)).toBe(true);
		expect(skips((await mountTimeline({ glassBg: true })).target)).toBe(true);
		expect(skips((await mountTimeline({ hataskeyUi: false })).target)).toBe(false);
	} finally {
		(prefer.s as unknown as { skipNoteRender: boolean }).skipNoteRender = false;
	}
});
