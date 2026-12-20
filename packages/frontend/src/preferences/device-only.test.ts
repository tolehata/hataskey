/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PreferencesProfile } from './manager.js';

// 設定の本体（保存・難読化・控え・書き出し）は本物を使い、外に出る物だけを代役にする
const mocks = vi.hoisted(() => ({
	os: { alert: vi.fn(async () => undefined), select: vi.fn(), confirm: vi.fn(), inputText: vi.fn(), apiWithDialog: vi.fn(), waiting: vi.fn(() => () => {}), success: vi.fn() },
	api: vi.fn(),
	reload: vi.fn(),
	copyText: vi.fn(),
}));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@@/js/interval.js', () => ({ createVisibilityAwareInterval: vi.fn() }));
vi.mock('@/os.js', () => mocks.os);
vi.mock('@/i.js', () => ({ $i: { id: 'me', createdAt: new Date().toISOString() } }));
vi.mock('@/store.js', () => ({ store: { s: { enablePreferencesAutoCloudBackup: false }, set: vi.fn() } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: mocks.reload }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: mocks.copyText }));
vi.mock('@/settings/settle-staged.js', () => ({ settleBeforeReload: vi.fn(async () => true) }));
vi.mock('@/settings/alert-api-error.js', () => ({ alertApiError: vi.fn() }));

const { prefer } = await import('@/preferences.js');
const { cloudBackup, getPreferencesProfileMenu, restoreFromCloudBackup } = await import('./utility.js');
const { exportProfileFile, importProfileFile } = await import('@/settings/profile-actions.js');
const { i18n } = await import('@/i18n.js');

const DEVICE = { 'external.host': 'device.example', 'external.token': 'device-secret', 'external.userId': 'u1', 'external.username': 'alice', 'external.avatarUrl': 'https://device.example/a.png' } as const;
type LinkKey = keyof typeof DEVICE;
const keys = Object.keys(DEVICE) as LinkKey[];
const linkOf = () => Object.fromEntries(keys.map(key => [key, prefer.s[key]]));

/** 以前の版が作った、token が平文で入っている控え */
function oldProfile(): PreferencesProfile {
	const profile = JSON.parse(JSON.stringify(prefer.profile)) as PreferencesProfile;
	profile.id = 'other-profile';
	profile.preferences.animation = [[{}, false, {}]];
	profile.preferences['external.host'] = [[{}, 'backup.example', {}]];
	profile.preferences['external.token'] = [[{}, 'backup-secret', {}]];
	profile.preferences['external.userId'] = [[{}, 'u9', {}]];
	return profile;
}

async function menuAction(icon: string): Promise<void> {
	const item = getPreferencesProfileMenu().find(x => 'icon' in x && x.icon === icon) as unknown as { action: () => void };
	item.action();
}

let files: Blob[] = [];
/** ファイルを選ぶ窓の代わりに、この中身を選んだことにする */
let picked = '';

beforeEach(async () => {
	vi.clearAllMocks();
	files = [];
	vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => { files.push(blob as Blob); return 'blob:test'; });
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
		Object.defineProperty(this, 'files', { configurable: true, value: [{ text: async () => picked }] });
		this.onchange?.(new Event('change'));
	});
	mocks.os.confirm.mockResolvedValue({ canceled: false });
	await prefer.cloudReady;
	prefer.renameProfile('main');
	prefer.commit('animation', true);
	prefer.commit('devMode', true);
	for (const key of keys) prefer.commit(key, DEVICE[key]);
});

afterEach(() => { vi.restoreAllMocks(); });

describe('外に出す設定', () => {
	const outputs: [string, () => Promise<string>][] = [
		['クラウドの控え', async () => {
			await cloudBackup();
			const [endpoint, params] = mocks.api.mock.calls.at(-1)!;
			expect(endpoint).toBe('i/registry/set');
			expect(params).toMatchObject({ scope: ['client', 'preferences', 'backups'], key: 'main' });
			return JSON.stringify(params.value);
		}],
		['新しい設定画面の書き出し', async () => { exportProfileFile(); return await files[0].text(); }],
		['以前の設定画面の書き出し', async () => { await menuAction('ti ti-download'); return await files[0].text(); }],
		['以前の設定画面のテキストのコピー', async () => { await menuAction('ti ti-clipboard'); return mocks.copyText.mock.calls[0][0]; }],
	];

	test.each(outputs)('%sに、外部アカウントの連携情報が入らない', async (_name, output) => {
		const text = await output();
		expect(text).not.toContain('device-secret');
		const profile = JSON.parse(text) as PreferencesProfile;
		for (const key of keys) expect(profile.preferences).not.toHaveProperty([key]);
		// ほかの設定は、これまでどおり入る
		expect(profile.name).toBe('main');
		expect(profile.preferences.animation[0][1]).toBe(true);
		expect(profile.preferences).toHaveProperty(['external.enabled']);
		// 端末の連携は、出しても変わらない
		expect(linkOf()).toEqual(DEVICE);
	});
});

describe('設定の復元と読み込み', () => {
	const inputs: [string, (profile: unknown) => Promise<void>][] = [
		['クラウドからの復元', async profile => {
			mocks.api.mockImplementation(async (endpoint: string) => endpoint === 'i/registry/keys' ? ['main'] : profile);
			mocks.os.select.mockResolvedValue({ canceled: false, result: 'main' });
			await restoreFromCloudBackup();
		}],
		['新しい設定画面の読み込み', async profile => { picked = JSON.stringify(profile); await importProfileFile(); }],
		['以前の設定画面の読み込み', async profile => { picked = JSON.stringify(profile); await menuAction('ti ti-upload'); }],
	];

	async function apply(input: (profile: unknown) => Promise<void>, profile: unknown): Promise<void> {
		await input(profile);
		await vi.waitFor(() => expect(mocks.reload).toHaveBeenCalledOnce());
	}

	describe.each(inputs)('%s', (_name, input) => {
		test('端末の連携を残し、控えに残る以前の token と接続先は使わない', async () => {
			await apply(input, oldProfile());
			const stored = window.localStorage.getItem('preferences')!;
			expect(stored).not.toContain('backup-secret');
			expect(stored).not.toContain('device-secret'); // 端末の token は、難読化したまま移す
			prefer.reloadProfile();
			expect(linkOf()).toEqual(DEVICE);
			expect(prefer.s.animation).toBe(false);
		});

		test('連携情報の無い控えでも、端末の連携が残る', async () => {
			const profile = oldProfile();
			for (const key of keys) Reflect.deleteProperty(profile.preferences, key);
			await apply(input, profile);
			prefer.reloadProfile();
			expect(linkOf()).toEqual(DEVICE);
		});

		test('設定がまだ保存されていない端末では、未連携になる', async () => {
			const profile = oldProfile();
			window.localStorage.removeItem('preferences');
			await apply(input, profile);
			prefer.reloadProfile();
			expect(linkOf()).toEqual({ 'external.host': '', 'external.token': null, 'external.userId': null, 'external.username': null, 'external.avatarUrl': null });
			expect(prefer.s.animation).toBe(false);
		});
	});

	test('復元する控えを選ぶ窓と、読み込みの確認で、連携が対象外だと知らせる', async () => {
		await apply(inputs[0][1], oldProfile());
		const note = i18n.ts._hata._externalAccount.notInBackup;
		expect(note).toBeTruthy();
		expect(mocks.os.select.mock.calls[0][0].text).toBe(note);
		mocks.reload.mockClear();
		await apply(inputs[1][1], oldProfile());
		expect(mocks.os.confirm.mock.calls[0][0].text).toContain(note);
	});
});
