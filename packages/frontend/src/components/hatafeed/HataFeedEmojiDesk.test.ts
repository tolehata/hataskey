/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/i.js', () => ({ $i: { id: 'me' }, iAmModerator: false }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _emojiTerms: text, _emojiChangeWizard: text, _emojiApprove: text, _notificationGroup: text } } }, tsx: { _hata: { _hatafeed: { _shared: {}, _notificationGroup: {} } } } } };
})().i18n));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItemAsJson: (key: string) => store.get(key), setItemAsJson: (key: string, value: unknown) => { store.set(key, JSON.parse(JSON.stringify(value))); } } }));
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
const ui = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: ui.notify }));
const pickers = vi.hoisted(() => ({ drive: vi.fn() }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectDriveFiles: pickers.drive }) }));
vi.mock('@/components/HfAvatar.vue', () => ({ default: { template: '<span data-avatar/>' } }));

import HataFeedEmojiChangeDialog from './HataFeedEmojiChangeDialog.vue';
import HataFeedEmojiDesk from './HataFeedEmojiDesk.vue';
import HataFeedEmojiReviewPanel from './HataFeedEmojiReviewPanel.vue';

type Row = Record<string, unknown> & { id: string; status: string };
const user = (id: string) => ({ id, name: id, username: id });
const emoji = (id: string, status: string, extra: Record<string, unknown> = {}): Row => ({ id, name: id, status, createdAt: '2026-11-20T00:00:00.000Z', resolvedAt: status === 'pending' ? null : '2026-11-21T03:05:00.000Z', resolvedComment: null, imageUrl: `https://example.invalid/${id}.webp`, currentEmoji: undefined, latestChange: null, aliases: [], category: 'きもち', license: '自分で描いたもの', localOnly: false, isSensitive: false, sourceType: 'image', originalUrl: null, remoteHost: null, requestedBy: user('こまち'), termsRequired: false, ...extra });
const change = (id: string, status: string, extra: Record<string, unknown> = {}): Row => ({ id, originalRequestId: `o-${id}`, status, kind: 'updateImage', name: id, reason: '表情を明るく', license: '自分で描いたもの', createdAt: '2026-11-22T00:00:00.000Z', updatedAt: '2026-11-22T00:00:00.000Z', previousImageUrl: 'https://example.invalid/old.webp', imageUrl: 'https://example.invalid/new.webp', requestedBy: user('みなと'), termsRequired: false, events: [{ status: 'pending', at: '2026-11-22T00:00:00.000Z', comment: null, actor: null }], ...extra });

let own: Row[];
let queue: Row[];
let changes: Row[];
let logRows: Record<string, unknown>[];
let resolveError: unknown;
let cleanup: (() => void) | undefined;

beforeEach(() => {
	store.clear();
	own = [];
	queue = [];
	changes = [];
	logRows = [];
	resolveError = null;
	ui.notify.mockReset();
	pickers.drive.mockReset();
	window.HTMLElement.prototype.scrollTo = vi.fn() as never;
	window.HTMLElement.prototype.scrollIntoView = vi.fn() as never;
	const list = (rows: Row[], params: Record<string, unknown>) => rows.filter(row => params.id ? row.id === params.id : params.status == null || row.status === params.status).slice(0, Number(params.limit ?? 30));
	const count = (rows: Row[]) => rows.reduce<Record<string, number>>((sum, row) => ({ ...sum, [row.status]: (sum[row.status] ?? 0) + 1 }), {});
	api.call.mockReset().mockImplementation(async (endpoint: string, params: Record<string, unknown>) => {
		const setStatus = (rows: Row[], status: string, extra: Record<string, unknown> = {}) => { if (resolveError) throw resolveError; const row = rows.find(item => item.id === params.requestId)!; Object.assign(row, { status, resolvedComment: params.comment ?? null }, extra); return {}; };
		switch (endpoint) {
			case 'hata/feedback/emoji-requests': return (params.mine ? list(own, params) : list(queue, params)).map(row => ({ ...row }));
			case 'hata/feedback/emoji-change-requests': return list(changes, params).map(row => ({ ...row }));
			case 'hata/feedback/emoji-categories': return ['きもち', 'リアクション'];
			case 'hata/feedback/emoji-quota': return { limit: 3, remaining: 2, termsUrl: 'https://example.invalid/terms' };
			case 'hata/feedback/emoji-reviews': return {
				reviews: params.limit === 0 ? [] : logRows.filter(row => !params.result || row.result === params.result).slice(Number(params.offset ?? 0), Number(params.offset ?? 0) + Number(params.limit)),
				counts: { approved: logRows.filter(row => row.result === 'approved').length, held: 0, rejected: logRows.filter(row => row.result === 'rejected').length },
				reviewers: [user('しのぶ')], queue: { add: count(queue), change: count(changes) },
			};
			case 'hata/feedback/emoji-requests/approve': return setStatus(queue, 'approved');
			case 'hata/feedback/emoji-requests/hold': return setStatus(queue, 'held', { name: params.name ?? 'x', aliases: params.aliases });
			case 'hata/feedback/emoji-requests/reject': return setStatus(queue, 'rejected');
			case 'hata/feedback/emoji-change-requests/approve': return setStatus(changes, 'approved');
			case 'hata/feedback/emoji-change-requests/hold': return setStatus(changes, 'held');
			case 'hata/feedback/emoji-change-requests/reject': return setStatus(changes, 'rejected');
			default: return {};
		}
	});
});
afterEach(() => { unmount(); window.document.body.innerHTML = ''; vi.useRealTimers(); });

