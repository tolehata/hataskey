/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Locale } from '../../../../locales/index.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setTimelineOrderUi } from '@/utility/hataskey-timeline-order.js';
import { parse } from './core.js';
import { preferences, settings } from './settings.js';
import type { ResolveContext } from './types.js';
import { importChatLayout, isLinkedTimeline, timelinePatch } from '@/ui/chat/layout-model.js';
import type { ChatLayout } from '@/ui/chat/layout-model.js';

const { state, user, setTheme, save } = vi.hoisted(() => ({
	state: { value: null as ChatLayout | null }, user: { id: 'me', policies: { canUseUiC: true } },
	setTheme: vi.fn(), save: vi.fn(),
}));
const simpleNav = vi.hoisted(() => ({
	'simpleUi.topNav': [] as { id: string; icon: string; label: string; visible: boolean }[],
	'simpleUi.showTrendingTab': true, 'simpleUi.showHatadyTab': true,
	'simpleUi.extraTabOrder': [] as string[], 'virtual.timelineOrder': [] as string[],
}));
vi.mock('@/preferences.js', () => ({
	prefer: { s: simpleNav, commit: (key: string, value: unknown) => Object.assign(simpleNav, { [key]: value }) },
}));
vi.mock('@/timelines.js', () => ({
	basicTimelineTypes: ['home', 'local', 'media', 'global'],
	isAvailableBasicTimeline: (id: string) => id !== 'global',
}));
vi.mock('@/utility/hataskey-timeline-availability.js', () => ({ isHataskeyTimelineAllowed: (id: string) => id !== 'mixed' }));
vi.mock('@/local-storage.js', () => {
	const rows = new Map<string, string>();
	return { miLocalStorage: {
		removeItem: vi.fn((key: string) => rows.delete(key)),
		getItem: (key: string) => rows.get(key) ?? null,
		setItem: (key: string, value: string) => rows.set(key, value),
	} };
});
vi.mock('@/i.js', () => ({ $i: user }));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@/utility/intl-string.js', () => ({ initIntlString: vi.fn(), compareStringEquals: (a: string, b: string) => a === b, normalizeStringWithHiragana: (s: string) => s.normalize('NFKC').toLowerCase() }));
vi.mock('@/utility/inapp-search.js', () => ({ genSearchIndexes: () => [] }));
vi.mock('search-index:settings', () => ({ searchIndexes: [] }));
vi.mock('search-index-v2:settings', () => ({ settingsControlSearchIndexV2: [] }));

// この端末では外部連携なし。レイアウトに保存された未接続の行は、表示中の件数に含めない。
function allowedTimeline(item: { id: string }) {
	return item.id !== 'global' && !isLinkedTimeline(item.id);
}

vi.mock('@/ui/chat/workspace.js', () => ({
	workspace: state, ensureWorkspace: vi.fn(), editWorkspace: save, icon: () => 'ti ti-home', label: (t: { id: string }) => t.id,
	menuItems: { get value() { return state.value!.menu.filter(t => t.visible); } },
	timelineItems: { get value() { return state.value!.timelines.filter(t => t.visible && allowedTimeline(t)); } },
	allowedMenu: () => true, allowedTimeline,
	chatTheme: { value: 'night' }, loadTheme: vi.fn(), saveTheme: setTheme,
}));

function context(raw: string): ResolveContext {
	return { raw, turnId: 'id', now: new Date(), signal: new AbortController().signal, phase: vi.fn() };
}

async function apply(raw: string) {
	const intent = parse(raw)[0].intent;
	const change = await preferences(intent, context(raw));
	expect(change.type, raw + ' · ' + JSON.stringify(intent)).toBe('mutation');
	if (change.type === 'mutation') await change.apply();
}

beforeEach(() => {
	setTimelineOrderUi('code');
	simpleNav['simpleUi.topNav'] = ['following', 'social', 'local', 'mixed'].map(id => ({ id, label: id, visible: id !== 'social', icon: 'custom-' + id }));
	simpleNav['simpleUi.extraTabOrder'] = [];
	simpleNav['virtual.timelineOrder'] = ['home', 'global', 'media', 'local'];
	user.policies.canUseUiC = true;
	state.value = importChatLayout([{ id: 'notifications' }, { id: 'chat' }, { id: 'drive' }], [{ id: 'home' }, { id: 'local' }], false, false);
	save.mockReset().mockImplementation(async callback => {
		const layout = structuredClone(state.value!);
		callback(layout);
		state.value = layout;
	});
	setTheme.mockReset();
});

