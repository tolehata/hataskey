/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { copy, createAccountServer, createPreferFixture } from './test-fixtures.js';
import type { SettingDef, SettingStore } from './types.js';

const holder = vi.hoisted(() => ({ server: null as unknown, prefer: null as unknown, registry: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: vi.fn((data: object) => { Object.assign($i!, data); }) };
});
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: (endpoint: string, params: Record<string, unknown>) => endpoint.startsWith('i/registry/')
		? (holder.registry as Registry).api(endpoint, params)
		: (holder.server as ReturnType<typeof createAccountServer>).api(endpoint, params),
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { accountObject, accountSet, prefObject, registryObject } = await import('./object-store.js');
const { serverSaving } = await import('./server-stores.js');
const { createSettingChanger } = await import('./change.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

type Registry = ReturnType<typeof createRegistry>;

/** registry の代役。set の引数を控え、返事の時と結果を 1 回ずつ決められる */
function createRegistry() {
	const replies: PromiseWithResolvers<void>[] = [];
	const registry = {
		value: undefined as unknown,
		sets: [] as unknown[],
		gets: 0,
		defer(): PromiseWithResolvers<void> {
			const reply = Promise.withResolvers<void>();
			replies.push(reply);
			return reply;
		},
		async api(endpoint: string, params: Record<string, unknown>): Promise<unknown> {
			if (endpoint === 'i/registry/get') {
				registry.gets++;
				if (registry.value === undefined) throw Object.assign(new Error(), { code: 'NO_SUCH_KEY' });
				return copy(registry.value);
			}
			registry.sets.push(copy(params.value));
			await replies.shift()?.promise;
			registry.value = copy(params.value);
			return undefined;
		},
	};
	return registry;
}

const server = createAccountServer();
holder.server = server;
let registry: Registry;
const fixture = createPreferFixture();

const config = { follow: { type: 'following' } };
const initial = { notificationRecieveConfig: config, emailNotificationTypes: ['follow'] };

beforeEach(async () => {
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, copy(initial));
	server.reset(initial);
	registry = createRegistry();
	holder.registry = registry;
	holder.prefer = await fixture.boot();
	vi.useFakeTimers();
});
afterEach(async () => {
	await vi.advanceTimersByTimeAsync(5000);
	expect(serverSaving.value).toBe(false);
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const muteErrors = () => vi.spyOn(console, 'error').mockImplementation(() => {});
const item = <T>(key: string, store: SettingStore<T>): SettingDef => ({ key, page: 'notify/receive', label: `${key}の名前`, kind: 'select', store });

describe('accountObject', () => {
	const receive = () => accountObject('notificationRecieveConfig');

	test('mention と reply を 100ms おきに変えると、i/update は 1 回で、引数に両方の新しい値と、前からの値がある', async () => {
		const saving = [receive().field('mention', { type: 'all' }).set({ type: 'following' })];
		await wait(100);
		saving.push(receive().field('reply', { type: 'all' }).set({ type: 'never' }));
		expect(receive().field('mention', { type: 'all' }).get()).toEqual({ type: 'following' });
		await wait(800);
		await Promise.all(saving);
		expect(server.sent).toEqual([{ notificationRecieveConfig: { ...config, mention: { type: 'following' }, reply: { type: 'never' } } }]);
		expect($i.notificationRecieveConfig).toEqual({ ...config, mention: { type: 'following' }, reply: { type: 'never' } });
	});

	test('その 1 回が失敗したら、2 つとも前の値に戻り、知らせが出る。戻すための通信はしない', async () => {
		muteErrors();
		const changer = createSettingChanger();
		const [mention, reply] = [item('mention', receive().field('mention', { type: 'all' })), item('reply', receive().field('reply', { type: 'all' }))];
		const answer = server.defer();
		const changes = [changer.change(mention, { type: 'following' })];
		await wait(100);
		changes.push(changer.change(reply, { type: 'never' }));
		await wait(800);
		answer.reject(new Error('offline'));
		await Promise.all(changes);
		expect([mention.store!.get(), reply.store!.get()]).toEqual([{ type: 'all' }, { type: 'all' }]);
		expect(changer.notice.value).toMatchObject({ kind: 'failed' });
		await wait(800);
		expect(server.sent).toHaveLength(1);
		expect($i.notificationRecieveConfig).toEqual(config);
	});

	test('失敗した値は、あとからほかの種類を変えたときに一緒に送らない', async () => {
		muteErrors();
		const answer = server.defer();
		const failing = receive().field('mention', { type: 'all' }).set({ type: 'never' });
		await wait(800);
		answer.reject(new Error('offline'));
		await expect(failing).rejects.toThrow('offline');
		// 戻すまでは、選んだ値を見せておく
		expect(receive().field('mention', { type: 'all' }).get()).toEqual({ type: 'never' });
		const saving = receive().field('reply', { type: 'all' }).set({ type: 'follower' });
		await wait(800);
		await saving;
		expect(server.sent.at(-1)).toEqual({ notificationRecieveConfig: { ...config, reply: { type: 'follower' } } });
		// 見せていた失敗の値を捨てると、保存されている値になる
		receive().field('mention', { type: 'all' }).showSaved!();
		expect(receive().field('mention', { type: 'all' }).get()).toEqual({ type: 'all' });
	});

	test('鍵が無かった種類は、元に戻すと鍵を消す', async () => {
		const changer = createSettingChanger();
		const mention = item('mention', receive().field('mention', { type: 'all' }));
		const changing = changer.change(mention, { type: 'never' });
		await wait(800);
		await changing;
		const undoing = changer.notice.value!.undo!();
		await wait(800);
		await undoing;
		expect(server.sent.at(-1)).toEqual({ notificationRecieveConfig: config });
		expect(mention.store!.get()).toEqual({ type: 'all' });
	});
});

describe('accountSet', () => {
	test('mention と reply を続けて足すと、i/update は 1 回で、配列に両方と前からの follow が入る', async () => {
		const email = accountSet('emailNotificationTypes');
		const saving = [email.has('mention').set(true)];
		await wait(100);
		saving.push(email.has('reply').set(true));
		expect([email.has('mention').get(), email.has('reply').get(), email.has('follow').get()]).toEqual([true, true, true]);
		await wait(800);
		await Promise.all(saving);
		expect(server.sent).toHaveLength(1);
		expect([...(server.sent[0].emailNotificationTypes as string[])].sort()).toEqual(['follow', 'mention', 'reply']);
	});

	test('外すと、ほかの物は残す。初期値は渡した配列', async () => {
		const email = accountSet('emailNotificationTypes', ['follow', 'groupInvited']);
		const saving = email.has('follow').set(false);
		await wait(800);
		await saving;
		expect(server.sent).toEqual([{ emailNotificationTypes: [] }]);
		expect([email.has('follow').initial(), email.has('mention').initial()]).toEqual([true, false]);
	});
});

describe('registryObject', () => {
	type Notify = { a: boolean; b: boolean; c: string };
	let count = 0;
	// 保存先は鍵ごとに 1 つなので、試しごとに別の鍵にする
	const open = () => registryObject<Notify>(['client', 'test'], `settings-${++count}`, { initial: { a: false, b: false, c: 'initial' } });

	test('a と b を続けて変えると、i/registry/set は 2 回で、2 回目の値に a・b と、もとから有った c がある', async () => {
		registry.value = { a: false, b: false, c: 'kept' };
		const s = open();
		await s.load();
		const first = registry.defer();
		const saving = [s.field('a', false).set(true), s.field('b', false).set(true)];
		expect(registry.sets).toEqual([{ a: true, b: false, c: 'kept' }]);
		first.resolve();
		await Promise.all(saving);
		expect(registry.sets).toEqual([{ a: true, b: false, c: 'kept' }, { a: true, b: true, c: 'kept' }]);
	});

	test('1 回目が失敗したら reject し、2 回目は a を前の値のまま送る', async () => {
		muteErrors();
		registry.value = { a: false, b: false, c: 'kept' };
		const s = open();
		await s.load();
		const first = registry.defer();
		const results = Promise.allSettled([s.field('a', false).set(true), s.field('b', false).set(true)]);
		first.reject(new Error('offline'));
		expect((await results).map(r => r.status)).toEqual(['rejected', 'fulfilled']);
		expect(registry.sets.at(-1)).toEqual({ a: false, b: true, c: 'kept' });
	});

	test('失敗を戻したとき、同じ値の i/registry/set を余分に送らない', async () => {
		muteErrors();
		registry.value = { a: false, b: false, c: 'kept' };
		const s = open();
		await s.load();
		const changer = createSettingChanger();
		const [a, b] = [item('a', s.field('a', false)), item('b', s.field('b', false))];
		const first = registry.defer();
		const second = registry.defer();
		const changes = [changer.change(a, true), changer.change(b, true)];
		// 1 回目が失敗し、その戻しは、2 回目の通信中に列に入る
		first.reject(new Error('offline'));
		await vi.advanceTimersByTimeAsync(0);
		second.resolve();
		await Promise.all(changes);
		await vi.advanceTimersByTimeAsync(0);
		expect(a.store!.get()).toBe(false);
		expect(registry.sets).toEqual([{ a: true, b: false, c: 'kept' }, { a: false, b: true, c: 'kept' }]);
		expect(registry.value).toEqual({ a: false, b: true, c: 'kept' });
	});

	test('無ければ initial を読む。読むまでは loaded が false', async () => {
		const s = open();
		expect(s.loaded.value).toBe(false);
		await s.load();
		expect(s.loaded.value).toBe(true);
		expect(s.whole.get()).toEqual({ a: false, b: false, c: 'initial' });
	});

	test('beforeSave を通して送る', async () => {
		registry.value = { a: false, b: false, c: 'kept' };
		const s = registryObject<Notify>(['client', 'test'], `settings-${++count}`, { initial: { a: false, b: false, c: '' }, beforeSave: next => ({ ...next, c: next.a ? 'on' : 'off' }) });
		await s.load();
		await s.field('a', false).set(true);
		expect(registry.sets).toEqual([{ a: true, b: false, c: 'on' }]);
	});
});

describe('prefObject', () => {
	test('1 つを変えてすぐにまとめて変えると、5 つとも選んだ値になり、知らせは 1 つ。「元に戻す」で押す前の値に戻る', async () => {
		const changer = createSettingChanger();
		const saver = prefObject('dataSaver');
		const keys = ['media', 'avatar', 'urlPreviewThumbnail', 'disableUrlPreview', 'code'] as const;
		const defs = keys.map(key => item(key, saver.field(key, false)));
		void changer.change(defs[0], true);
		const before = copy(saver.whole.get());
		await changer.changeAll(defs.map(def => [def, true] as const));
		expect(saver.whole.get()).toEqual(Object.fromEntries(keys.map(key => [key, true])));
		expect(changer.notice.value).toMatchObject({ kind: 'saved', label: '4件の変更' });
		await changer.notice.value!.undo!();
		expect(saver.whole.get()).toEqual(before);
		expect(before.media).toBe(true);
		expect(saver.whole.prefKeys).toEqual(['dataSaver']);
		expect(defs[0].store!.prefKeys).toEqual([]);
	});
});
