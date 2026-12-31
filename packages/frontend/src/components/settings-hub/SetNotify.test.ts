/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, shallowRef } from 'vue';
import type { SettingRow } from '@/settings/catalog.js';
import type { SettingDef, SettingStore } from '@/settings/types.js';
import type { MenuItem } from '@/types/menu.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import { createPreferFixture } from '@/settings/test-fixtures.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const mocks = vi.hoisted(() => ({
	popupMenu: vi.fn(),
	alert: vi.fn(),
	confirm: vi.fn(),
	lists: vi.fn(),
	selectFile: vi.fn(),
	duration: vi.fn(),
	play: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: mocks.alert, confirm: mocks.confirm, select: vi.fn(), popupMenu: mocks.popupMenu }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/cache.js', () => ({ userListsCache: { fetch: mocks.lists } }));
vi.mock('@/utility/drive.js', () => ({ selectFile: mocks.selectFile }));
vi.mock('@/utility/sound.js', async importOriginal => ({ ...await importOriginal<object>(), getSoundDuration: mocks.duration, playMisskeySfxFile: mocks.play }));

const { bundledSoundUrl, operationTypes, soundsTypes } = await import('@/utility/sound.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger, settingChangerKey } = await import('@/settings/change.js');
const { asyncStore } = await import('@/settings/async-store.js');
const { misskeyApi } = await import('@/utility/misskey-api.js');
const { default: SetRows } = await import('./SetRows.vue');

const defs = settingDefs as Map<string, SettingDef>;
const own = new Set<string>();
let sets: unknown[];
let root: HTMLElement;
let unmount = () => {};
let prefer: PreferencesManager;

/** 覚えておくだけの保存先。書いた値を sets に控える */
function memory<T>(initial: T): SettingStore<T> {
	const value = shallowRef(initial);
	const store: SettingStore<T> = {
		get: () => value.value,
		set: async next => {
			sets.push(next);
			value.value = next;
		},
		reset: () => store.set(initial),
		initial: () => initial,
		snapshot: () => {
			const before = value.value;
			return () => store.set(before);
		},
		prefKeys: [],
	};
	return store;
}

function add(def: Partial<SettingDef> & Pick<SettingDef, 'key' | 'kind'>): SettingDef {
	const full: SettingDef = { page: 'notify/receive', label: `${def.key}の名前`, store: null, resettable: false, ...def };
	own.add(full.key);
	defs.set(full.key, full);
	return full;
}

beforeEach(async () => {
	prefer = await createPreferFixture().boot();
	holder.prefer = prefer;
	sets = [];
	for (const mock of Object.values(mocks)) mock.mockReset();
	mocks.popupMenu.mockResolvedValue(undefined);
	vi.mocked(misskeyApi).mockReset();
});
afterEach(() => {
	unmount();
	unmount = () => {};
	for (const key of own) defs.delete(key);
	own.clear();
	vi.restoreAllMocks();
});

async function mount(...rows: SettingRow[]): Promise<void> {
	root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(SetRows, { rows }) });
	app.provide(settingChangerKey, createSettingChanger());
	app.mount(root);
	unmount = () => {
		app.unmount();
		root.remove();
	};
	// Vue は、要素を作ったのと同じミリ秒の click を捨てる
	await settle();
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 3));
const item = (key: string) => root.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;

/** ボタンを押して、開いたメニューの項目を返す */
async function menuOf(button: HTMLElement): Promise<MenuItem[]> {
	button.click();
	await settle();
	return mocks.popupMenu.mock.calls.at(-1)![0] as MenuItem[];
}

function choose(items: MenuItem[], text: string): void {
	const found = items.find(i => 'text' in i && i.text === text) as { action?: () => void } | undefined;
	found!.action!();
}