describe('HATabo からUI Cの設定へ', () => {
	it('メニューを隠して戻すとき、非表示になった行も名前で指定できる', async () => {
		await apply('左メニューの通知を非表示');
		expect(state.value!.menu.find(item => item.id === 'notifications')!.visible).toBe(false);
		await apply('左サイドメニューの通知を表示して');
		expect(state.value!.menu.find(item => item.id === 'notifications')!.visible).toBe(true);
		await apply('左メニューのメッセージを一番上に移動');
		expect(state.value!.menu[0].id).toBe('chat');
		expect(parse('メッセージを見せて')[0].intent.kind).toBe('noDM');
	});
	it('タイムラインの並びとBot・返信・ローカル条件を個別に変える', async () => {
		await apply('ローカルタイムラインを一番上に移動');
		const first = state.value!.timelines[0];
		expect(first.id).toBe('local');
		Object.assign(first, timelinePatch('local', { onlyFiles: true }));
		await apply('ローカルタイムラインで返信を含めて');
		expect(state.value!.timelines[0]).toMatchObject({ withReplies: true, onlyFiles: false });
		await apply('ホームでBotを非表示にして');
		await apply('ホームタイムラインをローカルのみにして');
		expect(state.value!.timelines[1]).toMatchObject({ hideBots: true, localOnly: true });
	});
	it('投稿の閲覧を拒否し、表示権限や残り1件の制限を維持する', async () => {
		expect(parse('グローバルを表示して')[0].intent.kind).toBe('blocked');
		expect(parse('トレンドの投稿を表示')[0].intent.kind).toBe('blocked');
		await apply('タイムラインのホームを非表示');
		for (const raw of ['グローバルタブをオンにして', 'ローカルタブを非表示にして']) {
			const r = await preferences(parse(raw)[0].intent, context(raw));
			expect(r.type).toBe('result');
		}
		expect(save).toHaveBeenCalledTimes(1);
	});
	it('設定項目だけ変えてHataskのテーマを利用する', async () => {
		await apply('UI Cのアニメーションをオフにして');
		await apply('Hataskey UI Cの右側のウィジェットをオフにして');
		await apply('テーマを桜にして');
		expect(state.value).toMatchObject({ motion: false, showWidgets: false });
		expect(setTheme).toHaveBeenCalledWith('sakura');
	});
	it.each([
		['UI Cのアニメーションはオフ？', 'オン'],
		['UI Cの右側のウィジェットって今オンかな', 'オン'],
		['左メニューの通知は非表示？', 'オン'],
		['タイムラインのローカルは表示？', 'オン'],
		['ホームのリノートはオフ？', 'オン'],
	])('%s は UI C の現在の設定を返して、保存しない', async (raw, current) => {
		state.value!.timelines[0].withRenotes = true;
		const d = parse(raw)[0].intent;
		const view = await preferences(d, context(raw));
		expect(view.type, JSON.stringify(d)).toBe('result');
		expect(view.answer.table?.rows[0].at(-1)).toBe(current);
		expect(save).not.toHaveBeenCalled();
	});

	it('並び順への質問は現在の順を提示し、別のUIへの表示指示をUI Cに転用しない', async () => {
		const raw = 'タイムラインのローカルが一番上？';
		const view = await preferences(parse(raw)[0].intent, context(raw));
		expect(view.type).toBe('result');
		expect(view.answer.order?.items[0].id).toBe('home');
		for (const s of ['UI Sのローカルタブを非表示にして', 'UI Vの左メニューの通知を非表示にして']) {
			expect(parse(s)[0].intent.kind, s).not.toBe('timelineOption');
		}
		expect(save).not.toHaveBeenCalled();
	});
	it('UI C の項目名から該当のスイッチを選べる。権限が変わったら検索結果からも外す', async () => {
		const find = async () => {
			const r = await settings({ kind: 'settings', query: '進み具合' }, context('進み具合の設定'));
			return r.answer.links?.some(t => t.path === '/settings?focusSetting=settings.control.ui-c.showProgress');
		};
		expect(await find()).toBe(true);
		user.policies.canUseUiC = false;
		try {
			expect(await find()).toBe(false);
		} finally {
			user.policies.canUseUiC = true;
		}
	});
	it('設定検索で実際の新設定の項目に直接移動するリンクを返す', async () => {
		const r = await settings({ kind: 'settings', query: 'アニメーション' }, context('アニメーションの設定を探して'));
		expect(r.answer.links?.some(t => t.label.includes('アニメーション') && t.path?.startsWith('/settings?focusSetting='))).toBe(true);
	});
});

