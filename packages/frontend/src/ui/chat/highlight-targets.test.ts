/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createHighlights } from './highlight.js';
import { featureOption, resolveHighlight } from './highlight-targets.js';
import FeatureCallout from './FeatureCallout.vue';

const state = vi.hoisted(() => ({
	user: { policies: { canUseUiC: true, canUseHatabo: true, canAccessHataFeed: true, canUseMascot: true } },
	recap: false,
}));
vi.mock('@/i.js', () => ({ $i: state.user }));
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
describe('UI C の機能ハイライト', () => {
	it('表示しない設定、取得前、未知の機能は何も表示しない', () => {
		expect(resolveHighlight(undefined, vi.fn())).toBeUndefined();
		expect(resolveHighlight({ target: 'off', text: 'お知らせ' }, vi.fn())).toBeUndefined();
		expect(featureOption('unknown' as never)).toBeUndefined();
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
