/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, effectScope, h, nextTick, ref } from 'vue';
import { configuredHighlight, createHighlights } from './highlight.js';
import { useSidebarHighlight } from './use-sidebar-highlight.js';
import { featureOption, resolveHighlight } from './highlight-targets.js';
import FeatureCallout from './FeatureCallout.vue';

const state = vi.hoisted(() => ({
	user: { id: 'alice', policies: { canUseUiC: true, canUseHatabo: true, canAccessHataFeed: true, canUseMascot: true } },
	api: vi.fn(),
	recap: false,
}));
vi.mock('@/i.js', () => ({ $i: state.user }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: state.api }));
vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: { close: '閉じる', settings: '設定', _hata: { _uiC: { recap: 'ふり返り' }, _hatask: { _catalog: { flowers: 'お花', hatafeedHome: 'ホーム', mascot: 'マスコット' } } } },
		tsx: { _hata: { _uiC: { highlightPlaceholder: ({ name }: { name: string }) => name + ' を使う' } } },
	},
}));
vi.mock('@/utility/hatask-recap-status.js', () => ({
	hataskRecapScreenVisible: () => state.recap,
	loadHataskRecapStatus: vi.fn(),
}));
vi.mock('@/navbar.js', () => ({ navbarItemDef: {
	hatabo: { title: 'HATabo', to: '/hatabo', icon: 'ti ti-sparkles' },
	drive: { title: 'ドライブ', to: '/my/drive', icon: 'ti ti-cloud' },
	chat: { title: 'チャット', to: '/chat', show: false },
} }));

beforeEach(() => {
	state.recap = false;
	Object.assign(state.user.policies, { canUseUiC: true, canUseHatabo: true, canAccessHataFeed: true, canUseMascot: true });
});

