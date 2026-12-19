/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, reactive } from 'vue';
import LayoutEditor from './LayoutEditor.vue';
import { importChatLayout, rememberThread, ThreadLimitError, visibleItems } from './layout-model.js';
import type { ChatLayout } from './layout-model.js';
import { initialMenu } from './studio.js';
import { allowedMenu, allowedTimeline, ensureWorkspace, editWorkspace, label, layoutError, timelineItems, updateItem, workspace } from './workspace.js';
import { prefer } from '@/preferences.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { createDefaultProfile, getActiveHataSideProfile, getHataSideStudioMenuIds, sanitizeHataSideStudioStore, HATA_SIDE_STUDIO_STORAGE_KEY, HATA_SIDE_STUDIO_UI_S_STORAGE_KEY } from '@/utility/hata-side-studio.js';

const { storage, api, source, user, top } = vi.hoisted(() => ({
	storage: new Map<string, string>(),
	api: vi.fn(),
	user: { id: '1', policies: { canUseUiC: true, canUseHatabo: true } },
	top: [{ id: 'mixed', visible: true }, { id: 'social', visible: false }, { id: 'following', visible: true }],
	source: [
		{ id: 'search', label: '検索', group: 'basic', icon: 'ti ti-search' },
		{ id: 'notifications', label: '通知', group: 'basic', icon: 'ti ti-bell' },
		{ id: 'hatagoes', label: 'Hatask', group: 'hata', icon: 'ti ti-sparkles' },
	],
}));

vi.mock('@/os.js', () => ({ confirm: async () => ({ canceled: false }) }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: { render: () => null } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => storage.set(key, value),
} }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/i.js', () => ({ $i: user }));
vi.mock('@/store.js', () => ({ store: { s: { darkMode: true } } }));
vi.mock('@/navbar.js', () => ({ navbarItemDef: {} }));
vi.mock('@/utility/hataskey-timeline-availability.js', () => ({ isHataskeyTimelineAllowed: (key: string) => key !== 'global' }));
vi.mock('@/utility/concrnt/runtime.js', async () => ({
	concrntState: (await import('vue')).reactive({ connection: null, settings: { enabled: false } }),
}));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	const s = {
		'simpleUi.topNav': top, 'simpleUi.sidebar': source, 'simpleUi.showTrendingTab': false, 'simpleUi.showHatadyTab': false,
		'hataConsent.externalTl': false, 'external.enabled': false, 'external.host': '', 'external.userId': null, 'external.username': null,
		'external.token': null, 'external.avatarUrl': null, 'external.enableOHTL': true, 'external.enableOLTL': true, animation: true,
	};
	return { prefer: { s, r: Object.fromEntries(Object.entries(s).map(([key, value]) => [key, ref(value)])) } };
});
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { i18n: { ts: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) } };
});

// PreferencesManager と同じく、通常の値と変更を通知する ref を分ける。
function preferences(patch: Partial<typeof prefer.s>) {
	Object.assign(prefer.s, patch);
	Object.assign(reactive(prefer.r), patch);
}

function profile(order: 'normal' | 'custom' | 'other', year: number) {
	const item = createDefaultProfile(source);
	if (order === 'custom') item.expanded.nodes.reverse();
	if (order === 'other') {
		const basic = item.expanded.nodes[0];
		if (basic.type === 'group') basic.children.reverse();
	}
	item.updatedAt = year + '-05-20T12:00:00.000Z';
	return JSON.stringify({ version: 10, activeProfileId: item.id, profiles: [item] });
}

let remote: ChatLayout | null;
let revision: number;
beforeEach(() => {
	user.id += 'u';
	user.policies.canUseUiC = true;
	user.policies.canUseHatabo = true;
	preferences({
		'hataConsent.externalTl': true, 'external.enabled': false, 'external.host': 'linked.example.test',
		'external.token': 'test-token', 'external.userId': '100', 'external.username': 'demo',
		'external.enableOHTL': true, 'external.enableOLTL': false,
	});
	concrntState.connection = null;
	concrntState.settings.enabled = false;
	storage.clear();
	remote = null;
	revision = 0;
	api.mockReset().mockImplementation(async (path: string, data) => {
		if (path === 'i/registry/get') return null;
		if (path === 'hata/ui-c/get') return { layout: structuredClone(remote), revision };
		if (path !== 'hata/ui-c/save') throw Error(path);
		if (data.revision !== revision) throw Object.assign(Error('stale'), { code: 'UI_C_CONFLICT' });
		remote = structuredClone(data.layout);
		return { revision: ++revision };
	});
});