describe('通知を受け取る相手', () => {
	const row: SettingRow = { as: 'whom', title: 'ノート', items: [{ key: 'mention', icon: 'ti ti-at' }] };
	const typeButton = () => item('mention').querySelectorAll('button')[0];
	const listButton = () => item('mention').querySelectorAll('button')[1] as HTMLButtonElement | undefined;

	test('今の相手を出し、選ぶとその値を保存する。リストを選ぶと初めのリストになり、隣にリストのボタンが出る', async () => {
		mocks.lists.mockResolvedValue([{ id: 'l1', name: '友だち' }, { id: 'l2', name: '推し' }]);
		add({ key: 'mention', kind: 'select', store: memory<unknown>({ type: 'all' }) });
		await mount(row);
		expect(root.textContent).toContain('ノート');
		expect(typeButton().textContent).toContain('全員');
		choose(await menuOf(typeButton()), 'フォロー中');
		await settle();
		expect(sets).toEqual([{ type: 'following' }]);
		choose(await menuOf(typeButton()), 'リスト');
		await settle();
		expect(sets.at(-1)).toEqual({ type: 'list', userListId: 'l1' });
		expect(listButton()!.textContent).toContain('友だち');
		choose(await menuOf(listButton()!), '推し');
		await settle();
		expect(sets.at(-1)).toEqual({ type: 'list', userListId: 'l2' });
	});

	test('リストが 0 件なら「リスト」は選べず、理由を出す', async () => {
		mocks.lists.mockResolvedValue([]);
		add({ key: 'mention', kind: 'select', store: memory<unknown>({ type: 'all' }) });
		await mount(row);
		const items = await menuOf(typeButton());
		expect(items.find(i => 'text' in i && String(i.text).startsWith('リスト'))).toEqual({ type: 'label', text: 'リスト: リストがありません' });
	});

	test('選んでいるリストが一覧に無ければ「リストが見つかりません」と出す', async () => {
		mocks.lists.mockResolvedValue([{ id: 'l1', name: '友だち' }]);
		add({ key: 'mention', kind: 'select', store: memory<unknown>({ type: 'list', userListId: 'gone' }) });
		await mount(row);
		await settle();
		expect(listButton()!.textContent).toContain('リストが見つかりません');
	});

	test('受け取らない行は、薄くする印が付く', async () => {
		add({ key: 'mention', kind: 'select', store: memory<unknown>({ type: 'never' }) });
		await mount(row);
		expect(item('mention').hasAttribute('data-off')).toBe(true);
		expect(mocks.lists).not.toHaveBeenCalled();
	});
});

test('保存済みの音の ID は若葉を再生し、旧音は従来の URL で再生する', () => {
	for (const event of operationTypes) {
		const current = `hataskey-sound/${event}` as const;
		const old = `hataskey-sound/old/${event}` as const;
		expect(soundsTypes).toContain(current);
		expect(soundsTypes).toContain(old);
		expect(bundledSoundUrl(current)).toMatch(`/client-assets/sounds/hataskey-sound/wakaba/${event}.wav?v=`);
		expect(bundledSoundUrl(old)).toBe(`/client-assets/sounds/hataskey-sound/${event}.wav?v=komorebi-v12`);
	}
	expect(bundledSoundUrl('syuilo/pope1')).toBe('/client-assets/sounds/syuilo/pope1.mp3');
});

