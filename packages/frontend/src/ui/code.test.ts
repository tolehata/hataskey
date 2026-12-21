/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, inject, nextTick, ref } from 'vue';
import type { Locale } from '../../../../locales/index.js';
import { useChatSettingsTools } from './chat/route-header.js';
import { incomingThreadKey } from './chat/keys.js';
import CodeUi from './code.vue';
import { mainRouter } from '@/router.js';
import { hatagoesInternalPath } from '@/utility/hatagoes-navigation.js';
import { editWorkspace, layoutError, workspace } from './chat/workspace.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { rightWidgetsCollapsed, setRightWidgetsCollapsed } from '@/utility/hatasaba-device-prefs.js';

const { access, post, postDirect, openInstanceMenu, openRoute, popupMenu, update, rename, remove } = vi.hoisted(() => ({
	access: { isAdmin: false, isModerator: false, id: 'me', username: 'sora', policies: { canUseHatabo: true, chatAvailability: 'available' } },
	post: vi.fn(), postDirect: vi.fn(), openInstanceMenu: vi.fn(), openRoute: vi.fn(), popupMenu: vi.fn(), update: vi.fn(), rename: vi.fn(), remove: vi.fn(),
}));
vi.mock('@@/js/config.js', () => ({ instanceName: 'My Hataskey', lang: 'ja-JP' }));
vi.mock('@/i.js', async () => {
	access.policies = (await import('vue')).reactive(access.policies);
	return { $i: access };
});
vi.mock('@/instance.js', () => ({ instance: { iconUrl: null } }));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
const linked = vi.hoisted(() => ({
	refresh: vi.fn(), compose: vi.fn(), release: vi.fn(), closeExternal: vi.fn(), registerPostFormInterceptor: vi.fn(),
}));
vi.mock('@/os.js', () => ({ post, postDirect, popupMenu, registerPostFormInterceptor: linked.registerPostFormInterceptor }));
vi.mock('@/utility/concrnt/runtime.js', () => ({ concrntState: { connection: { ccid: 'test' }, settings: { enabled: true } } }));
vi.mock('@/components/MkExternalTimeline.vue', async () => {
	const { defineComponent, h, onUnmounted } = await import('vue');
	return { __esModule: true, default: defineComponent({
		props: ['src', 'host', 'token', 'simpleUi', 'hataskeyUi', 'sound'],
		setup(props, { expose }) {
			onUnmounted(linked.closeExternal);
			expose({ reloadTimeline: linked.refresh });
			return () => h('div', { id: 'external' }, [props.src, ' ', props.host]);
		},
	}) };
});
vi.mock('@/components/concrnt/ConcrntTimeline.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { __esModule: true, default: defineComponent({
		setup(_, { expose }) {
			expose({ reloadTimeline: linked.refresh, focusComposer: linked.compose });
			return () => h('div', { id: 'concrnt' });
		},
	}) };
});
vi.mock('@/accounts.js', () => ({ getAccountMenu: async () => [] }));
vi.mock('@/navbar.js', () => ({ navbarItemDef: { notifications: { to: '/my/notifications' }, drive: { to: '/my/drive' } } }));
vi.mock('@/page.js', () => ({ provideReactiveMetadata: vi.fn(), provideMetadataReceiver: vi.fn() }));
vi.mock('@/di.js', () => ({ DI: { router: Symbol() } }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	const currentRoute = ref({ path: '/' });
	const currentRef = ref({ _parsedRoute: { fullPath: '/' } });
	return { mainRouter: { currentRef, currentRoute, pushByPath: (path: string) => {
		currentRef.value = { _parsedRoute: { fullPath: path } };
		currentRoute.value = { path: path.replace(/\/chat\/user\/[^/?]+/, '/chat/user/:userId') };
	} } };
});
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	const s = {
		'simpleUi.hideBotsInTimeline': true, 'hataConsent.externalTl': true,
		'external.enabled': true, 'external.host': 'linked.example.test', 'external.token': 'token-fixture',
		'external.userId': '12', 'external.username': 'name', 'external.avatarUrl': null, 'external.enableOHTL': true, 'external.enableOLTL': true,
	};
	return { prefer: { s, r: Object.fromEntries(Object.entries(s).map(([key, value]) => [key, ref(value)])) } };
});
vi.mock('@/store.js', () => ({ store: { s: { tl: { filter: {} } } } }));
vi.mock('@/utility/ios-viewport-recovery.js', () => ({ attachIOSViewportRecovery: () => vi.fn() }));
vi.mock('@/utility/hatask-recap-status.js', () => ({ hataskRecapScreenVisible: () => false, loadHataskRecapStatus: vi.fn() }));
vi.mock('@/utility/hatask-recap-open.js', () => ({ openHataskRecap: vi.fn() }));
vi.mock('@/components/MkLaunchPad.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/hataskey3/Hk3RightPane.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: { mobile: Boolean, collapsible: Boolean, collapsed: Boolean }, emits: ['toggleCollapse'],
		setup: (props, { emit }) => () => h('div', { id: 'widgets', 'data-can-collapse': props.collapsible, 'data-closed': props.collapsed, onClick: () => emit('toggleCollapse') }),
	}) };
});
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		emits: ['closed', 'close', 'esc'],
		setup(_, { emit, expose, slots }) {
			expose({ close: () => emit('closed') });
			return () => h('div', { role: 'dialog' }, [slots.header?.(), slots.default?.()]);
		},
	}) };
});
vi.mock('@/components/hatagoes/HataLookPicker.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/RouterView.vue', () => ({
	default: {
		setup() {
			const incoming = inject(incomingThreadKey)!;
			const page = ref<HTMLElement | null>(null);
			useChatSettingsTools(page);
			return () => h('div', { ref: page, id: 'page' }, [
				h('nav', { 'data-hub-nav-head': '' }),
				h('div', { 'data-hub-bar': '', style: { height: '54px' } }),
				h('button', { id: 'received', onClick: () => incoming.note({
					id: 'n12', userId: 'other', text: '返信です', user: { username: 'riku' }, reply: { userId: 'me' },
				} as never) }),
				h('button', { id: 'private', onClick: () => incoming.note({
					id: 'n13', userId: 'other', text: '秘密', user: { username: 'riku' }, visibility: 'specified', visibleUserIds: ['me'],
				} as never) }),
				h('button', { id: 'unrelated', onClick: () => incoming.note({
					id: 'n12', userId: 'other', reply: { userId: 'another' },
				} as never) }),
				h('button', { id: 'direct', onClick: () => incoming.message({ id: 'bob', username: 'bob' } as never) }),
			]);
		},
	},
}));
vi.mock('./_common_/common.vue', () => ({ default: { render: () => null } }));
vi.mock('./_common_/common.js', () => ({ openInstanceMenu }));
vi.mock('./virtual/data/side-menu.js', () => ({ openSideMenuItem: openRoute }));
vi.mock('./chat/items.js', () => ({ addTimeline: vi.fn(), removeItem: remove, renameItem: rename }));
vi.mock('./chat/LayoutEditor.vue', () => ({ default: () => h('input', { type: 'checkbox' }) }));
vi.mock('./chat/TimelinePane.vue', async () => {
	const { defineComponent, h, ref } = await import('vue');
	return { default: defineComponent({
		props: ['item', 'saveReply'], emits: ['conversation', 'message'],
		setup(props, { emit, expose }) {
			const scroller = ref<HTMLElement>();
			expose({ focusTimeline: () => scroller.value?.focus() });
			return () => h('section', { id: 'timeline', tabindex: -1, ref: scroller }, [
				h('span', props.item.id),
				h('button', { id: 'reply', onClick: () => emit('conversation', { id: 'n12', visibility: 'public', text: '会議の続き', user: { username: 'riku' } }, true) }),
				h('button', { id: 'followers', onClick: () => emit('conversation', { id: 'private', text: '非公開の本文', cw: '非公開の注釈', visibility: 'followers', user: { username: 'riku' } }, false) }),
				h('button', { id: 'replyPrivate', onClick: () => emit('conversation', { id: 'n13', visibility: 'specified', user: { username: 'riku' } }, true) }),
				h('button', { id: 'sent', onClick: () => props.saveReply?.(props.item) }),
				h('button', { id: 'talk', onClick: () => emit('conversation', { id: 'n12', visibility: 'public', text: '会議の続き', user: { username: 'riku' } }, false) }),
				h('button', { id: 'dm', onClick: () => emit('message', { id: 'bob', username: 'bob', host: null }) }),
			]);
		},
	}) };
});
vi.mock('./chat/session.js', async () => {
	const { ref } = await import('vue');
	const { createHighlights } = await import('./chat/highlight.js');
	return { createChatSession: () => ({ unread: new Map(), pendingReply: ref(null), highlights: createHighlights() }) };
});
vi.mock('./chat/workspace.js', async () => {
	const { computed, ref } = await import('vue');
	const { importChatLayout, visibleItems } = await import('./chat/layout-model.js');
	const layout = ref(importChatLayout([{ id: 'notifications' }, { id: 'drive' }], [{ id: 'home' }, { id: 'local' }], false, false));
	return {
		workspace: layout, themeVars: ref({}), chatTheme: ref('night'), chatLook: ref('night'), motion: ref(false), themeSaving: ref(false), saveTheme: vi.fn(),
		layoutError: ref(''), ensureWorkspace: vi.fn(), label: (item: { id: string; name?: string }) => item.id === 'hatabo' ? 'HATabo' : item.name || item.id,
		icon: () => 'ti', updateItem: update, editWorkspace: vi.fn((callback: (value: typeof layout.value) => void) => callback(layout.value)),
		timelineItems: computed(() => visibleItems(layout.value.timelines)), threadItems: computed(() => visibleItems(layout.value.threads)),
		menuItems: computed(() => visibleItems(layout.value.menu).filter(item => item.id !== 'hatabo' || access.policies.canUseHatabo)),
	};
});

