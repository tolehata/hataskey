/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { api, confirm, copy } = vi.hoisted(() => ({
	api: vi.fn(), confirm: vi.fn(),
	copy: {
		noteCharm: 'ノートチャーム', towerMaterial: '素材追加', body: '規約の文章', bodyCaption: '説明', usingDefault: '初期の文章を使用中',
		reconsent: '全員に再同意を求める', reconsentNoteCharm: 'チャームが表示されません', reconsentTowerMaterial: '素材は引き続き表示されます', reconsentConfirm: '再同意を求めますか',
		resetToDefault: '初期の文章に戻す', resetConfirm: '初期の文章に戻しますか', conflict: 'ほかの管理者が更新しました', loadLatest: '最新の版を確認',
		loadFailed: '読み込めません', saveFailed: '保存できません', saved: '保存しました', history: '変更の履歴', noHistory: '履歴なし', defaultText: '初期の文章', reconsentRequested: '再同意を要求',
	},
}));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/os.js', () => ({ confirm }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/utility/hata-terms.js', () => ({ HATA_TERMS_MAX_LENGTH: 5000, defaultTerms: () => ['一', '二'], defaultTermsText: () => '• 一\n• 二' }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: { save: '保存', retry: '再試行', loading: '読み込み中', _hata: { _consentManager: { _terms: copy } } },
	tsx: { _hata: { _consentManager: { _terms: { currentRevision: ({ n }: { n: string }) => `現在の版: ${n}`, revision: ({ n }: { n: string }) => `版 ${n}`, savedReconsent: ({ n }: { n: string }) => `保存しました（再同意: ${n}人）` } } } },
} }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled', 'wait'], template: '<button type="button" :disabled="disabled || wait"><slot/></button>' } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<label><slot name="label"/><slot name="caption"/><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)"></label>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<label><slot name="label"/><slot name="caption"/><textarea :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)"/></label>' } }));

import Terms from './consent-manager.terms.vue';

const cleanup: (() => void)[] = [];
const version = (revision: number, body: string | null, reconsent = false) => ({ revision, body, reconsent, editor: { id: 'a', username: 'admin' }, createdAt: '2026-12-28T00:00:00.000Z' });
const shown = (...history: ReturnType<typeof version>[]) => ({ revision: history[0]?.revision ?? 0, body: history[0]?.body ?? null, history });

async function flush() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(kind = 'noteCharm') {
	const target = window.document.createElement('div');
	const app = createApp({ render: () => h(Terms, { kind } as never) });
	app.mount(target); cleanup.push(() => app.unmount());
	await flush();
	const button = (label: string) => [...target.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes(label))!;
	const textarea = () => target.querySelector('textarea')!;
	const type = async (value: string) => { textarea().value = value; textarea().dispatchEvent(new Event('input')); await flush(); };
	const click = async (label: string) => { button(label).click(); await flush(); };
	const askAgain = async () => { const box = target.querySelector<HTMLInputElement>('input[type=checkbox]')!; box.checked = true; box.dispatchEvent(new Event('change')); await flush(); };
	return { target, button, textarea, type, click, askAgain };
}

const updates = () => api.mock.calls.filter(([name]) => name === 'admin/hata/terms/update').map(([, params]) => params);

beforeEach(() => {
	api.mockReset().mockResolvedValue(shown());
	confirm.mockReset().mockResolvedValue({ canceled: false });
});
afterEach(() => { cleanup.splice(0).forEach(fn => fn()); });

