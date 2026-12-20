/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive } from 'vue';
import type { SettingPage } from '@/settings/catalog.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// ノート・画像・設定の保存は本物を使い、外に出る物だけを代役にする
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const outside = vi.hoisted(() => ({ api: vi.fn(async () => []), apiGet: vi.fn(async () => []), stream: vi.fn(), fetch: vi.fn() }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', instanceName: 'Hataskey', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), toast: vi.fn(), select: vi.fn(), popup: vi.fn(() => ({ dispose: () => {} })), popupMenu: vi.fn(), claimZIndex: () => 1000 }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', iconUrl: null, enableConcrntSignin: true } }));
vi.mock('@/i.js', async () => {
	const $i = (await import('vue')).reactive({
		id: 'viewer', username: 'viewer', name: '見る人', description: '自己紹介です', host: null, mutedWords: [], hardMutedWords: [], policies: {},
		avatarId: 'a', avatarUrl: 'https://example.test/a.png', avatarBlurhash: null, bannerId: null, bannerUrl: null, avatarDecorations: [], isCat: false, isBot: false,
		notesCount: 1, followingCount: 2, followersCount: 3, onlineStatus: 'online', utageSuccessCount: 4, utageInterruptionCount: 5, hataskFlowerCount: 6,
	});
	// 投稿フォームの見本が読む
	return { $i, iAmAdmin: true, ensureSignin: () => $i, notesCount: 1, incNotesCount: () => {} };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: outside.api, misskeyApiGet: outside.apiGet }));
vi.mock('@/stream.js', () => ({ useStream: outside.stream }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => {
	const { store } = await (await import('@/settings/test-fixtures.js')).storeModule();
	// 投稿フォームの見本が読む値（visibility・localOnly は、端末に覚えた前回の公開範囲）
	Object.assign(store.s, { realtimeMode: true, visibility: 'public', localOnly: false, postFormWithHashtags: false, postFormHashtags: '' });
	const makeGetterSetter = (key: string) => ({ get: () => store.s[key], set: (value: unknown) => store.set(key as never, value) });
	return { store: Object.assign(store, { makeGetterSetter }) };
});
vi.mock('@/router.js', () => ({ mainRouter: { currentRoute: { value: { name: 'settings' } } }, useRouter: () => ({}) }));
// ノートの並びの見た目（CSS）のためだけに読み込まれる
vi.mock('@/components/MkStreamingNotesTimeline.vue', () => ({ default: {} }));

holder.prefer = await createPreferFixture().boot();
const { components } = await import('@/components/index.js');
const { directives } = await import('@/directives/index.js');
const { noteEvents } = await import('@/composables/use-note-capture.js');
const { $i } = await import('@/i.js');
const { forgetAutoDelete } = await import('@/settings/auto-delete.js');
const { pageOf, settingCategories, settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { staged } = await import('@/settings/staged.js');
const { store } = await import('@/store.js');
const { hideMutedReactionsLocal } = await import('@/utility/hatasaba-device-prefs.js');
const { default: HubPage } = await import('../HubPage.vue');
const { scenes } = await import('./index.js');
const { sampleNote } = await import('./sample-notes.js');
// 先に読み込んでおき、どの試しでも同じ速さで出るようにする
await Promise.all(Object.values(scenes).map(scene => scene.load()));

const pages = settingCategories.flatMap(c => c.pages);
const NOTE_SCENES: SettingPage['scene'][] = ['timeline', 'note', 'buttons', 'arrival', 'reply', 'text'];
const fixture = createPreferFixture();
let changer: ReturnType<typeof createSettingChanger>;
let state: { page: SettingPage; shown: boolean };
let root: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	await store.set('tl', store.def.tl.default);
	window.localStorage.setItem('ui', 'simple');
	vi.stubGlobal('fetch', outside.fetch);
	for (const mock of Object.values(outside)) mock.mockClear();
});
afterEach(() => {
	unmount();
	unmount = () => {};
	hideMutedReactionsLocal.value = false;
	window.localStorage.removeItem('ui');
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const frames = () => [...root.querySelectorAll<HTMLElement>('header [inert]')];
const sample = () => frames()[0];
const layers = () => [...root.querySelectorAll<HTMLElement>('[data-scene-layer]')];
const icons = (name: string) => sample().querySelectorAll(`footer .ti-${name}`).length;
const heading = () => root.querySelector('h1')!;
const toggle = (key: string) => root.querySelector<HTMLButtonElement>(`[data-setting="${key}"] [role="switch"]`)!;

/** 見本は外に出ない。自動削除の日数と、Hataskey の通知の設定と、マスコットのデータと、連携アプリと Webhook の件数と、ドライブの使用量は、見本ではなくページが、開いたときに聞く */
const PAGE_ASKS = ['i/auto-delete-settings', 'i/registry/get', 'hata/earthquake/notification-settings', 'hata/mascot/get', 'i/apps', 'i/webhooks/list', 'drive', 'drive/folders/show'];

function expectQuiet(): void {
	expect(outside.api.mock.calls.filter(([endpoint]: string[]) => !PAGE_ASKS.includes(endpoint))).toEqual([]);
	for (const name of ['apiGet', 'stream', 'fetch'] as const) expect(outside[name], name).not.toHaveBeenCalled();
}

/** 見本が出て、作り直しも終わるまで待つ */
async function ready(): Promise<void> {
	await vi.waitFor(() => {
		expect(layers()).toHaveLength(1);
		expect(layers()[0].hasAttribute('data-shown')).toBe(true);
		expect(layers()[0].dataset.sceneLayer).toBe(String(changer.revision.value));
	}, { timeout: 3000 });
	await nextTick();
}

async function mount(path: string, wait = true): Promise<void> {
	changer = createSettingChanger();
	const category = settingCategories.find(c => c.pages.includes(pageOf(path)!))!;
	state = reactive({ page: pageOf(path)!, shown: true }) as typeof state;
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(KeepAlive, null, [state.shown ? h(HubPage, { category, page: state.page, panel: null, theme: 'day', viewedUi: 'simple', from: 'next' }) : h('p')]) });
	for (const [name, component] of Object.entries(components)) app.component(name, component);
	for (const [name, directive] of Object.entries(directives)) app.directive(name, directive);
	app.provide(settingChangerKey, changer);
	// UI S は、見えているノートの更新を必ず受け取る
	app.provide('forceNoteRealtimeCapture', true);
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	if (wait) await ready();
}