function unmount() {
	cleanup?.();
	cleanup = undefined;
}

async function flush() { for (let i = 0; i < 20; i++) { await Promise.resolve(); await nextTick(); } }

function globals(app: ReturnType<typeof createApp>) {
	app.component('MkTime', { props: ['time', 'mode'], render: () => h('time', '2日前') });
	app.component('MkUserName', { props: ['user'], setup: props => () => h('span', (props.user as { name: string }).name) });
}

async function desk(options: { isStaff?: boolean; canManage?: boolean; view?: 'own' | 'review' | 'portal'; kind?: string; compact?: boolean; focusOwn?: string | null; focusReview?: { id: string; change: boolean } | null } = {}) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const events: [string, ...unknown[]][] = [];
	const state = reactive({ view: options.view ?? 'own', kind: options.kind ?? 'add', focusOwn: options.focusOwn ?? null, focusReview: options.focusReview ?? null });
	const app = createApp(defineComponent({ setup: () => () => h(HataFeedEmojiDesk, {
		isStaff: options.isStaff ?? false, canManage: options.canManage ?? false, active: true, view: state.view as never, kind: state.kind as never, quota: { limit: 3, remaining: 2, resetAt: '2026-11-30T00:00:00.000Z' }, focusOwn: state.focusOwn, focusReview: state.focusReview, compact: options.compact ?? false, overlay: null,
		onView: (view: 'own' | 'review' | 'portal') => { state.view = view; events.push(['view', view]); }, onKind: (kind: string) => { state.kind = kind; }, onRequest: () => events.push(['request']),
		onResubmit: (request: { id: string }) => events.push(['resubmit', request.id]), onChange: (request: { id: string }, kind: string) => events.push(['change', request.id, kind]), onChanged: () => events.push(['changed']),
		onFocused: () => { state.focusOwn = null; events.push(['focused']); }, onReviewFocused: () => { state.focusReview = null; events.push(['reviewFocused']); },
	}) }));
	globals(app);
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return { target, events, state };
}

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === text || el.getAttribute('aria-label') === text)!;
const calls = (endpoint: string) => api.call.mock.calls.filter(([name]) => name === endpoint).map(([, params]) => params as Record<string, unknown>);

async function click(element: HTMLElement) { element.click(); await flush(); }

async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
	element.value = value;
	element.dispatchEvent(new Event('input', { bubbles: true }));
	await flush();
}

const tabs = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>(`[role="tablist"][aria-label="${label}"] [role="tab"]`)];