describe('UI C 左メニューでの表示期間と端末ごとの一度きりの表示', () => {
	const start = Date.parse('2026-12-16T10:00:00Z');
	const config = { target: 'drive', text: '案内', startsAt: new Date(start).toISOString(), endsAt: new Date(start + 10000).toISOString() } as const;
	const key = 'hataUiCHighlight:drive';
	const scopes: ReturnType<typeof effectScope>[] = [];

	function mount(open = ref(true)) {
		const scope = effectScope();
		scopes.push(scope);
		return scope.run(() => useSidebarHighlight(createHighlights(), () => open.value, vi.fn()))!;
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(start);
		configuredHighlight.value = config;
		state.api.mockReset();
	});
	afterEach(() => {
		for (const scope of scopes.splice(0)) scope.stop();
		configuredHighlight.value = undefined;
		window.localStorage.removeItem(key);
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	it('閉じたメニューや未表示の案内は消費せず、見たら閉じる前の再読み込みでも出さない', async () => {
		const open = ref(false);
		const first = mount(open);
		expect(first.highlight.value).toBeUndefined();
		open.value = true;
		await nextTick();
		expect(first.highlight.value?.title).toBe('ドライブ');
		expect(window.localStorage.getItem(key)).toBeNull();
		first.shown();
		expect(first.highlight.value?.text).toBe('案内');
		expect(window.localStorage.getItem(key)).toBe(config.startsAt);
		scopes.pop()!.stop();
		const reload = mount();
		expect(reload.highlight.value).toBeUndefined();
		configuredHighlight.value = { ...config, text: '訂正', endsAt: new Date(start + 30000).toISOString() };
		await nextTick();
		expect(reload.highlight.value).toBeUndefined();
		configuredHighlight.value = { ...config, startsAt: new Date(start + 2000).toISOString() };
		await vi.advanceTimersByTimeAsync(2000);
		expect(reload.highlight.value?.title).toBe('ドライブ');
		await vi.advanceTimersByTimeAsync(8000);
		expect(reload.highlight.value).toBeUndefined();
	});
	it('一度見た端末ではアカウントを切り替えても再表示せず、別の端末では表示する', () => {
		const original = state.user.id;
		try {
			const first = mount();
			first.shown();
			scopes.pop()!.stop();
			state.user.id = 'other';
			expect(mount().highlight.value).toBeUndefined();
			scopes.pop()!.stop();
			window.localStorage.removeItem(key);
			expect(mount().highlight.value?.title).toBe('ドライブ');
		} finally {
			state.user.id = original;
		}
	});
	it('予約時刻に再取得し、別タブでの表示や期間の終了で取り下げる', async () => {
		vi.setSystemTime(start - 1000);
		configuredHighlight.value = { target: 'off', text: '', startsAt: config.startsAt };
		state.api.mockResolvedValueOnce({ highlight: config });
		const sidebar = mount();
		await vi.advanceTimersByTimeAsync(999);
		expect(state.api).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(state.api).toHaveBeenCalledExactlyOnceWith('hata/ui-c/get', {});
		expect(sidebar.highlight.value?.title).toBe('ドライブ');
		window.dispatchEvent(new StorageEvent('storage', { key, newValue: config.startsAt }));
		expect(sidebar.highlight.value).toBeUndefined();
		scopes.pop()!.stop();
		expect(vi.getTimerCount()).toBe(0);
	});
	it('権限がない場合と期間のない旧設定は表示しない', async () => {
		state.user.policies.canUseUiC = false;
		const sidebar = mount();
		expect(sidebar.highlight.value).toBeUndefined();
		sidebar.shown();
		expect(window.localStorage.getItem(key)).toBeNull();
		state.user.policies.canUseUiC = true;
		configuredHighlight.value = { target: 'drive', text: '旧版' };
		await nextTick();
		expect(sidebar.highlight.value).toBeUndefined();
	});
	it('実際に表示領域に入り、タブが見えているときだけ表示を記録する', () => {
		let notify!: (entries: Partial<IntersectionObserverEntry>[]) => void;
		const disconnect = vi.fn();
		vi.stubGlobal('IntersectionObserver', class {
			constructor(callback: typeof notify) { notify = callback; }
			observe() {}
			disconnect = disconnect;
		});
		const sidebar = mount();
		const root = window.document.createElement('div');
		window.document.body.append(root);
		const app = createApp({ render: () => h(FeatureCallout, { title: 'ドライブ', text: '案内', onShown: sidebar.shown }) });
		app.mount(root);
		try {
			notify([{ isIntersecting: false, intersectionRatio: 0 }]);
			expect(window.localStorage.getItem(key)).toBeNull();
			Object.defineProperty(window.document, 'hidden', { configurable: true, value: true });
			notify([{ isIntersecting: true, intersectionRatio: 1 }]);
			expect(window.localStorage.getItem(key)).toBeNull();
			Object.defineProperty(window.document, 'hidden', { configurable: true, value: false });
			window.document.dispatchEvent(new Event('visibilitychange'));
			expect(window.localStorage.getItem(key)).toBe(config.startsAt);
			expect(disconnect).toHaveBeenCalledOnce();
		} finally {
			Reflect.deleteProperty(window.document, 'hidden');
			app.unmount();
			root.remove();
		}
	});
});

describe('UI C の機能ハイライト', () => {
	it('表示しない設定、取得前、未知の機能は何も表示しない', () => {
		expect(resolveHighlight(undefined, vi.fn())).toBeUndefined();
		expect(resolveHighlight({ target: 'off', text: 'お知らせ' }, vi.fn())).toBeUndefined();
		expect(featureOption('unknown' as never)).toBeUndefined();
	});
	it('ナビから消したグループは、保存済みの案内が指していても出さず、開きもしない', () => {
		const go = vi.fn();
		expect(featureOption('groups')).toBeUndefined();
		expect(resolveHighlight({ target: 'groups', text: 'グループを作ろう' }, go)).toBeUndefined();
		expect(go).not.toHaveBeenCalled();
	});
	it('Recap は対象者だけに表示し、空欄時は従来の翻訳を使う', () => {
		const recap = resolveHighlight({ target: 'hatask.recap', text: '' }, vi.fn())!;
		expect(recap.text).toBe('ふり返り');
		expect(recap.active?.()).toBe(false);
		state.recap = true;
		expect(recap.active?.()).toBe(true);
	});
	it.each([
		['hatabo', 'canUseHatabo'], ['hatafeed.home', 'canAccessHataFeed'],
		['hatask.mascot', 'canUseMascot'], ['drive', 'canUseUiC'],
	] as const)('権限を失ったら %s を開けない', async (target, policy) => {
		const go = vi.fn();
		const feature = resolveHighlight({ target, text: '紹介' }, go)!;
		expect(feature.active?.()).toBe(true);
		state.user.policies[policy] = false;
		expect(feature.active?.()).toBe(false);
		await feature.open();
		expect(go).not.toHaveBeenCalled();
	});
	it('ナビ側で非表示なら案内しない。閉じたら同じ文面の再登録でも再表示しない', async () => {
		const go = vi.fn();
		const features = createHighlights();
		features.add(resolveHighlight({ target: 'chat', text: '読もう' }, go)!);
		expect(features.current.value).toBeUndefined();
		const add = (text: string) => features.add(resolveHighlight({ target: 'drive', text }, go)!);
		add('写真を整理');
		await features.current.value?.open();
		expect(go).toHaveBeenCalledWith('/my/drive');
		features.dismiss();
		add('写真を整理');
		expect(features.current.value).toBeUndefined();
		add('容量を確認');
		expect(features.current.value?.text).toBe('容量を確認');
	});
	it('入力文を通常テキストとして描画し、機能の移動先だけを開く', async () => {
		const go = vi.fn();
		const text = '<b>みんなの花壇</b>\n雫を入れよう';
		const feature = resolveHighlight({ target: 'hatask.garden', text }, go)!;
		const root = window.document.createElement('div');
		const app = createApp({ render: () => h(FeatureCallout, { title: feature.title, icon: feature.icon, text, onOpen: () => { void feature.open(); } }) });
		app.mount(root);
		try {
			expect(root.textContent).toContain(text);
			expect(root.querySelector('b')).toBeNull();
			root.querySelector('button')!.click();
			await nextTick();
			expect(go).toHaveBeenCalledWith('/hatask?tab=garden');
		} finally {
			app.unmount();
		}
	});
});
