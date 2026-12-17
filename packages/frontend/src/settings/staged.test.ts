/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer } from './test-fixtures.js';
import type { SettingDef } from './types.js';

const holder = vi.hoisted(() => ({ server: null as unknown }));
const suggestReload = vi.hoisted(() => vi.fn());

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: [string, object]) => (holder.server as ReturnType<typeof createAccountServer>).api(args[0], args[1] as Record<string, unknown>) }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { account } = await import('./server-stores.js');
const { staged } = await import('./staged.js');
const { createSettingChanger } = await import('./change.js');
const { i18n } = await import('@/i18n.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

const server = createAccountServer();
holder.server = server;
const initial = { name: 'はた', isLocked: true, isCat: false, lang: 'ja', avatarId: 'old', avatarUrl: 'old.webp' };

const name: SettingDef = { key: 'name', page: 'a/b', label: '名前', kind: 'text', store: account('name'), federated: { patch: (value: string | null) => ({ name: value === '' ? null : value }) } };
const isCat: SettingDef = { key: 'isCat', page: 'a/b', label: 'ネコ', kind: 'switch', store: account('isCat'), federated: { patch: (value: boolean) => ({ isCat: value }) } };
const lang: SettingDef = { key: 'lang', page: 'a/b', label: '言語', kind: 'select', store: account('lang') };
const confirm = vi.fn(async (_value: boolean) => true);
const locked: SettingDef = { key: 'locked', page: 'a/b', label: '承認制', kind: 'switch', store: account('isLocked'), federated: { patch: (value: boolean) => ({ isLocked: value }) }, confirm };

let changer: ReturnType<typeof createSettingChanger>;

beforeEach(() => {
	Object.assign($i, initial);
	server.reset(initial);
	confirm.mockReset().mockResolvedValue(true);
	suggestReload.mockClear();
	vi.useFakeTimers();
	changer = createSettingChanger();
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	staged.discard();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const muteErrors = () => vi.spyOn(console, 'error').mockImplementation(() => {});

describe('ためる', () => {
	test('変えても通信も知らせも無く、valueOf だけが新しい値になる。元の値に戻すと数えない', async () => {
		await changer.change(name, 'はたきゅう');
		await changer.change(isCat, true);
		await wait(5000);
		expect(server.sent).toEqual([]);
		expect(changer.notice.value).toBeNull();
		expect([changer.valueOf(name), changer.valueOf(isCat)]).toEqual(['はたきゅう', true]);
		expect(name.store!.get()).toBe('はた');
		expect(staged.size.value).toBe(2);
		expect(staged.has('name')).toBe(true);
		await changer.change(name, 'はた');
		await changer.change(isCat, false);
		expect(staged.size.value).toBe(0);
		expect(staged.has('name')).toBe(false);
	});

	test('値が違っても、送る中身が同じなら数えない', () => {
		$i.name = null;
		staged.stage(name, '');
		expect(staged.size.value).toBe(0);
	});

	test('ためたまま別の項目を保存しても、ためた値は送らず、残る', async () => {
		await changer.change(name, 'はたきゅう');
		const saving = changer.change(lang, 'en');
		await wait(800);
		await saving;
		expect(server.sent).toEqual([{ lang: 'en' }]);
		expect(changer.valueOf(name)).toBe('はたきゅう');
		expect(staged.size.value).toBe(1);
	});

	test('保存を待っている値があれば、先に送ってから反映する', async () => {
		const saving = changer.change(lang, 'en');
		staged.stage(name, 'はたきゅう');
		expect(await changer.applyStaged()).toBe(true);
		await saving;
		expect(server.sent).toEqual([{ lang: 'en' }, { name: 'はたきゅう' }]);
	});

	test('ほかの端末で同じ値にしたら数えない。違う値にしても、ためた値を見せる', () => {
		staged.stage(name, 'はたきゅう');
		$i.name = 'はたぼう';
		expect(changer.valueOf(name)).toBe('はたきゅう');
		$i.name = 'はたきゅう';
		expect(staged.size.value).toBe(0);
	});

	test('ほかの端末で同じ値になった物は忘れる。そのあとで別の値になっても、よみがえらない', () => {
		staged.stage(name, 'はたきゅう');
		$i.name = 'はたきゅう';
		$i.name = 'はたぼう';
		expect(staged.size.value).toBe(0);
		expect(staged.valueOf(name)).toBe('はたぼう');
	});

	test('action の中からもためられる', () => {
		const avatar: SettingDef = {
			key: 'avatar', page: 'a/b', label: 'アイコン', kind: 'action', store: account('avatarId'),
			federated: { patch: (value: string | null) => ({ avatarId: value }) },
			run: async () => staged.stage(avatar, 'new'),
		};
		avatar.run!();
		expect(staged.valueOf(avatar)).toBe('new');
	});

	test('discard は、全部を元に戻す', () => {
		staged.stage(name, 'はたきゅう');
		staged.stage(isCat, true);
		staged.discard();
		expect(staged.size.value).toBe(0);
		expect(staged.valueOf(isCat)).toBe(false);
	});
});

describe('反映', () => {
	test('まとめて 1 回だけ送り、ためた物が無くなって、知らせる', async () => {
		const applied = vi.fn();
		await changer.change(name, 'はたきゅう');
		await changer.change({ ...isCat, applied, after: ['reload'] }, true);
		const revision = changer.revision.value;
		expect(await changer.applyStaged()).toBe(true);
		expect(server.sent).toEqual([{ name: 'はたきゅう', isCat: true }]);
		expect($i).toMatchObject({ name: 'はたきゅう', isCat: true });
		expect(staged.size.value).toBe(0);
		expect(applied.mock.calls).toEqual([[true]]);
		expect(suggestReload).toHaveBeenCalledTimes(1);
		expect(changer.revision.value).toBe(revision + 1);
		expect(changer.notice.value).toMatchObject({ kind: 'saved', message: '反映しました' });
		expect(changer.notice.value!.undo).toBeUndefined();
	});

	test('2 か所から続けて頼んでも、1 回だけ送る', async () => {
		staged.stage(name, 'はたきゅう');
		const reply = server.defer();
		const both = [staged.apply(), staged.apply()];
		await wait(0);
		expect(staged.applying.value).toBe(true);
		reply.resolve();
		expect(await Promise.all(both)).toEqual([true, true]);
		expect(server.sent).toHaveLength(1);
		expect(staged.applying.value).toBe(false);
	});

	test('通信中に変えた物は、ためたまま残す', async () => {
		staged.stage(name, 'はたきゅう');
		const reply = server.defer();
		const applying = staged.apply();
		await wait(0);
		staged.stage(name, 'はたぼう');
		staged.stage(isCat, true);
		reply.resolve();
		expect(await applying).toBe(true);
		expect($i.name).toBe('はたきゅう');
		expect([staged.valueOf(name), staged.valueOf(isCat)]).toEqual(['はたぼう', true]);
		expect(staged.size.value).toBe(2);
	});

	test('通信中に元の値へ戻した物は、反映できたら、まだ反映していない変更として残す', async () => {
		staged.stage(isCat, true);
		const reply = server.defer();
		const applying = staged.apply();
		await wait(0);
		await changer.change(isCat, false);
		expect(staged.valueOf(isCat)).toBe(false);
		reply.resolve();
		expect(await applying).toBe(true);
		expect($i.isCat).toBe(true);
		expect(staged.valueOf(isCat)).toBe(false);
		expect(staged.size.value).toBe(1);
		expect(await staged.apply()).toBe(true);
		expect(server.sent).toEqual([{ isCat: true }, { isCat: false }]);
		expect($i.isCat).toBe(false);
	});

	test('通信中に元の値へ戻した物は、反映に失敗したら数えない。あとで値が変わっても、よみがえらない', async () => {
		muteErrors();
		staged.stage(isCat, true);
		const reply = server.defer();
		const applying = changer.applyStaged();
		await wait(0);
		staged.stage(isCat, false);
		reply.reject(new Error('offline'));
		expect(await applying).toBe(false);
		// 選んだ値は保存されている値と同じなので、知らせることも無い
		expect(changer.notice.value).toBeNull();
		expect(staged.size.value).toBe(0);
		$i.isCat = true;
		expect(staged.size.value).toBe(0);
		expect(staged.valueOf(isCat)).toBe(true);
	});

	test('保存した値が先に届いて（meUpdated）、返事だけが失敗したら、反映できたことにする', async () => {
		muteErrors();
		const applied = vi.fn();
		staged.stage(name, 'はたきゅう');
		staged.stage({ ...isCat, applied }, true);
		const reply = server.defer();
		const applying = changer.applyStaged();
		await wait(0);
		Object.assign($i, { name: 'はたきゅう', isCat: true });
		reply.reject(new Error('timeout'));
		expect(await applying).toBe(true);
		expect(staged.error.value).toBeNull();
		expect(staged.size.value).toBe(0);
		expect(applied.mock.calls).toEqual([[true]]);
		expect(changer.notice.value).toMatchObject({ kind: 'saved', message: '反映しました' });
	});

	test('その場の保存と重ならない。先の値を保存できなければ、反映せずにためたまま残す', async () => {
		muteErrors();
		const reply = server.defer();
		const saving = changer.change(lang, 'en');
		await wait(800);
		staged.stage(name, 'はたきゅう');
		const applying = changer.applyStaged();
		await wait(0);
		reply.reject(new Error('offline'));
		expect(await applying).toBe(false);
		await saving;
		expect(server.sent).toEqual([{ lang: 'en' }]);
		expect(staged.size.value).toBe(1);
		expect(changer.notice.value).toMatchObject({ kind: 'failed', message: '反映できませんでした' });
	});

	test.each([
		[{ code: 'YOUR_NAME_CONTAINS_PROHIBITED_WORDS' }, () => i18n.ts.yourNameContainsProhibitedWords],
		[{ code: 'AVATAR_IS_SENSITIVE' }, () => `アイコン画像: ${i18n.ts.cannotSelectSensitiveMedia}`],
		[{ code: 'BANNER_IS_SENSITIVE' }, () => `バナー画像: ${i18n.ts.cannotSelectSensitiveMedia}`],
		[{ code: 'AVATAR_NOT_AN_IMAGE' }, () => 'アイコン画像: 画像ファイルを選んでください。'],
		[{ code: 'BANNER_NOT_AN_IMAGE' }, () => 'バナー画像: 画像ファイルを選んでください。'],
		[{ code: 'NO_SUCH_AVATAR' }, () => 'アイコン画像: 画像が見つかりません。もう一度選択してください。'],
		[{ code: 'NO_SUCH_BANNER' }, () => 'バナー画像: 画像が見つかりません。もう一度選択してください。'],
		[{ code: 'RESTRICTED_BY_ROLE' }, () => i18n.ts.permissionDeniedErrorDescription],
		[{ code: 'RATE_LIMIT_EXCEEDED' }, () => i18n.ts.cannotPerformTemporaryDescription],
		[new Error('offline'), () => '反映できませんでした'],
	])('失敗したら全部ためたまま残し、理由を知らせる %#', async (err, message) => {
		muteErrors();
		staged.stage(name, 'はたきゅう');
		staged.stage(isCat, true);
		const reply = server.defer();
		const applying = changer.applyStaged();
		reply.reject(err);
		expect(await applying).toBe(false);
		expect(staged.size.value).toBe(2);
		expect(staged.valueOf(name)).toBe('はたきゅう');
		expect($i.name).toBe('はた');
		expect(changer.notice.value).toMatchObject({ kind: 'failed', message: message() });
		// 送る物が無くなれば、知らせも消える
		staged.discard();
		expect(changer.notice.value).toBeNull();
	});

	test('確認は反映のときに、変えた項目だけに聞く。キャンセルなら、何も送らず、ためたまま残す', async () => {
		staged.stage(name, 'はたきゅう');
		await staged.apply();
		expect(confirm).not.toHaveBeenCalled();
		await changer.change(locked, false);
		staged.stage(name, 'はたぼう');
		expect(confirm).not.toHaveBeenCalled();
		confirm.mockResolvedValueOnce(false);
		expect(await changer.applyStaged()).toBe(false);
		expect(confirm.mock.calls).toEqual([[false]]);
		expect(server.sent).toHaveLength(1);
		expect(staged.size.value).toBe(2);
		expect(changer.notice.value).toBeNull();
		expect(await changer.applyStaged()).toBe(true);
		expect(server.sent[1]).toEqual({ name: 'はたぼう', isLocked: false });
	});

	test('あとにすることが投げても、反映できたことに変わりはない', async () => {
		muteErrors();
		staged.stage({ ...isCat, applied: () => { throw new Error('applied'); } }, true);
		expect(await staged.apply()).toBe(true);
		expect(staged.size.value).toBe(0);
	});
});

describe('その場で保存する項目の確認と、あとにすること', () => {
	test('キャンセルなら変えない。「元に戻す」では聞かない', async () => {
		const applied = vi.fn();
		const item: SettingDef = { ...lang, confirm: vi.fn(async () => true), applied };
		vi.mocked(item.confirm!).mockResolvedValueOnce(false);
		await changer.change(item, 'en');
		expect(item.store!.get()).toBe('ja');
		const changing = changer.change(item, 'en');
		await wait(800);
		await changing;
		expect(applied.mock.calls).toEqual([['en']]);
		const undoing = changer.notice.value!.undo!();
		await wait(800);
		await undoing;
		expect(item.confirm).toHaveBeenCalledTimes(2);
		expect(applied.mock.calls).toEqual([['en'], ['ja']]);
	});
});