describe('UI C 初回の引き継ぎと編集', () => {
	it('旧レイアウトからバブルとメディアを外し、ホームと連携先の候補を重複なく補う', async () => {
		remote = importChatLayout([], [{ id: 'media' }, { id: 'bubble' }], false, false);
		expect(remote.timelines.map(t => t.id)).not.toContain('media');
		expect(remote.timelines.map(t => t.id)).not.toContain('bubble');
		remote.timelines = ['media', 'bubble', 'home', 'oltl'].map(id => ({ id, visible: ['media', 'bubble'].includes(id), pinned: false }));
		await ensureWorkspace();
		expect(workspace.value!.timelines.map(t => t.id)).toEqual(['home', 'oltl', 'ohtl', 'ctl']);
		expect(timelineItems.value.map(t => t.id)).toEqual(['home']);
		expect(allowedTimeline({ id: 'bubble', visible: true, pinned: false })).toBe(false);
		expect(allowedTimeline({ id: 'media', visible: true, pinned: false })).toBe(false);
		preferences({ 'external.enabled': true, 'external.enableOLTL': true });
		expect(timelineItems.value.map(t => t.id)).toEqual(['home', 'ohtl']);
		await updateItem('timelines', 'oltl', { visible: true });
		await ensureWorkspace(true);
		expect(timelineItems.value.map(t => t.id)).toEqual(['home', 'oltl', 'ohtl']);
		expect(JSON.stringify(remote)).not.toContain('test-token');
		expect(JSON.stringify(remote)).not.toContain('linked.example.test');
	});
	it('OHTL・OLTL・CTL は連携、各表示スイッチ、同意に追従する。連携が外れた端末ではホームに戻る', async () => {
		const ids = () => timelineItems.value.map(t => t.id);
		await ensureWorkspace();
		expect(ids()).toEqual(['home']);
		preferences({ 'external.enabled': true });
		expect(ids()).toEqual(['home', 'ohtl']);
		preferences({ 'external.enableOHTL': false, 'external.enableOLTL': true });
		expect(ids()).toEqual(['home', 'oltl']);
		Object.assign(concrntState, { connection: { ccid: 'user' } });
		expect(ids()).toEqual(['home', 'oltl']);
		concrntState.settings.enabled = true;
		expect(ids()).toEqual(['home', 'oltl', 'ctl']);
		expect(timelineItems.value.map(t => label(t, 'timelines'))).toEqual(['ホーム', 'OLTL（外部ローカル）', 'CTL（コンカレント）']);
		await updateItem('timelines', 'home', { visible: false });
		preferences({ 'external.token': '' });
		expect(ids()).toEqual(['ctl']);
		concrntState.connection = null;
		expect(ids()).toEqual(['home']);
		await editWorkspace(next => rememberThread(next, 'note:local', '未連携の端末で保存'));
		expect(remote?.threads[0].id).toBe('note:local');
		expect(remote?.timelines.find(t => t.id === 'home')?.visible).toBe(false);
		preferences({ 'external.token': 'test-token', 'hataConsent.externalTl': false });
		expect(ids()).toEqual(['home']);
		preferences({ 'hataConsent.externalTl': true });
		expect(ids()).toEqual(['oltl']);
	});

	it('既定値よりカスタマイズ済みの並びを優先し、両方編集済みなら新しい順を使う', () => {
		const legacy = profile('custom', 2024);
		const uiS = profile('other', 2025);
		const first = (values: string[]) => initialMenu(source, values)[0].id;
		expect(first([legacy, profile('normal', 2026)])).toBe('hatagoes');
		expect(first([legacy, uiS])).not.toBe('hatagoes');
		expect(first(['{', uiS])).toBe(first([uiS]));
		expect(first([profile('custom', 2026), uiS])).toBe('hatagoes');
	});

	it('初回だけ移し、別タブや再読み込みで既存レイアウトを取り込み直さない', async () => {
		const uiS = profile('custom', 2026);
		storage.set(HATA_SIDE_STUDIO_UI_S_STORAGE_KEY, uiS);
		await Promise.all([ensureWorkspace(), ensureWorkspace()]);
		expect(revision).toBe(1);
		expect(workspace.value?.menu.slice(0, 2).map(m => m.id)).toEqual(['hatabo', 'hatagoes']);
		expect(workspace.value?.menu.filter(m => m.id === 'hatabo')).toEqual([{ id: 'hatabo', pinned: false, visible: true }]);
		expect(workspace.value?.timelines.slice(0, 3).map(t => [t.id, t.visible])).toEqual([['global', true], ['social', false], ['home', true]]);
		expect(storage.get(HATA_SIDE_STUDIO_UI_S_STORAGE_KEY)).toBe(uiS);
		storage.set(HATA_SIDE_STUDIO_STORAGE_KEY, profile('other', 2027));
		await ensureWorkspace(true);
		expect(workspace.value?.menu.slice(0, 2).map(m => m.id)).toEqual(['hatabo', 'hatagoes']);
		expect(revision).toBe(1);
	});

	it('固定ボタン時代の並びを維持し、非表示と並べ替えを保存した後は追加し直さない', async () => {
		remote = importChatLayout(source, top, false, false);
		remote.menu = remote.menu.filter(m => m.id !== 'hatabo').reverse();
		const oldOrder = remote.menu.map(m => m.id);
		revision = 4;
		await ensureWorkspace();
		expect(workspace.value?.menu.map(m => m.id)).toEqual(['hatabo', ...oldOrder]);
		expect(revision).toBe(4);
		await editWorkspace(layout => {
			const first = layout.menu.shift()!;
			layout.menu.push({ ...first, visible: false });
		});
		await ensureWorkspace(true);
		expect(workspace.value?.menu.map(m => m.id)).toEqual([...oldOrder, 'hatabo']);
		expect(workspace.value?.menu.at(-1)?.visible).toBe(false);
		expect(revision).toBe(5);
		user.policies.canUseHatabo = false;
		expect(allowedMenu(workspace.value!.menu.at(-1)!)).toBe(false);
	});

	it('表示スイッチ、名前、削除を保存し、旧ピンは並び替えに使わない', async () => {
		await ensureWorkspace();
		await Promise.all([
			editWorkspace(layout => rememberThread(layout, 'note:A', '会話')),
			updateItem('threads', 'note:A', { pinned: true, name: '相談' }),
			editWorkspace(layout => rememberThread(layout, 'dm:B', 'B')),
			updateItem('menu', 'search', { visible: false }),
		]);
		expect(visibleItems(workspace.value!.threads).map(t => t.name)).toEqual(['B', '相談']);
		expect(remote?.threads.some(t => t.pinned)).toBe(false);
		expect(visibleItems(workspace.value!.menu).some(t => t.id === 'search')).toBe(false);
		await updateItem('menu', 'search', { visible: true });
		await editWorkspace(layout => { layout.threads = layout.threads.slice(1); });
		expect(visibleItems(workspace.value!.menu).some(t => t.id === 'search')).toBe(true);
		expect(remote).toEqual(workspace.value);
	});

	it('非表示分を含めて500件まで保存し、同時に届いた501件目は送信しない', async () => {
		remote = importChatLayout([], [], false, false);
		remote.threads = Array.from({ length: 499 }, (_, n) => ({ id: 'note:' + n, name: '会話' + n, visible: false, pinned: false }));
		await ensureWorkspace();
		const first = editWorkspace(next => rememberThread(next, 'note:last', '最後'));
		const second = editWorkspace(next => rememberThread(next, 'note:over', '超過'));
		await expect(second).rejects.toBeInstanceOf(ThreadLimitError);
		await first;
		expect(api.mock.calls.filter(([name]) => name === 'hata/ui-c/save')).toHaveLength(1);
		expect(remote.threads).toHaveLength(500);
		expect(remote.threads[0].id).toBe('note:last');
		expect(remote.threads.at(-1)?.id).toBe('note:498');
		await editWorkspace(next => rememberThread(next, 'note:1', '置換しない'));
		expect(remote.threads[2]).toMatchObject({ id: 'note:1', visible: true, name: '会話1' });
		await updateItem('threads', 'note:1', { name: '変更' });
		expect(remote.threads[2].name).toBe('変更');
	});

	it('連携タイムラインの位置と個別の非表示を引き継ぎ、編集後も再読み込み・再連携で保持する', async () => {
		preferences({ 'external.enabled': true, 'external.enableOLTL': true });
		Object.assign(concrntState, { connection: { ccid: 'user' } });
		concrntState.settings.enabled = true;
		remote = importChatLayout([], [
			{ id: 'oltl' }, { id: 'mixed' }, { id: 'home' }, { id: 'ctl' }, { id: 'ohtl', visible: false },
		], false, false);
		await ensureWorkspace();
		const ids = () => timelineItems.value.map(t => t.id);
		expect(ids()).toEqual(['oltl', 'home', 'ctl']);
		const host = window.document.createElement('div');
		window.document.body.append(host);
		const app = createApp(LayoutEditor);
		app.component('MkLoading', { render: () => null });
		app.directive('tooltip', {});
		app.mount(host);
		try {
			const row = (id: string) => host.querySelector<HTMLElement>('[data-item="' + id + '"]')!;
			const toggle = (id: string) => row(id).querySelector<HTMLInputElement>('input[type=checkbox]')!;
			expect(toggle('ohtl').checked).toBe(false);
			expect(row('media')).toBeNull();
			expect(row('bubble')).toBeNull();
			for (const id of ['ohtl', 'oltl', 'ctl']) {
				const previous = toggle(id).checked;
				toggle(id).click();
				await vi.waitFor(() => expect(ids().includes(id)).toBe(!previous));
				expect(toggle(id).checked).toBe(!previous);
			}
			expect(ids()).toEqual(['home', 'ohtl']);
			// 連携を非表示にしていても、ほかの行と同じ操作で位置を変えられる。
			for (const id of ['ctl', 'ohtl']) {
				const before = revision;
				row(id).querySelector('.chat-reorder')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
				await vi.waitFor(() => expect(revision).toBe(before + 1));
			}
			preferences({ 'external.enabled': false });
			await nextTick();
			expect(row('ohtl')).toBeNull();
			expect(ids()).toEqual(['home']);
			await ensureWorkspace(true);
			preferences({ 'external.enabled': true });
			await nextTick();
			expect(ids()).toEqual(['ohtl', 'home']);
			expect(toggle('oltl').checked).toBe(false);
			expect(toggle('ctl').checked).toBe(false);
			toggle('ctl').click();
			await vi.waitFor(() => expect(ids()).toEqual(['ctl', 'ohtl', 'home']));
			await ensureWorkspace(true);
			expect(remote.timelines.slice(0, 5).map(t => t.id)).toEqual(['oltl', 'global', 'ctl', 'ohtl', 'home']);
			expect(ids()).toEqual(['ctl', 'ohtl', 'home']);
		} finally {
			app.unmount();
			host.remove();
		}
	});

	it('実際の編集画面で項目を隠してもスイッチが残り、もう一度押すと表示に戻せる', async () => {
		await ensureWorkspace();
		await editWorkspace(layout => rememberThread(layout, 'note:A', '会話'));
		const host = window.document.createElement('div');
		window.document.body.append(host);
		const app = createApp(LayoutEditor);
		app.component('MkLoading', { render: () => null });
		app.directive('tooltip', {});
		app.mount(host);
		try {
			expect(Array.from(host.querySelectorAll('section h3'), h => h.textContent)).toEqual(['タイムライン', '機能', 'スレッド']);
			expect(host.querySelector('[data-item="global"]')).toBeNull();
			expect(host.querySelector('.ti-pin, .ti-pin-filled')).toBeNull();
			expect(remote?.timelines.some(t => t.id === 'global')).toBe(true);
			const toggle = (id: string) => host.querySelector<HTMLInputElement>('[data-item="' + id + '"] input[type=checkbox]')!;
			for (const [section, id] of [['menu', 'hatabo'], ['menu', 'search'], ['threads', 'note:A'], ['timelines', 'social']] as const) {
				const read = () => remote?.[section].find(item => item.id === id)?.visible;
				const original = read();
				expect(toggle(id)?.checked).toBe(original);
				expect(toggle(id).getAttribute('aria-label')).toBeTruthy();
				toggle(id).click();
				await vi.waitFor(() => expect(read()).toBe(!original));
				await nextTick();
				expect(toggle(id)?.checked).toBe(!original);
				toggle(id).click();
				await vi.waitFor(() => expect(read()).toBe(original));
				await nextTick();
				expect(toggle(id)?.checked).toBe(original);
			}
		} finally {
			app.unmount();
			host.remove();
		}
	});

	it('整理で削除した後は隣のスレッドの先頭、空になれば見出しに戻す', async () => {
		await ensureWorkspace();
		await editWorkspace(layout => {
			rememberThread(layout, 'note:A', '最初の会話');
			rememberThread(layout, 'note:B', '次の会話');
		});
		const host = window.document.createElement('div');
		window.document.body.append(host);
		const app = createApp(LayoutEditor, { threadsOnly: true });
		app.directive('tooltip', {});
		app.component('MkLoading', { render: () => null });
		app.mount(host);
		try {
			for (const text of ['次の会話', '最初の会話']) {
				const trigger = host.querySelector<HTMLButtonElement>('[aria-label="削除 ' + text + '"]')!;
				trigger.focus();
				trigger.click();
				await vi.waitFor(() => expect(trigger.isConnected).toBe(false));
				expect(window.document.activeElement).toBe(host.querySelector('.chat-reorder') ?? host.querySelector('h3'));
			}
			expect(remote?.threads).toHaveLength(0);
		} finally {
			app.unmount();
			host.remove();
		}
	});

	it('利用できないタイムラインだけが残る編集を拒否する', async () => {
		await ensureWorkspace();
		await expect(updateItem('timelines', 'home', { visible: false })).rejects.toThrow();
		expect(layoutError.value).toBeTruthy();
		expect(revision).toBe(1);
	});

	it.each([false, true])('返信後の一覧保存を読み直してから再試行する。保存済みの場合は再送しない %s', async saved => {
		await ensureWorkspace();
		const base = api.getMockImplementation()!;
		const save = () => editWorkspace(layout => {
			if (layout.threads.some(t => t.id === 'note:A')) return false;
			return rememberThread(layout, 'note:A', '会話');
		}, true);
		api.mockImplementationOnce(async (path, data) => {
			if (saved) await base(path, data);
			throw new TypeError('response lost');
		});
		await expect(editWorkspace(layout => rememberThread(layout, 'note:A', '会話'))).rejects.toThrow();
		remote!.motion = false;
		if (saved) remote!.threads[0].name = '別端末で編集';
		revision++;
		api.mockClear();
		await save();
		expect(api.mock.calls.map(([path]) => path)).toEqual(saved ? ['hata/ui-c/get'] : ['hata/ui-c/get', 'hata/ui-c/save']);
		expect(workspace.value?.threads).toMatchObject([{ id: 'note:A', name: saved ? '別端末で編集' : '会話' }]);
		expect(workspace.value?.motion).toBe(false);
		expect(layoutError.value).toBe('');
	});

	it('保存済みか読めない間は古い設定で書き込まない', async () => {
		await ensureWorkspace();
		api.mockClear().mockRejectedValueOnce(new TypeError('offline'));
		await expect(editWorkspace(layout => rememberThread(layout, 'note:X', '未確認'), true)).rejects.toThrow();
		expect(api.mock.calls.map(([path]) => path)).toEqual(['hata/ui-c/get']);
		expect(workspace.value!.threads).toHaveLength(0);
	});

	it('別端末で保存された変更を競合時に読み直す', async () => {
		await ensureWorkspace();
		remote = importChatLayout(source, top, true, true);
		remote.motion = false;
		revision++;
		await expect(updateItem('menu', 'search', { visible: false })).rejects.toMatchObject({ code: 'UI_C_CONFLICT' });
		expect(workspace.value?.motion).toBe(false);
		expect(revision).toBe(2);
	});

	it('UI Cを使えないロールでは初期化も保存もしない', async () => {
		user.policies.canUseUiC = false;
		await ensureWorkspace();
		await expect(updateItem('menu', 'search', { visible: true })).rejects.toThrow();
		expect(api).not.toHaveBeenCalled();
	});
});

describe('HATabo の一度だけの追加', () => {
	it.each([true, false])('独自カテゴリの有無を尊重する %s', category => {
		const saved = JSON.parse(profile('normal', 2026));
		const profileBefore = saved.profiles[0];
		const group = profileBefore.expanded.nodes.find((n: { name: string }) => n.name === 'Hataskey独自');
		group.children = group.children.filter((b: { menuId: string }) => b.menuId !== 'hatabo');
		profileBefore.collapsed.buttons = profileBefore.collapsed.buttons.filter((b: { menuId: string }) => b.menuId !== 'hatabo');
		if (!category) group.name = '自分用';
		const migrated = sanitizeHataSideStudioStore({ ...saved, version: 9 }, source);
		const active = getActiveHataSideProfile(migrated);
		expect(getHataSideStudioMenuIds(active).has('hatabo')).toBe(category);
		const next = sanitizeHataSideStudioStore(migrated, source);
		expect(next).toEqual(migrated);
		const removed = sanitizeHataSideStudioStore({ ...saved, version: 10 }, source);
		expect(getHataSideStudioMenuIds(getActiveHataSideProfile(removed)).has('hatabo')).toBe(false);
	});
});
