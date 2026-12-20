/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import type { Component } from 'vue';

const account = vi.hoisted(() => ({ me: { id: 'me', username: 'me', name: '旗茶', isAdmin: true, isModerator: false } }));
vi.mock('@/i.js', () => ({ $i: account.me }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	const tx = new Proxy<Record<string, (params: Record<string, unknown>) => string>>({}, { get: (_target, key) => (params: Record<string, unknown>) => `${String(key)}:${JSON.stringify(params)}` });
	return { i18n: {
		ts: { somethingHappened: 'error', _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _notificationGroup: text, _issue: text, _exportRange: text } } },
		tsx: { _hata: { _hatafeed: { _shared: tx, _notificationGroup: tx, _issue: tx } } },
	} };
})().i18n));
vi.mock('@@/js/config.js', () => ({ url: 'https://example.invalid', lang: 'ja-JP', version: 'test' }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
const pickers = vi.hoisted(() => ({ selectUser: vi.fn(), selectDriveFiles: vi.fn(async () => [{ id: 'file1', url: 'https://example.invalid/icon.webp', thumbnailUrl: 'https://example.invalid/icon-s.webp' }]) }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => pickers }));
const download = vi.hoisted(() => ({ json: vi.fn() }));
vi.mock('@/utility/hatafeed-export.js', async importOriginal => ({ ...await importOriginal<typeof import('@/utility/hatafeed-export.js')>(), downloadHataFeedJson: download.json }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<span data-avatar/>' } }));

import HataFeedIssueAdmin from './HataFeedIssueAdmin.vue';
import HataFeedIssueAdminMobile from './HataFeedIssueAdminMobile.vue';
import { statusLabel } from '@/utility/hatafeed.js';

const user = (name: string, id = `u-${name}`) => ({ id, name, username: name });
const row = (number: number, extra: Record<string, unknown> = {}) => ({ id: `i${number}`, number, title: `題名${number}`, status: 'open', category: 'bug', priority: 'normal', createdAt: '2026-11-24T00:00:00.000Z', createdBy: user('こまち'), commentsCount: 3, agreementsCount: 12, pinned: false, closed: false, assignees: [], description: `本文${number}`, resolutionNote: null, files: [], ...extra });

type Store = { issues: Record<string, ReturnType<typeof row>>; moderators: Record<string, ReturnType<typeof user>[]>; projects: Record<string, unknown>[]; canAssign: boolean };
let store: Store;

function reset(): Store {
	const issues = [row(120, { pinned: true, title: 'はじめに' }), row(149), row(148, { priority: 'high' }), row(147, { status: 'planned' }), row(145, { status: 'closed', closed: true })];
	return {
		issues: Object.fromEntries(issues.map(issue => [issue.id, issue])),
		moderators: { i147: [user('しのぶ')] },
		projects: [
			{ id: 'p', name: 'Hataskey', genre: 'SNS', description: '本体', url: 'https://example.invalid/', color: '#F28C9E', isOfficial: true, suspended: false, ownerId: 'me', assignPermission: 'admin', iconUrl: null },
			{ id: 'q', name: '旧ドキュメント', genre: null, description: '', url: null, color: '#123456', isOfficial: false, suspended: true, ownerId: 'me', assignPermission: 'moderator', iconUrl: 'https://example.invalid/q.webp' },
		],
		canAssign: true,
	};
}

function respond(): void {
	api.call.mockImplementation(async (endpoint: string, params: Record<string, any>) => {
		const all = Object.values(store.issues);
		const id = String(params.issueId);
		switch (endpoint) {
			case 'hata/feedback/issues': {
				const list = all.filter(issue => params.includeClosed || !issue.closed)
					.filter(issue => !params.statuses || params.statuses.includes(issue.status))
					.filter(issue => params.assignment !== 'unassigned' || !(store.moderators[issue.id]?.length))
					.filter(issue => !params.answered || issue.id === 'i147')
					.filter(issue => !params.query || issue.title.includes(params.query));
				return list.map(issue => ({ ...issue, assignees: store.moderators[issue.id] ?? [] }));
			}
			case 'hata/feedback/issues/status-counts': {
				if (params.projectId === 'q') return { total: 6 };
				const list = all.filter(issue => params.includeClosed || !issue.closed).filter(issue => params.assignment !== 'unassigned' || !(store.moderators[issue.id]?.length)).filter(issue => !params.answered || issue.id === 'i147');
				return { total: list.length, open: list.filter(issue => issue.status === 'open').length };
			}
			case 'hata/feedback/issues/show': return { issue: { ...store.issues[id] }, canManage: true, canAssign: store.canAssign, moderators: store.moderators[id] ?? [], participants: [] };
			case 'hata/feedback/comments': return id === 'i147' ? [
				{ id: 'c1', text: 'どの曜日から？', user: user('しのぶ'), createdAt: '2026-11-24T00:00:00.000Z', mark: 'question', files: [] },
				{ id: 'c2', text: '月曜から #148', user: user('こまち'), createdAt: '2026-11-24T01:00:00.000Z', mark: null, files: [] },
			] : [];
			case 'hata/feedback/issues/update': { Object.assign(store.issues[id], params); return { ...store.issues[id] }; }
			case 'hata/feedback/issues/close': { Object.assign(store.issues[id], { closed: params.close, status: params.close ? 'closed' : 'open' }); return {}; }
			case 'hata/feedback/issues/delete': { delete store.issues[id]; return {}; }
			case 'hata/feedback/comments/mark': return { mark: params.mark };
			case 'users/show': { if (params.username !== 'minato') throw new Error('not found'); return user('みなと', 'u-minato'); }
			case 'hata/feedback/moderators/grant': return {};
			case 'hata/feedback/moderators/revoke': return {};
			case 'hata/feedback/issues/export-count': return { count: params.statuses ? 2 : 41 };
			case 'hata/feedback/issues/export': return { issueCount: 41, issues: [] };
			case 'hata/feedback/projects': return store.projects.map(project => ({ ...project }));
			case 'hata/feedback/projects/create': { const created = { id: 'n', isOfficial: false, suspended: false, assignPermission: 'admin', ownerId: 'me', iconUrl: null, ...params }; store.projects.push(created); return created; }
			case 'hata/feedback/projects/update': { Object.assign(store.projects.find(project => project.id === params.projectId)!, params); return {}; }
			case 'hata/feedback/projects/delete': { store.projects = store.projects.filter(project => project.id !== params.projectId); return {}; }
			default: throw new Error(`unexpected ${endpoint}`);
		}
	});
}

let cleanup: (() => void) | undefined;
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); vi.setSystemTime(new Date('2026-11-24T18:02:00')); store = reset(); respond(); account.me.isAdmin = true; window.localStorage.clear(); });
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); api.call.mockReset(); download.json.mockReset(); window.document.body.innerHTML = ''; });

