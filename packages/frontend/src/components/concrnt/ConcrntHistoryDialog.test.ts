/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { i18n } from '@/i18n.js';

// 旗鯖fork: 送信履歴の板。待ち・送れなかった・削除待ち・取り消し済み・Hataskey で削除されたノートの投稿・保持している投稿を分けて並べる。
const mocks = vi.hoisted(() => ({
	api: vi.fn(), confirm: vi.fn(), retry: vi.fn(), cancel: vi.fn(), deleteUnrecorded: vi.fn(), kick: vi.fn(), forget: vi.fn(), runAction: vi.fn(), reset: vi.fn(),
	refused: new Set<string>(),
	state: null as unknown as { operations: unknown[] },
}));

vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['click', 'closed', 'esc'], setup: (_p, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', slots.default?.()); } }) };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_p, { slots, attrs }) => () => h('button', { type: 'button', ...attrs }, slots.default?.()) }) };
});
vi.mock('@/components/MkInfo.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_p, { slots, attrs }) => () => h('div', attrs, slots.default?.()) }) };
});
vi.mock('@/os.js', () => ({ confirm: mocks.confirm }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (endpoint: string, data: unknown) => mocks.api(endpoint, data) }));
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	mocks.state = reactive({ operations: [] });
	return { concrntState: mocks.state, runConcrntAction: mocks.runAction };
});
vi.mock('@/utility/concrnt/copy-cache.js', () => ({ forgetConcrntCopy: mocks.forget }));
vi.mock('@/utility/concrnt/crosspost-queue.js', () => ({
	retryConcrntCrosspost: mocks.retry, cancelConcrntCrosspost: mocks.cancel, deleteUnrecordedConcrntCopy: mocks.deleteUnrecorded, kickConcrntQueue: mocks.kick,
	concrntCopyNote: (copy: { ccid: string }) => copy.ccid === 'other' ? '別のアカウントの投稿' : null,
	concrntCopyDeleteRefused: (messageUri: string) => mocks.refused.has(messageUri), resetConcrntCopyDelete: mocks.reset,
}));

const Dialog = (await import('./ConcrntHistoryDialog.vue')).default;
const copy = i18n.ts._hata._concrnt._history;
const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(root => root.remove()); });

const flush = async () => { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } };
const crosspost = (id: string, status: string, over: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
	id, ccid: 'con1a', domain: 'd', profile: 'main', createdAt: '2026-12-14T00:00:00Z', type: 'crosspost', status, steps: [],
	crosspost: { noteId: `note-${id}`, key: 'k', createdAt: '2026-12-14T00:00:00Z', attempts: 1, nextAttemptAt: '2026-12-14T00:05:00Z', ...over }, ...extra,
});
const copyRow = (id: string, state: string, over: Record<string, unknown> = {}) => ({ id, noteId: `n-${id}`, ccid: 'con1a', domain: 'social.example', profile: 'main', messageUri: `cckv://${id}`, mediaUris: [], state, noteDeleted: state === 'sent', createdAt: '2026-12-14T00:00:00Z', ...over });

async function mount(operations: unknown[] = [], copies: unknown[] = []) {
	mocks.state.operations = operations;
	mocks.api.mockImplementation((endpoint: string) => Promise.resolve(endpoint === 'hata/concrnt/copies/pending' ? copies : {}));
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(Dialog) })).component('MkTime', defineComponent({ props: ['time'], setup: p => () => h('time', String(p.time)) })).mount(root);
	await flush();
	return root;
}