let root: HTMLElement;
let app: ReturnType<typeof createApp>;
let previousWidth: number;
const path = () => mainRouter.currentRef.value._parsedRoute.fullPath;

function button(label: string) {
	return Array.from(root.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
}

function click(id: string) {
	root.querySelector<HTMLButtonElement>(id)!.click();
}

async function choose(trigger: string, action: 'here' | 'save') {
	click(trigger);
	await nextTick();
	const choices = root.querySelectorAll<HTMLButtonElement>('[role=dialog] button');
	expect(choices).toHaveLength(2);
	for (const option of choices) expect(option.querySelector('small')?.textContent).toBeTruthy();
	choices[action === 'here' ? 0 : 1].click();
	await nextTick();
}

function fillThreads() {
	workspace.value!.threads = Array.from({ length: 500 }, (_, n) => ({ id: 'note:old' + n, name: '保存済み' + n, pinned: false, visible: n === 0 }));
}

async function mount(width = 1300) {
	vi.stubGlobal('innerWidth', width);
	app = createApp(CodeUi);
	app.component('MkAvatar', () => h('span'));
	app.component('MkLoading', () => h('span'));
	app.mount(root);
	await nextTick();
}

beforeEach(() => {
	previousWidth = window.innerWidth;
	vi.clearAllMocks();
	linked.registerPostFormInterceptor.mockReturnValue(linked.release);
	openRoute.mockImplementation(({ menuId }, _event, go) => {
		if (menuId === 'hatabo') go('/hatabo');
	});
	mainRouter.pushByPath('/');
	access.isAdmin = access.isModerator = false;
	access.policies.canUseHatabo = true;
	layoutError.value = '';
	workspace.value!.threads = [];
	root = window.document.createElement('div');
	window.document.body.append(root);
});
afterEach(() => {
	app?.unmount();
	root.remove();
	vi.unstubAllGlobals();
	expect(window.innerWidth).toBe(previousWidth);
});

describe('UI Cのサイドメニューと切り替え', () => {
	it('連携先は専用の画面・更新・新規投稿を使い、ローカルのノートや返信先と混ぜない', async () => {
		await mount();
		for (const id of ['ohtl', 'oltl', 'ctl']) {
			button(id)!.click();
			await vi.waitFor(() => {
				if (id === 'ctl') expect(root.querySelector('#concrnt')).not.toBeNull();
				else expect(root.querySelector('#external')?.textContent).toBe(id + ' linked.example.test');
			});
			expect(root.querySelector('#timeline')).toBeNull();
			expect(button(id)!.getAttribute('aria-current')).toBe('page');
			const intercept = linked.registerPostFormInterceptor.mock.calls.at(-1)![0];
			expect(intercept({ reply: { id: 'local' } })).toBe(false);
			expect(intercept({})).toBe(true);
			button(i18n.ts._hata._uiC.refresh)!.click();
			if (id === 'ctl') {
				expect(root.querySelector('#external')).toBeNull();
				expect(linked.compose).toHaveBeenCalledOnce();
			} else {
				expect(root.innerHTML).not.toContain('token-fixture');
				expect(postDirect).toHaveBeenCalledWith({ initialUseExternalAccount: true });
			}
		}
		button('home')!.click();
		await nextTick();
		expect(root.querySelector('#concrnt')).toBeNull();
		expect(root.querySelector('#timeline')).not.toBeNull();
		expect(linked.refresh).toHaveBeenCalledTimes(3);
		expect(linked.release).toHaveBeenCalledTimes(3);
		expect(postDirect).toHaveBeenCalledTimes(2);
	});

	it('連携先や認証情報を変更したら、以前の購読を破棄して再接続する', async () => {
		await mount();
		button('ohtl')!.click();
		await vi.waitFor(() => expect(root.querySelector('#external')).not.toBeNull());
		const host = prefer.r['external.host'];
		const token = prefer.r['external.token'];
		try {
			token.value = 'new-fixture';
			await vi.waitFor(() => expect(linked.closeExternal).toHaveBeenCalledOnce());
			expect(root.innerHTML).not.toContain('new-fixture');
			host.value = 'other.example.test';
			await vi.waitFor(() => expect(root.querySelector('#external')?.textContent).toBe('ohtl other.example.test'));
			expect(linked.closeExternal).toHaveBeenCalledTimes(2);
		} finally {
			host.value = prefer.s['external.host'];
			token.value = prefer.s['external.token'];
		}
	});

	it('タイムライン、機能、スレッドの順で独立して開閉できる', async () => {
		await mount();
		const sections = Array.from(root.querySelectorAll('nav section'));
		expect(sections.map(section => section.getAttribute('aria-label'))).toEqual(['タイムライン', '機能', 'スレッド']);
		expect(sections[0].contains(button('home')!)).toBe(true);
		expect(sections[1].contains(button('HATabo')!)).toBe(true);
		button('機能')!.click();
		await nextTick();
		expect(button('HATabo')).toBeUndefined();
		expect(button('home')).toBeDefined();
	});
	it('左メニューの表示スイッチにフォーカスがあっても Escape で編集を閉じる', async () => {
		await mount();
		button(i18n.ts._hata._uiC.editMenu)!.click();
		await nextTick();
		const input = root.querySelector<HTMLInputElement>('[role=dialog] input[type=checkbox]')!;
		input.focus();
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(root.querySelector('[role=dialog]')).toBeNull();
	});
	it('サーバー名はメニューとして動き、権限のないコンパネは表示しない', async () => {
		await mount();
		button('My Hataskey')!.click();
		expect(openInstanceMenu).toHaveBeenCalledOnce();
		expect(button(i18n.ts._hata._hataskeyUi3.controlPanel)).toBeUndefined();
		expect(root.querySelector('#widgets')).not.toBeNull();
		expect(button('home')!.getAttribute('aria-current')).toBe('page');
		button('local')!.click();
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('local');
		expect(root.querySelector('main h1')?.textContent).toBe('local');
	});
	it('ロールでHATaboを隠し、モデレーターにコンパネを表示する', async () => {
		access.isModerator = true;
		access.policies.canUseHatabo = false;
		await mount();
		expect(button('HATabo')).toBeUndefined();
		button(i18n.ts._hata._hataskeyUi3.controlPanel)!.click();
		await nextTick();
		expect(path()).toBe('/admin');
		expect(root.querySelector('#page')).not.toBeNull();
	});
	it.each([390, 995])('幅 %i で Hatask 本体だけは専用のバーに任せ、遷移後は操作バーを戻す', async width => {
		await mount(width);
		const header = () => root.querySelector('main > header');
		expect(header()).not.toBeNull();
		for (const route of ['/hatask', '/hatask?tab=garden', '/hatask?view=apps', '/hatagoes']) {
			mainRouter.pushByPath(hatagoesInternalPath(route) ?? route);
			await nextTick();
			expect(root.querySelector('#page')).not.toBeNull();
			expect(header()).toBeNull();
		}
		for (const route of ['/hatask/emotion-analysis', '/admin/hatask', '/hatabo', '/']) {
			mainRouter.pushByPath(route);
			await nextTick();
			expect(header()).not.toBeNull();
		}
	});
	it.each([390, 995])('幅 %i で設定画面では UI C のタイトルバーを隠し、遷移後は戻す', async width => {
		await mount(width);
		const header = () => root.querySelector('main > header');
		expect(header()).not.toBeNull();
		for (const route of ['/settings', '/settings/look/theme', '/settings/link/external']) {
			mainRouter.pushByPath(route);
			await nextTick();
			expect(root.querySelector('#page')).not.toBeNull();
			expect(header()).toBeNull();
		}
		for (const route of ['/hatabo', '/']) {
			mainRouter.pushByPath(route);
			await nextTick();
			expect(header()).not.toBeNull();
		}
	});
	it('スマホの設定からメニューとウィジェットを開ける', async () => {
		const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(54);
		try {
			await mount(390);
			mainRouter.pushByPath('/settings');
			await nextTick();
			await nextTick();
			const bar = root.querySelector('[data-hub-bar]')!;
			expect(bar.querySelector('[data-chat-menu]')).not.toBeNull();
			expect(bar.querySelector('[data-chat-widgets]')).not.toBeNull();
		} finally {
			height.mockRestore();
		}
		await nextTick();
		const trigger = button(i18n.ts._hata._hatasabaUi._simple.expandMenu)!;
		trigger.click();
		await nextTick();
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		button(i18n.ts._hata._uiC.showWidgets)!.click();
		await nextTick();
		expect(root.querySelector('#widgets')).not.toBeNull();
	});

	it('設定画面を開いても右ウィジェットは自動で閉じない', async () => {
		setRightWidgetsCollapsed(false);
		await mount(1200);
		expect(root.querySelector<HTMLElement>('#widgets')!.dataset.closed).toBe('false');
		mainRouter.pushByPath('/settings');
		await nextTick();
		expect(root.querySelector('main > header')).toBeNull();
		expect(root.querySelector<HTMLElement>('#widgets')!.dataset.closed).toBe('false');
	});
	it.each(['#dm', '#reply', '#talk'])('%s の説明は文や句を途中で分けずに折り返せる', async trigger => {
		await mount(320);
		click(trigger);
		await nextTick();
		const descriptions = root.querySelectorAll('[role=dialog] button small');
		expect(descriptions).toHaveLength(2);
		for (const description of descriptions) {
			expect(description.children).toHaveLength(2);
			for (const phrase of description.children) expect(phrase.textContent).toMatch(/.{5,}[。、]$/);
		}
	});
	it('独立ページからタイムラインへ戻り、タブの表示を維持する', async () => {
		await mount();
		button('local')!.click();
		await nextTick();
		button('HATabo')!.click();
		await nextTick();
		expect(path()).toBe('/hatabo');
		expect(root.querySelector('#page')).not.toBeNull();
		expect(root.querySelector('#timeline')).toBeNull();
		button(i18n.ts._hata._uiC.back)!.click();
		await nextTick();
		expect(path()).toBe('/');
		expect(root.querySelector('#timeline')!.textContent).toBe('local');
	});
	it('今ここでの会話は保存せず、選択したノートだけを一覧に残す', async () => {
		await mount();
		await choose('#talk', 'here');
		await vi.waitFor(() => expect(root.querySelector('#timeline')?.textContent).toBe('note:n12'), { interval: 5 });
		expect(workspace.value!.threads).toEqual([]);
		button(i18n.ts._hata._uiC.back)!.click();
		await nextTick();
		await choose('#talk', 'save');
		await vi.waitFor(() => expect(button('会議の続き')).toBeDefined(), { interval: 5 });
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:n12', name: '会議の続き' }]);
		button('会議の続き ' + i18n.ts.options)!.click();
		const items = popupMenu.mock.calls[0][0];
		expect(items[0].text).toBe(i18n.ts.rename);
		expect(items).toHaveLength(2);
		expect(items[1].danger).toBe(true);
		items[0].action();
		items[1].action();
		expect(rename).toHaveBeenCalledWith('threads', expect.objectContaining({ id: 'note:n12' }));
		expect(remove).toHaveBeenCalledWith('threads', expect.objectContaining({ id: 'note:n12' }));
	});
	it('DMは専用ページへ移動し、保存を選んだときだけスレッド化する', async () => {
		await mount();
		await choose('#dm', 'here');
		await vi.waitFor(() => expect(path()).toBe('/chat/user/bob'), { interval: 5 });
		expect(workspace.value!.threads).toEqual([]);
		button('home')!.click();
		await nextTick();
		await choose('#dm', 'save');
		await vi.waitFor(() => expect(path()).toBe('/chat/user/bob'), { interval: 5 });
		expect(workspace.value!.threads).toMatchObject([{ id: 'dm:bob' }]);
		expect(button('@bob')!.getAttribute('aria-current')).toBe('page');
	});
	it('ここで返信するとタイムラインを切り替えず、宛先指定では標準フォームを開く', async () => {
		await mount();
		await choose('#reply', 'here');
		expect(post).toHaveBeenCalledWith(expect.objectContaining({ reply: expect.objectContaining({ id: 'n12' }) }));
		expect(root.querySelector('#timeline')?.textContent).toBe('home');
		await choose('#replyPrivate', 'here');
		expect(postDirect).toHaveBeenCalledOnce();
		expect(workspace.value!.threads).toEqual([]);
	});
	it('返信前にタイムラインや別ページへ移動すると仮スレッドが消える', async () => {
		await mount();
		await choose('#reply', 'save');
		expect(button('会議の続き')!.getAttribute('aria-current')).toBe('page');
		expect(workspace.value!.threads).toEqual([]);
		button('local')!.click();
		await nextTick();
		expect(button('会議の続き')).toBeUndefined();
		await choose('#reply', 'save');
		button('HATabo')!.click();
		await nextTick();
		expect(button('会議の続き')).toBeUndefined();
		button(i18n.ts._hata._uiC.back)!.click();
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('local');
		expect(workspace.value!.threads).toEqual([]);
	});
	it('送信成功で保存し、既存のスレッドは未送信でも削除や改名をしない', async () => {
		await mount();
		await choose('#reply', 'save');
		click('#sent');
		await nextTick();
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:n12', name: '会議の続き' }]);
		workspace.value!.threads[0].name = '変更後';
		button('home')!.click();
		await nextTick();
		await choose('#reply', 'save');
		button('local')!.click();
		await nextTick();
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:n12', name: '変更後' }]);
	});
	it('自分宛ての返信・ダイレクトノートの詳細だけをスレッドとして開く', async () => {
		await mount();
		mainRouter.pushByPath('/notes/n12');
		await nextTick();
		click('#unrelated');
		click('#private');
		await nextTick();
		expect(workspace.value!.threads).toEqual([]);
		click('#received');
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('note:n12');
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:n12' }]);
		mainRouter.pushByPath('/notes/n13');
		await nextTick();
		click('#private');
		await nextTick();
		expect(workspace.value!.threads[0]).toMatchObject({ id: 'note:n13', name: '@riku' });
		expect(root.textContent).not.toContain('秘密');
	});
	it('受信DMは実際のURLからスレッドを開き、明示的に選んだ「ここで」は尊重する', async () => {
		await mount();
		await choose('#dm', 'here');
		click('#direct');
		await nextTick();
		expect(workspace.value!.threads).toEqual([]);
		mainRouter.pushByPath('/chat');
		await nextTick();
		mainRouter.pushByPath('/chat/user/bob?from=history');
		await nextTick();
		click('#direct');
		click('#direct');
		await nextTick();
		expect(workspace.value!.threads).toMatchObject([{ id: 'dm:bob', name: '@bob' }]);
		expect(button('@bob')?.getAttribute('aria-current')).toBe('page');
	});
	it('満杯でも「ここで」は使え、整理の後は同じ会話の保存を選び直せる', async () => {
		fillThreads();
		await mount();
		await choose('#talk', 'here');
		expect(root.querySelector('#timeline')?.textContent).toBe('note:n12');
		button(i18n.ts._hata._uiC.back)!.click();
		await nextTick();
		click('#talk');
		await nextTick();
		expect(root.querySelector('[role=dialog]')?.textContent).toContain('500');
		root.querySelectorAll<HTMLButtonElement>('[role=dialog] button')[1].click();
		await nextTick();
		expect(root.querySelector('[role=dialog] input')).not.toBeNull();
		workspace.value!.threads.pop();
		root.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(root.querySelector('[role=dialog]')?.textContent).toContain('会議の続き');
		root.querySelectorAll<HTMLButtonElement>('[role=dialog] button')[1].click();
		await nextTick();
		expect(workspace.value!.threads).toHaveLength(500);
		expect(workspace.value!.threads[0].id).toBe('note:n12');
	});

	it.each(['network', 'UI_C_CONFLICT'])('返信成功後にスレッドの保存が%sで失敗したら一覧への保存だけ再試行する', async code => {
		await mount();
		await choose('#reply', 'save');
		vi.mocked(editWorkspace).mockImplementationOnce(async () => {
			layoutError.value = code;
			throw Object.assign(new Error(code), { code });
		});
		click('#sent');
		await nextTick();
		await nextTick();
		expect(workspace.value!.threads).toEqual([]);
		expect(root.querySelector('#timeline')?.textContent).toBe('note:n12');
		expect(button(i18n.ts.retry)).toBeUndefined();
		expect(button(i18n.ts.save)).toBeDefined();
		button(i18n.ts.save)!.click();
		await nextTick();
		await nextTick();
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:n12' }]);
		expect(root.querySelector('[role=status]')).toBeNull();
		expect(post).not.toHaveBeenCalled();
		expect(postDirect).not.toHaveBeenCalled();
	});

	it('会話の保存を再試行中もボタンに留まり、失敗後も操作でき、成功後は会話に戻る', async () => {
		await mount(320);
		await choose('#reply', 'save');
		vi.mocked(editWorkspace).mockRejectedValueOnce(new TypeError('offline'));
		click('#sent');
		await nextTick();
		await nextTick();
		const save = button(i18n.ts.save)!;
		const waiting = Promise.withResolvers<void>();
		vi.mocked(editWorkspace).mockReturnValueOnce(waiting.promise);
		save.focus();
		save.click();
		await nextTick();
		expect(save.disabled).toBe(false);
		expect(save.getAttribute('aria-disabled')).toBe('true');
		save.click();
		expect(editWorkspace).toHaveBeenCalledTimes(2);
		waiting.reject(new TypeError('offline'));
		await nextTick();
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(save);
		expect(save.getAttribute('aria-disabled')).not.toBe('true');
		save.click();
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(root.querySelector('#timeline'));
		expect(post).not.toHaveBeenCalled();
	});

	it('一覧の保存中に別の操作へ進んだときはフォーカスを奪わない', async () => {
		await mount();
		await choose('#reply', 'save');
		vi.mocked(editWorkspace).mockRejectedValueOnce(new TypeError('offline'));
		click('#sent');
		await nextTick();
		await nextTick();
		const save = button(i18n.ts.save)!;
		save.focus();
		save.click();
		const other = root.querySelector<HTMLButtonElement>('#talk')!;
		other.focus();
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(other);
		expect(button(i18n.ts.save)).toBeUndefined();
	});

	it('通信中に別の画面へ移動したら、遅れた保存失敗で元の会話へ戻らない', async () => {
		await mount();
		await choose('#reply', 'save');
		const waiting = Promise.withResolvers<void>();
		vi.mocked(editWorkspace).mockReturnValueOnce(waiting.promise);
		click('#sent');
		button('local')!.click();
		await nextTick();
		waiting.reject(new TypeError('offline'));
		await nextTick();
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('local');
		expect(button(i18n.ts.save)).toBeUndefined();
		expect(post).not.toHaveBeenCalled();
	});

	it('返信後に満杯でも、再送せずに一覧への保存だけをやり直せる', async () => {
		await mount();
		await choose('#reply', 'save');
		fillThreads();
		click('#sent');
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('note:n12');
		expect(root.querySelector('[role=status]')?.textContent).toContain('500');
		expect(workspace.value!.threads).toHaveLength(500);
		workspace.value!.threads.pop();
		await nextTick();
		button(i18n.ts.save)!.click();
		await nextTick();
		expect(workspace.value!.threads[0].id).toBe('note:n12');
		expect(root.querySelector('[role=status]')).toBeNull();
		expect(post).not.toHaveBeenCalled();
	});

	it('上限で受信したDMと返信は表示を続け、既存の会話を削除しない', async () => {
		fillThreads();
		await mount();
		mainRouter.pushByPath('/chat/user/bob');
		await nextTick();
		click('#direct');
		await nextTick();
		expect(path()).toBe('/chat/user/bob');
		expect(root.querySelector('[role=status]')?.textContent).toContain('500');
		mainRouter.pushByPath('/notes/n12');
		await nextTick();
		click('#received');
		await nextTick();
		expect(root.querySelector('#timeline')?.textContent).toBe('note:n12');
		expect(root.querySelector('[role=status]')?.textContent).toContain('500');
		expect(workspace.value!.threads.at(-1)?.id).toBe('note:old499');
		button('home')!.click();
		await nextTick();
		expect(root.querySelector('[role=status]')).toBeNull();
	});

	it('フォロワー限定の会話では本文もCWも自動のスレッド名や選択画面に使わない', async () => {
		await mount();
		click('#followers');
		await nextTick();
		expect(root.textContent).not.toContain('非公開');
		root.querySelectorAll<HTMLButtonElement>('[role=dialog] button')[1].click();
		await nextTick();
		expect(workspace.value!.threads).toMatchObject([{ id: 'note:private', name: '@riku' }]);
	});

	it('広い画面ではメニューを開閉した後も、次の開閉ボタンにフォーカスを移す', async () => {
		await mount();
		const labels = i18n.ts._hata._hatasabaUi._simple;
		const collapse = button(labels.collapseMenu)!;
		collapse.focus();
		collapse.click();
		await nextTick();
		await nextTick();
		const expand = button(labels.expandMenu)!;
		expect(window.document.activeElement).toBe(expand);
		expand.click();
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(collapse);
	});

	it('右のウィジェットの開閉は Hataskey UI と同じ設定に残し、HataGoes では閉じて始める', async () => {
		setRightWidgetsCollapsed(false);
		try {
			await mount();
			const closed = () => root.querySelector<HTMLElement>('#widgets')!.dataset.closed;
			expect(closed()).toBe('false');
			click('#widgets');
			await nextTick();
			expect(closed()).toBe('true');
			expect(rightWidgetsCollapsed.value).toBe(true);
			click('#widgets');
			mainRouter.pushByPath('/hatagoes');
			await nextTick();
			expect(closed()).toBe('true');
			click('#widgets');
			await nextTick();
			expect(closed()).toBe('false');
			click('#widgets');
			await nextTick();
			expect(rightWidgetsCollapsed.value).toBe(false);
			mainRouter.pushByPath('/');
			await nextTick();
			expect(closed()).toBe('false');
		} finally {
			setRightWidgetsCollapsed(false);
		}
	});

	it('小さい画面の引き出しは、広い画面で閉じていても中身を出す', async () => {
		setRightWidgetsCollapsed(true);
		try {
			await mount(360);
			button(i18n.ts._hata._uiC.showWidgets)!.click();
			await nextTick();
			const pane = root.querySelector<HTMLElement>('#widgets')!;
			expect(pane.dataset.canCollapse).toBe('false');
			expect(pane.dataset.closed).toBe('false');
		} finally {
			setRightWidgetsCollapsed(false);
		}
	});

	it('小さい画面では左右のメニューを同時に表示せず、Escで閉じてフォーカスを戻す', async () => {
		await mount(360);
		const trigger = button(i18n.ts._hata._hatasabaUi._simple.expandMenu)!;
		expect(root.querySelector('#widgets')).toBeNull();
		trigger.click();
		await nextTick();
		expect(root.querySelector('main')!.hasAttribute('inert')).toBe(true);
		root.firstElementChild!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await nextTick();
		await nextTick();
		expect(window.document.activeElement).toBe(trigger);
		button(i18n.ts._hata._uiC.showWidgets)!.click();
		await nextTick();
		expect(root.querySelector('#widgets')).not.toBeNull();
		expect(root.querySelector('[data-open]')!.getAttribute('data-open')).toBe('false');
	});
});