function unmount(): void { cleanup?.(); cleanup = undefined; }

async function flush() { for (let i = 0; i < 14; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(component: Component, options: { compact?: boolean; issueId?: string | null } = {}) {
	const overlay = window.document.createElement('div');
	const target = window.document.createElement('div');
	window.document.body.append(target, overlay);
	const state = reactive({ compact: options.compact ?? false, issueId: options.issueId ?? null as string | null, projectId: 'p' });
	const events: [string, ...unknown[]][] = [];
	const app = createApp(defineComponent({ setup: () => () => h(component, {
		projectId: state.projectId, active: true, issueId: state.issueId, overlay, ...(component === HataFeedIssueAdmin ? { compact: state.compact } : {}),
		onClose: () => events.push(['close']), onOpenIssue: (id: string) => events.push(['openIssue', id]), onChanged: () => events.push(['changed']), onProjectsChanged: () => events.push(['projectsChanged']),
	}) }));
	app.component('MkTime', { props: ['time', 'mode'], render: () => h('time') });
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
	app.component('Mfm', { props: ['text'], setup: props => () => h('span', props.text as string) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); overlay.remove(); };
	await flush();
	return { target, overlay, state, events };
}

const label = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.getAttribute('aria-label')?.startsWith(text) || el.textContent?.trim().startsWith(text))!;
const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);
const rows = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-admin-issue]')].map(el => el.dataset.adminIssue);
const radio = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(el => el.textContent === text)!;

async function tick(ms: number) { vi.advanceTimersByTime(ms); await flush(); }

