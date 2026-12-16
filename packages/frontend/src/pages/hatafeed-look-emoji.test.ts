/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import type { HataGoesBridge } from '@/utility/hatagoes-context.js';

const fixture = vi.hoisted(() => ({ api: vi.fn(), popup: vi.fn(), push: vi.fn(), pushByPath: vi.fn(), replaceByPath: vi.fn(), notification: vi.fn(), staff: true, alert: vi.fn(async () => {}), requests: [] as Record<string, unknown>[], changes: [] as Record<string, unknown>[], reload: vi.fn(async () => {}), me: { id: 'me' } as Record<string, unknown>, imported: vi.fn(), shellNavigate: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: fixture.push, pushByPath: fixture.pushByPath, replace: vi.fn(), replaceByPath: fixture.replaceByPath }) }));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: vi.fn(async () => vi.fn()) }));
vi.mock('@/utility/hatafeed-emoji-notification.js', () => ({ openHataFeedEmojiNotification: fixture.notification }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ get $i() { return fixture.me; }, iAmModerator: true }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/os.js', () => ({ popup: fixture.popup, popupMenu: vi.fn(), toast: vi.fn(), alert: fixture.alert }));
vi.mock('@/utility/hatafeed.js', async () => ({ hataFeedUnreadCount: (await import('vue')).ref(0), creatableCategoryKeys: [], emojiChangeError: (failure: { code?: string }) => `だめ：${failure.code}` }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/components/MkHataskeyNotificationToasts.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HataFeedDisplaySettings.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookIssueDetail.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookRoadmap.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookBeta.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedIssueAdmin.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookIssues.vue', () => ({ default: { template: '<div data-issues/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookHome.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ emits: ['ownEmoji', 'review', 'portal'], setup: (_props, { emit, expose }) => {
		expose({ reload: fixture.reload });
		return () => hh('div', { 'data-home': '' }, [hh('button', { 'data-own': '', onClick: () => emit('ownEmoji', 'held1') }), hh('button', { 'data-review': '', onClick: () => emit('review') }), hh('button', { 'data-portal': '', onClick: () => emit('portal') })]);
	} }) };
});
vi.mock('@/components/hatafeed/HataFeedEmojiDesk.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['isStaff', 'canManage', 'view', 'kind', 'focusOwn', 'focusReview', 'compact'], emits: ['view', 'request', 'resubmit', 'change', 'changed', 'importRemote', 'portalChanged'], setup: (props, { emit, expose }) => {
		expose({ reload: fixture.reload, markImported: fixture.imported });
		return () => hh('div', { 'data-desk': props.view, 'data-kind': props.kind, 'data-staff': String(props.isStaff), 'data-manage': String(props.canManage), 'data-focus-own': props.focusOwn ?? '', 'data-focus-review': props.focusReview ? JSON.stringify(props.focusReview) : '', 'data-compact': String(props.compact) }, [
			hh('button', { 'data-resubmit': '', onClick: () => emit('resubmit', { id: 'r1' }) }),
			hh('button', { 'data-change': '', onClick: () => emit('change', { id: 'e1' }, 'withdraw') }),
			hh('button', { 'data-changed': '', onClick: () => emit('changed') }),
			hh('button', { 'data-request-emoji': '', onClick: () => emit('request') }),
			hh('button', { 'data-import': '', onClick: () => emit('importRemote', [{ id: 'r1' }, { id: 'r2' }]) }),
		]);
	} }) };
});
vi.mock('@/components/hatafeed/HataFeedMobile.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['tab', 'panel', 'reviewKind', 'reviewFocus', 'focusOwn', 'canManage'], emits: ['panel', 'review', 'resubmit', 'importRemote'], setup: (props, { emit, expose }) => {
		expose({ reload: fixture.reload, markImported: fixture.imported });
		return () => hh('div', { 'data-mobile': props.tab, 'data-panel': props.panel ?? '', 'data-kind': props.reviewKind, 'data-focus-own': props.focusOwn ?? '', 'data-focus-review': props.reviewFocus ? JSON.stringify(props.reviewFocus) : '' }, [
			hh('button', { 'data-log': '', onClick: () => emit('panel', 'review') }),
			hh('button', { 'data-review': '', onClick: () => emit('review') }),
			hh('button', { 'data-close-panel': '', onClick: () => emit('panel', null) }),
			hh('button', { 'data-portal': '', onClick: () => emit('panel', 'portal') }),
		]);
	} }) };
});
vi.mock('@/components/hatafeed/HataFeedEmojiRequestDialog.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['initialName', 'isStaff', 'manage', 'remotes', 'resubmit', 'phone', 'to'], emits: ['close', 'done', 'own', 'portal', 'imported'], setup: (props, { emit }) => () => hh('div', { 'data-name': props.initialName, 'data-request': props.resubmit?.id ?? 'new', 'data-to': props.to ? 'overlay' : 'none', 'data-phone': String(props.phone), 'data-manage': String(props.manage), 'data-remotes': (props.remotes ?? []).map((item: { id: string }) => item.id).join() }, [hh('button', { 'data-to-portal': '', onClick: () => emit('portal') }), hh('button', { 'data-imported': '', onClick: () => emit('imported', { r1: 'yatta' }) }), hh('button', { 'data-close': '', onClick: () => emit('close') }), hh('button', { 'data-done': '', onClick: () => emit('done') }), hh('button', { 'data-to-own': '', onClick: () => emit('own') })]) }) };
});
vi.mock('@/components/hatafeed/HataFeedEmojiChangeDialog.vue', async () => {
	const { defineComponent: define, h: hh } = await import('vue');
	return { default: define({ props: ['request', 'kind'], emits: ['close', 'done'], setup: (props, { emit }) => () => hh('div', { 'data-change-dialog': `${props.request.id}:${props.kind}` }, [hh('button', { 'data-close': '', onClick: () => emit('close') })]) }) };
});
import HataFeed from './hatafeed.vue';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeedProjectId, hataFeedTab } from '@/utility/hatafeed-ui.js';

