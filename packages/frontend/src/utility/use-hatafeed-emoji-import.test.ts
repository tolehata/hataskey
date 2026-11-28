/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, nextTick } from 'vue';
import type { PortalZip, PortalZipEntry } from './hatafeed-emoji-portal.js';
import type { HataFeedEmojiImportState } from './use-hatafeed-emoji-import.js';

const emojis = vi.hoisted(() => new Map<string, { name: string; url: string }>());
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: emojis }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', token: 't', isAdmin: true } }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => `proxy:${url}` }));
const ui = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: ui.notify }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));

import { useHataFeedEmojiImport } from './use-hatafeed-emoji-import.js';

const entry = (name: string, extra: Partial<PortalZipEntry> = {}): PortalZipEntry => ({ path: `${name}.png`, fileName: `${name}.png`, folder: null, image: true, tooLarge: false, type: 'image/png', size: 2048, width: 128, height: 128, animated: false, preview: `data:${name}`, hasMeta: false, name, category: null, aliases: [], license: null, isSensitive: false, localOnly: false, ...extra });

let zip: PortalZip;
let opened: number;
let answer: (items: { key: string; name: string }[], token: string | null) => unknown;
let state: HataFeedEmojiImportState;
let imported: Record<string, string>[];
let unmount: () => void;
/** 今の絵文字 */
let locals: Record<string, unknown>[];
let failLocals: boolean;

async function flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); await nextTick(); } }

const importCalls = () => api.call.mock.calls.filter(([name]) => name === 'hata/emoji-portal/import').map(([, params]) => params as { token: string | null; items: Record<string, unknown>[] });
const row = (name: string) => state.rows.find(item => item.name === name)!;

beforeEach(() => {
	emojis.clear();
	emojis.set('used', { name: 'used', url: 'https://example.invalid/used.png' });
	locals = [{ id: 'e1', name: 'used', category: '今のカテゴリ', aliases: ['いまのタグ'], license: '今の出典', isSensitive: true, localOnly: true, roleIdsThatCanBeUsedThisEmojiAsReaction: [{ id: 'r1', name: '絵師' }], type: 'image/png', updatedAt: null }];
	failLocals = false;
	ui.notify.mockReset();
	opened = 0;
	imported = [];
	zip = { token: 'token', hasMeta: true, entries: [
		entry('fresh', { folder: 'きもち' }),
		entry('used', { category: 'すでに' }),
		entry('だめ'),
		entry('same'), entry('same', { path: 'b/same.png' }),
		entry('readme', { image: false, type: 'text/plain', fileName: 'readme.txt' }),
		entry('huge', { tooLarge: true }),
	] };
	answer = items => items.map(item => ({ key: item.key, ok: true, emojiId: 'x', error: null }));
	api.call.mockReset().mockImplementation(async (endpoint: string, params: { token: string | null; items: { key: string; name: string }[] }) => {
		if (endpoint === 'v2/admin/emoji/list') { if (failLocals) throw new Error('x'); return { emojis: locals.map(item => ({ ...item })), count: locals.length, allCount: locals.length, allPages: 1 }; }
		if (endpoint === 'hata/emoji-portal/zip-open') { opened++; return { ...zip, token: `token${opened}` }; }
		if (endpoint === 'hata/emoji-portal/import') return answer(params.items, params.token);
		return {};
	});
	const app = createApp(defineComponent({ setup() { state = useHataFeedEmojiImport({ onImported: remote => { imported.push(remote); } }); return () => null; } }));
	app.mount(window.document.createElement('div'));
	unmount = () => app.unmount();
});
afterEach(() => { unmount(); });

async function table() {
	await state.pickDriveZip({ id: 'f1', name: 'emoji.zip', size: 4096 } as never);
	state.openTable();
	await flush();
}

