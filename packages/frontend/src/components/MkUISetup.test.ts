/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { App } from 'vue';
import MkUISetup from './MkUISetup.vue';
import { setActiveUi } from '@/utility/active-ui.js';

const leave = vi.hoisted(() => ({ before: vi.fn(async () => true) }));
const state = vi.hoisted(() => ({
	policies: { canUseUiC: true },
	storage: new Map<string, string>(),
	prefer: { s: { animation: true, useBlurEffect: true, useBlurEffectForModal: true } },
}));

vi.mock('@/i.js', () => ({ $i: { policies: state.policies } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: {
	getItem: (key: string) => state.storage.get(key) ?? null,
	setItem: (key: string, value: string) => state.storage.set(key, value),
} }));
vi.mock('@/settings/settle-staged.js', () => ({ settleBeforeReload: leave.before }));
vi.mock('@/preferences.js', () => ({ prefer: state.prefer }));
vi.mock('@/i18n.js', () => ({ i18n: {
	ts: {
		close: '閉じる', recommended: '推奨', inUse: '使用中', goBack: '戻る',
		_hata: { _uiSetup: {
			title: 'UIを切り替える', hint: '使いたいUIを選んで切り替え', standardDescription: 'HataskeyのデフォルトUIで、使う楽しさを追求します',
			uiCDescription: 'C（Code）では、タイムラインを会話のように読みながら、操作の進み具合を確認できます。',
			ui3Description: '美しさと利便性を追求、S(Special)な体験を', uiVDescription: '空中庭園から街を眺めたり、焚き火を囲んだり。V(Virtual)な体験を',
			otherUis: 'その他のUI', conflictNote: '競合する場合があります',
			notRecommended: '非推奨', legacyDeck: '従来のデッキUI', deprecatedWarning: 'このUIは非推奨です。',
			switchAction: '切り替える',
		}, _uiC: { unavailable: 'このロールでは利用できません' }, _uiV: { switchNotice: { title: 'Hataskey UI V に切り替えますか？', body: 'はじめて開くときは、時間がかかります。' } } },
	},
	tsx: { _hata: { _uiSetup: { switchConfirm: ({ ui }: { ui: string }) => `${ui} に切り替えますか？` } } },
} }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: { disableBgBlur: Boolean },
		emits: ['click', 'esc', 'closed'],
		setup(props, { slots, emit, expose }) {
			expose({ close: () => emit('closed') });
			return () => h('div', { 'data-modal': true, 'data-disable-bg-blur': String(props.disableBgBlur), onKeydown: (event: KeyboardEvent) => {
				if (event.key === 'Escape') emit('esc', event);
			} }, slots.default?.());
		},
	}) };
});