describe('音の行', () => {
	const row: SettingRow = { as: 'sound', key: 'snd', icon: 'ti ti-bell' };
	const typeButton = () => item('snd').querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
	const listenButton = () => item('snd').querySelector<HTMLButtonElement>('button[aria-label="聴く"]')!;
	const sound = () => add({ key: 'snd', kind: 'custom', store: memory<unknown>({ type: 'hataskey-sound/notification', volume: 0.5 }) });

	test('同梱の音を選ぶと、音量はそのままで保存する。Hataskey の音には名前を出す', async () => {
		sound();
		await mount(row);
		expect(typeButton().textContent).toContain('Hataskey 通知');
		choose(await menuOf(typeButton()), 'syuilo/pope1');
		await settle();
		expect(sets).toEqual([{ type: 'syuilo/pope1', volume: 0.5 }]);
	});

	test('旧音を選び直せる。音量を保ち、試聴にも旧音を使う', async () => {
		sound();
		await mount(row);
		choose(await menuOf(typeButton()), 'Hataskey Old Sound / 通知');
		await settle();
		const old = { type: 'hataskey-sound/old/notification', volume: 0.5 };
		expect(sets).toEqual([old]);
		expect(typeButton().textContent).toContain('Hataskey Old Sound / 通知');
		listenButton().click();
		expect(mocks.play).toHaveBeenCalledWith(old);
	});

	test('ドライブの窓をやめると、何も保存しない', async () => {
		mocks.selectFile.mockReturnValue(new Promise(() => {}));
		sound();
		await mount(row);
		choose(await menuOf(typeButton()), 'ドライブの音声を使用');
		await settle();
		expect(mocks.selectFile).toHaveBeenCalled();
		expect(sets).toEqual([]);
		mocks.selectFile.mockRejectedValue(new Error('canceled'));
		choose(await menuOf(typeButton()), 'ドライブの音声を使用');
		await settle();
		expect(sets).toEqual([]);
	});

	test('音声でないファイルは保存せず、知らせる', async () => {
		mocks.selectFile.mockResolvedValue({ id: 'f1', type: 'image/png', url: 'https://example.test/a.png' });
		sound();
		await mount(row);
		choose(await menuOf(typeButton()), 'ドライブの音声を使用');
		await settle();
		expect(mocks.alert).toHaveBeenCalledTimes(1);
		expect(mocks.duration).not.toHaveBeenCalled();
		expect(sets).toEqual([]);
	});

	test('2 秒以上の音声は確かめ、やめたら保存しない。続けたら保存する', async () => {
		mocks.selectFile.mockResolvedValue({ id: 'f1', type: 'audio/mpeg', url: 'https://example.test/a.mp3' });
		mocks.duration.mockResolvedValue(3000);
		mocks.confirm.mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ canceled: false });
		sound();
		await mount(row);
		choose(await menuOf(typeButton()), 'ドライブの音声を使用');
		await settle();
		expect(sets).toEqual([]);
		choose(await menuOf(typeButton()), 'ドライブの音声を使用');
		await settle();
		expect(sets).toEqual([{ type: '_driveFile_', fileId: 'f1', fileUrl: 'https://example.test/a.mp3', volume: 0.5 }]);
	});

	test('音量は離したときに 1 回保存する', async () => {
		sound();
		await mount(row);
		const input = item('snd').querySelector('input')!;
		for (const value of ['0.6', '0.7', '0.8']) {
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		}
		await settle();
		expect(sets).toEqual([]);
		expect(item('snd').textContent).toContain('80%');
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await settle();
		expect(sets).toEqual([{ type: 'hataskey-sound/notification', volume: 0.8 }]);
	});

	test('試聴は、サウンドがオフか音量が 0 のとき押しても鳴らさず、理由の文を見せて、ボタンに aria-describedby でつなぐ', async () => {
		sound();
		await mount(row);
		const reason = () => {
			const id = listenButton().getAttribute('aria-describedby');
			return id == null ? null : window.document.getElementById(id)?.textContent ?? null;
		};
		expect(listenButton().getAttribute('aria-disabled')).toBeNull();
		expect(reason()).toBeNull();
		listenButton().click();
		expect(mocks.play).toHaveBeenCalledTimes(1);
		expect(mocks.play).toHaveBeenCalledWith({ type: 'hataskey-sound/notification', volume: 0.5 });
		prefer.commit('sound.notUseSound', true);
		await settle();
		expect(listenButton().getAttribute('aria-disabled')).toBe('true');
		expect(reason()).toBe('サウンドがオフです');
		expect(item('snd').textContent).toContain('サウンドがオフです');
		listenButton().click();
		expect(mocks.play).toHaveBeenCalledTimes(1);
		prefer.commit('sound.notUseSound', false);
		prefer.commit('sound.masterVolume', 0);
		await settle();
		expect(reason()).toBe('音量が 0 です');
	});
});