describe('ZIP を読む', () => {
	test('件数：新規・同じ名前・直すところ・画像ではない。同じ名前は「取り込まない」から始まる', async () => {
		await table();
		expect(state.zipStats).toEqual({ total: 7, fresh: 1, dup: 1, bad: 3, off: 2 });
		expect(row('used').act).toBe('skip');
		expect(state.infoOf(row('used')).kind).toBe('skip');
		expect(state.infoOf(row('fresh')).kind).toBe('new');
		expect(state.infoOf(row('だめ'))).toMatchObject({ kind: 'bad', label: '名前を直す' });
		expect(state.infoOf(row('same'))).toMatchObject({ kind: 'bad', label: '名前の重なり' });
		expect(state.infoOf(row('readme'))).toMatchObject({ kind: 'off', label: '画像ではない' });
		expect(state.infoOf(row('huge'))).toMatchObject({ kind: 'off', label: '大きすぎます' });
		// 直すところの行から始める
		expect(state.focused!.name).toBe('だめ');
		expect(state.canRun).toBe(false);
	});

	test('フォルダの名前をカテゴリに。meta.json のカテゴリはそのまま', async () => {
		await table();
		expect(row('fresh').category).toBe('きもち');
		expect(row('used').category).toBe('すでに');
		state.folderCategory = false;
		state.openTable();
		expect(row('fresh').category).toBe('');
		expect(row('used').category).toBe('すでに');
	});

	test('読めない ZIP は、理由を出して選び直せる', async () => {
		api.call.mockRejectedValueOnce({ code: 'NO_IMAGE' });
		await state.pickDriveZip({ id: 'f', name: 'x.zip', size: 1 } as never);
		expect(state.zipError).toBe('ZIP に画像がありません');
		expect(state.zipName).toBe('');
		expect(state.zip).toBeNull();
		expect(state.zipReading).toBe(false);
	});

	test('読んでいる途中で選び直したら、前の結果は使わない', async () => {
		let release = (_value: unknown) => {};
		api.call.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
		const first = state.pickDriveZip({ id: 'old', name: 'old.zip', size: 1 } as never);
		state.clearZip();
		release(zip);
		await first;
		expect(state.zip).toBeNull();
		expect(state.zipName).toBe('');
	});
});

describe('表で直す', () => {
	test('使えない名前は、候補に直せる。重なりは番号を付ける', async () => {
		await table();
		state.fix(row('だめ').key);
		expect(state.rows.some(item => item.name === 'emoji')).toBe(true);
		const second = state.rows.filter(item => item.name === 'same')[1];
		expect(state.fixedName(second)).toBe('same_2');
		state.fix(second.key);
		expect(state.bad).toEqual([]);
		expect(state.canRun).toBe(true);
	});

	test('今ある名前に変えても、黙って上書きにしない（選んでもらう）', async () => {
		await table();
		state.patch(row('fresh').key, { name: 'used' });
		const target = state.rows[0];
		expect(target.act).toBe('add');
		expect(state.infoOf(target).kind).toBe('bad');
		state.setAct(target.key, 'over');
		expect(state.infoOf(state.rows[0]).kind).toBe('over');
		// 別の名前にすると、上書きの選択は残らない
		state.patch(target.key, { name: 'other' });
		expect(state.rows[0].act).toBe('add');
		expect(state.infoOf(state.rows[0]).kind).toBe('new');
	});

	test('同じ名前の行の名前を変えると、新規になる', async () => {
		await table();
		const key = row('used').key;
		state.patch(key, { name: 'used2' });
		expect(state.infoOf(state.rows.find(item => item.key === key)!).kind).toBe('new');
	});

	test('「取り込まない」にした普通の行は、名前を変えても取り込まないまま', async () => {
		await table();
		const key = row('fresh').key;
		state.setAct(key, 'skip');
		state.patch(key, { name: 'fresh2' });
		expect(state.rows.find(item => item.key === key)!.act).toBe('skip');
	});

	test('画像でない行は、取り込むにできない', async () => {
		await table();
		const key = row('readme').key;
		state.setAct(key, 'add');
		state.patch(key, { name: 'x' });
		expect(state.rows.find(item => item.key === key)).toMatchObject({ act: 'skip', name: 'readme' });
	});

	test('しぼり込みと数・検索', async () => {
		await table();
		const count = (id: string) => state.filters.find(item => item.id === id)!.count;
		expect([count('all'), count('new'), count('dup'), count('bad'), count('nolic'), count('skip')]).toEqual([7, 1, 1, 3, 4, 3]);
		state.filter = 'bad';
		expect(state.shown.map(item => item.name)).toEqual(['だめ', 'same', 'same']);
		state.filter = 'all';
		state.query = ':FRESH:';
		expect(state.shown.map(item => item.name)).toEqual(['fresh']);
	});

	test('列をまとめて設定：表示中・空のところ・選択。画像でない行は変えない', async () => {
		await table();
		state.patch(row('fresh').key, { license: '自作' });
		state.setColumn('license', 'empty', { text: ' まとめて ' });
		expect(row('fresh').license).toBe('自作');
		expect(row('used').license).toBe('まとめて');
		expect(row('readme').license).toBe('');
		state.setColumn('license', 'shown', { text: 'ぜんぶ' });
		expect(row('fresh').license).toBe('ぜんぶ');
		state.patch(row('fresh').key, { tags: 'a' });
		state.togglePick(row('fresh').key);
		state.togglePick(row('readme').key);
		expect(state.picked).toEqual([row('fresh').key]);
		state.setColumn('tags', 'picked', { text: 'b a', mode: 'add' });
		expect(row('fresh').tags).toBe('a b');
		state.setColumn('tags', 'picked', { text: 'c', mode: 'set' });
		expect(row('fresh').tags).toBe('c');
		state.setColumn('sensitive', 'picked', { on: true });
		state.setColumn('local', 'shown', { on: true });
		expect([row('fresh').isSensitive, row('used').isSensitive]).toEqual([true, false]);
		expect([row('fresh').localOnly, row('used').localOnly, row('readme').localOnly]).toEqual([true, true, false]);
		state.setColumn('category', 'picked', { text: 'まとめ' });
		expect(row('fresh').category).toBe('まとめ');
		expect(ui.notify).toHaveBeenLastCalledWith('1件のカテゴリをまとめて設定しました');
	});

	test('選んだものを、取り込む（同じ名前は上書き）・外す', async () => {
		await table();
		state.togglePick(row('used').key);
		state.togglePick(row('fresh').key);
		state.setPicked('take');
		expect([row('used').act, row('fresh').act]).toEqual(['over', 'add']);
		expect(state.picked).toEqual([]);
		state.togglePick(row('used').key);
		state.setPicked('skip');
		expect(row('used').act).toBe('skip');
		state.pickAll();
		expect(state.picked.length).toBe(5);
		state.pickAll();
		expect(state.picked).toEqual([]);
	});
});