describe('HATabo でのタイムラインの並び替え', () => {
	const raw = 'タイムラインを並び替えたい';

	async function editor() {
		const d = parse(raw)[0].intent;
		expect(d).toMatchObject({ kind: 'order', list: true });
		return (await preferences(d, context(raw))).answer.order;
	}

	it.each(['simple', 'hataskey3'])('%s で非表示項目と利用不可の項目を除き、アイコンや順番を維持して保存する', async target => {
		setTimelineOrderUi(target);
		user.policies.canUseUiC = false;
		const order = (await editor())!;
		const ids = order.items.map(t => t.id);
		expect(order.target).toBe(target);
		expect(ids).toEqual(['home', 'local', 'trending', 'hatady']);
		const next = ['hatady', 'local', 'trending', 'home'];
		const action = { kind: 'order', orderTarget: order.target, section: order.section, how: 'sequence', item: next[0], ids: next, orderBase: ids } as const;
		const change = await preferences(action, context(raw));
		expect(change.type).toBe('mutation');
		if (change.type === 'mutation') await change.apply();
		expect(simpleNav['simpleUi.topNav'].map(t => t.id)).toEqual(['local', 'social', 'following', 'mixed']);
		expect(simpleNav['simpleUi.topNav'][0].icon).toBe('custom-local');
		expect(simpleNav['simpleUi.topNav'][1].visible).toBe(false);
		expect((await editor())!.items.map(t => t.id)).toEqual(next);
		const stale = await preferences(action, context(raw));
		expect(stale.type).toBe('result');
		expect(stale.answer.order?.items.map(t => t.id)).toEqual(next);
		expect(save).not.toHaveBeenCalled();
	});

	it('UI V の利用できる項目を動かし、ほかの UI を変更しない', async () => {
		setTimelineOrderUi('virtual');
		expect((await editor())!.items.map(t => t.id)).toEqual(['home', 'media', 'local']);
		await apply('ローカルタイムラインを一番上に移動');
		expect(simpleNav['virtual.timelineOrder']).toEqual(['local', 'global', 'home', 'media']);
		expect(simpleNav['simpleUi.topNav'][0].id).toBe('following');
		expect(save).not.toHaveBeenCalled();
	});

	it.each([['UI S', 'hataskey3'], ['Hataskey UI', 'simple'], ['UI C', 'code'], ['UI V', 'virtual']])('%s を指定した依頼はその画面の項目を表示する', async (name, target) => {
		const input = name + 'の' + raw;
		const change = await preferences(parse(input)[0].intent, context(input));
		expect(change.answer.order?.target).toBe(target);
	});

	it('Misskey UI には並び替えを適用しない', async () => {
		setTimelineOrderUi('default');
		expect(await editor()).toBeUndefined();
		expect(save).not.toHaveBeenCalled();
	});
});