describe('音の行：音量の項目とドライブの音声', () => {
	const driveSound = { type: '_driveFile_', fileId: 'f1', fileUrl: 'https://example.test/ring.mp3', volume: 0.5 };
	const add2 = (value: unknown) => {
		add({ key: 'snd', kind: 'custom', store: memory<unknown>(value) });
		add({ key: 'svol', kind: 'range', store: memory<unknown>(0.4) });
	};

	test('音量の項目があれば、つまみはそれを読み書きし、種類の項目は書かない', async () => {
		add2({ type: 'hataskey-sound/note', volume: 0.9 });
		await mount({ as: 'sound', key: 'snd', icon: 'ti ti-bell', volume: 'svol' });
		const input = item('snd').querySelector('input')!;
		expect(input.value).toBe('0.4');
		expect(item('svol')).not.toBeNull();
		input.value = '0.7';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.dispatchEvent(new Event('change', { bubbles: true }));
		await settle();
		expect(sets).toEqual([0.7]);
		item('snd').querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
		await settle();
		choose(mocks.popupMenu.mock.calls.at(-1)![0] as MenuItem[], 'syuilo/pope1');
		await settle();
		expect(sets.at(-1)).toEqual({ type: 'syuilo/pope1', volume: 0.7 });
	});

	test('ドライブの音声を選んでいるときは、ファイル名を出す', async () => {
		vi.mocked(misskeyApi).mockResolvedValue({ name: 'ring.mp3' } as never);
		add2(driveSound);
		await mount({ as: 'sound', key: 'snd', icon: 'ti ti-bell', volume: 'svol' });
		await settle();
		expect(misskeyApi).toHaveBeenCalledWith('drive/files/show', { fileId: 'f1' });
		expect(item('snd').textContent).toContain('ring.mp3');
	});

	test('ファイルが引けないときは「音声が読み込めませんでした」と出す', async () => {
		vi.mocked(misskeyApi).mockRejectedValue(new Error('gone'));
		add2(driveSound);
		await mount({ as: 'sound', key: 'snd', icon: 'ti ti-bell', volume: 'svol' });
		await settle();
		expect(item('snd').textContent).toContain('音声が読み込めませんでした');
	});

	test('同梱の音のときは、ファイルを引かない', async () => {
		add2({ type: 'hataskey-sound/note', volume: 0.9 });
		await mount({ as: 'sound', key: 'snd', icon: 'ti ti-bell', volume: 'svol' });
		expect(misskeyApi).not.toHaveBeenCalled();
	});
});

test('押せない札には、理由を札の下に出し、読み上げにもつなぐ。押せる札には出さない', async () => {
	const on = shallowRef(false);
	add({ key: 'push', kind: 'switch', store: memory(false), enabled: () => on.value, reason: () => 'このブラウザでは使えません' });
	await mount({ as: 'tiles', items: [{ key: 'push', icon: 'ti ti-bell' }] });
	const tile = () => root.querySelector<HTMLButtonElement>('[role="switch"]')!;
	expect(tile().disabled).toBe(true);
	const id = tile().getAttribute('aria-describedby');
	expect(window.document.getElementById(id!)?.textContent).toBe('このブラウザでは使えません');
	on.value = true;
	await settle();
	expect(tile().disabled).toBe(false);
	expect(tile().getAttribute('aria-describedby')).toBeNull();
	expect(root.textContent).not.toContain('このブラウザでは使えません');
});

test('読み込みを待つ保存先の行は、読み込むまで押せない', async () => {
	const loading = Promise.withResolvers<boolean>();
	const store = asyncStore({ load: () => loading.promise, write: async () => {}, initial: false });
	add({ key: 'push', kind: 'switch', store });
	await mount({ as: 'tiles', items: [{ key: 'push', icon: 'ti ti-bell' }] });
	const tile = () => item('push').querySelector<HTMLButtonElement>('[role="switch"]') ?? root.querySelector<HTMLButtonElement>('[role="switch"]')!;
	expect(tile().disabled).toBe(true);
	const done = store.load();
	loading.resolve(true);
	await done;
	await settle();
	expect(tile().disabled).toBe(false);
	expect(tile().getAttribute('aria-checked')).toBe('true');
});