describe('取り込む', () => {
	async function ready() {
		await table();
		state.fix(row('だめ').key);
		state.fix(state.rows.filter(item => item.name === 'same')[1].key);
		state.setAct(row('used').key, 'over');
	}

	test('直すところがあるあいだは始められない', async () => {
		await table();
		await state.run();
		expect(importCalls()).toEqual([]);
	});

	test('取り込むものだけを3件ずつ送る。上書きと、空の値の形', async () => {
		await ready();
		await state.run();
		expect(importCalls().map(call => call.items.map(item => item.name))).toEqual([['fresh', 'used', 'emoji'], ['same', 'same_2']]);
		expect(importCalls()[0].token).toBe('token1');
		expect(importCalls()[0].items[0]).toEqual({ key: 'zip-0', zipPath: 'fresh.png', name: 'fresh', category: 'きもち', aliases: [], license: null, isSensitive: false, localOnly: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [], overwrite: false });
		expect(importCalls()[0].items.map(item => item.overwrite)).toEqual([false, true, false]);
		expect(state.phase).toBe('result');
		expect(state.okRows.length).toBe(5);
		expect(imported).toEqual([{}]);
	});

	test('失敗したものだけ、表に戻せる', async () => {
		await ready();
		answer = items => items.map(item => ({ key: item.key, ok: item.name !== 'fresh', emojiId: null, error: item.name !== 'fresh' ? null : 'TOO_LARGE' }));
		await state.run();
		expect(state.failRows.map(item => item.name)).toEqual(['fresh']);
		expect(state.errors['zip-0']).toBe('画像が大きすぎます');
		state.retry();
		expect(state.phase).toBe('table');
		expect(state.ready.map(item => item.name)).toEqual(['fresh']);
		answer = items => items.map(item => ({ key: item.key, ok: true, emojiId: 'x', error: null }));
		await state.run();
		expect(importCalls().at(-1)!.items.map(item => item.name)).toEqual(['fresh']);
		expect(state.okRows.map(item => item.name)).toEqual(['fresh']);
	});

	test('預けた ZIP の時間切れは、黙って預け直して続ける（1回だけ）', async () => {
		await ready();
		answer = (items, token) => { if (token === 'token1') throw Object.assign(new Error('x'), { code: 'ZIP_EXPIRED' }); return items.map(item => ({ key: item.key, ok: true, emojiId: 'x', error: null })); };
		await state.run();
		expect(opened).toBe(2);
		expect(state.okRows.length).toBe(5);
		expect(importCalls().at(-1)!.token).toBe('token2');
	});

	test('ずっと時間切れなら、失敗として見せる（終わらない繰り返しにしない）', async () => {
		await ready();
		answer = () => { throw Object.assign(new Error('x'), { code: 'ZIP_EXPIRED' }); };
		await state.run();
		expect(state.phase).toBe('result');
		expect(state.failRows.length).toBe(5);
		expect(state.errors['zip-0']).toBe('ZIP をもう一度選んでください');
	});

	test('リモートの絵文字：画像は代理を通し、知っているカテゴリだけ引き継ぐ。追加した名前を返す', async () => {
		state.openRemote([{ id: 'r1', name: 'yatta', host: 'a.example', url: 'https://a.example/y.png', category: 'きもち', aliases: ['やった'], license: 'CC0' }, { id: 'r2', name: 'used', host: 'a.example', url: 'https://a.example/u.png', category: 'しらない', aliases: [], license: null }], ['きもち']);
		expect(state.rows.map(item => [item.url, item.category, item.license, item.act])).toEqual([['proxy:https://a.example/y.png', 'きもち', 'CC0（a.example より）', 'add'], ['proxy:https://a.example/u.png', '', '', 'skip']]);
		await state.run();
		expect(importCalls()).toEqual([{ token: null, items: [expect.objectContaining({ remoteEmojiId: 'r1', name: 'yatta' })] }]);
		expect(imported).toEqual([{ r1: 'yatta' }]);
	});

	test('自分の画像：名前はファイル名から。SVG や画像でないものは取り込まない', async () => {
		state.openFiles([{ id: 'f1', name: 'neko.png', type: 'image/png', url: 'u', size: 10, properties: { width: 64, height: 64 } }, { id: 'f2', name: 'a.svg', type: 'image/svg+xml', url: 'u', size: 10, properties: {} }] as never);
		expect(state.rows.map(item => [item.name, item.image, item.act])).toEqual([['neko', true, 'add'], ['a', false, 'skip']]);
		await state.run();
		expect(importCalls()[0]).toMatchObject({ token: null, items: [{ fileId: 'f1', name: 'neko' }] });
	});

	test('閉じたあとは、残りを送らない', async () => {
		await ready();
		let release = () => {};
		const gate = new Promise<void>(resolve => { release = resolve; });
		answer = async items => { await gate; return items.map(item => ({ key: item.key, ok: true, emojiId: 'x', error: null })); };
		const running = state.run();
		unmount();
		release();
		await running;
		expect(importCalls().length).toBe(1);
	});
});