const row = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-operation-id="${id}"]`)!;
const act = (root: HTMLElement, selector: string) => (root.querySelector(selector) as HTMLElement).click();

beforeEach(() => {
	for (const mock of [mocks.api, mocks.retry, mocks.cancel, mocks.deleteUnrecorded, mocks.kick, mocks.forget, mocks.runAction, mocks.confirm, mocks.reset]) mock.mockReset();
	mocks.refused.clear();
	mocks.reset.mockResolvedValue(undefined);
	mocks.confirm.mockResolvedValue({ canceled: false });
	mocks.kick.mockResolvedValue(undefined);
	mocks.retry.mockResolvedValue('sent');
	mocks.cancel.mockResolvedValue(true);
	mocks.deleteUnrecorded.mockResolvedValue(true);
});

describe('送信履歴の同時投稿の行', () => {
	test('待ち：接続後に送信しますと次の確認の時刻、取り消しだけ（絵だけのカプセルで aria-label と title つき）', async () => {
		const root = await mount([crosspost('w', 'waiting')]);
		const item = row(root, 'w');
		expect(item.textContent).toContain('接続後に送信します');
		expect([...item.querySelectorAll('time')].map(time => time.textContent)).toContain('2026-12-14T00:05:00Z');
		const buttons = [...item.querySelectorAll<HTMLElement>('[data-history-action]')];
		expect(buttons.map(button => button.dataset.historyAction)).toEqual(['cancel']);
		expect(buttons[0].getAttribute('aria-label')).toBe('取り消し');
		expect(buttons[0].getAttribute('title')).toBe('取り消し');
		expect(buttons[0].querySelector('i')?.className).toMatch(/ti ti-/);
		expect(buttons[0].textContent?.trim()).toBe('');
		expect(item.textContent).not.toContain(copy.checkResult);
		buttons[0].click();
		await flush();
		expect(mocks.cancel).toHaveBeenCalledWith('note-w');
	});

	test('送れなかった：再送信・現在の時刻で再送信・取り消し。現在の時刻は now: true', async () => {
		const root = await mount([crosspost('f', 'failed', { cancelReason: undefined }, { error: '断られました' })]);
		const item = row(root, 'f');
		expect([...item.querySelectorAll<HTMLElement>('[data-history-action]')].map(button => button.getAttribute('aria-label'))).toEqual(['再送信', '現在の時刻で再送信', '取り消し']);
		expect(item.textContent).toContain('断られました');
		act(root, '[data-operation-id="f"] [data-history-action="retry"]');
		await flush();
		expect(mocks.retry).toHaveBeenLastCalledWith('f', undefined);
		act(root, '[data-operation-id="f"] [data-history-action="retry-now"]');
		await flush();
		expect(mocks.retry).toHaveBeenLastCalledWith('f', { now: true });
	});

	test('結果不明の同時投稿は再送信だけ（取り消しは待ちと送れなかったものだけ）', async () => {
		const root = await mount([crosspost('u', 'unknown')]);
		expect([...row(root, 'u').querySelectorAll<HTMLElement>('[data-history-action]')].map(button => button.dataset.historyAction)).toEqual(['retry', 'retry-now']);
	});

	test('24 時間で送信を中止したもの：送信できなかったに入り、理由の字を出して再送信を選べる', async () => {
		const root = await mount([crosspost('x', 'failed', { cancelReason: 'expired' })]);
		const item = row(root, 'x');
		expect(item.textContent).toContain(copy.crosspostFailed);
		expect(item.textContent).toContain(copy.cancelReasonExpired);
		expect(copy.cancelReasonExpired).toBe('24時間以内に送信できなかったため、送信を中止しました。');
		expect([...item.querySelectorAll<HTMLElement>('[data-history-action]')].map(button => button.dataset.historyAction)).toEqual(['retry', 'retry-now', 'cancel']);
	});

	test('取り消したもの：理由の字を出し、操作は出さない', async () => {
		const root = await mount([crosspost('c', 'cancelled', { cancelReason: 'noteChanged' })]);
		expect(row(root, 'c').textContent).toContain(copy.cancelReasonNoteChanged);
		expect(row(root, 'c').querySelectorAll('[data-history-action]').length).toBe(0);
	});

	test('対応を記録できなかった投稿は 削除 を選べる（自動では消さない）。消せなければ行は残り、知らせる', async () => {
		const root = await mount([crosspost('p', 'partial', { copyNotRecorded: true, messageUri: 'cckv://m' })]);
		expect(mocks.deleteUnrecorded).not.toHaveBeenCalled();
		const button = root.querySelector('[data-operation-id="p"] [data-history-action="delete-unrecorded"]') as HTMLElement;
		expect(button.getAttribute('aria-label')).toBe('削除');
		mocks.deleteUnrecorded.mockResolvedValueOnce(false);
		button.click();
		await flush();
		expect(mocks.deleteUnrecorded).toHaveBeenCalledWith('p');
		expect(root.querySelector('[role="alert"]')?.textContent).toContain(copy.actionFailed);
	});

	test('段のある記録の結果を確認・続行のあとは、待ちの仕組みを 1 回回す', async () => {
		const post = { id: 'x', ccid: 'con1a', domain: 'd', profile: 'main', createdAt: '2026-12-14T00:00:00Z', type: 'post', status: 'unknown', steps: [{ state: 'unknown' }] };
		mocks.runAction.mockResolvedValue({ status: 'complete' });
		const root = await mount([post]);
		const check = [...root.querySelectorAll('button')].find(button => button.textContent === copy.checkResult)!;
		check.click();
		await flush();
		expect(mocks.runAction).toHaveBeenCalledTimes(1);
		expect(mocks.kick).toHaveBeenCalledTimes(1);
	});
});

describe('送信履歴の写しの行', () => {
	test('Hataskey で削除されたノートの投稿：削除（request-delete）と保持（keep）', async () => {
		const root = await mount([], [copyRow('d1', 'sent')]);
		const item = root.querySelector('[data-copy-id="d1"]')!;
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/pending', { include: ['delete-requested', 'note-deleted', 'kept'], limit: 100 });
		expect(item.getAttribute('data-copy-kind')).toBe('note-deleted');
		expect([...item.querySelectorAll('[data-copy-action]')].map(button => button.getAttribute('aria-label'))).toEqual(['削除', '保持']);
		(item.querySelector('[data-copy-action="keep"]') as HTMLElement).click();
		await flush();
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/keep', { noteId: 'n-d1' });
		expect(mocks.forget).toHaveBeenCalledWith('n-d1');
		expect(mocks.kick).toHaveBeenCalled();
		(root.querySelector('[data-copy-id="d1"] [data-copy-action="delete"]') as HTMLElement | null)?.click();
		await flush();
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/request-delete', { noteId: 'n-d1' });
		// 利用者が選んだ削除なので、前に断られて止めた削除も、もう一度試せるようにする。
		expect(mocks.reset).toHaveBeenCalledWith('cckv://d1');
	});

	test('削除を断られて止めた削除待ちは、再送信も選べる（API は呼ばず、止めたのを戻して待ちの仕組みを回す）', async () => {
		mocks.refused.add('cckv://q2');
		const root = await mount([], [copyRow('q1', 'delete-requested'), copyRow('q2', 'delete-requested')]);
		const actions = (id: string) => [...root.querySelectorAll<HTMLElement>(`[data-copy-id="${id}"] [data-copy-action]`)].map(button => button.dataset.copyAction);
		expect(actions('q1')).toEqual(['cancel-delete']);
		expect(actions('q2')).toEqual(['retry-delete', 'cancel-delete']);
		const retry = root.querySelector<HTMLElement>('[data-copy-id="q2"] [data-copy-action="retry-delete"]')!;
		expect(retry.getAttribute('aria-label')).toBe('再送信');
		expect(retry.querySelector('i')?.className).toBe('ti ti-send');
		mocks.api.mockClear();
		retry.click();
		await flush();
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(mocks.reset).toHaveBeenCalledWith('cckv://q2');
		expect(mocks.api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['hata/concrnt/copies/pending']);
		expect(mocks.kick).toHaveBeenCalled();
	});

	test('保持している投稿は 削除 だけ', async () => {
		const root = await mount([], [copyRow('k1', 'kept')]);
		const item = root.querySelector('[data-copy-id="k1"]')!;
		expect(item.getAttribute('data-copy-kind')).toBe('kept');
		expect([...item.querySelectorAll('[data-copy-action]')].map(button => button.getAttribute('data-copy-action'))).toEqual(['delete']);
	});

	test('削除待ち：削除待ちの字と取り消し（keep で削除の依頼を戻す）', async () => {
		const root = await mount([], [copyRow('q1', 'delete-requested')]);
		const item = root.querySelector('[data-copy-id="q1"]')!;
		expect(item.textContent).toContain('削除待ち');
		const cancel = item.querySelector('[data-copy-action="cancel-delete"]') as HTMLElement;
		expect(cancel.getAttribute('aria-label')).toBe('取り消し');
		cancel.click();
		await flush();
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/keep', { noteId: 'n-q1' });
	});

	test('別のアカウントの写しには、その一言を添える', async () => {
		const root = await mount([], [copyRow('o1', 'delete-requested', { ccid: 'other' })]);
		expect(root.querySelector('[data-copy-id="o1"]')?.textContent).toContain('別のアカウントの投稿');
	});

	test('写しが無ければ、写しの見出しを出さない。取れなくても同時投稿の行は出す', async () => {
		const root = await mount([crosspost('w', 'waiting')]);
		expect(root.querySelector('[data-copy-id]')).toBeNull();
		expect(root.querySelector('[data-history-copies]')).toBeNull();
		mocks.api.mockRejectedValue(new Error('x'));
		const second = await mount([crosspost('w2', 'waiting')]);
		expect(row(second, 'w2')).toBeTruthy();
	});
});

describe('コンカレントの投稿の削除の確認', () => {
	test('確認でキャンセルすると、何も呼ばない（写しの削除・記録できなかった投稿の削除）', async () => {
		mocks.confirm.mockResolvedValue({ canceled: true });
		const root = await mount([crosspost('p', 'partial', { copyNotRecorded: true, messageUri: 'cckv://m' })], [copyRow('d1', 'sent')]);
		act(root, '[data-copy-id="d1"] [data-copy-action="delete"]');
		await flush();
		act(root, '[data-operation-id="p"] [data-history-action="delete-unrecorded"]');
		await flush();
		expect(mocks.confirm).toHaveBeenCalledTimes(2);
		const [options] = mocks.confirm.mock.calls[0] as [{ type: string; title: string; text: string }];
		expect([options.type, String(options.title), String(options.text)]).toEqual(['warning', 'コンカレントの投稿を削除しますか？', 'コンカレントの投稿は削除すると元に戻せません。']);
		expect(mocks.api).not.toHaveBeenCalledWith('hata/concrnt/copies/request-delete', expect.anything());
		expect(mocks.deleteUnrecorded).not.toHaveBeenCalled();
		expect(mocks.kick).not.toHaveBeenCalled();
	});

	test('確認で進めると削除する。続けて 2 回押しても 1 回だけ', async () => {
		const root = await mount([crosspost('p', 'partial', { copyNotRecorded: true, messageUri: 'cckv://m' })], [copyRow('d1', 'sent')]);
		// 確かめの窓が開いている間（まだ答えていない）に、もう一度押す。
		let answer!: (value: { canceled: boolean }) => void;
		mocks.confirm.mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }));
		const button = root.querySelector('[data-copy-id="d1"] [data-copy-action="delete"]') as HTMLElement;
		button.click();
		await flush();
		button.click();
		await flush();
		expect(mocks.confirm).toHaveBeenCalledTimes(1);
		answer({ canceled: false });
		await flush();
		expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'hata/concrnt/copies/request-delete')).toHaveLength(1);
		act(root, '[data-operation-id="p"] [data-history-action="delete-unrecorded"]');
		await flush();
		expect(mocks.deleteUnrecorded).toHaveBeenCalledWith('p');
	});

	test('確かめの間は、ほかの削除も始めない', async () => {
		const root = await mount([crosspost('p', 'partial', { copyNotRecorded: true, messageUri: 'cckv://m' })], [copyRow('d1', 'sent')]);
		mocks.confirm.mockImplementation(() => new Promise(() => {}));
		act(root, '[data-copy-id="d1"] [data-copy-action="delete"]');
		await flush();
		act(root, '[data-operation-id="p"] [data-history-action="delete-unrecorded"]');
		await flush();
		expect(mocks.confirm).toHaveBeenCalledTimes(1);
		expect(mocks.deleteUnrecorded).not.toHaveBeenCalled();
	});

	test('保持は確認なしで進む', async () => {
		const root = await mount([], [copyRow('d1', 'sent')]);
		act(root, '[data-copy-id="d1"] [data-copy-action="keep"]');
		await flush();
		expect(mocks.confirm).not.toHaveBeenCalled();
		expect(mocks.api).toHaveBeenCalledWith('hata/concrnt/copies/keep', { noteId: 'n-d1' });
	});
});
