/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { PortalEmoji, PortalFilter } from './hatafeed-emoji-portal.js';

const me = vi.hoisted(() => ({ value: null as Record<string, unknown> | null }));
vi.mock('@/i.js', () => ({ get $i() { return me.value; } }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@@/js/config.js', () => ({ apiUrl: 'https://example.invalid/api', lang: 'ja-JP', version: 'test' }));

import { canManageEmoji, canOpenHataFeed, emojiTypeLabel, fixEmojiName, hasPortalFlag, loadLocalEmojis, matchesPortal, portalChanges, portalErrorText, portalNameError, portalValues, remoteEmojiName, remoteLicense, sortPortal, splitTags, uploadEmojiZip } from './hatafeed-emoji-portal.js';

const emoji = (id: string, extra: Partial<PortalEmoji> = {}): PortalEmoji => ({
	id, name: id, host: null, publicUrl: `https://example.invalid/${id}.png`, originalUrl: '', uri: null, type: 'image/png', aliases: [], category: null, license: null, localOnly: false, isSensitive: false, updatedAt: '2026-11-20T00:00:00.000Z', roleIdsThatCanBeUsedThisEmojiAsReaction: [], ...extra,
}) as PortalEmoji;
const filter = (values: Partial<PortalFilter> = {}): PortalFilter => ({ category: '*', flag: '', type: '*', when: '*', query: '', sort: 'new', ...values });

beforeEach(() => { me.value = null; api.call.mockReset(); });

describe('だれが使えるか', () => {
	test('管理者と、カスタム絵文字の管理の権限を持つ人だけ。権限の無いモデレーターは使えない', () => {
		expect(canManageEmoji()).toBe(false);
		me.value = { id: 'a', isAdmin: true, policies: {} };
		expect(canManageEmoji()).toBe(true);
		me.value = { id: 'a', policies: { canManageCustomEmojis: true } };
		expect(canManageEmoji()).toBe(true);
		me.value = { id: 'a', isModerator: true, policies: { canManageCustomEmojis: false } };
		expect(canManageEmoji()).toBe(false);
		me.value = { id: 'a' };
		expect(canManageEmoji()).toBe(false);
	});

	test('HataFeed を開ける人', () => {
		expect(canOpenHataFeed()).toBe(false);
		me.value = { id: 'a', policies: { canManageCustomEmojis: true } };
		expect(canOpenHataFeed()).toBe(false);
		me.value = { id: 'a', policies: { canAccessHataFeed: true } };
		expect(canOpenHataFeed()).toBe(true);
		me.value = { id: 'a', isModerator: true };
		expect(canOpenHataFeed()).toBe(true);
	});
});

describe('1件の値', () => {
	test('変わったところだけを送る。何も変わっていなければ null', () => {
		const base = emoji('nod', { category: 'きもち', aliases: ['うなずき'], license: '自作', roleIdsThatCanBeUsedThisEmojiAsReaction: [{ id: 'r1', name: 'ロール' }] });
		expect(portalChanges(base, portalValues(base))).toBeNull();
		// 前後の空白だけの違いは、変わっていない
		expect(portalChanges(base, { ...portalValues(base), license: ' 自作 ', tags: ' うなずき  ', category: 'きもち ' })).toBeNull();
		expect(portalChanges(base, { ...portalValues(base), name: 'nod2' })).toEqual({ name: 'nod2' });
		expect(portalChanges(base, { ...portalValues(base), category: '', tags: 'a b、c,a', license: '', isSensitive: true, localOnly: true, roles: [] })).toEqual({ category: null, aliases: ['a', 'b', 'c'], license: null, isSensitive: true, localOnly: true, roleIdsThatCanBeUsedThisEmojiAsReaction: [] });
	});

	test('名前の誤りと、使える名前への直し', () => {
		expect(portalNameError('Neko_1', false)).toBe('');
		for (const name of ['', 'ねこ', 'a-b', 'a b']) expect(portalNameError(name, false)).toContain('半角');
		expect(portalNameError('a'.repeat(129), false)).toContain('長');
		expect(portalNameError('neko', true)).toBe('同じ名前の絵文字があります');
		const taken = (name: string) => ['neko', 'neko_2'].includes(name);
		expect(fixEmojiName('neko', taken)).toBe('neko_3');
		expect(fixEmojiName('猫-nod!', taken)).toBe('nod');
		expect(fixEmojiName('ねこ', taken)).toBe('emoji');
		expect(remoteEmojiName({ name: 'yatta', host: 'so-cial.example' }, () => false)).toBe('yatta_so_cial');
		expect(remoteEmojiName({ name: 'yatta', host: null }, name => name === 'yatta')).toBe('yatta_2');
		expect(splitTags('  a　b、a,c ')).toEqual(['a', 'b', 'c']);
	});

	test('リモートの出典は元のサーバーを添える。無ければ空のまま（書かないと追加できない）', () => {
		expect(remoteLicense({ license: ' CC0 ', host: 'a.example' })).toBe('CC0（a.example より）');
		expect(remoteLicense({ license: null, host: 'a.example' })).toBe('');
		expect(remoteLicense({ license: '  ', host: 'a.example' })).toBe('');
	});

	test('サーバーの誤りは画面の言葉に。知らないものは、決まった言葉', () => {
		expect(portalErrorText({ code: 'DUPLICATE_NAME' })).toBe('同じ名前の絵文字があります');
		expect(portalErrorText('TOO_LARGE')).toBe('画像が大きすぎます');
		expect(portalErrorText({ code: 'XYZ' }, '追加できませんでした')).toBe('追加できませんでした');
		expect(portalErrorText(null)).toBe('うまくいきませんでした');
	});

	test('形式の言葉', () => {
		expect(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/x-icon', null].map(emojiTypeLabel)).toEqual(['PNG', 'JPEG', 'WebP', 'GIF', 'ICO', '不明']);
	});
});

describe('しぼり込みと並び', () => {
	const now = new Date('2026-11-25T00:00:00.000Z').getTime();

	test('カテゴリ・状態・形式・更新日・言葉', () => {
		const one = emoji('nod', { category: 'きもち', aliases: ['うなずき'], license: '自作', isSensitive: true, localOnly: true, roleIdsThatCanBeUsedThisEmojiAsReaction: [{ id: 'r', name: 'r' }], updatedAt: '2026-11-24T00:00:00.000Z' });
		const two = emoji('wave', { type: 'image/gif', updatedAt: '2026-10-30T00:00:00.000Z' });
		const three = emoji('old', { updatedAt: null });
		const ids = (values: Partial<PortalFilter>) => [one, two, three].filter(item => matchesPortal(item, filter(values), now)).map(item => item.id);
		expect(ids({})).toEqual(['nod', 'wave', 'old']);
		expect(ids({ category: 'きもち' })).toEqual(['nod']);
		expect(ids({ category: '' })).toEqual(['wave', 'old']);
		expect(ids({ flag: 'nolic' })).toEqual(['wave', 'old']);
		expect(ids({ flag: 'sens' })).toEqual(['nod']);
		expect(ids({ flag: 'loc' })).toEqual(['nod']);
		expect(ids({ flag: 'role' })).toEqual(['nod']);
		expect(ids({ type: 'GIF' })).toEqual(['wave']);
		expect(ids({ when: 'week' })).toEqual(['nod']);
		expect(ids({ when: 'month' })).toEqual(['nod', 'wave']);
		expect(ids({ when: 'old' })).toEqual(['old']);
		expect(ids({ query: ':NOD:' })).toEqual(['nod']);
		expect(ids({ query: 'うなずき' })).toEqual(['nod']);
		expect(ids({ query: 'きもち' })).toEqual(['nod']);
		expect(ids({ query: 'なし' })).toEqual([]);
		expect(hasPortalFlag(two, 'role')).toBe(false);
	});

	test('並べ方。カテゴリ・出典が空のものは最後', () => {
		const list = [emoji('a1', { name: 'b', category: 'い', license: null, updatedAt: '2026-11-01T00:00:00.000Z' }), emoji('a3', { name: 'a', category: null, license: 'い', updatedAt: '2026-11-03T00:00:00.000Z' }), emoji('a2', { name: 'c', category: 'あ', license: 'あ', updatedAt: null })];
		const ids = (sort: PortalFilter['sort']) => sortPortal(list, sort).map(item => item.id);
		expect(ids('new')).toEqual(['a3', 'a2', 'a1']);
		expect(ids('updated')).toEqual(['a3', 'a1', 'a2']);
		expect(ids('name')).toEqual(['a3', 'a1', 'a2']);
		expect(ids('cat')).toEqual(['a2', 'a1', 'a3']);
		expect(ids('lic')).toEqual(['a2', 'a3', 'a1']);
		// 元の並びは変えない
		expect(list.map(item => item.id)).toEqual(['a1', 'a3', 'a2']);
	});
});

describe('読み込み', () => {
	test('全部のページを読み、続いているところまで順に渡す', async () => {
		const pages: Record<number, PortalEmoji[]> = { 1: [emoji('p1')], 2: [emoji('p2')], 3: [emoji('p3'), emoji('p1')], 4: [emoji('p4')], 5: [emoji('p5')], 6: [emoji('p6')] };
		api.call.mockImplementation(async (_endpoint: string, params: { page: number }) => ({ emojis: pages[params.page], count: 1, allCount: 6, allPages: 6 }));
		const parts: string[][] = [];
		await loadLocalEmojis((list, total) => { parts.push(list.map(item => item.id)); expect(total).toBe(6); });
		expect(parts[0]).toEqual(['p1']);
		// 同じものは1つにまとめる
		expect(parts.at(-1)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
		expect(api.call.mock.calls.map(([, params]) => params.page)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(api.call.mock.calls[0][1]).toMatchObject({ query: { hostType: 'local' }, sortKeys: ['-id'] });
	});

	test('途中で読めなかったら、誤りを返す', async () => {
		api.call.mockImplementation(async (_endpoint: string, params: { page: number }) => { if (params.page === 2) throw new Error('x'); return { emojis: [], count: 0, allCount: 0, allPages: 2 }; });
		await expect(loadLocalEmojis(() => {})).rejects.toThrow();
	});
});

describe('ZIP を預ける', () => {
	class Request {
		static last: Request | undefined;
		upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
		onload?: () => void;
		onerror?: () => void;
		status = 0;
		responseText = '';
		body?: FormData;
		url = '';
		constructor() { Request.last = this; }
		open(_method: string, url: string) { this.url = url; }
		send(body: FormData) { this.body = body; }
	}

	beforeEach(() => { vi.stubGlobal('XMLHttpRequest', Request); me.value = { id: 'a', token: 'secret' }; });

	async function start() {
		Request.last = undefined;
		const progress: number[] = [];
		const promise = uploadEmojiZip(new File(['zip'], 'a.zip'), ratio => { progress.push(ratio); });
		await vi.waitFor(() => { if (!Request.last?.body) throw new Error('まだ'); });
		return { promise, progress, request: Request.last! };
	}

	test('鍵はファイルより前。送った割合を知らせ、結果を返す', async () => {
		const { promise, progress, request } = await start();
		expect(request.url).toBe('https://example.invalid/api/hata/emoji-portal/zip-upload');
		expect([...request.body!.keys()]).toEqual(['i', 'file']);
		request.upload.onprogress!({ lengthComputable: true, loaded: 1, total: 4 });
		request.status = 200;
		request.responseText = JSON.stringify({ token: 't', hasMeta: false, entries: [] });
		request.onload!();
		await expect(promise).resolves.toEqual({ token: 't', hasMeta: false, entries: [] });
		expect(progress).toEqual([0.25]);
	});

	test('大きすぎる・サーバーの誤り・つながらない', async () => {
		let item = await start();
		item.request.status = 413;
		item.request.onload!();
		await expect(item.promise).rejects.toEqual({ code: 'ZIP_TOO_BIG' });
		item = await start();
		item.request.status = 400;
		item.request.responseText = JSON.stringify({ error: { code: 'NO_IMAGE' } });
		item.request.onload!();
		await expect(item.promise).rejects.toEqual({ code: 'NO_IMAGE' });
		item = await start();
		item.request.onerror!();
		await expect(item.promise).rejects.toThrow('network');
	});
});