let cleanup: (() => void) | undefined;
let size = 1400;

beforeEach(() => {
	size = 1400;
	fixture.staff = true;
	fixture.me = { id: 'me' };
	fixture.imported.mockReset();
	fixture.requests = [];
	fixture.changes = [];
	for (const mock of [fixture.push, fixture.pushByPath, fixture.replaceByPath, fixture.notification, fixture.reload, fixture.alert, fixture.shellNavigate]) mock.mockReset();
	fixture.reload.mockResolvedValue(undefined);
	hataFeedProjectId.value = null;
	hataFeedTab.value = 'home';
	fixture.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
	fixture.api.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		if (endpoint.endsWith('/available')) return { available: true, isStaff: fixture.staff };
		if (endpoint.endsWith('/notifications')) return { unreadCount: 0 };
		if (endpoint.endsWith('/emoji-quota')) return { limit: 5, remaining: 5 };
		if (endpoint.endsWith('/emoji-requests') && params.id) return fixture.requests.filter(row => row.id === params.id);
		if (endpoint.endsWith('/emoji-change-requests') && params.id) return fixture.changes.filter(row => row.id === params.id);
		return [];
	});
	vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
	Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => size });
});
afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	vi.unstubAllGlobals();
	Reflect.deleteProperty(window.HTMLElement.prototype, 'clientWidth');
});