describe('規約の編集', () => {
	test('編集していなければ初期の文章が入り、変えるまで保存できない。再同意はオフで始まる', async () => {
		const { target, button, textarea } = await mount();
		expect(api).toHaveBeenCalledExactlyOnceWith('admin/hata/terms/show', { kind: 'noteCharm' });
		expect(textarea().value).toBe('• 一\n• 二');
		expect(target.textContent).toContain('初期の文章を使用中');
		expect(target.textContent).toContain('履歴なし');
		expect(button('保存').disabled).toBe(true);
		expect(button('初期の文章に戻す')).toBeUndefined();
		expect(target.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false);
	});

	test('保存すると見ていた版と文章を送り、新しい版を読み直す', async () => {
		const { target, type, click, button } = await mount();
		await type('新しい規約');
		api.mockResolvedValueOnce({ revision: 1, cleared: 0 }).mockResolvedValueOnce(shown(version(1, '新しい規約')));
		await click('保存');
		expect(confirm).not.toHaveBeenCalled();
		expect(updates()).toEqual([{ kind: 'noteCharm', body: '新しい規約', expectedRevision: 0, reconsent: false }]);
		expect(target.querySelector('[role=status]')?.textContent).toContain('保存しました');
		expect(target.textContent).toContain('現在の版: 1');
		expect(button('保存').disabled).toBe(true);
	});

	test('空白だけ・5000字を超える文章は保存できない', async () => {
		const { type, button } = await mount();
		await type(' \n '); expect(button('保存').disabled).toBe(true);
		await type('あ'.repeat(5001)); expect(button('保存').disabled).toBe(true);
		await type('あ'.repeat(5000)); expect(button('保存').disabled).toBe(false);
		await type('𠮷'.repeat(5000)); expect(button('保存').disabled).toBe(false);
	});

	test.each([['noteCharm', 'チャームが表示されません'], ['towerMaterial', '素材は引き続き表示されます']])('再同意を求めるときは %s への影響を示して確認し、キャンセルすれば送らない', async (kind, effect) => {
		const { target, type, click, askAgain } = await mount(kind);
		await type('新しい規約'); await askAgain();
		confirm.mockResolvedValueOnce({ canceled: true });
		await click('保存');
		expect(confirm.mock.calls[0][0]).toMatchObject({ type: 'warning', title: '再同意を求めますか', text: effect });
		expect(updates()).toEqual([]);
		api.mockResolvedValueOnce({ revision: 1, cleared: 12 }).mockResolvedValueOnce(shown(version(1, '新しい規約', true)));
		await click('保存');
		expect(updates()[0]).toMatchObject({ kind, reconsent: true });
		expect(target.textContent).toContain('再同意: 12人');
		expect(target.textContent).toContain('再同意を要求');
		expect(target.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(false);
	});

	test('文章を変えずに再同意だけを求めても、初期の文章は訳のある形のまま送る', async () => {
		const { click, askAgain } = await mount();
		await askAgain();
		api.mockResolvedValueOnce({ revision: 1, cleared: 3 });
		await click('保存');
		expect(updates()[0]).toMatchObject({ body: null, reconsent: true });
	});

	test('先に更新されていたら文章を残し、最新の版を確認してから保存し直せる', async () => {
		const { target, type, click, textarea } = await mount();
		await type('自分の文章');
		api.mockRejectedValueOnce({ code: 'CONFLICT' });
		await click('保存');
		expect(target.querySelector('[role=alert]')?.textContent).toContain('ほかの管理者が更新しました');
		expect(textarea().value).toBe('自分の文章');
		api.mockResolvedValueOnce(shown(version(1, '相手の文章')));
		await click('最新の版を確認');
		expect(textarea().value).toBe('自分の文章');
		expect(target.querySelector('details[open]')?.textContent).toContain('相手の文章');
		api.mockResolvedValueOnce({ revision: 2, cleared: 0 });
		await click('保存');
		expect(updates()[1]).toMatchObject({ body: '自分の文章', expectedRevision: 1 });
	});

	test('初期の文章に戻すのも、確認してから 1 つの版として保存する', async () => {
		api.mockResolvedValueOnce(shown(version(1, '編集した規約')));
		const { click, textarea } = await mount();
		confirm.mockResolvedValueOnce({ canceled: true });
		await click('初期の文章に戻す'); expect(updates()).toEqual([]);
		api.mockResolvedValueOnce({ revision: 2, cleared: 0 }).mockResolvedValueOnce(shown(version(2, null), version(1, '編集した規約')));
		await click('初期の文章に戻す');
		expect(updates()).toEqual([{ kind: 'noteCharm', body: null, expectedRevision: 1, reconsent: false }]);
		expect(textarea().value).toBe('• 一\n• 二');
	});

	test('履歴を新しい順に、だれがいつ変えたかとともに表示する', async () => {
		api.mockResolvedValueOnce(shown(version(2, null), { ...version(1, '<b>前</b>'), editor: null as never }));
		const { target } = await mount();
		const items = [...target.querySelectorAll('details')];
		expect(items.map(d => d.querySelector('summary')?.textContent)).toEqual([expect.stringContaining('版 2'), expect.stringContaining('版 1')]);
		expect(items[0].textContent).toContain('@admin');
		expect(items[1].textContent).toContain('<b>前</b>');
		expect(items[0].querySelector('time')?.dateTime).toBe('2026-12-28T00:00:00.000Z');
	});

	test('読み込みに失敗したら編集欄を出さず再試行し、保存の失敗では文章を残す', async () => {
		api.mockRejectedValueOnce(new Error('offline'));
		const { target, click, type, textarea } = await mount();
		expect(target.querySelector('textarea')).toBeNull();
		await click('再試行');
		await type('文章');
		api.mockRejectedValueOnce(new Error('offline'));
		await click('保存');
		expect(target.querySelector('[role=alert]')?.textContent).toContain('保存できません');
		expect(textarea().value).toBe('文章');
	});
});