describe('自分の申請（PC）', () => {
	beforeEach(() => {
		own = [
			emoji('nemui', 'pending'),
			emoji('hmm', 'held', { canResubmit: true, resolvedComment: '線の太さをそろえてほしい', resolvedBy: user('しのぶ') }),
			emoji('arigato', 'approved', { currentEmoji: { id: 'e', name: 'arigato', imageUrl: 'https://example.invalid/now.webp' } }),
			emoji('gununu', 'rejected', { canResubmit: false, resubmittedById: 'x' }),
			emoji('old_face', 'cancelled'),
		];
	});

	test('左：申請・申請枠・集計。真ん中：絞り込みと検索。右：選んだものの詳細', async () => {
		const { target, events } = await desk();
		// 利用者には画面の切り替えを出さない
		expect(tabs(target, '絵文字の画面')).toEqual([]);
		expect(target.textContent).toContain('あと2件');
		expect([...target.querySelectorAll('[aria-label="申請の集計"] [role="listitem"]')].map(el => el.textContent)).toEqual(['2確認待ち', '1登録済み', '2見送り']);
		expect(tabs(target, '状態').map(el => el.getAttribute('aria-label'))).toEqual(['すべて 5件', '確認待ち 2件', '登録済み 1件']);
		const names = () => [...target.querySelectorAll('[data-emoji]')].map(el => el.getAttribute('data-emoji'));
		expect(names()).toEqual(['nemui', 'hmm', 'arigato', 'gununu', 'old_face']);
		await click(tabs(target, '状態')[1]);
		expect(names()).toEqual(['nemui', 'hmm']);
		await click(target.querySelector<HTMLElement>('[data-emoji="hmm"]')!);
		const detail = target.querySelector<HTMLElement>('[aria-label="申請の詳細"]')!;
		expect([...detail.querySelectorAll('[aria-label="進捗"] li b')].map(el => el.textContent)).toEqual(['申請', '保留', '登録']);
		expect(detail.textContent).toContain('線の太さをそろえてほしい');
		expect(detail.textContent).toContain('しのぶ');
		expect(detail.textContent).toContain('修正して再申請できます');
		await click(button(detail, '修正して再申請'));
		expect(events).toContainEqual(['resubmit', 'hmm']);
		await click(tabs(target, '状態')[0]);
		await click(target.querySelector<HTMLElement>('[data-emoji="gununu"]')!);
		expect(detail.textContent).toContain('再申請は済んでいます');
		await click(button(detail, '新しく申請'));
		expect(events).toContainEqual(['request']);
	});

	test('「…」は状態ごとの操作。外を押すと閉じる', async () => {
		const { target, events } = await desk();
		const menu = async (name: string) => {
			await click(button(target, `:${name}: の操作`));
			return [...target.querySelectorAll('[role="menuitem"]')].map(el => el.textContent);
		};
		expect(await menu('nemui')).toEqual(['申請を取り消す']);
		expect(await menu('hmm')).toEqual(['申請を取り消す', '修正して再申請']);
		expect(await menu('old_face')).toEqual([]);
		expect(target.textContent).toContain('利用できる操作はありません');
		window.document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		await flush();
		expect(target.querySelector('[role="menu"]')).toBeNull();
		expect(await menu('arigato')).toEqual(['画像を更新', '取り下げを申請']);
		await click(target.querySelectorAll<HTMLElement>('[role="menuitem"]')[1]);
		expect(events).toContainEqual(['change', 'arigato', 'withdraw']);
		expect(target.querySelector('[role="menu"]')).toBeNull();
	});

	test('検索は名前とタグ。開いておく申請があれば選ぶ', async () => {
		vi.useFakeTimers();
		const { target, events, state } = await desk({ focusOwn: 'gununu' });
		expect(events).toContainEqual(['focused']);
		expect(target.querySelector('[aria-label="申請の詳細"]')?.textContent).toContain(':gununu:');
		await click(button(target, '絵文字の名前で検索'));
		await type(target.querySelector('input[type="search"]')!, ':ari');
		await vi.advanceTimersByTimeAsync(10);
		await flush();
		expect([...target.querySelectorAll('[data-emoji]')].map(el => el.getAttribute('data-emoji'))).toEqual(['arigato']);
		state.focusOwn = 'nemui';
		await flush();
		expect(target.querySelector('[aria-label="申請の詳細"]')?.textContent).toContain(':nemui:');
	});

	test('狭い窓：選ぶと詳細に入れ替わり、戻ると一覧', async () => {
		const { target } = await desk({ compact: true });
		const detail = target.querySelector<HTMLElement>('[aria-label="申請の詳細"]')!;
		expect(detail.dataset.open).toBe('false');
		expect(detail.hasAttribute('inert')).toBe(true);
		await click(target.querySelector<HTMLElement>('[data-emoji="hmm"]')!);
		expect(detail.dataset.open).toBe('true');
		expect(target.querySelector('[aria-label="申請の一覧"]')?.hasAttribute('inert')).toBe(true);
		await click(button(detail, '一覧に戻る'));
		expect(detail.dataset.open).toBe('false');
	});
});