async function change(key: string, value: unknown): Promise<void> {
	await changer.change(settingDefs.get(key)!, value);
	await ready();
}

describe('設定を変えると、見本が変わる', () => {
	test('返信ボタンをオフにすると、見本の返信ボタンが消え、元に戻すと現れる', async () => {
		await mount('timeline/buttons');
		expect(icons('arrow-back-up')).toBe(1);
		toggle('btnReply').click();
		await vi.waitFor(() => expect(changer.revision.value).toBe(1));
		await ready();
		expect(icons('arrow-back-up')).toBe(0);
		await changer.notice.value!.undo!();
		await ready();
		expect(icons('arrow-back-up')).toBe(1);
	});

	test.each([
		['btnRenote', 'repeat'],
		['btnReact', 'mood-plus'],
		['btnClip', 'paperclip'],
		['btnMore', 'dots'],
		['btnCopyVis', 'copy'],
	])('%s は、見本のボタンを出し入れする', async (key, icon) => {
		await mount('timeline/buttons');
		const before = icons(icon);
		await change(key, !before);
		expect(icons(icon)).toBe(1 - before);
	});

	test('ノートの表示', async () => {
		await mount('timeline/note');
		expect(sample().textContent).not.toContain('Hataskey');
		await change('ticker', 'always');
		expect(sample().textContent).toContain('Hataskey');
		expect(sample().textContent).toContain('もっと見る');
		await change('collapseLong', false);
		expect(sample().textContent).not.toContain('もっと見る');
		expect(sample().querySelector('[data-spacing]')!.getAttribute('data-spacing')).toBe('moderate');
		await change('noteSpacing', 'wide');
		expect(sample().querySelector('[data-spacing]')!.getAttribute('data-spacing')).toBe('wide');
		const avatars = sample().querySelectorAll('[title^="@"], [title="hata"], [title="jiro"]').length;
		expect(avatars).toBeGreaterThan(0);
		await change('showAvatar', false);
		expect(sample().querySelectorAll('[title^="@"], [title="hata"], [title="jiro"]')).toHaveLength(0);
	});

	test('日時は、選んだ書き方で出る', async () => {
		await mount('timeline/note');
		const time = () => sample().querySelector('article time')!.textContent;
		expect(time()).toContain('3週間前');
		await change('absTimeMode', 'date');
		expect(time()).toContain('21日前');
		await change('absTimeMode', 'abs');
		expect(time()).toContain(String(new Date(Date.now() - 21 * 86400_000).getFullYear()));
		expect(time()).not.toContain('前');
	});

	test('返信先とネコ語', async () => {
		await mount('timeline/cp');
		expect(sample().textContent).toContain('お昼はにゃににしますか');
		await change('nyaize', false);
		expect(sample().textContent).toContain('お昼はなににしますか');
		await change('replyTarget', false);
		expect(sample().textContent).not.toContain('お昼はなににしますか');
	});

	test('画像と動画', async () => {
		await mount('timeline/media');
		const hidden = () => [...sample().querySelectorAll<HTMLElement>('[data-is-hidden]')].map(el => el.dataset.isHidden);
		expect(hidden()).toEqual(['false', 'true']);
		await change('nsfw', 'force');
		expect(hidden()).toEqual(['true', 'true']);
		await change('nsfw', 'ignore');
		expect(hidden()).toEqual(['false', 'false']);
	});

	test('1 枚のときの形は、選択肢ごとに変わる', async () => {
		await mount('timeline/media');
		const ratio = () => [...sample().querySelectorAll<HTMLElement>('div')].map(el => el.style.aspectRatio).find(value => value !== '') ?? 'none';
		const ratios = [ratio()];
		for (const value of ['16_9', '1_1', '2_3']) {
			await change('oneImage', value);
			ratios.push(ratio());
		}
		expect(new Set(ratios).size, ratios.join(', ')).toBe(4);
	});

	test('新しいノートの現れ方は、開いたときと変えたときだけ動きで見せる', async () => {
		const arrival = () => sample().querySelector('[data-arrival]')?.getAttribute('data-arrival');
		await mount('timeline/hata');
		expect(arrival()).toBe('left');
		await change('btnReply', false);
		expect(arrival()).toBeUndefined();
		await change('newNoteAnim', 'right');
		expect(arrival()).toBe('right');
		// 用意している間にほかの設定を変えても、まだ見せていない動きは失われない
		await changer.change(settingDefs.get('newNoteAnim')!, 'top');
		await nextTick();
		await change('btnReply', true);
		expect(arrival()).toBe('top');
		// ほかの画面で見せたことは、こちらの見本に関係しない
		unmount();
		await mount('timeline/hata');
		expect(arrival()).toBe('top');
	});

	test('絞り込むと、合わないノートが見本から消える', async () => {
		await mount('timeline/timeline');
		expect(sample().textContent).toContain('夕方の空がきれいでした');
		await change('fRenote', false);
		expect(sample().textContent).not.toContain('夕方の空がきれいでした');
		expect(sample().querySelector('[data-is-hidden]')).toBeNull();
		await change('fFiles', true);
		expect(sample().querySelectorAll('article')).toHaveLength(1);
		expect(sample().querySelector('[data-is-hidden]')).not.toBeNull();
		await change('fNsfw', false);
		expect(sample().querySelector('[data-is-hidden]')).toBeNull();
		expect(sample().textContent).toContain('のセンシティブなファイルを含む投稿');
		for (const [name, mock] of Object.entries(outside)) expect(mock, name).not.toHaveBeenCalled();
	});
});