describe('UI切り替えモーダル', () => {
	let app: App | undefined;
	let host: HTMLDivElement;
	let closed: ReturnType<typeof vi.fn>;
	let reload: ReturnType<typeof vi.spyOn>;
	let assign: ReturnType<typeof vi.spyOn>;
	let finishExit: () => void;
	let cancelExit: ReturnType<typeof vi.fn>;
	let animate: ReturnType<typeof vi.fn<HTMLElement['animate']>>;

	async function settle() {
		await new Promise(resolve => window.setTimeout(resolve, 25));
		await nextTick();
	}

	async function mount(embedded = false) {
		closed = vi.fn();
		app = createApp(MkUISetup, { embedded, onClosed: closed });
		app.mount(host);
		await nextTick();
	}

	function unmountCurrent() {
		app?.unmount();
		app = undefined;
	}

	function button(text: string) {
		const result = [...host.querySelectorAll('button')].find(node => node.textContent?.includes(text));
		if (!result) throw new Error(`Button not found: ${text}`);
		return result;
	}

	beforeEach(() => {
		leave.before.mockReset();
		leave.before.mockResolvedValue(true);
		state.storage.clear();
		state.storage.set('ui', 'simple');
		state.storage.set('ui_setup_completed', 'true');
		state.prefer.s.animation = true;
		state.prefer.s.useBlurEffect = true;
		state.prefer.s.useBlurEffectForModal = true;
		host = window.document.createElement('div');
		window.document.body.append(host);
		reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
		assign = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
		vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
		animate = vi.fn<HTMLElement['animate']>(() => {
			let rejectExit: (reason?: unknown) => void;
			const finished = new Promise<void>((resolve, reject) => { finishExit = resolve; rejectExit = reject; });
			cancelExit = vi.fn(() => rejectExit());
			return { finished, cancel: cancelExit } as unknown as Animation;
		});
		vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
		vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(animate);
	});

	afterEach(() => {
		setActiveUi(undefined);
		state.policies.canUseUiC = true;
		app?.unmount();
		app = undefined;
		host.remove();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	test('UI C を利用できない場合も設定検索の移動先を残し、切り替えを無効にする', async () => {
		state.policies.canUseUiC = false;
		try {
			await mount();
			const card = host.querySelector<HTMLButtonElement>('[data-ui="code"]')!;
			expect(card.disabled).toBe(true);
			expect(card.textContent).toContain('このロールでは利用できません');
			card.click();
			await settle();
			expect(state.storage.get('ui')).toBe('simple');
			expect(animate).not.toHaveBeenCalled();
		} finally {
			state.policies.canUseUiC = true;
		}
	});

	test('ためた変更の片付けをキャンセルしたら、UI を切り替えず、また選べる', async () => {
		leave.before.mockResolvedValue(false);
		await mount();
		const card = host.querySelector<HTMLButtonElement>('[data-ui="hataskey3"]')!;
		card.click();
		await settle();
		expect(leave.before).toHaveBeenCalledTimes(1);
		expect(state.storage.get('ui')).toBe('simple');
		expect(animate).not.toHaveBeenCalled();
		expect([assign, reload].map(spy => spy.mock.calls.length)).toEqual([0, 0]);
		expect(card.disabled).toBe(false);
	});

	test('片付いたら、切り替える', async () => {
		await mount();
		host.querySelector<HTMLButtonElement>('[data-ui="hataskey3"]')!.click();
		await settle();
		await settle();
		finishExit();
		await settle();
		expect(leave.before).toHaveBeenCalledTimes(1);
		expect(state.storage.get('ui')).toBe('hataskey3');
		expect(assign).toHaveBeenCalledWith('/');
	});

	test.each(['simple', 'code'])('一時指定の UI C から %s を選ぶと URL 指定を外して選択を保存する', async type => {
		setActiveUi('code');
		try {
			await mount();
			expect(host.querySelector('[data-ui="code"]')?.getAttribute('aria-pressed')).toBe('true');
			host.querySelector<HTMLButtonElement>('[data-ui="' + type + '"]')!.click();
			await settle();
			finishExit();
			await settle();
			expect(state.storage.get('ui')).toBe(type);
			expect(assign).toHaveBeenCalledWith('/');
		} finally {
			setActiveUi(undefined);
		}
	});

	test.each(['virtual', 'simple', 'hataskey3'])('既定が UI C でも一時表示中の %s だけを使用中にし、UI C を選べばホームに戻る', async type => {
		state.storage.set('ui', 'code');
		state.prefer.s.animation = false;
		setActiveUi(type);
		await mount();

		const selected = host.querySelectorAll('[data-ui][aria-pressed="true"]');
		expect(selected).toHaveLength(1);
		expect(selected[0].getAttribute('data-ui')).toBe(type);
		expect(selected[0].textContent).toContain('使用中');
		button('Hataskey UI C').click();
		await settle();
		expect(assign).toHaveBeenCalledExactlyOnceWith('/');
		expect(reload).not.toHaveBeenCalled();
		expect(state.storage.get('ui')).toBe('code');
	});

	test('UI C のロールを失ったときは標準 UI を使用中にし、選んだときだけ既定も変える', async () => {
		state.storage.set('ui', 'code');
		state.policies.canUseUiC = false;
		state.prefer.s.animation = false;
		setActiveUi('simple');
		await mount();

		const code = button('Hataskey UI C');
		const standard = host.querySelector<HTMLButtonElement>('[data-ui="simple"]')!;
		expect(code.disabled).toBe(true);
		expect(code.getAttribute('aria-pressed')).toBe('false');
		expect(standard.getAttribute('aria-pressed')).toBe('true');
		expect(standard.textContent).toContain('使用中');
		code.click();
		await settle();
		expect(assign).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
		expect(state.storage.get('ui')).toBe('code');
		standard.click();
		await settle();
		expect(state.storage.get('ui')).toBe('simple');
	});

	test('既定も表示中の UI も UI C なら選び直しても画面を移動しない', async () => {
		state.storage.set('ui', 'code');
		setActiveUi('code');
		await mount();

		const code = button('Hataskey UI C');
		expect(code.getAttribute('aria-pressed')).toBe('true');
		code.click();
		await settle();
		expect(closed).toHaveBeenCalledTimes(1);
		expect(animate).not.toHaveBeenCalled();
		expect(assign).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
	});

	test.each(['virtual', 'simple', 'hataskey3', 'default', 'deck'])('URL で表示中の %s を選び直すと UI C から既定を変更できる', async type => {
		state.storage.set('ui', 'code');
		state.prefer.s.animation = false;
		setActiveUi(type);
		const url = window.location.href;
		try {
			window.history.replaceState(null, '', '?ui=' + type);
			await mount();
			const card = host.querySelector<HTMLButtonElement>('[data-ui="' + type + '"]')!;
			expect(card.getAttribute('aria-pressed')).toBe('true');
			expect(state.storage.get('ui')).toBe('code');
			card.click();
			await settle();
			expect(state.storage.get('ui')).toBe(type);
			expect(assign).toHaveBeenCalledExactlyOnceWith('/');
			expect(reload).not.toHaveBeenCalled();
		} finally {
			window.history.replaceState(null, '', url);
		}
	});

	test('URL 指定の UI V から既定の標準 UI に戻るとき、同じ URL を再読み込みしない', async () => {
		state.prefer.s.animation = false;
		setActiveUi('virtual');
		const url = window.location.href;
		try {
			window.history.replaceState(null, '', '?ui=virtual');
			await mount();
			host.querySelector<HTMLButtonElement>('[data-ui="simple"]')!.click();
			await settle();
			expect(state.storage.get('ui')).toBe('simple');
			expect(assign).toHaveBeenCalledExactlyOnceWith('/');
			expect(reload).not.toHaveBeenCalled();
		} finally {
			window.history.replaceState(null, '', url);
		}
	});

	test('UI C を選んだ場合は専用の画面を保存してホームから開く', async () => {
		await mount();
		button('Hataskey UI C').click();
		await settle();
		finishExit();
		await settle();
		expect(state.storage.get('ui')).toBe('code');
		expect(assign).toHaveBeenCalledWith('/');
	});

	test('アニメーション終了まで保存を待ち、連続選択でも一度だけ切り替える', async () => {
		await mount();
		button('Hataskey UI S').click();
		button('Hataskey UI S').click();
		await settle();
		expect(animate).toHaveBeenCalledTimes(1);
		expect(state.storage.get('ui')).toBe('simple');
		expect(assign).not.toHaveBeenCalled();
		await settle();
		finishExit();
		await settle();
		expect(state.storage.get('ui')).toBe('hataskey3');
		expect(assign).toHaveBeenCalledExactlyOnceWith('/');
		button('Hataskey UI S').click();
		expect(assign).toHaveBeenCalledTimes(1);
	});

	test('lists Hataskey UI C between UI S and UI V and saves virtual', async () => {
		await mount();
		const cards = [...host.querySelectorAll('[data-ui]')].map(el => el.getAttribute('data-ui'));
		expect(cards.slice(0, 4)).toEqual(['simple', 'hataskey3', 'code', 'virtual']);
		const code = host.querySelector<HTMLButtonElement>('[data-ui="code"]')!;
		expect([...code.querySelectorAll('span')].some(el => el.textContent === 'Hataskey UI C')).toBe(true);
		expect(code.textContent).not.toContain('C[Code]');
		expect(code.textContent).toContain('C（Code）では、タイムライン');
		const card = host.querySelector<HTMLButtonElement>('[data-ui="virtual"]')!;
		expect(card.textContent).toContain('Hataskey UI V');
		expect(card.textContent).toContain('空中庭園から街を眺めたり、焚き火を囲んだり。V(Virtual)な体験を');
		expect(card.getAttribute('aria-pressed')).toBe('false');
		card.click();
		await settle();
		// UI V は確認の画面を挟む。切り替えるを押すまでは何も書かない
		expect(button('切り替える')).toBeTruthy();
		expect(animate).not.toHaveBeenCalled();
		button('切り替える').click();
		// 既存の choose の流れどおり、退出の動きが終わってから保存する
		expect(state.storage.get('ui')).toBe('simple');
		await settle();
		finishExit();
		await settle();
		expect(state.storage.get('ui')).toBe('virtual');
		expect(state.storage.get('ui_setup_completed')).toBe('true');
		// 直前のページを重ねず、初回は屋上、次回からは前回いた階の景色を開く。
		expect(assign).toHaveBeenCalledExactlyOnceWith('/');
		expect(reload).not.toHaveBeenCalled();
	});

	test('UI V のカードの見本は、焚き火のページの配置を描いた svg で、飾りとして読み上げない', async () => {
		await mount();
		const card = host.querySelector<HTMLButtonElement>('[data-ui="virtual"]');
		if (!card) throw new Error('Expected the UI V card');
		const art = card.querySelector('svg[class*="balconyArt"]');
		if (!art) throw new Error('Expected the UI V sample to be an svg');
		expect(art.getAttribute('aria-hidden')).toBe('true');
		expect(art.getAttribute('focusable')).toBe('false');
		// ページの中でぶつからない id の、焚き火の炎の塗りがある
		expect(art.querySelector('#mkuisetup-uiv-flame')).not.toBeNull();
		// 手すり・カプセルなどを、線で作った span ではなく svg の中に描いている
		expect(card.querySelector('[class*="capsuleFace"]')).toBeNull();
	});

	test('UI V を押すと最初の読み込みが長い旨の確認が出て、まだ何も書かれない', async () => {
		await mount();
		button('Hataskey UI V').click();
		await settle();
		const confirm = [...host.querySelectorAll('h2')].find(node => node.textContent === 'Hataskey UI V に切り替えますか？');
		expect(confirm).toBeTruthy();
		expect(host.textContent).toContain('はじめて開くときは、時間がかかります。');
		// 古い UI 向けの「非推奨」の札と警告は出さない
		expect(confirm?.parentElement?.textContent).not.toContain('非推奨');
		expect(confirm?.parentElement?.textContent).not.toContain('このUIは非推奨です。');
		expect(window.document.activeElement).toBe(button('戻る'));
		expect(state.storage.get('ui')).toBe('simple');
		expect(animate).not.toHaveBeenCalled();
		expect(assign).not.toHaveBeenCalled();
	});

	test('UI V の確認で戻るを押すと一覧に戻り、何も書かれない', async () => {
		await mount();
		button('Hataskey UI V').click();
		await settle();
		button('戻る').click();
		await settle();
		expect(window.document.activeElement).toBe(host.querySelector('[data-ui="virtual"]'));
		expect(host.querySelector('h2')?.parentElement?.style.display).toBe('none');
		expect(state.storage.get('ui')).toBe('simple');
		expect(assign).not.toHaveBeenCalled();
		expect(animate).not.toHaveBeenCalled();
	});

	test('保存した UI が virtual なら Hataskey UI V を使用中にする', async () => {
		state.storage.set('ui', 'virtual');
		await mount();
		const card = host.querySelector<HTMLButtonElement>('[data-ui="virtual"]')!;
		expect(card.getAttribute('aria-pressed')).toBe('true');
		expect(card.textContent).toContain('使用中');
		expect(host.querySelector('[data-ui="simple"]')?.getAttribute('aria-pressed')).toBe('false');
		card.click();
		await settle();
		expect(animate).not.toHaveBeenCalled();
		expect(closed).toHaveBeenCalledTimes(1);
	});

	test('ガラス表示はぼかし設定に従い、背景のぼかしは共通モーダルへ任せる', async () => {
		await mount();
		expect(host.querySelector('[role="dialog"]')?.getAttribute('data-glass')).toBe('true');
		expect(host.querySelector('[data-modal]')?.getAttribute('data-disable-bg-blur')).toBe('false');
		expect(host.textContent).toContain('HataskeyのデフォルトUIで、使う楽しさを追求します');
		expect(host.textContent).toContain('美しさと利便性を追求、S(Special)な体験を');
		expect(host.textContent).not.toContain('Beta');
		unmountCurrent();
		state.prefer.s.useBlurEffectForModal = false;
		await mount();
		expect(host.querySelector('[role="dialog"]')?.getAttribute('data-glass')).toBe('false');
		unmountCurrent();
		state.prefer.s.useBlurEffectForModal = true;
		state.prefer.s.useBlurEffect = false;
		await mount();
		expect(host.querySelector('[role="dialog"]')?.getAttribute('data-glass')).toBe('false');
	});

	test('非推奨UIは確認で戻れる。確定してから保存する', async () => {
		await mount();
		button('Misskey UI').click();
		await settle();
		expect(host.textContent).toContain('このUIは非推奨です。');
		expect(window.document.activeElement).toBe(button('戻る'));
		button('戻る').click();
		await settle();
		expect(window.document.activeElement).toBe(button('Misskey UI'));
		expect(state.storage.get('ui')).toBe('simple');
		button('Misskey UI').click();
		await settle();
		button('切り替える').click();
		expect(reload).not.toHaveBeenCalled();
		await settle();
		finishExit();
		await settle();
		expect(state.storage.get('ui')).toBe('default');
		expect(reload).toHaveBeenCalledTimes(1);
	});

	test.each(['preference', 'system'])('動きを減らす設定（%s）ではアニメーションを待たない', async mode => {
		if (mode === 'preference') state.prefer.s.animation = false;
		else vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
		await mount();
		button('Hataskey UI S').click();
		await settle();
		expect(animate).not.toHaveBeenCalled();
		expect(assign).toHaveBeenCalledTimes(1);
	});

	test('同じUIの選択でも初回セットアップを完了し、リロードしない', async () => {
		state.storage.delete('ui_setup_completed');
		await mount();
		button('Hataskey UI').click();
		await settle();
		expect(state.storage.get('ui_setup_completed')).toBe('true');
		expect(closed).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();
	});

	test('退出中にアンマウントされたら保存やナビゲーションを中止する', async () => {
		await mount();
		button('Hataskey UI S').click();
		await settle();
		app?.unmount();
		app = undefined;
		await settle();
		expect(cancelExit).toHaveBeenCalledTimes(1);
		expect(state.storage.get('ui')).toBe('simple');
		expect(assign).not.toHaveBeenCalled();
	});

	test('埋め込み表示で選択クリックが閉じる操作に伝播しない', async () => {
		await mount(true);
		button('Hataskey UI S').click();
		expect(closed).not.toHaveBeenCalled();
		await settle();
		finishExit();
		await settle();
		expect(assign).toHaveBeenCalledTimes(1);
	});

	test('モーダルの外枠にフォーカスがあってもEscで閉じる', async () => {
		await mount();
		host.querySelector('[data-modal]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(closed).toHaveBeenCalledTimes(1);
	});
});