async function settle() { for (let i = 0; i < 16; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(options: { wide?: boolean; tab?: string; issueId?: string; portal?: string; paneActive?: boolean; newEmoji?: string } = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const requestedTab = ref(options.tab ?? 'home');
	const portal = ref(options.portal);
	/** シェルでこの画面（HataFeed）を見ているか。false は、Hatask や Hatady の画面を見ているとき */
	const paneActive = ref(options.paneActive ?? true);
	let bridge: HataGoesBridge | undefined;
	const app = createApp(defineComponent({ setup: () => () => h(HataFeed, { embedded: true, paneActive: paneActive.value, requestedTab: requestedTab.value, issueId: options.issueId, portal: portal.value, newEmoji: options.newEmoji, onTabChange: (tab: string) => { requestedTab.value = tab; } }) }));
	app.provide(HATA_GOES_HOST, { active: paneActive, newLook: ref('night'), wide: ref(options.wide ?? true), windowed: ref(false), changed: vi.fn(), feed: { header: ref(null), caseHost: ref(null), overlay: ref(window.document.createElement('div')) }, home: { navigate: fixture.shellNavigate, create: vi.fn(), notifications: vi.fn() }, register: (_app: string, value: HataGoesBridge) => { bridge = value; return () => {}; } } as never);
	app.component('MkTime', { template: '<time/>' });
	app.component('MkUserName', { template: '<span/>' });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	await vi.waitFor(() => expect(target.querySelector('[data-home], [data-desk], [data-mobile], [class*="lookFull"]')).not.toBeNull());
	await settle();
	return { target, requestedTab, portal, paneActive, bridge: () => bridge! };
}

const desk = (target: HTMLElement) => target.querySelector<HTMLElement>('[data-desk]');

async function press(target: HTMLElement, selector: string) { target.querySelector<HTMLElement>(selector)!.click(); await settle(); }

describe('HataFeed の絵文字（新しいデザイン）', () => {
	test.each([false, true])('HATabo の候補名を通常の申請画面へ渡し、追加権限は利用者の権限から決める (%s)', async manage => {
		fixture.me = { id: 'me', policies: { canManageCustomEmojis: manage } };
		const { target } = await mount({ tab: 'emoji', newEmoji: 'hana_01' });
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset).toMatchObject({
			request: 'new', name: 'hana_01', manage: String(manage),
		});
		expect(fixture.replaceByPath).toHaveBeenCalledWith('/hatafeed?tab=emoji');
	});
	test('名前が空の場合も、通常の申請画面の先頭から始める', async () => {
		const { target } = await mount({ tab: 'emoji', newEmoji: '-' });
		const dialog = target.querySelector<HTMLElement>('[data-request]');
		expect(dialog?.dataset.request).toBe('new');
		expect(dialog?.dataset.name).toBeUndefined();
	});

	test('PC の絵文字タブは利用者も開ける（自分の申請）。古い一覧は読まない', async () => {
		fixture.staff = false;
		const { target, requestedTab } = await mount();
		requestedTab.value = 'emoji';
		await settle();
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.staff, desk(target)?.dataset.compact]).toEqual(['own', 'false', 'false']);
		// 古い一覧の読み込みもしない（15件＋1）
		expect(fixture.api.mock.calls.filter(([endpoint, params]) => endpoint === 'hata/feedback/emoji-requests' && params.limit === 16)).toEqual([]);
	});

	test('狭い窓では compact', async () => {
		size = 900;
		const { target, requestedTab } = await mount();
		requestedTab.value = 'emoji';
		await settle();
		expect(desk(target)?.dataset.compact).toBe('true');
	});

	test('ホームの「保留」からは、その申請を選んで開く。審査は審査の画面', async () => {
		const { target, requestedTab } = await mount();
		await press(target, '[data-own]');
		expect(requestedTab.value).toBe('emoji');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.focusOwn]).toEqual(['own', 'held1']);
		requestedTab.value = 'home';
		await settle();
		await press(target, '[data-review]');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.kind]).toEqual(['review', 'add']);
		expect(fixture.popup).not.toHaveBeenCalled();
	});

	test('＋メニュー：申請は新しい札。閉じるように言われたら閉じる。申請した絵文字・審査', async () => {
		const { target, bridge } = await mount();
		const controller = new AbortController();
		await bridge().create!('emoji', controller.signal);
		await settle();
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.request).toBe('new');
		expect(fixture.popup).not.toHaveBeenCalled();
		controller.abort();
		await settle();
		expect(target.querySelector('[data-request]')).toBeNull();
		await bridge().create!('emoji');
		await settle();
		// 申請が届いたら読み直し、「申請の状況を確認する」で自分の申請へ
		fixture.reload.mockClear();
		await press(target, '[data-done]');
		await press(target, '[data-to-own]');
		expect(target.querySelector('[data-request]')).toBeNull();
		expect(desk(target)?.dataset.desk).toBe('own');
		await bridge().create!('review');
		await settle();
		expect(desk(target)?.dataset.desk).toBe('review');
		await bridge().create!('ownEmoji');
		await settle();
		expect(desk(target)?.dataset.desk).toBe('own');
	});

	// 旗鯖fork(2026-11-28 利用者の報告): Hatask の＋メニュー →「絵文字を追加」を押しても何も起きなかった。
	// HataFeed の画面が見えていないと札の出し先が無かったのが原因。ほかのアプリの画面の上にも出す。
	test('＋メニュー：ほかのアプリの画面を見ているとき（この画面は見えていない）も、申請の札を重ねる面に出す', async () => {
		const { target, bridge } = await mount({ paneActive: false });
		await bridge().create!('emoji');
		await settle();
		const dialog = () => target.querySelector<HTMLElement>('[data-request]');
		expect([dialog()?.dataset.request, dialog()?.dataset.to]).toEqual(['new', 'overlay']);
		// 「申請の状況を確認する」は、シェルの表示も HataFeed の絵文字タブへ移す
		await press(target, '[data-to-own]');
		expect(dialog()).toBeNull();
		expect(fixture.shellNavigate.mock.calls).toEqual([['/hatafeed?tab=emoji']]);
	});

	test('＋メニュー：スマホでも、ほかのアプリの画面の上に出す', async () => {
		const { target, bridge } = await mount({ wide: false, paneActive: false });
		await bridge().create!('emoji');
		await settle();
		const dialog = target.querySelector<HTMLElement>('[data-request]');
		expect([dialog?.dataset.to, dialog?.dataset.phone]).toEqual(['overlay', 'true']);
	});

	test('この画面の中で開いた札は、見えていないあいだは出さない。見ているときは今までどおりで、シェルは動かさない（陽性対照）', async () => {
		const { target, paneActive } = await mount({ tab: 'emoji' });
		await press(target, '[data-request-emoji]');
		const dialog = () => target.querySelector<HTMLElement>('[data-request]');
		expect(dialog()?.dataset.to).toBe('overlay');
		paneActive.value = false;
		await settle();
		expect(dialog()?.dataset.to).toBe('none');
		paneActive.value = true;
		await settle();
		await press(target, '[data-to-own]');
		expect(fixture.shellNavigate).not.toHaveBeenCalled();
	});

	test('修正して再申請・変更の申請の札。処理のあとは出している画面を読み直す', async () => {
		const { target, requestedTab } = await mount();
		requestedTab.value = 'emoji';
		await settle();
		await press(target, '[data-resubmit]');
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.request).toBe('r1');
		await press(target, '[data-request] [data-close]');
		await press(target, '[data-change]');
		expect(target.querySelector<HTMLElement>('[data-change-dialog]')?.dataset.changeDialog).toBe('e1:withdraw');
		await press(target, '[data-change-dialog] [data-close]');
		expect(target.querySelector('[data-change-dialog]')).toBeNull();
		fixture.reload.mockClear();
		await press(target, '[data-changed]');
		expect(fixture.reload).toHaveBeenCalledTimes(1);
	});

	test('通知・検索から：確認待ちは審査、自分の申請は自分の申請。置き換わった申請は再申請を開く', async () => {
		fixture.requests = [{ id: 'q1', status: 'pending', requestedBy: { id: 'x' } }, { id: 'q2', status: 'approved', requestedBy: { id: 'me' } }, { id: 'q3', status: 'cancelled', resubmittedById: 'q4', requestedBy: { id: 'me' } }, { id: 'q5', status: 'approved', requestedBy: { id: 'x' } }];
		const { target, bridge } = await mount();
		const open = async (kind: string, id: string) => { await bridge().openResult!(kind as never, id); await settle(); };
		await open('emojiRequest', 'q1');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.focusReview]).toEqual(['review', '{"id":"q1","change":false}']);
		await open('emojiRequest', 'q2');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.focusOwn]).toEqual(['own', 'q2']);
		await open('emojiRequest', 'q3');
		expect(desk(target)?.dataset.focusOwn).toBe('q4');
		await open('emojiChangeRequest', 'c1');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.kind, desk(target)?.dataset.focusReview]).toEqual(['review', 'chg', '{"id":"c1","change":true}']);
		expect(fixture.notification).not.toHaveBeenCalled();
		// ほかの人の処理済みの申請・見つからない申請は、開かずに知らせる
		await open('emojiRequest', 'q5');
		await open('emojiRequest', 'none');
		expect(fixture.notification.mock.calls.map(([refs]) => refs)).toEqual([{ emojiRequestId: 'q5' }, { emojiRequestId: 'none' }]);
		expect(desk(target)?.dataset.focusOwn).toBe('q4');
		expect(fixture.alert).not.toHaveBeenCalled();
	});

	test('申請を読めなかったとき・知らせるものが無いときは、理由を知らせる（旧い窓は開かない）', async () => {
		const { bridge } = await mount();
		fixture.notification.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'NO_SUCH_EMOJI_REQUEST' }));
		await bridge().openResult!('emojiRequest' as never, 'none');
		await settle();
		fixture.api.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'HATAFEED_ACCESS_DENIED' }));
		await bridge().openResult!('emojiRequest' as never, 'q1');
		await settle();
		expect(fixture.alert.mock.calls.map(call => (call as unknown[])[0])).toEqual([{ type: 'error', text: 'だめ：NO_SUCH_EMOJI_REQUEST' }, { type: 'error', text: 'だめ：HATAFEED_ACCESS_DENIED' }]);
		expect(fixture.notification).toHaveBeenCalledTimes(1);
		expect(fixture.popup).not.toHaveBeenCalled();
	});

	test('利用者の変更の申請の通知は、元の申請を開く', async () => {
		fixture.staff = false;
		fixture.changes = [{ id: 'c1', originalRequestId: 'q9', requestedBy: { id: 'me' } }];
		const { target, bridge } = await mount();
		await bridge().openResult!('emojiChangeRequest' as never, 'c1');
		await settle();
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.focusOwn]).toEqual(['own', 'q9']);
	});

	test('見出しの絵文字をもう一度押すと、自分の申請へ戻る', async () => {
		const { target, bridge } = await mount();
		await bridge().create!('review');
		await settle();
		expect(desk(target)?.dataset.desk).toBe('review');
		bridge().reselect!();
		await settle();
		expect(desk(target)?.dataset.desk).toBe('own');
	});

	test('全画面のイシューの詳細から開くときは、絵文字のタブの住所へ', async () => {
		const { bridge } = await mount({ issueId: 'i1' });
		await bridge().create!('review');
		await settle();
		expect(fixture.pushByPath).toHaveBeenCalledWith('/hatafeed?tab=emoji');
	});

	test('スマホ：審査と審査履歴は面で開き、閉じると絵文字のタブ', async () => {
		const { target, bridge } = await mount({ wide: false, tab: 'emoji' });
		const mobile = () => target.querySelector<HTMLElement>('[data-mobile]')!;
		expect([mobile().dataset.mobile, mobile().dataset.panel]).toEqual(['emoji', '']);
		await press(target, '[data-review]');
		expect([mobile().dataset.panel, mobile().dataset.kind]).toEqual(['review', 'add']);
		await press(target, '[data-close-panel]');
		expect([mobile().dataset.mobile, mobile().dataset.panel]).toEqual(['emoji', '']);
		await press(target, '[data-log]');
		expect([mobile().dataset.panel, mobile().dataset.kind]).toEqual(['review', 'log']);
		await press(target, '[data-close-panel]');
		fixture.requests = [{ id: 'q1', status: 'held', requestedBy: { id: 'x' } }];
		await bridge().openResult!('emojiRequest' as never, 'q1');
		await settle();
		expect([mobile().dataset.panel, mobile().dataset.kind, mobile().dataset.focusReview]).toEqual(['review', 'add', '{"id":"q1","change":false}']);
		await bridge().create!('emoji');
		await settle();
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.phone).toBe('true');
	});

	test('スマホの利用者には、審査の面を出さない', async () => {
		fixture.staff = false;
		const { target } = await mount({ wide: false, tab: 'emoji' });
		await press(target, '[data-log]');
		expect(target.querySelector<HTMLElement>('[data-mobile]')?.dataset.panel).toBe('');
	});
});