describe('変更の申請の札', () => {
	async function dialog(kind: 'updateImage' | 'withdraw' | 'cancel') {
		const host = window.document.createElement('div');
		const target = window.document.createElement('div');
		window.document.body.append(host, target);
		const events: string[] = [];
		const app = createApp(defineComponent({ setup: () => () => h(HataFeedEmojiChangeDialog, { request: emoji('arigato', 'approved', { currentEmoji: { id: 'e', name: 'arigato', imageUrl: 'https://example.invalid/now.webp', license: '自分で描いたもの' } }) as never, kind, to: host, onClose: () => events.push('close'), onDone: () => events.push('done') }) }));
		globals(app);
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); host.remove(); };
		await flush();
		return { host, events };
	}

	async function check(box: HTMLInputElement) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); await flush(); }

	test('画像を更新：画像・理由・出典・確認・規約がそろうまで進めない', async () => {
		pickers.drive.mockResolvedValue([{ id: 'f2', name: 'a.png', url: 'https://example.invalid/n.png', type: 'image/png', size: 1000 }]);
		const { host, events } = await dialog('updateImage');
		expect(button(host, '確認へ').disabled).toBe(true);
		const boxes = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
		await type(host.querySelector('textarea')!, '表情を明るく');
		await check(boxes()[0]);
		// 理由と確認だけでは足りない（画像が無い）
		expect(button(host, '確認へ').disabled).toBe(true);
		await click(button(host, '新しい画像を選択'));
		// 画像を選ぶと、確認はもう一度
		expect(boxes()[0].checked).toBe(false);
		await check(boxes()[0]);
		// 規約に同意していない
		expect(button(host, '確認へ').disabled).toBe(true);
		expect(boxes()[1].disabled).toBe(true);
		const link = host.querySelector<HTMLAnchorElement>('a[href="https://example.invalid/terms"]')!;
		link.addEventListener('click', event => event.preventDefault());
		await click(link);
		await check(boxes()[1]);
		expect(button(host, '確認へ').disabled).toBe(false);
		// 出典も要る
		const license = host.querySelector<HTMLInputElement>('input[type="text"]')!;
		await type(license, ' ');
		expect(button(host, '確認へ').disabled).toBe(true);
		await type(license, '自分で描いたもの');
		await click(button(host, '確認へ'));
		expect(host.textContent).toContain('2 / 2');
		await click(button(host, '申請する'));
		expect(calls('hata/feedback/emoji-change-requests/create')).toEqual([{ originalRequestId: 'arigato', kind: 'updateImage', reason: '表情を明るく', fileId: 'f2', license: '自分で描いたもの', termsAccepted: true, termsUrl: 'https://example.invalid/terms' }]);
		expect(events).toEqual(['done']);
		expect(host.textContent).toContain('画像の更新を申請しました');
	});

	test('使えない画像は選べない（形式・5MB）', async () => {
		pickers.drive.mockResolvedValue([{ id: 'f3', name: 'a.svg', url: 'x', type: 'image/svg+xml', size: 10 }]);
		const { host } = await dialog('updateImage');
		await click(button(host, '新しい画像を選択'));
		expect(host.querySelector('[role="alert"]')?.textContent).toBe('invalidImage');
		pickers.drive.mockResolvedValue([{ id: 'f4', name: 'a.png', url: 'x', type: 'image/png', size: 5 * 1024 * 1024 + 1 }]);
		await click(button(host, '新しい画像を選択'));
		expect(button(host, '新しい画像を選び直す')).toBeUndefined();
	});

	test('取り下げは理由と確認。取り消しは1段（理由は任意）', async () => {
		const withdraw = await dialog('withdraw');
		expect(withdraw.host.textContent).toContain('過去のノートやリアクションの表示も変わります');
		await type(withdraw.host.querySelector('textarea')!, 'ロゴが新しくなった');
		expect(button(withdraw.host, '確認へ').disabled).toBe(true);
		await check(withdraw.host.querySelector('input[type="checkbox"]')!);
		await click(button(withdraw.host, '確認へ'));
		await click(button(withdraw.host, '申請する'));
		expect(calls('hata/feedback/emoji-change-requests/create')).toEqual([{ originalRequestId: 'arigato', kind: 'withdraw', reason: 'ロゴが新しくなった' }]);
		unmount();
		const cancel = await dialog('cancel');
		expect(cancel.host.textContent).toContain('申請枠は戻りません');
		await click(button(cancel.host, '取り消す'));
		expect(calls('hata/feedback/emoji-requests/cancel')).toEqual([{ requestId: 'arigato', reason: null }]);
		expect(cancel.host.textContent).toContain('申請を取り消しました');
	});
});

