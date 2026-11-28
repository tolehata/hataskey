/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork(2026-11-28): Hatask の案内の「見た」記録（registry client/hatask の tutorialVersion）。
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { completeHataskTutorial, loadHataskTutorialKind } from './hatask-tutorial.js';

const fixtures = vi.hoisted(() => ({ api: vi.fn(), owner: { current: { id: 'alice', token: 'alice-token' } as { id: string; token: string } | null } }));
vi.mock('@/i.js', () => ({ get $i() { return fixtures.owner.current; } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixtures.api }));
const records = new Map<string, unknown>();
const currentKey = 'client/hatask/tutorialVersion';
type Params = { scope: string[]; key: string; value?: unknown };

async function api(endpoint: string, params: Params, token: string) {
	expect(token).toBe('alice-token');
	const key = [...params.scope, params.key].join('/');
	// Hatask の設定（settings）は読みも書きもしない。旧い印は呼び出し側が渡す
	expect(key).toBe(currentKey);
	if (endpoint === 'i/registry/get') {
		if (!records.has(key)) throw Object.assign(new Error('Missing key'), { code: 'NO_SUCH_KEY' });
		return records.get(key);
	}
	if (endpoint !== 'i/registry/set') throw new Error('Unexpected mutation');
	records.set(key, params.value);
	return undefined;
}

const writes = () => fixtures.api.mock.calls.filter(([endpoint]) => endpoint === 'i/registry/set');
beforeEach(() => {
	records.clear(); fixtures.owner.current = { id: 'alice', token: 'alice-token' };
	fixtures.api.mockReset().mockImplementation(api);
});

describe('Hatask の案内の選び方と見た記録', () => {
	test('記録も旧い印も無い人には使い方を出し、読むだけでは書かない', async () => {
		expect(await loadHataskTutorialKind({})).toBe('initial');
		expect(writes()).toEqual([]);
	});
	test('旧チュートリアルを見終えた人（tutorialDone）には新しいところを出す', async () => {
		expect(await loadHataskTutorialKind({ tutorialDone: true })).toBe('update');
	});
	test('HataskTour の NEW LOOK を見た人（newLookTourDone）にも新しいところを出す', async () => {
		expect(await loadHataskTutorialKind({ tutorialDone: false, newLookTourDone: true })).toBe('update');
	});
	test.each(['yes', 1, null, undefined])('true 以外の旧い印 %j は見たことにしない', async value => {
		expect(await loadHataskTutorialKind({ tutorialDone: value, newLookTourDone: value })).toBe('initial');
	});
	test('完了は1キーに1回だけ書き、そのあとは出さない。未来の版は書き換えない', async () => {
		await completeHataskTutorial();
		expect(writes()).toHaveLength(1);
		expect(records.get(currentKey)).toBe(1);
		expect(await loadHataskTutorialKind({ tutorialDone: true })).toBeNull();
		await completeHataskTutorial();
		records.set(currentKey, 9); await completeHataskTutorial();
		expect(await loadHataskTutorialKind({})).toBeNull();
		expect(writes()).toHaveLength(1);
		expect(records.get(currentKey)).toBe(9);
	});
	test.each([null, '1', true, -1, 0.5, { version: 1 }])('知らない値 %j は自動で出さず、書き換えない', async value => {
		records.set(currentKey, value);
		await expect(loadHataskTutorialKind({})).rejects.toThrow('Unsupported Hatask tutorial version');
		await expect(completeHataskTutorial()).rejects.toThrow('Unsupported Hatask tutorial version');
		expect(writes()).toEqual([]); expect(records.get(currentKey)).toEqual(value);
	});
	test('読み込みの失敗を、はじめての人とみなさない', async () => {
		fixtures.api.mockRejectedValue(new Error('offline'));
		await expect(loadHataskTutorialKind({})).rejects.toThrow('offline');
		expect(writes()).toEqual([]);
	});
	test('保存に失敗したら記録は残らず、やり直せる', async () => {
		fixtures.api.mockImplementation((endpoint: string, params: Params, token: string) => {
			if (endpoint.endsWith('/set')) throw new Error('offline');
			return api(endpoint, params, token);
		});
		await expect(completeHataskTutorial()).rejects.toThrow('offline');
		expect(await loadHataskTutorialKind({})).toBe('initial');
		fixtures.api.mockImplementation(api); await completeHataskTutorial();
		expect(await loadHataskTutorialKind({})).toBeNull();
	});
	test('読んでいるあいだにアカウントが変わったら、次のアカウントに書かない', async () => {
		fixtures.api.mockImplementation(async () => { fixtures.owner.current = { id: 'bob', token: 'bob-token' }; return 0; });
		await expect(completeHataskTutorial()).rejects.toThrow('account changed');
		expect(writes()).toEqual([]);
	});
	test('ログインしていなければ registry を呼ばない', async () => {
		fixtures.owner.current = null;
		await expect(loadHataskTutorialKind({})).rejects.toThrow('signed-in account');
		await expect(completeHataskTutorial()).rejects.toThrow('signed-in account');
		expect(fixtures.api).not.toHaveBeenCalled();
	});
});
