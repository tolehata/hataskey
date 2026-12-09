/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルから開く左メニューの並び（side-studio.js）。本物の UI S と同じく、HataSideStudio の有効なプロファイルの「拡大」の並びを読む。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { defaultSideProfile, readSideProfile, SIDE_STUDIO_KEYS } from '../side-studio.js';

const memory = entries => ({ getItem: k => (k in entries ? entries[k] : null) });
const button = (menuId, extra = {}) => ({ type: 'button', id: `b-${menuId}`, menuId, icon: 'ti ti-star', label: menuId, shape: 'rounded', size: 'normal', showLabel: true, ...extra });

test('with nothing saved, the menu is the default profile: four groups of two columns in the real order', () => {
	const p = defaultSideProfile();
	assert.deepEqual(p.nodes.map(g => g.name), ['基本機能', 'Hataskey独自', '発見・交流', 'その他']);
	assert.deepEqual(p.nodes[0].children.map(b => b.menuId), ['timeline', 'search', 'notifications', 'externalNotifications', 'chat', 'announcements', 'drive', 'favorites']);
	assert.deepEqual(p.nodes[1].children.map(b => b.label), ['Hatask', '地震・津波情報']);
	assert.ok(p.nodes.every(g => g.type === 'group' && g.columns === 2 && g.showName));
	assert.deepEqual(readSideProfile(memory({})), p);
});

test('a reordered HataSideStudio profile is drawn in its own order, with groups, loose buttons and widgets', () => {
	const store = {
		version: 9, activeProfileId: 'p2',
		profiles: [
			{ id: 'p1', expanded: { columns: 1, nodes: [button('timeline')] } },
			{ id: 'p2', expanded: { columns: 2, nodes: [
				button('explore', { shape: 'pill' }),
				{ type: 'group', id: 'g1', name: 'いつもの', showName: false, columns: 3, masonry: false, children: [button('favorites'), button('hatagoes', { label: 'HataGoes' })] },
				{ type: 'widget', id: 'w1', kind: 'clock', label: '時計', shape: 'rounded', size: 'small' },
			] } },
		],
	};
	const p = readSideProfile(memory({ hataSideStudioUiS: JSON.stringify(store) }));
	assert.equal(p.columns, 2);
	assert.deepEqual(p.nodes.map(n => n.type), ['button', 'group', 'widget']);
	assert.equal(p.nodes[0].shape, 'pill');
	assert.equal(p.nodes[1].columns, 3);
	assert.equal(p.nodes[1].showName, false);
	// 知っている項目は、保存された名前ではなく本物と同じ表示名（旧名 HataGoes は Hatask）
	assert.deepEqual(p.nodes[1].children.map(b => b.label), ['お気に入り', 'Hatask']);
	assert.equal(p.nodes[2].kind, 'clock');
});

test('the UI S store wins over the shared one; a broken store falls back to the default', () => {
	assert.deepEqual(SIDE_STUDIO_KEYS, ['hataSideStudioUiS', 'hataSideStudio']);
	const one = id => JSON.stringify({ activeProfileId: 'p', profiles: [{ id: 'p', expanded: { columns: 1, nodes: [button(id)] } }] });
	assert.equal(readSideProfile(memory({ hataSideStudioUiS: one('drive'), hataSideStudio: one('chat') })).nodes[0].menuId, 'drive');
	assert.equal(readSideProfile(memory({ hataSideStudio: one('chat') })).nodes[0].menuId, 'chat');
	assert.deepEqual(readSideProfile(memory({ hataSideStudioUiS: '{not json' })), defaultSideProfile());
	assert.deepEqual(readSideProfile(memory({ hataSideStudioUiS: JSON.stringify({ profiles: [] }) })), defaultSideProfile());
});

test('items drawn elsewhere (more, settings, realtime, admin) and retired ones are left out of the arranged part', () => {
	const store = { activeProfileId: 'p', profiles: [{ id: 'p', expanded: { columns: 1, nodes: [button('settings'), button('whatsNew'), button('search'), { type: 'group', id: 'g', name: 'x', showName: true, columns: 2, children: [button('more'), button('chat')] }] } }] };
	const p = readSideProfile(memory({ hataSideStudio: JSON.stringify(store) }));
	assert.deepEqual(p.nodes.map(n => n.menuId ?? n.type), ['search', 'group']);
	assert.deepEqual(p.nodes[1].children.map(b => b.menuId), ['chat']);
});