describe('絵文字の審査（PC）', () => {
	beforeEach(() => {
		queue = [
			emoji('gununu', 'pending', { createdAt: '2026-11-23T04:00:00.000Z', isResubmission: true, resubmitOf: { id: 'q0', status: 'rejected', comment: '同じ用途の :kuyashii: がすでにあるため', at: '2026-11-18T03:00:00.000Z', by: null } }),
			emoji('yatta', 'pending', { createdAt: '2026-11-22T04:00:00.000Z', sourceType: 'remote', originalUrl: 'https://social.example/y.png', remoteHost: 'social.example', category: 'あたらしい' }),
			emoji('hmm', 'held', { createdAt: '2026-11-21T04:00:00.000Z', resolvedComment: '線の太さ' }),
			emoji('arigato', 'approved', { createdAt: '2026-11-19T04:00:00.000Z' }),
		];
		changes = [change('hata_wave', 'pending'), change('old_logo', 'pending', { kind: 'withdraw', imageUrl: null, license: null, createdAt: '2026-11-21T00:00:00.000Z' })];
	});

	test('上のタブ・種類・状態の件数。未処理と保留中を続けて見られる', async () => {
		const { target, events } = await desk({ isStaff: true });
		expect(tabs(target, '絵文字の画面').map(el => el.getAttribute('aria-label'))).toEqual(['自分の申請', '審査（5件）']);
		// モデレーターには申請枠を出さない
		expect(target.textContent).not.toContain('今週の申請枠');
		await click(tabs(target, '絵文字の画面')[1]);
		expect(events).toContainEqual(['view', 'review']);
		expect(tabs(target, '申請の種類').map(el => [el.getAttribute('aria-label'), el.getAttribute('aria-selected')])).toEqual([['新しい絵文字 3件', 'true'], ['更新・取り下げ 2件', 'false'], ['審査一覧', 'false']]);
		expect(tabs(target, '状態').map(el => el.getAttribute('aria-label'))).toEqual(['未処理 2件', '保留中 1件', '承認済み 1件', 'リジェクト 0件', 'すべて 4件']);
		const preview = target.querySelector<HTMLElement>('[aria-label="プレビュー"]')!;
		expect(preview.textContent).toContain(':gununu:');
		expect(preview.textContent).toContain('1 / 3');
		// 再申請は前回の結果と理由
		expect(preview.querySelector('[role="note"]')?.textContent).toContain('前回 11/18 に見送り');
		expect(preview.querySelector('[role="note"]')?.textContent).toContain('同じ用途の :kuyashii: がすでにあるため');
		expect([...preview.querySelectorAll('[aria-label="確認待ち"] button')].map(el => el.getAttribute('aria-label'))).toEqual([':gununu: を確認', ':yatta: を確認', ':hmm: を確認']);
		await click(button(preview, '次の申請'));
		expect(preview.textContent).toContain('2 / 3');
		expect(preview.querySelector<HTMLAnchorElement>('a[href="https://social.example/y.png"]')?.textContent).toContain('social.example');
		// 申請者が提案した、まだ無いカテゴリも選べる
		expect([...target.querySelectorAll('[aria-label="登録内容"] option')].map(el => el.textContent)).toEqual(['カテゴリなし', 'きもち', 'リアクション', 'あたらしい（新規）', '＋ 新しいカテゴリを作成']);
		await click(tabs(target, '状態')[2]);
		expect(calls('hata/feedback/emoji-requests').at(-1)).toMatchObject({ status: 'approved' });
		expect([...target.querySelectorAll('[aria-label="申請の一覧"] button.hfl-row')].map(el => el.textContent)).toEqual([expect.stringContaining(':arigato:')]);
		await click(target.querySelector<HTMLElement>('[aria-label="申請の一覧"] button.hfl-row')!);
		expect(target.querySelector('[aria-label="登録内容"]')?.textContent).toContain('処理済み');
		expect(button(target, '承認して次へ')).toBeUndefined();
	});

	test('直した内容で承認して次へ。保留・リジェクトは理由つき。最後に集計', async () => {
		const { target, events } = await desk({ isStaff: true, view: 'review' });
		const form = target.querySelector<HTMLElement>('[aria-label="登録内容"]')!;
		const name = form.querySelector<HTMLInputElement>('input')!;
		expect(name.value).toBe('gununu');
		await type(name, '');
		expect(button(form, '承認して次へ').disabled).toBe(true);
		await type(name, ' gununu_hata ');
		await type(form.querySelectorAll<HTMLInputElement>('input')[1], 'ぐぬぬ  くやしい');
		await click(button(form, 'このサーバーのみで使用'));
		await click(button(form, '承認して次へ'));
		expect(calls('hata/feedback/emoji-requests/approve')).toEqual([{ requestId: 'gununu', name: 'gununu_hata', category: 'きもち', aliases: ['ぐぬぬ', 'くやしい'], license: '自分で描いたもの', localOnly: true, isSensitive: false }]);
		expect(ui.notify).toHaveBeenCalledWith(':gununu: を承認しました');
		expect(events).toContainEqual(['changed']);
		// 次（2件のうちの1件目）へ
		const preview = () => target.querySelector<HTMLElement>('[aria-label="プレビュー"]')!;
		expect(preview().textContent).toContain(':yatta:');
		expect(preview().textContent).toContain('1 / 2');
		await type(target.querySelector<HTMLTextAreaElement>('[placeholder="保留・リジェクトの理由"]')!, '出典をもう少し');
		await click(button(target, '保留'));
		expect(calls('hata/feedback/emoji-requests/hold')[0]).toMatchObject({ requestId: 'yatta', comment: '出典をもう少し', name: 'yatta', category: 'あたらしい' });
		// 保留した申請は並びに残り、次の申請へ
		expect(preview().textContent).toContain(':hmm:');
		expect(preview().textContent).toContain('2 / 2');
		await click(button(target, 'リジェクト'));
		expect(calls('hata/feedback/emoji-requests/reject')).toEqual([{ requestId: 'hmm', comment: null }]);
		await click(button(target, 'リジェクト'));
		expect(target.querySelector('[aria-label="審査の結果"]')?.textContent).toContain('確認待ちはありません');
		expect([...target.querySelectorAll('[aria-label="審査の結果"] span > b')].map(el => el.textContent)).toEqual(['1', '1', '2']);
	});

	test('ほかの人が先に処理していたら、送らずに知らせる。失敗しても入力は残る', async () => {
		const { target } = await desk({ isStaff: true, view: 'review' });
		queue[0].status = 'approved';
		await click(button(target, '承認して次へ'));
		expect(calls('hata/feedback/emoji-requests/approve')).toEqual([]);
		expect(ui.notify).toHaveBeenCalledWith('alreadyProcessed');
		expect(target.querySelector('[aria-label="プレビュー"]')?.textContent).toContain(':yatta:');
		const name = target.querySelector<HTMLInputElement>('[aria-label="登録内容"] input')!;
		await type(name, 'yatta2');
		resolveError = new Error('x');
		await click(button(target, '承認して次へ'));
		expect(target.querySelector('[role="alert"]')?.textContent).toContain('入力内容を残しています');
		expect(name.value).toBe('yatta2');
	});

	test('直した内容は申請ごとに端末に残り、開き直すと戻る', async () => {
		vi.useFakeTimers();
		const first = await desk({ isStaff: true, view: 'review' });
		await type(first.target.querySelector<HTMLInputElement>('[aria-label="登録内容"] input')!, 'gununu9');
		await click(button(first.target, '次の申請'));
		expect(first.target.querySelector<HTMLInputElement>('[aria-label="登録内容"] input')!.value).toBe('yatta');
		await vi.advanceTimersByTimeAsync(500);
		expect(JSON.stringify(store.get('hataFormDrafts:me'))).toContain('gununu9');
		unmount();
		const second = await desk({ isStaff: true, view: 'review' });
		expect(second.target.querySelector<HTMLInputElement>('[aria-label="登録内容"] input')!.value).toBe('gununu9');
		// 元に戻すと、書きかけも消える（陽性対照：消える前は残っている）
		await type(second.target.querySelector<HTMLInputElement>('[aria-label="登録内容"] input')!, 'gununu');
		await vi.advanceTimersByTimeAsync(500);
		expect(JSON.stringify(store.get('hataFormDrafts:me'))).not.toContain('gununu9');
	});

	test('更新・取り下げ：確認しないと承認できない。保留・リジェクトには理由が要る', async () => {
		const { target, events } = await desk({ isStaff: true, view: 'review', kind: 'chg' });
		const detail = target.querySelector<HTMLElement>('[aria-label="変更の申請の確認"]')!;
		expect(detail.textContent).toContain(':hata_wave:');
		expect(button(detail, '承認').disabled).toBe(true);
		await click(button(detail, '保留'));
		expect(detail.querySelector('[role="alert"]')?.textContent).toBe('保留・リジェクトには、コメントが必要です');
		expect(calls('hata/feedback/emoji-change-requests/hold')).toEqual([]);
		const ack = detail.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
		ack.checked = true;
		ack.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		await click(button(detail, '承認'));
		expect(calls('hata/feedback/emoji-change-requests/approve')).toEqual([{ requestId: 'hata_wave', expectedUpdatedAt: '2026-11-22T00:00:00.000Z', comment: '' }]);
		expect(events).toContainEqual(['changed']);
		// 次の申請へ。確認のチェックは外れている
		expect(detail.textContent).toContain(':old_logo:');
		expect(detail.textContent).toContain('承認すると、この絵文字は削除されます');
		expect(detail.textContent).toContain('取り下げには不要');
		expect(detail.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
		await type(detail.querySelector('textarea')!, 'まだ使われている');
		await click(button(detail, 'リジェクト'));
		expect(calls('hata/feedback/emoji-change-requests/reject')).toEqual([{ requestId: 'old_logo', expectedUpdatedAt: '2026-11-22T00:00:00.000Z', comment: 'まだ使われている' }]);
	});

	test('通知から開く：その申請を選ぶ。処理済みでも開ける', async () => {
		const first = await desk({ isStaff: true, view: 'review', focusReview: { id: 'hmm', change: false } });
		expect(first.events).toContainEqual(['reviewFocused']);
		expect(first.target.querySelector('[aria-label="プレビュー"]')?.textContent).toContain(':hmm:');
		unmount();
		const second = await desk({ isStaff: true, view: 'review', focusReview: { id: 'arigato', change: false } });
		expect(second.target.querySelector('[aria-label="プレビュー"]')?.textContent).toContain(':arigato:');
		unmount();
		const third = await desk({ isStaff: true, view: 'review', focusReview: { id: 'old_logo', change: true } });
		expect(third.target.querySelector('[aria-label="変更の申請の確認"]')?.textContent).toContain(':old_logo:');
	});

	test('利用者には審査を出さない', async () => {
		const { target } = await desk({ view: 'review' });
		expect(tabs(target, '絵文字の画面')).toEqual([]);
		expect(target.querySelector('[aria-label="プレビュー"]')).toBeNull();
		expect(target.querySelector('[aria-label="申請の詳細"]')).not.toBeNull();
		expect(calls('hata/feedback/emoji-reviews')).toEqual([]);
	});
});

describe('審査一覧', () => {
	beforeEach(() => {
		const row = (id: string, result: string, at: Date, extra: Record<string, unknown> = {}) => ({ id, kind: 'add', result, at: at.toISOString(), reviewer: user('しのぶ'), applicant: user('りく'), name: id, reason: null, imageUrl: `https://example.invalid/${id}.webp`, license: '自分で描いたもの', remoteHost: null, events: [{ status: 'pending', at: new Date(2026, 10, 19, 8, 44).toISOString(), actor: user('りく') }, { status: result, at: at.toISOString(), actor: user('しのぶ') }], ...extra });
		logRows = [row('arigato', 'approved', new Date(2026, 10, 18, 13, 42)), row('old_logo', 'approved', new Date(2026, 10, 18, 12, 10), { kind: 'withdraw', reason: 'ロゴが新しくなったため' }), row('gununu', 'rejected', new Date(2026, 10, 12, 9, 0), { reason: '見送り' })];
	});

	test('表・日付の見出し・件数・詳細の経過。絞り込みは API に渡す', async () => {
		const { target } = await desk({ isStaff: true, view: 'review', kind: 'log' });
		const list = target.querySelector<HTMLElement>('section[aria-label="審査一覧"]')!;
		expect([...list.querySelectorAll('h3')].map(el => el.textContent)).toEqual(['11/18', '11/12']);
		expect([...list.querySelectorAll('button.hfl-row')].map(el => el.getAttribute('aria-label'))).toEqual(['11/18 13:42 :arigato: 新しい絵文字 承認（しのぶ）', '11/18 12:10 :old_logo: 取り下げ 承認（しのぶ）', '11/12 09:00 :gununu: 新しい絵文字 リジェクト（しのぶ）']);
		expect(tabs(list, '結果').map(el => el.getAttribute('aria-label'))).toEqual(['すべて 3件', '承認 2件', '保留 0件', 'リジェクト 1件']);
		const detail = target.querySelector<HTMLElement>('[aria-label="審査の詳細"]')!;
		expect(detail.textContent).toContain(':arigato:');
		await click(list.querySelectorAll<HTMLElement>('button.hfl-row')[1]);
		expect(detail.textContent).toContain('取り下げのため対象外');
		expect(detail.textContent).toContain('ロゴが新しくなったため');
		expect([...detail.querySelectorAll('ol b')].map(el => el.textContent)).toEqual(['申請', '承認']);
		// 期間の既定は今月
		expect(String(calls('hata/feedback/emoji-reviews').at(-1)!.since)).toBe(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
		const [kind, reviewer, period] = [...list.querySelectorAll('select')];
		expect([...reviewer.querySelectorAll('option')].map(el => el.textContent)).toEqual(['すべての審査者', 'しのぶ']);
		const pick = async (element: HTMLSelectElement, value: string) => { element.value = value; element.dispatchEvent(new Event('change', { bubbles: true })); await flush(); };
		await pick(kind, 'withdraw');
		await pick(reviewer, 'しのぶ');
		await pick(period, 'all');
		await click(tabs(list, '結果')[3]);
		expect(calls('hata/feedback/emoji-reviews').at(-1)).toEqual({ kind: 'withdraw', reviewerId: 'しのぶ', result: 'rejected', offset: 0, limit: 30 });
		expect([...list.querySelectorAll('button.hfl-row')]).toHaveLength(1);
	});

	test('30件より多いと続きを読める', async () => {
		logRows = Array.from({ length: 33 }, (_, index) => ({ ...logRows[0], id: `r${index}`, name: `r${index}` }));
		const { target } = await desk({ isStaff: true, view: 'review', kind: 'log' });
		expect(target.querySelectorAll('section[aria-label="審査一覧"] button.hfl-row')).toHaveLength(30);
		await click(button(target, 'さらに表示（あと3件）'));
		expect(target.querySelectorAll('section[aria-label="審査一覧"] button.hfl-row')).toHaveLength(33);
		expect(button(target, 'さらに表示（あと3件）')).toBeUndefined();
	});
});

describe('絵文字の審査（スマホ）', () => {
	async function panel(options: { kind?: string; focus?: { id: string; change: boolean } | null } = {}) {
		const target = window.document.createElement('div');
		const overlay = window.document.createElement('div');
		window.document.body.append(target, overlay);
		const events: [string, ...unknown[]][] = [];
		const app = createApp(defineComponent({ setup: () => () => h(HataFeedEmojiReviewPanel, { kind: (options.kind ?? 'add') as never, focus: options.focus ?? null, overlay, onClose: () => events.push(['close']), onKind: (kind: string) => events.push(['kind', kind]), onChanged: () => events.push(['changed']) }) }));
		globals(app);
		app.mount(target);
		cleanup = () => { app.unmount(); target.remove(); overlay.remove(); };
		await flush();
		return { target, overlay, events };
	}

	beforeEach(() => {
		queue = [emoji('gununu', 'pending', { createdAt: '2026-11-23T04:00:00.000Z' }), emoji('hmm', 'held', { createdAt: '2026-11-21T04:00:00.000Z', resolvedComment: '線の太さ' })];
		changes = [change('hata_wave', 'pending'), change('old_logo', 'held', { kind: 'withdraw', imageUrl: null, createdAt: '2026-11-21T00:00:00.000Z', events: [{ status: 'pending', at: '2026-11-22T00:00:00.000Z', comment: null }, { status: 'held', at: '2026-11-22T00:00:00.000Z', comment: '確認中です' }] })];
	});

	test('並び・保留の印・登録内容の編集・処理して次へ', async () => {
		const { target, events } = await panel();
		expect([...target.querySelectorAll('[aria-label="確認待ちの申請"] button')].map(el => [el.getAttribute('aria-label'), el.textContent])).toEqual([[':gununu: を確認', ''], [':hmm: を確認', '保留']]);
		expect(target.textContent).toContain('1 / 2');
		const fold = button(target, '登録内容を編集');
		expect(fold.getAttribute('aria-expanded')).toBe('false');
		await click(fold);
		expect([...target.querySelectorAll('[role="radio"]')].map(el => [el.textContent, el.getAttribute('aria-checked')])).toEqual([['カテゴリなし', 'false'], ['きもち', 'true'], ['リアクション', 'false'], ['＋ 新しいカテゴリ', 'false']]);
		await click(target.querySelectorAll<HTMLElement>('[role="radio"]')[2]);
		await click(button(target, '承認して次へ'));
		expect(calls('hata/feedback/emoji-requests/approve')[0]).toMatchObject({ requestId: 'gununu', category: 'リアクション' });
		expect(events).toContainEqual(['changed']);
		expect(target.textContent).toContain(':hmm:');
		expect(target.textContent).toContain('線の太さ');
		await click(button(target, 'リジェクト'));
		expect(target.textContent).toContain('確認待ちはありません');
		expect(target.textContent).toContain('保留 0件・承認 1件・リジェクト 1件');
	});

	test('更新・取り下げ：札を選び、確認して承認', async () => {
		const { target } = await panel({ kind: 'chg' });
		expect([...target.querySelectorAll('[aria-label="変更の申請"] button')].map(el => el.textContent)).toEqual([':hata_wave:画像の更新 ・ 未処理', ':old_logo:取り下げ ・ 保留中']);
		await click(target.querySelectorAll<HTMLElement>('[aria-label="変更の申請"] button')[1]);
		expect(target.textContent).toContain(':old_logo: の取り下げ');
		expect(target.textContent).toContain('確認中です');
		expect(button(target, '承認する').disabled).toBe(true);
		const ack = target.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
		ack.checked = true;
		ack.dispatchEvent(new Event('change', { bubbles: true }));
		await flush();
		await click(button(target, '承認する'));
		expect(calls('hata/feedback/emoji-change-requests/approve')).toHaveLength(1);
	});

	test('審査一覧：選ぶと下からシート', async () => {
		logRows = [{ id: 'l1', kind: 'add', result: 'held', at: new Date().toISOString(), reviewer: user('しのぶ'), applicant: user('りく'), name: 'hmm', reason: '線の太さ', imageUrl: null, license: null, remoteHost: null, events: [] }];
		const { target, overlay } = await panel({ kind: 'log' });
		expect(target.textContent).toContain(':hmm:');
		const sheet = () => overlay.querySelector<HTMLElement>('[data-open="true"] [aria-label="審査の詳細"]');
		expect(sheet()).toBeNull();
		await click(target.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')!);
		expect(sheet()?.textContent).toContain('線の太さ');
		await click(button(sheet()!, '閉じる'));
		expect(sheet()).toBeNull();
	});

	test('通知から：その申請を開く。種類のタブの切り替えを持ち主へ伝える', async () => {
		const { target, events } = await panel({ focus: { id: 'hmm', change: false } });
		expect(target.textContent).toContain('2 / 2');
		await click(tabs(target, '申請の種類')[1]);
		expect(events).toContainEqual(['kind', 'chg']);
	});
});