describe('上書きのとき、書かれていない項目は今の値を残す', () => {
	const used = () => row('used');
	const values = () => ({ category: used().category, tags: used().tags, license: used().license, isSensitive: used().isSensitive, localOnly: used().localOnly, roles: used().roles.map(role => role.id) });

	test('上書きを選ぶと今の値が入り、やめると元に戻る。書かれている項目は ZIP の値', async () => {
		await table();
		expect(values()).toEqual({ category: 'すでに', tags: '', license: '', isSensitive: false, localOnly: false, roles: [] });
		state.setAct(used().key, 'over');
		// category は ZIP に書かれている
		expect(values()).toEqual({ category: 'すでに', tags: 'いまのタグ', license: '今の出典', isSensitive: true, localOnly: true, roles: ['r1'] });
		expect(state.keptOf(used())).toEqual(['tags', 'license', 'isSensitive', 'localOnly', 'roles']);
		state.setAct(used().key, 'skip');
		expect(values()).toEqual({ category: 'すでに', tags: '', license: '', isSensitive: false, localOnly: false, roles: [] });
		expect(state.keptOf(used())).toEqual([]);
	});

	test('送る値にも入る（ロールの指定も消さない）', async () => {
		await table();
		state.fix(row('だめ').key);
		state.fix(state.rows.filter(item => item.name === 'same')[1].key);
		state.setAct(used().key, 'over');
		await state.run();
		expect(importCalls().flatMap(call => call.items).find(item => item.name === 'used')).toMatchObject({ overwrite: true, category: 'すでに', aliases: ['いまのタグ'], license: '今の出典', isSensitive: true, localOnly: true, roleIdsThatCanBeUsedThisEmojiAsReaction: ['r1'] });
		// 新規のものには、今の値を混ぜない（陽性対照）
		expect(importCalls()[0].items[0]).toMatchObject({ name: 'fresh', license: null, roleIdsThatCanBeUsedThisEmojiAsReaction: [] });
	});

	test('表で直した値・消した値は、そのまま（選び直しても変わらない）', async () => {
		await table();
		state.setAct(used().key, 'over');
		state.patch(used().key, { license: '', tags: 'なおした' });
		expect(values()).toMatchObject({ license: '', tags: 'なおした', isSensitive: true });
		expect(state.keptOf(used())).not.toContain('license');
		state.setAct(used().key, 'skip');
		state.setAct(used().key, 'over');
		expect(values()).toMatchObject({ license: '', tags: 'なおした', isSensitive: true });
		// 列の一括設定も同じ
		state.setColumn('sensitive', 'shown', { on: false });
		expect(used().isSensitive).toBe(false);
	});

	test('meta.json に書かれたオフは、オフにする。書かれていないオフは、今のまま', async () => {
		zip.entries[1] = entry('used', { hasMeta: true, isSensitive: false, localOnly: false });
		await table();
		state.setAct(used().key, 'over');
		expect(values()).toMatchObject({ isSensitive: false, localOnly: false, license: '今の出典' });
	});

	test('フォルダの名前より、今のカテゴリを残す。今のカテゴリが無ければフォルダの名前', async () => {
		zip.entries[1] = entry('used', { folder: 'フォルダ' });
		await table();
		expect(used().category).toBe('フォルダ');
		state.setAct(used().key, 'over');
		expect(used().category).toBe('今のカテゴリ');
		locals[0].category = null;
		state.openTable();
		await flush();
		state.setAct(used().key, 'over');
		expect(used().category).toBe('フォルダ');
	});

	test('今ある名前に変えて上書きを選んだとき・選んで取り込むときも同じ', async () => {
		await table();
		const key = row('fresh').key;
		state.patch(key, { name: 'used' });
		state.setAct(key, 'over');
		expect(state.rows.find(item => item.key === key)).toMatchObject({ license: '今の出典' });
		// 名前を戻すと、今の値は残らない
		state.patch(key, { name: 'fresh' });
		expect(state.rows.find(item => item.key === key)).toMatchObject({ license: '', act: 'add' });
		state.togglePick(used().key);
		state.setPicked('take');
		expect(used()).toMatchObject({ act: 'over', license: '今の出典' });
	});

	test('リモート：書かれた出典とタグはリモートの値、オン・オフとロールは今のまま', async () => {
		state.openRemote([{ id: 'r2', name: 'used', host: 'a.example', url: 'u', category: null, aliases: ['りもーと'], license: 'CC0' }], []);
		await flush();
		state.setAct(used().key, 'over');
		expect(values()).toEqual({ category: '今のカテゴリ', tags: 'りもーと', license: 'CC0（a.example より）', isSensitive: true, localOnly: true, roles: ['r1'] });
	});

	test('今の値を読み終えるまでは始められない', async () => {
		let release = () => {};
		const gate = new Promise<void>(resolve => { release = resolve; });
		const before = api.call.getMockImplementation()!;
		api.call.mockImplementation(async (endpoint: string, params: unknown) => { if (endpoint === 'v2/admin/emoji/list') await gate; return before(endpoint, params); });
		zip.entries = [entry('used')];
		await table();
		state.setAct(used().key, 'over');
		expect(state.canRun).toBe(false);
		release();
		await flush();
		expect(state.canRun).toBe(true);
		expect(used().license).toBe('今の出典');
	});

	test('今の値を読めなければ、上書きを取り込まないに戻して知らせる。もう一度選ぶと読み直す', async () => {
		failLocals = true;
		zip.entries = [entry('used'), entry('fresh')];
		await table();
		// 先読みに失敗しただけでは知らせない
		expect(ui.notify).not.toHaveBeenCalled();
		state.setAct(used().key, 'over');
		await flush();
		expect(used().act).toBe('skip');
		expect(ui.notify.mock.calls.at(-1)![0]).toContain('今の絵文字を読み込めませんでした');
		failLocals = false;
		state.setAct(used().key, 'over');
		await flush();
		expect(used()).toMatchObject({ act: 'over', license: '今の出典' });
		expect(state.canRun).toBe(true);
	});

	test('同じ名前が無ければ、今の絵文字を読まない', async () => {
		zip.entries = [entry('fresh')];
		await table();
		expect(api.call.mock.calls.some(([endpoint]) => endpoint === 'v2/admin/emoji/list')).toBe(false);
		expect(state.canRun).toBe(true);
	});

	test('失敗して表に戻したあとは、今の値を読み直す（上書きしたあとの値で残す）', async () => {
		zip.entries = [entry('used')];
		await table();
		state.setAct(used().key, 'over');
		answer = items => items.map(item => ({ key: item.key, ok: false, emojiId: null, error: 'TOO_LARGE' }));
		await state.run();
		locals[0].license = 'ほかの人が直した出典';
		state.retry();
		expect(state.canRun).toBe(false);
		await flush();
		expect(state.canRun).toBe(true);
		expect(used().license).toBe('ほかの人が直した出典');
	});
});