describe('HataFeed のイシューの管理（PC）', () => {
	test('新着から開き、先頭のイシューを選ぶ。固定は新着と担当未定に出さない。件数は読み上げにも', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		expect(rows(target)).toEqual(['i149', 'i148']);
		expect(target.querySelector('h2')?.textContent).toBe('#149 題名149');
		expect([...target.querySelectorAll('[aria-label="絞り込み"] [role="tab"]')].map(el => el.getAttribute('aria-label'))).toEqual(['新着 2件', '担当未定 2件', '回答あり 1件', 'すべて 5件']);
		expect(label(target, 'イシュー（新着2件）').getAttribute('aria-selected')).toBe('true');
		label(target, '回答あり').click();
		await flush();
		expect(rows(target)).toEqual(['i147']);
		expect(calls('hata/feedback/issues').at(-1)).toMatchObject({ answered: true });
		label(target, 'すべて').click();
		await flush();
		expect(rows(target)).toEqual(['i120', 'i149', 'i148', 'i147', 'i145']);
		// 受付終了・優先度 高・固定・担当
		const of = (id: string) => target.querySelector(`[data-admin-issue="${id}"]`)!;
		expect(of('i145').querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(statusLabel.closed);
		expect(of('i148').querySelector('[aria-label="優先度 高"]')).not.toBeNull();
		expect(of('i120').querySelector('[aria-label="固定"]')).not.toBeNull();
		expect(of('i147').querySelector('[aria-label="担当 しのぶ"]')).not.toBeNull();
		expect(of('i149').querySelector('[aria-label="担当未定"]')).not.toBeNull();
	});

	test('並べて出すとき：新着にないイシューを選んで開いたら、一覧は「すべて」。新着にあれば「新着」のまま', async () => {
		store.issues.i147.status = 'resolved';
		const opened = await mount(HataFeedIssueAdmin, { issueId: 'i147' });
		const selected = (target: HTMLElement) => target.querySelector('[data-admin-issue="i147"]');
		expect(opened.target.querySelector('[data-admin-issue]')).not.toBeNull();
		expect(selected(opened.target)).not.toBeNull();
		expect(api.call.mock.calls.filter(([endpoint]) => endpoint === 'hata/feedback/issues').at(-1)?.[1]).toMatchObject({ includeClosed: true });
		unmount();
		api.call.mockClear();
		store.issues.i147.status = 'open';
		const kept = await mount(HataFeedIssueAdmin, { issueId: 'i147' });
		expect(selected(kept.target)).not.toBeNull();
		expect(api.call.mock.calls.filter(([endpoint, params]) => endpoint === 'hata/feedback/issues' && params.includeClosed)).toHaveLength(0);
		unmount();
		// 狭い窓（一覧と詳細を重ねる）では、戻ったときの一覧を変えない
		api.call.mockClear();
		store.issues.i147.status = 'resolved';
		await mount(HataFeedIssueAdmin, { issueId: 'i147', compact: true });
		expect(api.call.mock.calls.filter(([endpoint, params]) => endpoint === 'hata/feedback/issues' && params.includeClosed)).toHaveLength(0);
	});

	test('状態・優先度・固定は下書き。別のイシューへ移っても残り、変えたところだけ保存する', async () => {
		const { target, events } = await mount(HataFeedIssueAdmin);
		const save = () => label(target, '変更を保存');
		expect(save().disabled).toBe(true);
		expect(target.querySelector('textarea')).toBeNull();
		radio(target, statusLabel.resolved).click();
		radio(target, '高').click();
		await flush();
		const note = target.querySelector('textarea')!;
		expect(note.placeholder).toBe('対応した内容');
		note.value = '直しました';
		note.dispatchEvent(new Event('input'));
		await flush();
		expect(label(target, '変更を元に戻す')).not.toBeUndefined();
		// 別のイシューへ
		target.querySelector<HTMLButtonElement>('[data-admin-issue="i148"]')!.click();
		await flush();
		expect(save().disabled).toBe(true);
		target.querySelector<HTMLButtonElement>('[data-admin-issue="i149"]')!.click();
		await flush();
		expect(radio(target, statusLabel.resolved).getAttribute('aria-checked')).toBe('true');
		save().click();
		await flush();
		expect(calls('hata/feedback/issues/update')).toEqual([{ issueId: 'i149', status: 'resolved', priority: 'high', resolutionNote: '直しました' }]);
		expect(target.querySelector('[role="status"]')?.textContent).toBe('#149 の変更を保存しました');
		expect(save().disabled).toBe(true);
		expect(events).toContainEqual(['changed']);
		await tick(2600);
		expect(target.querySelector('[role="status"]')).toBeNull();
		// 元に戻す
		target.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
		await flush();
		expect(target.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
		label(target, '変更を元に戻す').click();
		await flush();
		expect(target.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false');
		expect(calls('hata/feedback/issues/update')).toHaveLength(1);
	});

	test('カテゴリは8つ（ベータ機能も）。保存に失敗したら、下書きを残してお知らせを出す', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		const select = target.querySelector('select')!;
		expect([...select.options].map(option => option.value)).toEqual(['bug', 'improvement', 'unresolved', 'featureRequest', 'adoptionRequest', 'security', 'betaFeature', 'other']);
		select.value = 'betaFeature';
		select.dispatchEvent(new Event('change'));
		await flush();
		api.call.mockImplementationOnce(async () => { throw new Error('no'); });
		label(target, '変更を保存').click();
		await flush();
		expect(target.querySelector('[role="status"]')?.textContent).toBe('変更を保存できませんでした');
		expect(target.querySelector('select')!.value).toBe('betaFeature');
		expect(label(target, '変更を保存').disabled).toBe(false);
	});

	test('受付の終了と再開・削除の確認（キャンセルでは消えない。消したら隣のイシューへ）', async () => {
		const { target, overlay } = await mount(HataFeedIssueAdmin);
		label(target, '受付を終了').click();
		await flush();
		expect(calls('hata/feedback/issues/close')).toEqual([{ issueId: 'i149', close: true }]);
		label(target, '受付を再開').click();
		await flush();
		expect(calls('hata/feedback/issues/close').at(-1)).toEqual({ issueId: 'i149', close: false });
		label(target, 'イシューを削除').click();
		await flush();
		const dialog = () => overlay.querySelector<HTMLElement>('[role="alertdialog"]');
		expect(dialog()!.textContent).toContain('#149 を削除しますか');
		expect(window.document.activeElement?.textContent).toBe('キャンセル');
		label(dialog()!, 'キャンセル').click();
		await flush();
		expect(dialog()).toBeNull();
		expect(calls('hata/feedback/issues/delete')).toEqual([]);
		label(target, 'イシューを削除').click();
		await flush();
		label(dialog()!, '削除する').click();
		await flush();
		expect(calls('hata/feedback/issues/delete')).toEqual([{ issueId: 'i149' }]);
		expect(dialog()).toBeNull();
		expect(target.querySelector('h2')?.textContent).toBe('#148 題名148');
		expect(rows(target)).toEqual(['i148']);
	});

	test('確認を出しているあいだに別のイシューを選んだら、確認は取り下げる', async () => {
		const { target, overlay } = await mount(HataFeedIssueAdmin);
		label(target, 'イシューを削除').click();
		await flush();
		expect(overlay.querySelector('[role="alertdialog"]')).not.toBeNull();
		target.querySelector<HTMLButtonElement>('[data-admin-issue="i148"]')!.click();
		await flush();
		expect(overlay.querySelector('[role="alertdialog"]')).toBeNull();
		expect(calls('hata/feedback/issues/delete')).toEqual([]);
	});

	test('担当者：追加・見つからない・外す。決められない人には一覧だけ', async () => {
		const { target } = await mount(HataFeedIssueAdmin, { issueId: 'i147' });
		const input = () => target.querySelector<HTMLInputElement>('input[aria-label="担当に追加するユーザー"]')!;
		const add = async (text: string) => { input().value = text; input().dispatchEvent(new Event('input')); await flush(); input().closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush(); };
		await add('@nobody');
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('そのユーザーは見つかりません');
		expect(calls('hata/feedback/moderators/grant')).toEqual([]);
		await add('@minato');
		expect(calls('users/show').at(-1)).toEqual({ username: 'minato', host: null });
		expect(calls('hata/feedback/moderators/grant')).toEqual([{ issueId: 'i147', userId: 'u-minato' }]);
		expect(target.querySelector('[role="alert"]')).toBeNull();
		expect([...target.querySelectorAll('ul[aria-labelledby$="-assign"] li')].map(el => el.textContent)).toEqual(['しのぶ', 'みなと']);
		// 同じ人をもう一度足しても重ねない
		await add('minato');
		expect(calls('hata/feedback/moderators/grant')).toHaveLength(1);
		label(target, 'しのぶを担当から外す').click();
		await flush();
		expect(calls('hata/feedback/moderators/revoke')).toEqual([{ issueId: 'i147', userId: 'u-しのぶ' }]);
		unmount();
		store.canAssign = false;
		const limited = await mount(HataFeedIssueAdmin, { issueId: 'i147' });
		expect(limited.target.querySelector('input[aria-label="担当に追加するユーザー"]')).toBeNull();
		expect(label(limited.target, 'しのぶを担当から外す')).toBeUndefined();
		expect(limited.target.textContent).toContain('このプロジェクトの担当者は、管理者が決めます');
	});

	test('最近のコメントの重要・質問の印。本文の #番号 はリンク', async () => {
		const { target, events } = await mount(HataFeedIssueAdmin, { issueId: 'i147' });
		const important = target.querySelector<HTMLButtonElement>('[aria-label="重要の印（こまちのコメント）"]')!;
		expect(target.querySelector('[aria-label="質問の印（しのぶのコメント）"]')?.getAttribute('aria-pressed')).toBe('true');
		important.click();
		await flush();
		expect(calls('hata/feedback/comments/mark')).toEqual([{ commentId: 'c2', mark: 'important' }]);
		expect(important.getAttribute('aria-pressed')).toBe('true');
		target.querySelector<HTMLButtonElement>('[aria-label="質問の印（しのぶのコメント）"]')!.click();
		await flush();
		expect(calls('hata/feedback/comments/mark').at(-1)).toEqual({ commentId: 'c1', mark: null });
		expect(target.textContent).toContain('[#148](https://example.invalid/hatafeed/n/148)');
		expect(target.querySelector('h2')?.classList.contains('_selectable')).toBe(true);
		expect([...target.querySelectorAll('._selectable')].map(el => el.textContent)).toEqual(expect.arrayContaining(['本文147', 'どの曜日から？']));
		label(target, '#147 をイシューの画面で開く').click();
		label(target, 'イシューの画面へ').click();
		expect(events.filter(([name]) => name !== 'changed')).toEqual([['openIssue', 'i147'], ['close']]);
	});

	test('検索は伸びるボタン。打ち終わってから探し、閉じると言葉も消える', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		label(target, 'イシューを検索').click();
		await flush();
		const input = target.querySelector<HTMLInputElement>('[role="search"] input')!;
		expect(window.document.activeElement).toBe(input);
		input.value = '148';
		input.dispatchEvent(new Event('input'));
		await flush();
		const before = calls('hata/feedback/issues').length;
		await tick(300);
		expect(calls('hata/feedback/issues').length).toBe(before + 1);
		expect(rows(target)).toEqual(['i148']);
		label(target, '検索を閉じる').click();
		await flush();
		expect(target.querySelector('[role="search"] input')).toBeNull();
		expect(rows(target)).toEqual(['i149', 'i148']);
	});

	// 狭い窓（デッキ UI）。モックは無いので、イシューのタブと同じ入れ替えにした
	test('狭い窓：一覧だけで、勝手に読まない。選ぶと入れ替わり、← で同じ行へ戻る', async () => {
		const { target, state } = await mount(HataFeedIssueAdmin, { compact: true });
		const detail = target.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(calls('hata/feedback/issues/show')).toEqual([]);
		expect([detail.dataset.open, detail.hasAttribute('inert')]).toEqual(['false', true]);
		const button = target.querySelector<HTMLButtonElement>('[data-admin-issue="i148"]')!;
		button.click();
		await flush();
		expect([detail.dataset.open, detail.hasAttribute('inert'), window.document.activeElement === detail]).toEqual(['true', false, true]);
		expect(detail.querySelector('h2')?.textContent).toBe('#148 題名148');
		label(detail, '一覧へ戻る').click();
		await flush();
		expect(detail.dataset.open).toBe('false');
		expect(window.document.activeElement).toBe(button);
		// 広げると3列（並べて出す）
		state.compact = false;
		await flush();
		expect(target.querySelector('[role="dialog"]')).toBeNull();
	});
});