describe('外部アカウント連携の見本', () => {
	test('連携していない相手とは、利用がオンのままでも線をつなげない。コンカレントの印は字の色で塗る', async () => {
		await mount('link/external');
		expect(changer.valueOf(settingDefs.get('ccOn')!)).toBe(true);
		const services = [...sample().querySelectorAll<HTMLElement>('[data-service]')];
		expect(services.map(el => [el.dataset.service, el.dataset.on])).toEqual([['external', 'false'], ['concrnt', 'false']]);
		expect(services[1].querySelector('.concrnt-icon')).not.toBeNull();
		expect(services[1].querySelector('img')).toBeNull();
	});
});

describe('プロフィールの見本', () => {
	afterEach(() => staged.discard());

	test('入力した字とネコは、反映する前から、見本を作り直さずに見える', async () => {
		await mount('account/profile');
		const card = sample().querySelector('._panel');
		expect(sample().textContent).toContain('見る人');
		expect(sample().textContent).toContain('自己紹介です');
		const ears = () => sample().querySelectorAll('[class*="ears"]').length;
		expect(ears()).toBe(0);
		await changer.change(settingDefs.get('name')!, '新しい名前');
		await changer.change(settingDefs.get('bio')!, '書きかけ');
		await changer.change(settingDefs.get('isCat')!, true);
		await changer.change(settingDefs.get('avatar')!, { id: 'b', url: 'https://example.test/b.png' });
		await nextTick();
		expect(sample().textContent).toContain('新しい名前');
		expect(sample().textContent).toContain('書きかけ');
		expect(ears()).toBe(1);
		expect(sample().innerHTML).toContain('b.png');
		expect(sample().querySelector('._panel')).toBe(card);
		await changer.change(settingDefs.get('avatar')!, null);
		await nextTick();
		expect(sample().innerHTML).toContain('/identicon/viewer@example.test');
		staged.discard();
		await nextTick();
		expect(sample().textContent).toContain('見る人');
		for (const [name, mock] of Object.entries(outside)) expect(mock, name).not.toHaveBeenCalled();
	});

	test('プロフィールに出す回数は、Hataskey のページの見本だけにある', async () => {
		await mount('account/profile');
		expect(sample().querySelectorAll('[role="listitem"]')).toHaveLength(0);
		unmount();
		await mount('account/hata');
		expect(sample().querySelectorAll('[role="listitem"]')).toHaveLength(3);
	});

	test('セキュリティの見本は、使っている物に印が付く', async () => {
		await mount('account/security');
		const marks = () => [...sample().querySelectorAll('[data-on]')].map(el => el.getAttribute('data-on'));
		expect(marks()).toEqual(['false', 'true', 'false', 'false']);
	});
});