describe('表示設定の照会・変更と安全な取り消し', () => {
	async function run(message: string) {
		const intent = parse(message)[0].intent;
		const response = await preferences(intent, context(message));
		expect(response.type, message + ' · ' + JSON.stringify(intent)).toBe('mutation');
		if (response.type !== 'mutation') throw Error(message);
		return response;
	}

	it.each([
		['公開範囲のコピーボタンを表示して', 'showCopyVisibilityButtonInNoteFooter'],
		['投稿フォームの公開範囲ごとの枠の色分けをオンにして', 'postFormVisibilityBorder.enabled'],
		['ノートの返信ボタンを表示', 'showReplyButtonInNoteFooter'],
		['アイコンデコを表示して', 'showAvatarDecorations'],
		['リアクション数をオンにして', 'showReactionsCount'],
		['無限スクロールを有効にして', 'enableInfiniteScroll'],
		['ノートのクリップボタンを表示して', 'showClipButtonInNoteFooter'],
		['ノートのリノートボタンを表示して', 'showRenoteButtonInNoteFooter'],
		['リアクションボタンを表示して', 'showDoReactionButtonInNoteFooter'],
		['親ノートのアクションを表示して', 'showSubNoteFooterButton'],
		['通知内の返信の設定をオンにして', 'showReplyInNotification'],
		['ノート本文の余白をオンにして', 'showGapBodyOfTheNote'],
		['長いノートの折りたたみをオンにして', 'collapseLongNoteContent'],
		['リノートの折りたたみを有効にして', 'collapseRenotes'],
		['返信の折りたたみをオンにして', 'collapseReplies'],
		['季節のエフェクトを有効にして', 'enableSeasonalScreenEffect'],
		['引っ張って更新をオンにして', 'enablePullToRefresh'],
		['未読通知の数の設定をオンにして', 'showUnreadNotificationsCount'],
	] as const)('本人の設定を個別に保存し、同じキーだけを取り消せる %s', async (raw, key) => {
		const row = simpleNav as Record<string, unknown>;
		row[key] = false;
		const change = await run(raw);
		expect(change.kind).toBe('displayOption.configure');
		expect(row[key]).toBe(false);
		const effect = await change.apply();
		expect(row[key]).toBe(true);
		expect(effect.answer.links?.[0]?.path).toContain('/settings?focusSetting=');
		row.keep = true;
		const undo = await effect.undo?.();
		expect(undo?.type).toBe('mutation');
		if (undo?.type === 'mutation') await undo.apply();
		expect(row[key]).toBe(false);
		expect(row.keep).toBe(true);
	});

	it('現在の設定はオン・オフの表で返し、質問・否定・設定検索・引用の投稿は変更しない', async () => {
		const row = simpleNav as Record<string, unknown>;
		row.showCopyVisibilityButtonInNoteFooter = true;
		const raw = '公開範囲のコピーボタンって今オン？';
		const view = await preferences(parse(raw)[0].intent, context(raw));
		expect(view.type).toBe('result');
		expect(view.answer.table?.rows[0].at(-1)).toBe('オン');
		for (const s of ['公開範囲のコピーボタンを非表示にしないで', '返信ボタンを非表示にする設定はどこ？', '「返信ボタンを非表示にして」と投稿', '無限スクロールをオンにしたらどうなる？']) {
			const d = parse(s)[0].intent;
			expect(d.kind === 'displayOption' && d.on != null, s).toBe(false);
		}
		expect(parse('トレンドの投稿を見せて')[0].intent.kind).toBe('blocked');
	});

	it.each(['無限スクロールは今オフか', '無限スクロールは現在オフ', '無限スクロールはオフです', '無限スクロールはオフか教えて', '無限スクロールってオフかな'])('疑問符を省いた確認で設定を書き換えない %s', async message => {
		const row = simpleNav as Record<string, unknown>;
		row.enableInfiniteScroll = true;
		const d = parse(message)[0].intent;
		expect(d).toMatchObject({ kind: 'displayOption', key: 'enableInfiniteScroll', list: true });
		const response = await preferences(d, context(message));
		expect(response.type).toBe('result');
		expect(response.answer.table?.rows[0].at(-1)).toBe('オン');
		expect(row.enableInfiniteScroll).toBe(true);
	});

	it('アニメーションを減らす設定は保存値の反転で、動きを増やすときは確認する', async () => {
		const row = simpleNav as Record<string, unknown>;
		row.animation = true;
		const change = await run('アニメーションを減らすをオンにして');
		await change.apply();
		expect(row.animation).toBe(false);
		const increase = await run('アニメーションを減らすをオフにして');
		expect(increase.confirm).toBe(true);
		expect(row.animation).toBe(false);
		await increase.apply();
		expect(row.animation).toBe(true);
	});

	it('変更待ち・取り消し待ちに値が変わった場合は書き戻さない', async () => {
		const row = simpleNav as Record<string, unknown>;
		row.showAvatarDecorations = true;
		const change = await run('アイコンのデコレーションを非表示にして');
		row.showAvatarDecorations = false;
		await expect(change.apply()).rejects.toMatchObject({ code: 'HATABO_STALE' });
		row.showAvatarDecorations = true;
		const effect = await (await run('アイコンデコをオフにして')).apply();
		row.showAvatarDecorations = true;
		expect((await effect.undo?.())?.type).toBe('result');
	});

	it('UI Cのタイムラインの排他的な2項目だけを復元し、他の表示設定は残す', async () => {
		const target = state.value!.timelines.find(t => t.id === 'local')!;
		Object.assign(target, { withReplies: false, onlyFiles: true });
		const effect = await (await run('ローカルタイムラインで返信を含めて')).apply();
		const updated = state.value!.timelines.find(t => t.id === 'local')!;
		updated.hideBots = true;
		const undo = await effect.undo?.();
		expect(undo?.type).toBe('mutation');
		if (undo?.type === 'mutation') await undo.apply();
		expect(state.value!.timelines.find(t => t.id === 'local')).toMatchObject({ hideBots: true, withReplies: false, onlyFiles: true });
	});

	it.each(['code', 'hataskey3', 'simple', 'virtual'] as const)('タイムラインの並び順を %s だけ元に戻せる', async target => {
		setTimelineOrderUi(target);
		const nav = structuredClone(simpleNav['simpleUi.topNav']);
		const tabs = [...simpleNav['virtual.timelineOrder']];
		const ids = state.value!.timelines.map(t => t.id);
		const effect = await (await run('ローカルタイムラインを一番上に移動')).apply();
		const undo = await effect.undo?.();
		expect(undo?.type).toBe('mutation');
		if (undo?.type === 'mutation') await undo.apply();
		expect(state.value!.timelines.map(t => t.id)).toEqual(ids);
		expect(simpleNav['simpleUi.topNav']).toEqual(nav);
		expect(simpleNav['virtual.timelineOrder']).toEqual(tabs);
	});

	it('並び替えの後に別の画面で順序が変わったら巻き戻さない', async () => {
		const effect = await (await run('ローカルタイムラインを一番上に移動')).apply();
		state.value!.timelines.reverse();
		expect((await effect.undo?.())?.type).toBe('result');
		expect(save).toHaveBeenCalledTimes(1);
	});
});