describe('カスタム絵文字ポータル', () => {
	beforeEach(() => { fixture.me = { id: 'me', policies: { canManageCustomEmojis: true } }; });

	test('権限がある人：ホーム・＋メニューから開く。ウィザードは「追加」になり、ポータルへ戻れる', async () => {
		fixture.staff = false;
		const { target, requestedTab, bridge } = await mount();
		await press(target, '[data-portal]');
		expect(requestedTab.value).toBe('emoji');
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.manage]).toEqual(['portal', 'true']);
		await press(target, '[data-request-emoji]');
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.manage).toBe('true');
		await press(target, '[data-to-own]');
		expect(desk(target)?.dataset.desk).toBe('own');
		await bridge().create!('portal');
		await settle();
		expect(desk(target)?.dataset.desk).toBe('portal');
		await bridge().create!('emoji');
		await settle();
		await press(target, '[data-to-portal]');
		expect(target.querySelector('[data-request]')).toBeNull();
		expect(desk(target)?.dataset.desk).toBe('portal');
	});

	test('はじめの案内に、カスタム絵文字の管理の権限を渡す', async () => {
		const { showHataFeedTutorial } = await import('@/utility/hatafeed-tutorial-launcher.js');
		const passed = () => vi.mocked(showHataFeedTutorial).mock.lastCall?.[0].canManage;
		await mount();
		expect(passed()).toBe(true);
		fixture.me = { id: 'me', isModerator: true, policies: { canManageCustomEmojis: false } };
		await mount();
		expect(passed()).toBe(false);
	});

	test('権限が無い人（権限の無いモデレーターも）には開かない。ウィザードは「申請」のまま', async () => {
		fixture.me = { id: 'me', isModerator: true, policies: { canManageCustomEmojis: false } };
		const { target, bridge } = await mount({ tab: 'emoji' });
		await bridge().create!('portal');
		await settle();
		expect([desk(target)?.dataset.desk, desk(target)?.dataset.manage]).toEqual(['own', 'false']);
		await press(target, '[data-request-emoji]');
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.manage).toBe('false');
	});

	test('ポータルで選んだリモートは、表から始める。追加したら印を付けに伝える', async () => {
		const { target } = await mount({ tab: 'emoji' });
		await press(target, '[data-import]');
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.remotes).toBe('r1,r2');
		await press(target, '[data-imported]');
		expect(fixture.imported).toHaveBeenCalledWith({ r1: 'yatta' });
		// 次に普通に開いたときは、前の絵文字を引きずらない
		await press(target, '[data-close]');
		await press(target, '[data-request-emoji]');
		expect(target.querySelector<HTMLElement>('[data-request]')?.dataset.remotes).toBe('');
	});

	test('住所の指定（従来の画面のお知らせ）から開き、指定は住所から外す。もう一度来ても開く', async () => {
		const { target, portal, bridge } = await mount({ tab: 'emoji', portal: '1' });
		expect(desk(target)?.dataset.desk).toBe('portal');
		expect(fixture.replaceByPath).toHaveBeenCalledWith('/hatafeed?tab=emoji');
		portal.value = undefined;
		bridge().reselect!();
		await settle();
		expect(desk(target)?.dataset.desk).toBe('own');
		fixture.replaceByPath.mockClear();
		portal.value = '1';
		await settle();
		expect(desk(target)?.dataset.desk).toBe('portal');
		expect(fixture.replaceByPath).toHaveBeenCalledTimes(1);
	});

	test('指定が無ければ、開かない（陽性対照）', async () => {
		const { target } = await mount({ tab: 'emoji' });
		expect(desk(target)?.dataset.desk).toBe('own');
		expect(fixture.replaceByPath).not.toHaveBeenCalled();
	});

	test('スマホ：面で開き、閉じると絵文字のタブ。権限が無ければ出さない', async () => {
		const { target } = await mount({ wide: false, tab: 'emoji' });
		const mobile = () => target.querySelector<HTMLElement>('[data-mobile]')!;
		await press(target, '[data-portal]');
		expect([mobile().dataset.mobile, mobile().dataset.panel]).toEqual(['emoji', 'portal']);
		await press(target, '[data-close-panel]');
		expect([mobile().dataset.mobile, mobile().dataset.panel]).toEqual(['emoji', '']);
		cleanup?.();
		fixture.me = { id: 'me', isModerator: true };
		const other = await mount({ wide: false, tab: 'emoji', portal: '1' });
		expect(other.target.querySelector<HTMLElement>('[data-mobile]')?.dataset.panel).toBe('');
	});

	test('スマホ：審査の面とポータルの面は、片方だけ', async () => {
		const { target } = await mount({ wide: false, tab: 'emoji' });
		const panel = () => target.querySelector<HTMLElement>('[data-mobile]')!.dataset.panel;
		await press(target, '[data-portal]');
		await press(target, '[data-review]');
		expect(panel()).toBe('review');
		await press(target, '[data-portal]');
		expect(panel()).toBe('portal');
		await press(target, '[data-close-panel]');
		expect(panel()).toBe('');
	});
});
