/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	store: new Map<string, unknown>(),
	apiGet: vi.fn(),
}));

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), misskeyApiGet: mocks.apiGet }));
vi.mock('@/utility/idb-proxy.js', () => ({
	get: async (key: string) => mocks.store.get(key),
	set: async (key: string, value: unknown) => { mocks.store.set(key, value); },
	exist: async (key: string) => mocks.store.has(key),
}));

const emoji = (name: string) => ({ name, aliases: [], category: null, url: `https://example.test/${name}.webp` });

describe('起動のときの絵文字の一覧の取得', () => {
	beforeEach(() => {
		vi.resetModules();
		mocks.store.clear();
		mocks.apiGet.mockReset();
	});

	test('控えがあれば通信を待たずに戻り、届いたら差し替える', async () => {
		mocks.store.set('emojis', [emoji('old')]);
		mocks.store.set('lastEmojisFetchedAt', Date.now() - 1000 * 60 * 60 * 2);
		let respond: (value: unknown) => void = () => {};
		mocks.apiGet.mockReturnValue(new Promise(resolve => { respond = resolve; }));
		const { customEmojis, customEmojisMap, fetchCustomEmojisOnBoot } = await import('./custom-emojis.js');

		await fetchCustomEmojisOnBoot();
		expect(customEmojis.value.map(item => item.name)).toEqual(['old']);

		await vi.waitFor(() => expect(mocks.apiGet).toHaveBeenCalledTimes(1));
		respond({ emojis: [emoji('new')] });
		await vi.waitFor(() => expect(customEmojis.value.map(item => item.name)).toEqual(['new']));
		expect(customEmojisMap.has('new')).toBe(true);
	});

	test('控えが 1 時間以内なら取りに行かない', async () => {
		mocks.store.set('emojis', [emoji('old')]);
		mocks.store.set('lastEmojisFetchedAt', Date.now());
		const { fetchCustomEmojisOnBoot } = await import('./custom-emojis.js');
		await fetchCustomEmojisOnBoot();
		await new Promise(resolve => { window.setTimeout(resolve, 0); });
		expect(mocks.apiGet).not.toHaveBeenCalled();
	});

	test('控えが無い初回は、届くまで待つ', async () => {
		mocks.apiGet.mockResolvedValue({ emojis: [emoji('first')] });
		const { customEmojis, fetchCustomEmojisOnBoot } = await import('./custom-emojis.js');
		await fetchCustomEmojisOnBoot();
		expect(customEmojis.value.map(item => item.name)).toEqual(['first']);
	});
});

describe('カテゴリーごとの絵文字', () => {
	const categorized = (name: string, category: string | null) => ({ ...emoji(name), category });
	const list = [
		categorized('a1', 'あ'), categorized('none1', null), categorized('ab1', 'あ/い'), categorized('a2', 'あ'),
		categorized('empty', ''), categorized('text-null', 'null'), categorized('spaced', 'あ / い'), categorized('ab2', 'あ/い'),
		categorized('root', '/う'), categorized('none2', null), categorized('z', 'ん'),
	];
	/** 前の実装（カテゴリーごとに全件を調べる）と同じ決まり */
	const filtered = (emojis: typeof list, category: string) => emojis
		.filter(item => category === '' ? (item.category === 'null' || !item.category) : item.category === category)
		.map(item => `:${item.name}:`);

	beforeEach(() => {
		vi.resetModules();
		mocks.store.clear();
		mocks.store.set('emojis', list);
	});

	test('全件を調べたときと、並びも件数も同じ', async () => {
		const { customEmojiKeysOf } = await import('./custom-emojis.js');
		for (const category of ['', 'あ', 'あ/い', 'あ / い', '/う', 'ん', 'null', '無いカテゴリー']) {
			expect(customEmojiKeysOf(category), category).toEqual(filtered(list, category));
		}
		expect(customEmojiKeysOf('')).toEqual([':none1:', ':empty:', ':text-null:', ':none2:']);
	});

	test('階層の木は、前後の空白を除いた名前でまとまり、カテゴリー無しは空の名前の節に入る', async () => {
		const { customEmojiFolderRoot } = await import('./custom-emojis.js');
		expect(customEmojiFolderRoot.value.children).toEqual([
			{ value: 'あ', category: 'あ', children: [{ value: 'い', category: 'あ/い', children: [] }] },
			{ value: '', category: '/う', children: [{ value: 'う', category: '/う', children: [] }] },
			{ value: 'ん', category: 'ん', children: [] },
		]);
	});

	test('一覧が差し替わると、並びも木も追従する', async () => {
		const { customEmojis, customEmojiFolderRoot, customEmojiKeysOf } = await import('./custom-emojis.js');
		expect(customEmojiKeysOf('ん')).toEqual([':z:']);
		customEmojis.value = [categorized('new', 'ん'), ...list.slice(0, 2)];
		expect(customEmojiKeysOf('ん')).toEqual([':new:']);
		expect(customEmojiKeysOf('あ/い')).toEqual([]);
		expect(customEmojiFolderRoot.value.children.map(child => child.value)).toEqual(['ん', 'あ', '']);
	});

	test('ピッカーは、カテゴリーごとに全件を調べ直さない', async () => {
		const { readFileSync } = await import('node:fs');
		const picker = readFileSync(`${process.cwd()}/src/components/MkEmojiPicker.vue`, 'utf8');
		const section = readFileSync(`${process.cwd()}/src/components/MkEmojiPicker.section.vue`, 'utf8');
		expect(picker).toContain(':emojis="customEmojiKeysOf(child.value)"');
		expect(section).toContain(':emojis="customEmojiKeysOf(child.category)"');
		for (const source of [picker, section]) expect(source).not.toContain('customEmojis.filter');
	});
});