describe('設定の取り消しを確定する際の確認', () => {
	it('UI C のレイアウト設定以外を維持し、操作後に更新された値は取り消さない', async () => {
		const raw = 'UI Cのアニメーションをオフにして';
		const change = await preferences(parse(raw)[0].intent, context(raw));
		expect(change.type).toBe('mutation');
		if (change.type !== 'mutation') return;
		const effect = await change.apply();
		const pending = await effect.undo?.();
		expect(pending?.type).toBe('mutation');
		state.value!.motion = true;
		if (pending?.type === 'mutation') await expect(pending.apply()).rejects.toMatchObject({ code: 'HATABO_STALE' });
		// 最初の変更後に不一致を検出した段階で、二度目の保存処理には入らない。
		expect(save).toHaveBeenCalledTimes(1);
	});

	it('テーマを直前の値に戻す前にも現在のテーマを照合する', async () => {
		const raw = 'テーマを桜にして';
		const { chatTheme } = await import('@/ui/chat/workspace.js');
		const theme = chatTheme as { value: string };
		theme.value = 'night';
		setTheme.mockImplementation((next: string) => { theme.value = next; });
		const change = await preferences(parse(raw)[0].intent, context(raw));
		if (change.type !== 'mutation') throw Error(raw);
		const effect = await change.apply();
		const undo = await effect.undo?.();
		expect(undo?.type).toBe('mutation');
		if (undo?.type === 'mutation') await undo.apply();
		expect(theme.value).toBe('night');
		expect((await effect.undo?.())?.type).toBe('result');
	});

	it('UI Sのモバイル専用の並びも一緒に戻す', async () => {
		setTimelineOrderUi('hataskey3');
		const { miLocalStorage } = await import('@/local-storage.js');
		const raw = 'ローカルタイムラインを一番上に移動';
		const change = await preferences(parse(raw)[0].intent, context(raw));
		if (change.type !== 'mutation') throw Error(raw);
		miLocalStorage.setItem('hataskeyUi3MobileOrder', '["following","local"]');
		const effect = await change.apply();
		expect(miLocalStorage.getItem('hataskeyUi3MobileOrder')).toBeNull();
		const undo = await effect.undo?.();
		expect(undo?.type).toBe('mutation');
		if (undo?.type === 'mutation') await undo.apply();
		expect(miLocalStorage.getItem('hataskeyUi3MobileOrder')).toBe('["following","local"]');
	});
});