describe('HataFeed の書き出し', () => {
	test('開くと該当の件数。選び直すと数え直し、何も選ばなければ「すべて」。書き出すと、この端末に残る', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		label(target, '書き出し').click();
		await flush();
		const number = () => target.querySelector('section[aria-label="書き出し"] [role="status"]')!.textContent;
		expect(number()).toBe('41件');
		expect(calls('hata/feedback/issues/export-count')[0]).toMatchObject({ projectId: 'p', closedState: 'all' });
		expect(Object.keys(calls('hata/feedback/issues/export-count')[0])).not.toContain('statuses');
		const chip = [...target.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="状態"] button')].find(el => el.textContent === statusLabel.planned)!;
		chip.click();
		await flush();
		expect(chip.getAttribute('aria-pressed')).toBe('true');
		expect(target.textContent).toContain('選んだ状態だけ');
		await tick(300);
		expect(number()).toBe('2件');
		expect(calls('hata/feedback/issues/export-count').at(-1)).toMatchObject({ statuses: ['planned'] });
		// コードを外して書き出す
		[...target.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(el => el.textContent === 'コード')!.click();
		await flush();
		label(target, '書き出す').click();
		await flush();
		expect(calls('hata/feedback/issues/export')).toHaveLength(1);
		expect(calls('hata/feedback/issues/export')[0]).toMatchObject({ statuses: ['planned'], includeCode: false, includeComments: true });
		expect(download.json).toHaveBeenCalledWith(expect.objectContaining({ issueCount: 41 }), expect.stringMatching(/^hatafeed-issues-p-2026-11-\d\d\.json$/u));
		expect([...target.querySelectorAll('section[aria-label="書き出し"] li')].map(el => el.textContent)).toEqual(['11/24 18:0241件']);
		unmount();
		const again = await mount(HataFeedIssueAdmin);
		label(again.target, '書き出し').click();
		await flush();
		expect([...again.target.querySelectorAll('section[aria-label="書き出し"] li')].map(el => el.textContent)).toEqual(['11/24 18:0241件']);
	});

	test('範囲が正しくないときは書き出せない（陽性対照：直すと書き出せる）', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		label(target, '書き出し').click();
		await flush();
		const type = async (name: string, value: string) => { const input = target.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!; input.value = value; input.dispatchEvent(new Event('input')); await flush(); await tick(300); };
		const button = () => label(target, '書き出す');
		await type('番号（から）', '9');
		await type('番号（まで）', '3');
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('numberOrder');
		expect(button().disabled).toBe(true);
		await type('番号（まで）', 'あ');
		expect(target.querySelector('[role="alert"]')?.textContent).toBe('番号は数字で入力してください');
		await type('番号（まで）', '#30');
		expect(target.querySelector('[role="alert"]')).toBeNull();
		expect(calls('hata/feedback/issues/export-count').at(-1)).toMatchObject({ numberFrom: 9, numberTo: 30 });
		expect(button().disabled).toBe(false);
	});

	test('1時間の回数を超えたときは、その旨を出す', async () => {
		const { target } = await mount(HataFeedIssueAdmin);
		label(target, '書き出し').click();
		await flush();
		api.call.mockImplementationOnce(async () => { throw Object.assign(new Error('limit'), { code: 'RATE_LIMIT_EXCEEDED' }); });
		label(target, '書き出す').click();
		await flush();
		expect([...target.querySelectorAll('[role="status"]')].map(el => el.textContent)).toContain('1時間に書き出せる回数を超えました');
		expect(download.json).not.toHaveBeenCalled();
	});
});

