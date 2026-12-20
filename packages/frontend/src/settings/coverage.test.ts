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
const { accountKeyOwners, excludedPrefKeys, localKeyOwners, pendingPrefKeys, storeKeyOwners } = await import('./coverage.js');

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

test('端末の保存の鍵を変える項目が、すべて定義にある', () => {
	const owners = Object.values(localKeyOwners).flatMap(owner => 'by' in owner ? [owner.by] : []);
	expect(owners.filter(key => !settingDefs.has(key))).toEqual([]);
});

test('端末の保存の鍵の除外には理由があり、移す予定は 2〜4 の段階を持つ', () => {
	for (const [key, owner] of Object.entries(localKeyOwners)) {
		if ('excluded' in owner) expect(owner.excluded.trim(), key).not.toBe('');
		if ('pending' in owner) expect([2, 3, 4], key).toContain(owner.pending);
	}
});

test('端末の保存の鍵は、local-storage.ts の Keys と同じ', () => {
	// 型の確認と同じことを、文字の鍵で確かめる（型の確認を通らない書き方で足されても分かる）
	const source = readFileSync('src/local-storage.ts', 'utf8').split('export type Keys')[1].split('\n);')[0];
	const keys = [...source.matchAll(/^\s*\|?\s*'([^']+)'/gm)].map(([, key]) => key);
	expect(keys.filter(key => !(key in localKeyOwners))).toEqual([]);
	expect(Object.keys(localKeyOwners).filter(key => !keys.includes(key))).toEqual([]);
});

test('移す予定の値に、外観・画面の構成・投稿・リアクションの値が残っていない', () => {
	const moved = ['fontSize', 'hataFont.', 'emojiStyle', 'squareAvatars', 'showAvatarDecorations', 'simpleUi.glass', 'hataskeyUi3', 'useBlurEffect', 'weatherEffect.enabled', 'hataBranding', 'bannerDisplay', 'useEnterToSend', 'showFixedPostForm', 'keepCw', 'showPreview', 'enableQuickAddMfmFunction', 'emojiWordSuggest', 'reactionPicker', 'emojiPalettes', 'reactionsDisplaySize', 'simpleUi.topNav'];
	expect(Object.keys(pendingPrefKeys).filter(key => moved.some(m => key.startsWith(m)))).toEqual([]);
});

/** store.ts の文から、この端末だけの鍵を読む（試しでは store.ts を読み込まないので、文で確かめる） */
function deviceStoreKeys(source: string): string[] {
	return [...source.matchAll(/^\t(\w+): \{\n\t\twhere: '(\w+)'/gm)].flatMap(([, key, where]) => where === 'device' ? [key] : []);
}

test('store.ts の端末の鍵は、storeKeyOwners と同じ。鍵を足せば、この試しが落ちる', () => {
	const source = readFileSync('src/store.ts', 'utf8');
	const keys = deviceStoreKeys(source);
	expect(keys).toContain('realtimeMode');
	expect(keys.filter(key => !(key in storeKeyOwners))).toEqual([]);
	expect(Object.keys(storeKeyOwners).filter(key => !keys.includes(key))).toEqual([]);
	// 足された鍵を見つけられること
	const added = source.replace('\trealtimeMode: {', '\taddedForTest: {\n\t\twhere: \'device\',\n\t\tdefault: 0,\n\t},\n\trealtimeMode: {');
	expect(deviceStoreKeys(added).filter(key => !(key in storeKeyOwners))).toEqual(['addedForTest']);
});

test('store.ts の端末の鍵の除外には理由があり、移す予定は 3 か 4 の段階を持つ', () => {
	for (const [key, owner] of Object.entries(storeKeyOwners)) {
		if ('excluded' in owner) expect(owner.excluded.trim(), key).not.toBe('');
		if ('pending' in owner) expect([3, 4], key).toContain(owner.pending);
	}
});

test('store.ts の端末の鍵を変える項目が、すべて定義にある', () => {
	const owners = Object.values(storeKeyOwners).flatMap(owner => 'by' in owner ? [owner.by] : []);
	expect(owners.filter(key => !settingDefs.has(key))).toEqual([]);
});

test('移す予定の値が残っていない（段階 6 で、項目にするか理由を付けて除外した）', () => {
	const pendingOf = (owners: Readonly<Record<string, object>>) => Object.entries(owners).filter(([, owner]) => 'pending' in owner).map(([key]) => key);
	expect(Object.keys(pendingPrefKeys)).toEqual([]);
	expect(pendingOf(accountKeyOwners)).toEqual([]);
	expect(pendingOf(localKeyOwners)).toEqual([]);
	expect(pendingOf(storeKeyOwners)).toEqual([]);
});

test('カスタム CSS は「外観 › 文字とアイコン」の項目で変える', () => {
	expect(localKeyOwners.customCss).toEqual({ by: 'customCss' });
	expect(settingDefs.get('customCss')?.page).toBe('look/text');
});