describe('プライバシーとミュートの見本', () => {
	afterEach(() => staged.discard());
	const all = (selector: string) => [...sample().querySelectorAll<HTMLElement>(selector)];
	const set = async (key: string, value: unknown) => {
		await changer.change(settingDefs.get(key)!, value);
		await ready();
	};

	test('公開する情報の印は、見せる相手の所へ動く', async () => {
		await mount('privacy/visibility');
		const place = (key: string) => all(`[data-mark="${key}"]`)[0].style.translate;
		const places = [place('followersVis')];
		for (const value of ['followers', 'private']) {
			await set('followersVis', value);
			places.push(place('followersVis'));
		}
		expect(new Set(places).size).toBe(3);
		expect(all('.ti-lock-open')).toHaveLength(1);
		await set('locked', true);
		expect(all('.ti-lock')).toHaveLength(1);
		expect(all('[data-online]')).toHaveLength(1);
	});

	test('拒否した物は、途中で止まる', async () => {
		await mount('privacy/discover');
		const open = () => all('[data-way]').map(el => el.dataset.open);
		const before = open();
		await set('explorable', before[0] !== 'true');
		expect(open()).toEqual([String(before[0] !== 'true'), before[1], before[2]]);
	});

	test.each([['everyone', 4], ['followers', 2], ['following', 2], ['mutual', 1], ['none', 0]])('%s なら、%i 人から届く', async (scope, count) => {
		await mount('privacy/dm');
		(($i as any).chatScope) = scope;
		await nextTick();
		expect(all('[data-passes="true"]')).toHaveLength(count);
		delete ($i as any).chatScope;
	});

	test('古いノートほど先に、見られる相手が狭まる', async () => {
		await mount('privacy/past');
		const states = () => all('[data-state]').map(el => el.dataset.state);
		expect(states()).toEqual(['public', 'public', 'public', 'public', 'public']);
		await set('pastFollowers', -604800);
		await set('pastPrivate', Math.floor(Date.now() / 1000) - 100 * 86400);
		expect(states()).toEqual(['private', 'private', 'followers', 'followers', 'public']);
		expect(all('[data-signin]')).toHaveLength(0);
		await set('requireSignin', true);
		expect(all('[data-signin]')).toHaveLength(1);
	});

	test('自動削除は、お気に入りを残す', async () => {
		outside.api.mockImplementation((async () => ({ autoDeleteNotesAfterDays: 30, autoDeleteKeepFavorites: true })) as never);
		await mount('privacy/cp');
		expect(all('[data-state]').map(el => el.dataset.state)).toEqual(['deleted', 'public', 'deleted', 'public', 'public']);
		outside.api.mockImplementation(async () => []);
		forgetAutoDelete();
	});

	test('ワードを足すと、折りたたまれるノートと、消えるノートになる', async () => {
		await mount('mute/words');
		expect(all('img')).toHaveLength(3);
		Object.assign($i!, { mutedWords: [['宣伝']], hardMutedWords: ['x'] });
		await nextTick();
		expect(all('[data-folded]')).toHaveLength(1);
		expect(all('[data-hidden-sample]')).toHaveLength(1);
		await set('showMutedWord', true);
		expect(sample().textContent).toContain('宣伝');
		await set('showMutedWord', false);
		expect(sample().textContent).not.toContain('宣伝');
		Object.assign($i!, { mutedWords: [], hardMutedWords: [] });
	});

	test('ミュートしたユーザーのリアクションと Bot が消える', async () => {
		await mount('mute/hata');
		expect([all('[data-reaction]').length, all('[data-hidden-sample]').length]).toEqual([3, 0]);
		await set('hideBots', true);
		await set('hideMutedReactions', true);
		expect([all('[data-reaction]').length, all('[data-hidden-sample]').length]).toEqual([2, 1]);
	});
});

