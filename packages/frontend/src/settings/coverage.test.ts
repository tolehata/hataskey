/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: {} }));
vi.mock('@/store.js', () => ({ store: {} }));

const { PREF_DEF } = await import('@/preferences/def.js');
const { setActiveUi } = await import('@/utility/active-ui.js');
const { settingDefs } = await import('./catalog.js');
const { accountKeyOwners, excludedPrefKeys, pendingPrefKeys } = await import('./coverage.js');

// 今の UI で保存先が違う項目は、UI を替えて全部の鍵を集める
const defined = [...settingDefs.values()].flatMap(d => [...new Set(['simple', 'hataskey3', 'code', 'virtual', 'default'].flatMap(ui => {
	setActiveUi(ui);
	return d.store?.prefKeys ?? [];
}))]);
setActiveUi(undefined);
// 同じ鍵を 2 つの項目が書くのも誤りなので、重なりを消さずに数える
const listed: string[] = [...defined, ...Object.keys(excludedPrefKeys), ...Object.keys(pendingPrefKeys)];

test('PREF_DEF の鍵は、定義・除外・移す予定のちょうど 1 つに入っている', () => {
	const wrong = Object.keys(PREF_DEF)
		.map(key => ({ key, times: listed.filter(k => k === key).length }))
		.filter(({ times }) => times !== 1);
	expect(wrong).toEqual([]);
});

test('PREF_DEF に無い鍵を書いていない', () => {
	expect(listed.filter(key => !(key in PREF_DEF))).toEqual([]);
});

test('除外には理由がある', () => {
	for (const [key, reason] of Object.entries(excludedPrefKeys)) expect(reason.trim(), key).not.toBe('');
});

test('i/update の引数を変える項目が、すべて定義にある', () => {
	const owners = Object.values(accountKeyOwners).flatMap(owner => 'by' in owner ? [owner.by] : []);
	expect(owners.filter(key => !settingDefs.has(key))).toEqual([]);
});

test('ほかのサーバーに送信される引数は、「反映」までためる項目だけが変える', () => {
	// backend の一覧を読み、足された列も見つける。alsoKnownAs は、パネルの「保存」で送る
	const source = readFileSync('../backend/src/misc/profile-federation.ts', 'utf8');
	const columns = [...source.matchAll(/export const \w+_KEYS = \[([^\]]*)\]/g)].flatMap(([, list]) => [...list.matchAll(/'(\w+)'/g)].map(([, key]) => key));
	expect(columns).toContain('followersVisibility');
	const wrong = Object.entries(accountKeyOwners).filter(([key, owner]) => {
		const def = 'by' in owner ? settingDefs.get(owner.by) : null;
		return def != null && key !== 'alsoKnownAs' && columns.includes(key) !== (def.federated != null);
	});
	expect(wrong).toEqual([]);
});
