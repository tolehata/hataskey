/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { watchEffect } from 'vue';
import { createAccountServer } from './test-fixtures.js';
import type { SettingDef } from './types.js';

const holder = vi.hoisted(() => ({ server: null as unknown }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({} as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: vi.fn((data: object) => { Object.assign($i!, data); }) };
});
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: [string, object]) => (holder.server as ReturnType<typeof createAccountServer>).api(args[0], args[1] as Record<string, unknown>) }));
vi.mock('@/store.js', async () => (await import('./test-fixtures.js')).storeModule());

const { account, accountNot, finishSaving, flushAccount, local, pizzax, serverSaving, serverStore } = await import('./server-stores.js');
const { createSettingChanger } = await import('./change.js');
const { updateCurrentAccount } = await import('@/accounts.js');
const { store } = await import('@/store.js');
const $i = (await import('@/i.js')).$i as unknown as Record<string, unknown>;

const server = createAccountServer();
holder.server = server;

const initial = { lang: 'ja', noCrawle: false, hideOnlineStatus: false, publicReactions: true, preventAiLearning: false, mutedInstances: [] };

beforeEach(() => {
	for (const key of Object.keys($i)) delete $i[key];
	Object.assign($i, structuredClone(initial));
	server.reset(initial);
	vi.mocked(updateCurrentAccount).mockClear();
	vi.useFakeTimers();
});
afterEach(async () => {
	// まとめて送る所は読み込みごとに 1 つなので、次の試しに残さない
	await vi.advanceTimersByTimeAsync(5000);
	expect(serverSaving.value).toBe(false);
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const muteErrors = () => vi.spyOn(console, 'error').mockImplementation(() => {});

describe('account', () => {
	test('3 項目を 800ms の中で変えると i/update は 1 回で、変えた 3 つの引数だけ', async () => {
		const saving = [account('noCrawle').set(true)];
		await wait(500);
		saving.push(account('lang').set('en'));
		await wait(500);
		saving.push(accountNot('hideOnlineStatus').set(false));
		await wait(799);
		expect(server.sent).toEqual([]);
		await wait(1);
		expect(server.sent).toEqual([{ noCrawle: true, lang: 'en', hideOnlineStatus: true }]);
		await Promise.all(saving);
		expect($i).toMatchObject({ noCrawle: true, lang: 'en', hideOnlineStatus: true });
	});

	test('手元のアカウントには、送った値だけを、返事が来てから入れる', async () => {
		server.me.publicReactions = false;
		const reply = server.defer();
		const s = account('noCrawle');
		const saving = s.set(true);
		expect(s.get()).toBe(true);
		expect(serverSaving.value).toBe(true);
		await wait(800);
		expect($i.noCrawle).toBe(false);
		reply.resolve();
		await saving;
		expect(vi.mocked(updateCurrentAccount).mock.calls).toEqual([[{ noCrawle: true }]]);
		expect(serverSaving.value).toBe(false);
	});

	test('1 回目の通信中に変えた値は、終わってから 2 回目で送る', async () => {
		const first = server.defer();
		const s = account('lang');
		s.set('en');
		await wait(800);
		const second = s.set('fr');
		account('noCrawle').set(true);
		await wait(2000);
		expect(server.sent).toEqual([{ lang: 'en' }]);
		expect(s.get()).toBe('fr');
		first.resolve();
		await second;
		expect(server.sent).toEqual([{ lang: 'en' }, { lang: 'fr', noCrawle: true }]);
		expect(s.get()).toBe('fr');
	});

	test('待っている間と通信中に手元のアカウントが変わっても、選んだ値が戻って見えない', async () => {
		const reply = server.defer();
		const s = account('lang');
		const seen: unknown[] = [];
		const stop = watchEffect(() => seen.push(s.get()), { flush: 'sync' });
		const saving = s.set('en');
		updateCurrentAccount({ lang: 'ja' });
		await wait(800);
		updateCurrentAccount({ lang: 'de' });
		reply.resolve();
		await saving;
		stop();
		expect([...new Set(seen)]).toEqual(['ja', 'en']);
		// 保存したあとの変化には付いていく
		updateCurrentAccount({ lang: 'fr' });
		expect(s.get()).toBe('fr');
	});

	test('待っている間に元の値へ戻したら、送らない', async () => {
		const s = account('lang');
		s.set('en');
		const back = s.set('ja');
		await wait(800);
		await back;
		expect(server.sent).toEqual([]);
		expect(s.get()).toBe('ja');
	});

	test('失敗したら、まとめた項目をすべて reject し、選んだ値は残す。元の値を書くと、通信せずに戻る', async () => {
		const reply = server.defer();
		const [lang, crawl] = [account('lang'), account('noCrawle')];
		const restore = lang.snapshot();
		const results = Promise.allSettled([lang.set('en'), crawl.set(true)]);
		await wait(800);
		reply.reject(new Error('offline'));
		expect((await results).map(r => r.status)).toEqual(['rejected', 'rejected']);
		expect([lang.get(), crawl.get()]).toEqual(['en', true]);
		await restore();
		expect(lang.get()).toBe('ja');
		await crawl.set(false);
		await wait(800);
		expect(server.sent).toHaveLength(1);
	});

	test('1 つの値のせいで断られたら、1 つずつ送り直し、断られた物だけを reject する', async () => {
		const refused = Object.assign(new Error(), { code: 'TOO_MANY_MUTED_WORDS' });
		const replies = [server.defer(), server.defer(), server.defer()];
		const results = Promise.allSettled([account('mutedWords').set([['長い']]), account('noCrawle').set(true)]);
		await wait(800);
		replies[0].reject(refused);
		replies[1].reject(refused);
		replies[2].resolve();
		expect((await results).map(r => r.status)).toEqual(['rejected', 'fulfilled']);
		expect(server.sent).toEqual([{ mutedWords: [['長い']], noCrawle: true }, { mutedWords: [['長い']] }, { noCrawle: true }]);
	});

	test('返事に載らない値（既定に戻した物）は、送った値にする', async () => {
		$i.makeNotesHiddenBefore = -3600;
		vi.spyOn(server, 'api').mockResolvedValueOnce({ id: 'a' });
		const s = account('makeNotesHiddenBefore' as 'lang');
		const saving = s.set(null);
		await wait(800);
		await saving;
		expect($i.makeNotesHiddenBefore).toBeNull();
	});

	test('画像を変えたら、その URL も返事の値にする', async () => {
		server.me.avatarUrl = 'https://example.test/new.webp';
		const saving = account('avatarId').set('new');
		await wait(800);
		await saving;
		expect($i).toMatchObject({ avatarId: 'new', avatarUrl: 'https://example.test/new.webp' });
	});

	test('flushAccount は、待たずに送る。通信中なら、終わってから待たずに送る', async () => {
		flushAccount();
		const reply = server.defer();
		account('lang').set('en');
		flushAccount();
		await wait(0);
		expect(server.sent).toEqual([{ lang: 'en' }]);
		account('noCrawle').set(true);
		flushAccount();
		reply.resolve();
		await wait(0);
		expect(server.sent).toEqual([{ lang: 'en' }, { noCrawle: true }]);
	});

	test('finishSaving は、待っている物をすぐに送り、通信中の物も終わるまで待つ', async () => {
		expect(await finishSaving()).toBe(true);
		const replies = [server.defer(), server.defer()];
		account('lang').set('en');
		flushAccount();
		account('noCrawle').set(true);
		const done = vi.fn();
		finishSaving().then(done);
		replies[0].resolve();
		await wait(0);
		expect(server.sent).toEqual([{ lang: 'en' }, { noCrawle: true }]);
		expect(done).not.toHaveBeenCalled();
		replies[1].resolve();
		await wait(0);
		expect(done.mock.calls).toEqual([[true]]);
	});

	test('finishSaving は、1 つでも失敗したら false。前の失敗は数えない', async () => {
		const reply = server.defer();
		account('lang').set('en').catch(() => {});
		const finishing = finishSaving();
		await wait(0);
		reply.reject(new Error('offline'));
		expect(await finishing).toBe(false);
		account('noCrawle').set(true);
		expect(await finishSaving()).toBe(true);
		await account('lang').set('ja');
	});

	test('値が無ければ fallback を見せる', async () => {
		expect(account('showUtageSuccessCount', true).get()).toBe(true);
		$i.showUtageSuccessCount = false;
		expect(account('showUtageSuccessCount', true).get()).toBe(false);
		expect(accountNot('hideOnlineStatus').get()).toBe(true);
	});
});

describe('変更の受け口を通したとき', () => {
	let changer: ReturnType<typeof createSettingChanger>;
	beforeEach(() => { changer = createSettingChanger(); });
	const item = (key: 'lang' | 'noCrawle'): SettingDef => ({ key, page: 'a/b', label: `${key}の名前`, kind: 'switch', store: account(key as 'lang') });

	test('失敗すると値が戻り、戻すための通信はしない。再試行で送り直せる', async () => {
		muteErrors();
		const lang = item('lang');
		const reply = server.defer();
		const changing = changer.change(lang, 'en');
		await wait(800);
		reply.reject(new Error('offline'));
		await changing;
		expect(lang.store!.get()).toBe('ja');
		expect(changer.notice.value).toMatchObject({ kind: 'failed', key: 'lang' });
		await wait(5000);
		expect(server.sent).toEqual([{ lang: 'en' }]);
		const retrying = changer.notice.value!.retry!();
		await wait(800);
		await retrying;
		expect(server.sent).toEqual([{ lang: 'en' }, { lang: 'en' }]);
		expect(lang.store!.get()).toBe('en');
		expect(changer.notice.value?.kind).toBe('saved');
	});

	test.each([false, true])('失敗して、戻す通信も失敗したら、サーバーの値を見せる（反転 %s）', async not => {
		muteErrors();
		const def = { ...item('noCrawle'), store: not ? accountNot('noCrawle') : account('noCrawle') } as SettingDef;
		const replies = [server.defer(), server.defer()];
		const before = def.store!.get();
		const changing = changer.change(def, !before);
		await wait(800);
		// 通信の間に、ほかの端末で変えた値が届く
		$i.noCrawle = true;
		replies[0].reject(new Error('offline'));
		await wait(800);
		expect(server.sent).toHaveLength(2);
		replies[1].reject(new Error('offline'));
		await changing;
		expect(def.store!.get()).toBe(!not);
		$i.noCrawle = false;
		expect(def.store!.get()).toBe(not);
	});

	test('戻す通信が失敗しても、その間に変えた新しい値は見せたままにする', async () => {
		muteErrors();
		const lang = item('lang');
		const replies = [server.defer(), server.defer()];
		const changes = [changer.change(lang, 'en')];
		await wait(800);
		$i.lang = 'de';
		replies[0].reject(new Error('offline'));
		await wait(800);
		changes.push(changer.change(lang, 'fr'));
		replies[1].reject(new Error('offline'));
		await wait(0);
		expect(lang.store!.get()).toBe('fr');
		await wait(800);
		await Promise.all(changes);
		expect($i.lang).toBe('fr');
	});

	test('同じ項目を 2 回変え、1 回目の通信が失敗しても、あとの値が残り、失敗とは知らせない', async () => {
		muteErrors();
		const lang = item('lang');
		const first = server.defer();
		const changes = [changer.change(lang, 'en')];
		await wait(800);
		changes.push(changer.change(lang, 'fr'));
		first.reject(new Error('offline'));
		await wait(0);
		expect(lang.store!.get()).toBe('fr');
		expect(changer.notice.value).toBeNull();
		await wait(800);
		await Promise.all(changes);
		expect(server.sent).toEqual([{ lang: 'en' }, { lang: 'fr' }]);
		expect($i.lang).toBe('fr');
		expect(changer.notice.value?.kind).toBe('saved');
	});

	test('800ms の中で 2 回変えた通信が失敗したら、知らせは 1 つで、再試行はあとの値を送る', async () => {
		muteErrors();
		const lang = item('lang');
		const reply = server.defer();
		const changes = [changer.change(lang, 'en'), changer.change(lang, 'fr')];
		await wait(800);
		reply.reject(new Error('offline'));
		await Promise.all(changes);
		expect(lang.store!.get()).toBe('ja');
		const retry = changer.notice.value!.retry!;
		changer.dismiss();
		expect(changer.notice.value).toBeNull();
		const retrying = retry();
		await wait(800);
		await retrying;
		expect(server.sent).toEqual([{ lang: 'fr' }, { lang: 'fr' }]);
	});

	test('「元に戻す」は、前の値を送る', async () => {
		const changing = changer.change(item('lang'), 'en');
		await wait(800);
		await changing;
		const undoing = changer.notice.value!.undo!();
		await wait(800);
		await undoing;
		expect(server.sent).toEqual([{ lang: 'en' }, { lang: 'ja' }]);
		expect($i.lang).toBe('ja');
	});
});

describe('serverStore', () => {
	function fake() {
		let saved = 'a';
		const replies: PromiseWithResolvers<void>[] = [];
		const write = vi.fn(async (value: string) => {
			const reply = Promise.withResolvers<void>();
			replies.push(reply);
			await reply.promise;
			saved = value;
		});
		return { store: serverStore({ read: () => saved, write }), write, replies, get saved() { return saved; } };
	}

	test('まとめずに、変えるたびに write を呼ぶ。前の結果を待つので、サーバーに古い値が残らない', async () => {
		const a = fake();
		const saving = [a.store.set('b'), a.store.set('c')];
		expect(a.store.get()).toBe('c');
		expect(a.write.mock.calls).toEqual([['b']]);
		expect(serverSaving.value).toBe(true);
		a.replies[0].resolve();
		await wait(0);
		expect(a.store.get()).toBe('c');
		expect(a.write.mock.calls).toEqual([['b'], ['c']]);
		a.replies[1].resolve();
		await Promise.all(saving);
		expect(a.saved).toBe('c');
		expect(serverSaving.value).toBe(false);
	});

	test('先の失敗は、待っている次の書き込みを止めない', async () => {
		const a = fake();
		const results = Promise.allSettled([a.store.set('b'), a.store.set('c')]);
		a.replies[0].reject(new Error('offline'));
		await wait(0);
		a.replies[1].resolve();
		expect((await results).map(r => r.status)).toEqual(['rejected', 'fulfilled']);
		expect(a.store.get()).toBe('c');
	});

	test('初期値は分からないので、reset は何も変えない', async () => {
		const a = fake();
		await a.store.reset();
		expect(a.write).not.toHaveBeenCalled();
	});
});

test('pizzax は、store の値を読み書きし、snapshot と reset で戻す', async () => {
	const s = pizzax('tl');
	const restore = s.snapshot();
	const before = s.get();
	await s.set({ ...before, src: 'local' });
	expect(store.s.tl.src).toBe('local');
	await restore();
	expect(s.get()).toEqual(before);
	expect(s.initial()).toEqual(store.def.tl.default);
});

describe('local', () => {
	test('書いたことが Vue に伝わる。書けなければ reject し、選んだ値は残す', async () => {
		let saved = 'a';
		let full = false;
		const write = vi.fn((value: string) => {
			if (full) throw new Error('quota');
			saved = value;
		});
		const s = local({ read: () => saved, write, initial: 'a' });
		const seen: string[] = [];
		const stop = watchEffect(() => seen.push(s.get()), { flush: 'sync' });
		await s.set('b');
		expect(seen.at(-1)).toBe('b');
		full = true;
		const restore = s.snapshot();
		await expect(s.set('c')).rejects.toThrow('quota');
		expect(s.get()).toBe('c');
		await restore();
		expect(seen.at(-1)).toBe('b');
		full = false;
		await s.reset();
		expect(saved).toBe('a');
		stop();
	});
});