describe('投稿フォームの見本', () => {
	const visibilityText = () => [...sample().querySelectorAll('button')].find(button => button.querySelector(':scope > span > :is(.ti-world, .ti-home, .ti-lock, .ti-mail)'))!.textContent!.trim();

	test('選んだ公開範囲で出し、「前回と同じ」なら前回の公開範囲を出す。端末に覚えた値・下書き・通信には触れない', async () => {
		const set = vi.spyOn(store, 'set');
		Object.assign(store.s, { visibility: 'followers', localOnly: true });
		window.localStorage.removeItem('drafts');
		try {
			await mount('post/visibility');
			expect(sample().querySelector('textarea')).not.toBeNull();
			expect(visibilityText()).toBe('パブリック');
			await change('defaultNoteVisibility', 'home');
			expect(visibilityText()).toBe('ホーム');
			await change('defaultNoteVisibility', 'last');
			expect(visibilityText()).toBe('フォロワー');
			expect(sample().querySelector('.ti-rocket-off')).not.toBeNull();
			await change('defaultNoteVisibility', 'specified');
			for (const [key, value] of [['postDelay', 5], ['borderEnabled', true], ['bodyPreview', true], ['nya', true], ['sendKey', true]] as const) await change(key, value);
			expect(visibilityText()).toBe('指名');
			unmount();
			unmount = () => {};
		} finally {
			Object.assign(store.s, { visibility: 'public', localOnly: false });
		}
		// 最近使用した設定（settingsRecent）は、見本ではなく変更の窓口が記録する
		expect(set.mock.calls.map(([key]) => key).filter(key => key !== 'settingsRecent')).toEqual([]);
		expect(window.localStorage.getItem('drafts')).toBeNull();
		expectQuiet();
	});
});

describe('ピッカーの見本', () => {
	test('投稿で使用するパレットを先頭に出し、大きさと列の数が変わる。最近使った絵文字には触れない', async () => {
		const set = vi.spyOn(store, 'set');
		const palettes = [{ id: 'a', name: 'A', emojis: ['👍'] }, { id: 'b', name: 'B', emojis: ['🍮', '😇'] }];
		const { prefer } = await import('@/preferences.js');
		await prefer.commit('emojiPalettes', palettes);
		await prefer.commit('emojiPaletteForMain', 'b');
		await mount('reaction/picker');
		const picker = () => sample().querySelector<HTMLElement>('.omfetrab')!;
		expect([...picker().querySelectorAll<HTMLElement>('[data-emoji]')].slice(0, 2).map(el => el.dataset.emoji)).toEqual(['🍮', '😇']);
		expect(picker().closest('[inert]')).not.toBeNull();
		expect(picker().classList).toContain('s3');
		await change('pickerSize', 5);
		await change('pickerCols', 4);
		expect([...picker().classList]).toEqual(expect.arrayContaining(['s5', 'w4']));
		unmount();
		unmount = () => {};
		// 最近使用した設定（settingsRecent）は、見本ではなく変更の窓口が記録する
		expect(set.mock.calls.map(([key]) => key).filter(key => key !== 'settingsRecent')).toEqual([]);
		expectQuiet();
	});
});