describe('HataFeed のプロジェクトの管理', () => {
	async function open(options: { compact?: boolean } = {}) {
		const mounted = await mount(HataFeedIssueAdmin, options);
		label(mounted.target, 'プロジェクト').click();
		await flush();
		return mounted;
	}

	const field = (root: ParentNode, name: string) => [...root.querySelectorAll('label')].find(el => el.textContent?.startsWith(name))!.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;

	async function type(root: ParentNode, name: string, value: string) { const input = field(root, name); input.value = value; input.dispatchEvent(new Event('input')); await flush(); }

	test('一覧（件数・既定・停止中）。既定は削除できない。見本に無い色も選べる', async () => {
		const { target } = await open();
		expect([...target.querySelectorAll<HTMLElement>('[data-project]')].map(el => el.textContent)).toEqual(['HHataskeySNS ・ イシュー 5件既定', '旧ドキュメントジャンル未設定 ・ イシュー 6件停止中']);
		expect(target.textContent).toContain('既定のプロジェクトは削除できません');
		expect(label(target, '削除')).toBeUndefined();
		expect(target.querySelectorAll('[aria-label="色"] [role="radio"]')).toHaveLength(8);
		target.querySelector<HTMLButtonElement>('[data-project="q"]')!.click();
		await flush();
		const colors = [...target.querySelectorAll('[aria-label="色"] [role="radio"]')];
		expect(colors).toHaveLength(9);
		expect(colors.at(-1)?.getAttribute('aria-checked')).toBe('true');
		expect(target.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
		expect(label(target, '削除')).not.toBeUndefined();
	});

	test('変えたところだけ保存。空にした項目は null。アイコンも', async () => {
		const { target, events } = await open();
		expect(label(target, '保存').disabled).toBe(true);
		await type(target, '名前', '');
		expect(label(target, '保存').disabled).toBe(true);
		await type(target, '名前', 'Hataskey 本体');
		await type(target, 'ジャンル', '');
		label(target, 'アイコンを選ぶ').click();
		await flush();
		label(target, '保存').click();
		await flush();
		expect(calls('hata/feedback/projects/update')).toEqual([{ projectId: 'p', name: 'Hataskey 本体', genre: null, iconFileId: 'file1' }]);
		expect(events).toContainEqual(['projectsChanged']);
		expect(target.querySelector('[role="status"]')?.textContent).toBe('Hataskey 本体を保存しました');
	});

	test('担当者を決められる人：管理者は選べる。モデレーターには選べない', async () => {
		const { target } = await open();
		radio(target, 'モデレーター').click();
		await flush();
		label(target, '保存').click();
		await flush();
		expect(calls('hata/feedback/projects/update')).toEqual([{ projectId: 'p', assignPermission: 'moderator' }]);
		unmount();
		account.me.isAdmin = false;
		const limited = await open();
		expect(radio(limited.target, 'モデレーター').disabled).toBe(true);
		expect(limited.target.textContent).toContain('変えられるのは管理者だけです');
	});

	test('新しいプロジェクト：名前を入れると作れる。停止と担当の設定は続けて保存。作りかけは削除で消える', async () => {
		const { target, overlay } = await open();
		label(target, '新しいプロジェクト').click();
		await flush();
		expect(target.querySelectorAll('[data-project]')).toHaveLength(3);
		label(target, '削除').click();
		await flush();
		expect(overlay.querySelector('[role="alertdialog"]')?.textContent).toContain('まだ保存していない内容は消えます');
		label(overlay, '削除する').click();
		await flush();
		expect(calls('hata/feedback/projects/delete')).toEqual([]);
		expect(target.querySelectorAll('[data-project]')).toHaveLength(2);
		label(target, '新しいプロジェクト').click();
		await flush();
		await type(target, '名前', ' Hatady ');
		radio(target, 'モデレーター').click();
		target.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
		await flush();
		label(target, '保存').click();
		await flush();
		expect(calls('hata/feedback/projects/create')).toEqual([{ name: 'Hatady', genre: null, description: '', url: null, color: '#D9C26B', iconFileId: null }]);
		expect(calls('hata/feedback/projects/update')).toEqual([{ projectId: 'n', suspended: true, assignPermission: 'moderator' }]);
		expect(target.querySelector('[data-project="n"]')?.getAttribute('aria-current')).toBe('true');
	});

	test('削除の確認には、消えるイシューの件数を出す', async () => {
		const { target, overlay, events } = await open();
		target.querySelector<HTMLButtonElement>('[data-project="q"]')!.click();
		await flush();
		label(target, '削除').click();
		await flush();
		expect(overlay.querySelector('[role="alertdialog"]')?.textContent).toContain('旧ドキュメント を削除しますか');
		expect(overlay.querySelector('[role="alertdialog"]')?.textContent).toContain('プロジェクトのイシュー 6件もまとめて削除され');
		label(overlay, '削除する').click();
		await flush();
		expect(calls('hata/feedback/projects/delete')).toEqual([{ projectId: 'q' }]);
		expect(events).toContainEqual(['projectsChanged']);
		expect([...target.querySelectorAll<HTMLElement>('[data-project]')].map(el => el.dataset.project)).toEqual(['p']);
	});

	test('狭い窓：一覧だけ。選ぶと設定が入り、一覧へ戻れる', async () => {
		const { target } = await open({ compact: true });
		const form = target.querySelector<HTMLElement>('section[aria-label="プロジェクトの設定"]')!;
		expect([form.dataset.open, form.hasAttribute('inert')]).toEqual(['false', true]);
		const button = target.querySelector<HTMLButtonElement>('[data-project="q"]')!;
		button.click();
		await flush();
		expect([form.dataset.open, form.hasAttribute('inert'), window.document.activeElement === form]).toEqual(['true', false, true]);
		label(form, 'プロジェクトの一覧へ戻る').click();
		await flush();
		expect(form.dataset.open).toBe('false');
		expect(window.document.activeElement).toBe(button);
	});
});

describe('HataFeed のイシューの管理（スマホ）', () => {
	test('見出しは Manage。3つのタブ。一覧は選ぶまで読まない。選ぶと右から開き、戻ると同じ行へ', async () => {
		const { target, events } = await mount(HataFeedIssueAdminMobile);
		expect(target.querySelector('h1')?.textContent).toBe('Manageイシューの管理');
		expect([...target.querySelectorAll('[aria-label="管理の画面"] [role="tab"]')].map(el => el.getAttribute('aria-label'))).toEqual(['イシュー（新着2件）', '書き出し', 'プロジェクト']);
		expect(calls('hata/feedback/issues/show')).toEqual([]);
		const detail = target.querySelector<HTMLElement>('section[role="dialog"]')!;
		expect([detail.dataset.open, detail.hasAttribute('inert')]).toEqual(['false', true]);
		const button = target.querySelector<HTMLButtonElement>('[data-admin-issue="i148"]')!;
		button.click();
		await flush();
		expect(detail.dataset.open).toBe('true');
		expect(detail.querySelector('h2')?.textContent).toBe('題名148');
		expect(target.querySelector('header')?.hasAttribute('inert')).toBe(true);
		radio(detail, statusLabel.planned).click();
		await flush();
		label(detail, '変更を保存').click();
		await flush();
		expect(calls('hata/feedback/issues/update')).toEqual([{ issueId: 'i148', status: 'planned' }]);
		label(detail, '#148 をイシューの画面で開く').click();
		expect(events).toContainEqual(['openIssue', 'i148']);
		label(detail, '一覧へ戻る').click();
		await flush();
		expect(detail.dataset.open).toBe('false');
		expect(window.document.activeElement).toBe(button);
		label(target, 'イシューへ戻る').click();
		expect(events.at(-1)).toEqual(['close']);
	});

	test('イシューを指定して開くと、その詳細から。削除すると一覧へ戻る', async () => {
		const { target, overlay } = await mount(HataFeedIssueAdminMobile, { issueId: 'i147' });
		const detail = target.querySelector<HTMLElement>('section[role="dialog"]')!;
		expect([detail.dataset.open, detail.querySelector('h2')?.textContent]).toEqual(['true', '題名147']);
		label(detail, 'イシューを削除').click();
		await flush();
		expect(overlay.querySelector('[role="alertdialog"]')?.textContent).toContain('#147 を削除しますか');
		label(overlay, '削除する').click();
		await flush();
		expect(calls('hata/feedback/issues/delete')).toEqual([{ issueId: 'i147' }]);
		expect(detail.dataset.open).toBe('false');
	});

	test('書き出しは下に件数とボタン。プロジェクトは選ぶと設定が面の全体に開く', async () => {
		const { target } = await mount(HataFeedIssueAdminMobile);
		label(target, '書き出し').click();
		await flush();
		expect(target.querySelector('[role="search"]')).toBeNull();
		expect([...target.querySelectorAll('[role="status"]')].map(el => el.textContent)).toContain('41件');
		label(target, 'JSONで書き出す').click();
		await flush();
		expect(download.json).toHaveBeenCalledTimes(1);
		label(target, 'プロジェクト').click();
		await flush();
		target.querySelector<HTMLButtonElement>('[data-project="q"]')!.click();
		await flush();
		const form = target.querySelector<HTMLElement>('section[aria-label="プロジェクトの設定"]')!;
		expect(form.dataset.open).toBe('true');
		expect(label(form, 'プロジェクトを削除')).not.toBeUndefined();
	});
});