describe('見本は飾り', () => {
	test('どのページでも、通信も購読もしない', async () => {
		// ミュートした人のリアクションを隠す設定がオンだと、ノートは、だれのリアクションかを取りに行く
		for (const hideMuted of [false, true]) {
			hideMutedReactionsLocal.value = hideMuted;
			for (const page of pages) {
				await mount(page.path);
				if (NOTE_SCENES.includes(page.scene)) expect(sample().querySelector('article'), page.path).not.toBeNull();
				// ピッカーの絵文字は、見える所に入ってから描く（happy-dom では入らない）
				else if (page.scene === 'picker') expect(sample().querySelector('[data-emoji]'), page.path).not.toBeNull();
				else expect(sample().querySelector('img'), page.path).not.toBeNull();
				unmount();
			}
		}
		unmount = () => {};
		expectQuiet();
	}, 20000);

	test('見本が出ている間に、ミュートした人のリアクションを隠しても、通信しない', async () => {
		for (const page of pages) {
			hideMutedReactionsLocal.value = false;
			await mount(page.path);
			hideMutedReactionsLocal.value = true;
			await nextTick();
			await ready();
			await new Promise(resolve => window.setTimeout(resolve, 50));
			unmount();
		}
		unmount = () => {};
		expectQuiet();
	}, 20000);

	test('Tab で止まらず、読み上げもしない', async () => {
		for (const page of pages) {
			await mount(page.path);
			const stops = [...root.querySelectorAll('header :is(a[href], button, input, [tabindex="0"])')];
			if (NOTE_SCENES.includes(page.scene)) expect(stops.length, page.path).toBeGreaterThan(0);
			for (const stop of stops) expect(stop.closest('[inert]'), page.path).not.toBeNull();
			expect(root.querySelector('header [aria-live], header [role="status"], header [role="alert"]')).toBeNull();
			unmount();
		}
		unmount = () => {};
	});

	test('id は、本物のノートの id と重ならない形にする', () => {
		for (const name of ['lunch', 'reply', 'long', 'image', 'renote'] as const) {
			const note = sampleNote(name, Date.now());
			for (const id of [note.id, note.userId, note.reply?.id, note.renote?.id, ...note.files!.map(file => file.id)]) {
				if (id != null) expect(id).toMatch(/^settings-sample-/);
			}
			expect(Date.now() - Date.parse(note.createdAt)).toBeGreaterThanOrEqual(3 * 60_000);
		}
	});
});

test('3 人のアイコンは、ハタキュの別々の絵', () => {
	const notes = (['lunch', 'reply', 'long', 'renote'] as const).map(name => sampleNote(name, 0));
	const users = notes.flatMap(note => [note, note.reply, note.renote]).flatMap(note => note == null ? [] : [note.user]);
	const avatars = new Map(users.map(user => [user.username, user.avatarUrl]));
	expect(avatars.size).toBe(3);
	expect(new Set(avatars.values()).size).toBe(3);
	for (const url of avatars.values()) expect(url).toMatch(/^\/client-assets\/hatakyu\//);
});

test('画像の大きさと md5 は、ハタキュの絵の本当の値', () => {
	for (const file of sampleNote('image', 0).files!) {
		expect(file.url).toMatch(/^\/client-assets\/hatakyu\//);
		const data = readFileSync(resolve(process.cwd(), file.url.replace('/client-assets/', 'assets/')));
		expect({ size: data.length, md5: createHash('md5').update(data).digest('hex'), width: data.readUInt32BE(16), height: data.readUInt32BE(20) })
			.toEqual({ size: file.size, md5: file.md5, ...file.properties });
	}
});

describe('見本を作り直しても', () => {
	test('ノートの日時は、開いたときから数える', async () => {
		await mount('timeline/buttons');
		const time = () => sample().querySelector('article time')!.textContent;
		expect(time()).toContain('3分前');
		vi.setSystemTime(Date.now() + 10 * 60_000);
		try {
			await change('btnReply', false);
			expect(time()).toContain('13分前');
		} finally {
			vi.useRealTimers();
		}
	});

	test('見出しはそのまま残り、フォーカスも失わない', async () => {
		await mount('timeline/buttons');
		const h1 = heading();
		h1.focus();
		await change('btnReply', false);
		state.page = pageOf('timeline/media')!;
		await nextTick();
		await ready();
		expect(heading()).toBe(h1);
		expect(window.document.activeElement).toBe(h1);
		expect(h1.textContent).toContain('画像と動画');
	});

	test('新しい見本の用意ができるまで、前の見本を出しておく', async () => {
		await mount('timeline/buttons');
		const before = layers()[0];
		await changer.change(settingDefs.get('btnReply')!, false);
		await nextTick();
		expect(layers()).toHaveLength(2);
		expect(layers()[0]).toBe(before);
		expect(layers().map(layer => layer.hasAttribute('data-shown'))).toEqual([true, false]);
		await ready();
		expect(before.isConnected).toBe(false);
	});

	test('続けて何度も変えても、最後の値の見本だけが残る', async () => {
		await mount('timeline/buttons');
		const added: string[] = [];
		const observer = new MutationObserver(records => {
			for (const node of records.flatMap(record => [...record.addedNodes])) {
				if (node instanceof HTMLElement && node.dataset.sceneLayer != null) added.push(node.dataset.sceneLayer);
			}
		});
		observer.observe(root, { childList: true, subtree: true });
		for (const value of [false, true, false, true, false]) await changer.change(settingDefs.get('btnReply')!, value);
		await ready();
		observer.disconnect();
		// 途中の見本に追い越されて、最後の見本を作り直すことも無い
		expect(added.filter(layer => layer === '5')).toHaveLength(1);
		expect(icons('arrow-back-up')).toBe(0);
		expect(noteEvents.listenerCount(`reacted:${sampleNote('lunch', 0).id}`)).toBe(1);
	});

	test('続けてページを移っても、最後のページの見本だけが残る', async () => {
		await mount('timeline/buttons', false);
		for (const page of [...pages, pageOf('timeline/media')!]) {
			state.page = page;
			await nextTick();
		}
		await ready();
		expect(frames()).toHaveLength(1);
		expect(sample().querySelector('[data-is-hidden]')).not.toBeNull();
		for (const name of ['lunch', 'reply', 'long'] as const) expect(noteEvents.listenerCount(`reacted:${sampleNote(name, 0).id}`)).toBe(0);
	});

	test('前のページの見本が遅れて届いても、今のページの見本のまま', async () => {
		const { promise, resolve } = Promise.withResolvers<{ default: object }>();
		vi.spyOn(scenes.media, 'load').mockReturnValue(promise);
		await mount('timeline/media', false);
		state.page = pageOf('timeline/buttons')!;
		await nextTick();
		await ready();
		resolve({ default: { render: () => h('b', 'late') } });
		await promise;
		await nextTick();
		expect(sample().textContent).not.toContain('late');
		expect(icons('arrow-back-up')).toBe(1);
	});

	test('画面が隠れている間は、見本を残さない', async () => {
		await mount('timeline/buttons');
		const event = `reacted:${sampleNote('lunch', 0).id}` as const;
		expect(noteEvents.listenerCount(event)).toBe(1);
		state.shown = false;
		await nextTick();
		expect(noteEvents.listenerCount(event)).toBe(0);
		state.shown = true;
		await nextTick();
		await ready();
		expect(noteEvents.listenerCount(event)).toBe(1);
	});
});

describe('見本を出せないとき', () => {
	const working = () => {
		expect(frames()).toHaveLength(0);
		expect(heading().textContent).toContain('タイムラインとノート');
		expect(toggle('imgNewTab')).not.toBeNull();
	};

	test('場面を読み込めなくても、見出しとページの操作は出る', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(scenes.media, 'load').mockRejectedValue(new Error('offline'));
		await mount('timeline/media', false);
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		await nextTick();
		working();
		// 次に移ったページの見本は出る
		state.page = pageOf('timeline/buttons')!;
		await nextTick();
		await ready();
		expect(icons('arrow-back-up')).toBe(1);
	});

	test('場面が描けなくても、見出しとページの操作は出る', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(scenes.media, 'load').mockResolvedValue({ default: { setup() { throw new Error('broken'); } } });
		await mount('timeline/media', false);
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		await nextTick();
		working();
	});

	test('作り直しで描けなくても、次に設定が変わったときに描き直す', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		let broken = false;
		vi.spyOn(scenes.media, 'load').mockResolvedValue({ default: {
			setup() {
				if (broken) throw new Error('broken');
				return () => h('b', 'drawn');
			},
		} });
		await mount('timeline/media');
		broken = true;
		await changer.change(settingDefs.get('imgNewTab')!, true);
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		await nextTick();
		working();
		broken = false;
		await changer.notice.value!.undo!();
		await ready();
		expect(sample().textContent).toContain('drawn');
	});
});
