/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, KeepAlive, nextTick, reactive } from 'vue';
import SigninConnection from './SigninConnection.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { $i } from '@/i.js';
import { bindPendingLink, readPendingLink, savePendingLink } from '@/utility/concrnt-signin/pending-link.js';

// 旗鯖fork: 設定の「ログイン」タブ。サーバーの API は偽物で、型とエラーの id だけを合わせる。
const NOW = 1_800_000_000;
const ERR = {
	wrongPassword: '932c904e-9460-45b7-9ce6-7ed33be7eb2c',
	wrongTotp: 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f',
	requestExpired: '844e17d8-d336-4e51-b4c8-261573aec72c',
	proofExpired: 'eb3ea5f0-0356-4771-824d-01361da2e05b',
	hasLink: 'da307ac4-854f-4cbc-b9ff-e15eaca83851',
	moveForbidden: '1b6efe8c-77a5-4360-a45d-50cf667e695e',
	unavailable: 'b15a57c7-50dd-474d-a475-1e964d32878b',
	rateLimit: 'd5826d14-3982-4d2e-8011-b9e9f02499ef',
};
const CCID = 'con1q9f3kx7m2v8r4tzn5w0pyl6dh3c8ae2jq7s4';

type Handler = (data: Record<string, unknown>) => unknown;
const mocks = vi.hoisted(() => ({
	api: {} as Record<string, unknown>,
	calls: [] as { endpoint: string; data: Record<string, unknown> }[],
	device: { kind: 'desktop' },
}));

vi.mock('cherrypick-js', () => ({}));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: async (endpoint: string, data: Record<string, unknown> = {}) => {
		mocks.calls.push({ endpoint, data: { ...data } });
		const handler = mocks.api[endpoint] as Handler | undefined;
		if (handler == null) throw new Error(`unexpected api: ${endpoint}`);
		return handler(data);
	},
}));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@@/js/config.js', () => ({ lang: 'ja-JP', hostname: 'hata.example', instanceName: 'hata.example' }));
vi.mock('@/i.js', async () => {
	const me = (await import('vue')).reactive({ id: 'user1', username: 'hata', twoFactorEnabled: false, securityKeys: false, usePasswordLessLogin: false });
	return { $i: me, ensureSignin: () => me };
});
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ enableConcrntSignin: true }) }));
vi.mock('@/utility/device-kind.js', () => ({ get deviceKind() { return mocks.device.kind; } }));
vi.mock('@/utility/hata-pwa-suggest.js', () => ({ isHataPwaStandalone: () => false }));
vi.mock('etiket/qr', () => ({ qrcode: () => '<svg></svg>' }));

const copy = i18n.ts._hata._concrnt._signin;
const me = $i as unknown as { twoFactorEnabled: boolean; securityKeys: boolean; usePasswordLessLogin: boolean };
const linkedInfo = { linked: true as const, ccid: CCID, name: 'ふゆ', domain: 'concrnt.example', linkedAt: '2026-12-16T03:00:00.000Z', lastUsedAt: '2026-12-16T09:40:00.000Z' };
const identityProof = { proofToken: 'IDENTITY-SECRET', proofExpiresAt: NOW + 3600, ccid: CCID, name: 'ふゆ', domain: 'concrnt.example' };
const taken = { status: 'taken' as const, movable: true as const, proofToken: 'MOVE-SECRET', proofExpiresAt: NOW + 300, ccid: CCID, name: 'ふゆ', domain: 'concrnt.example' };
const confirm = { ...taken, status: 'confirm' as const, movable: undefined, proofToken: 'LINK-SECRET' };
const request = () => ({ postUri: 'concrnt-auth://post/hata.example/signin/concrnt?n=nonce1', displayCode: '🐙🌵🎈🍙🚲🔔', exp: Math.floor(Date.now() / 1000) + 300, pollToken: 'POLL-SECRET' });
const apiError = (id: string) => ({ id, code: 'X', message: 'x' });
const fail = (id: string) => () => { throw apiError(id); };

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
	return { promise, resolve, reject };
}

const SHOW = 'hata/concrnt/signin/show';
const START = 'hata/concrnt/signin/link-start';
const STATUS = 'hata/concrnt/signin/link-status';
const LINK = 'hata/concrnt/signin/link';
const CONFIRM = 'hata/concrnt/signin/link-confirm';
const MOVE = 'hata/concrnt/signin/link-move';
const UNLINK = 'hata/concrnt/signin/unlink';

const cleanup: (() => void)[] = [];
const logs: unknown[][] = [];

async function settle(ms = 50) { await vi.advanceTimersByTimeAsync(ms); await nextTick(); }

async function mount(props: Record<string, unknown> = {}) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const view = reactive({ shown: true });
	const app = createApp({ render: () => h(KeepAlive, null, { default: () => view.shown ? h(SigninConnection, props) : h('p') }) });
	app.component('MkA', { props: ['to'], setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()) });
	app.config.errorHandler = err => { throw err; };
	app.config.warnHandler = message => { logs.push([message]); };
	app.mount(root);
	let done = false;
	const unmount = () => { if (!done) { done = true; app.unmount(); root.remove(); } };
	cleanup.push(unmount);
	await settle();
	return { root, view, unmount };
}

const has = (root: Element, text: string) => root.textContent?.includes(text) ?? false;
const buttons = (root: Element) => [...root.querySelectorAll('button')];
const hasButton = (root: Element, text: string) => buttons(root).some(b => b.textContent?.trim() === text);

function button(root: Element, text: string): HTMLButtonElement {
	const found = buttons(root).find(b => b.textContent?.trim() === text);
	if (found == null) throw new Error(`no button: ${text} in ${root.textContent}`);
	return found;
}

async function click(root: Element, text: string) { button(root, text).click(); await settle(); }

const password = (root: Element) => root.querySelector<HTMLInputElement>('input[type="password"]');
const code = (root: Element) => root.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]');

function type(input: HTMLInputElement | null, value: string) {
	if (input == null) throw new Error('no input');
	input.value = value;
	input.dispatchEvent(new Event('input'));
}

async function submit(root: Element, pass = 'PASSWORD-SECRET', token?: string) {
	type(password(root), pass);
	if (token != null) type(code(root), token);
	await nextTick();
	root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
	await settle();
}

const alerts = (root: Element) => [...root.querySelectorAll('[role="alert"]')].map(e => e.textContent?.trim()).filter(Boolean).join(' ');
const notice = (root: Element) => root.querySelector('.connection-live')?.textContent ?? '';
const countOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).length;
const lastOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).at(-1)?.data;
const status = (root: Element) => root.querySelector('.connection-service .connection-status')?.textContent?.trim();
const signinCard = (root: Element) => [...root.querySelectorAll('section')].find(s => s.querySelector('h2')?.textContent?.trim() === copy.settingsCardTitle);
const othersCard = (root: Element) => [...root.querySelectorAll('section')].find(s => s.querySelector('h2')?.textContent?.trim() === copy.othersTitle);

/** 未連携からパスワードを送り、承認待ちまで進める */
async function toWaiting(root: Element) {
	await click(root, i18n.ts._hata._externalAccount.link);
	await submit(root);
}

/** ログイン前に確認した ID を、このアカウントのものとして置く */
function handOver(userId = 'user1') {
	savePendingLink({ ...identityProof, receivedAt: Date.now() });
	bindPendingLink(userId);
}

/** 先に連携していたことを知らせ、見出しにフォーカスを置いている */
function expectAlreadyLinked(root: Element) {
	expect(notice(root)).toBe(i18n.ts._hata._customSettings._general.linked);
	expect(window.document.activeElement).toBe(signinCard(root)!.querySelector('h2'));
}

/** 連携は済んだが、読み直しに失敗したとき */
function expectLinkedButUnread(root: Element) {
	expect(alerts(root)).toBe(i18n.ts._hata._concrnt._settings.loadFailed);
	expect(notice(root)).toBe(i18n.ts._hata._concrnt._settings.linkedNotice);
	expect(window.document.activeElement).toBe(signinCard(root)!.querySelector('h2'));
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW * 1000);
	sessionStorage.clear();
	localStorage.clear();
	mocks.calls = [];
	mocks.api = {
		[SHOW]: () => ({ linked: false }),
		[START]: request,
		[STATUS]: () => ({ status: 'pending' }),
	};
	mocks.device.kind = 'desktop';
	instance.enableConcrntSignin = true;
	Object.assign(me, { twoFactorEnabled: false, securityKeys: false, usePasswordLessLogin: false });
	logs.length = 0;
	for (const name of ['log', 'warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, name).mockImplementation((...args) => { logs.push(args); });
	Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => false });
});

afterEach(() => {
	cleanup.splice(0).forEach(fn => fn());
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('「ログイン」タブの表示', () => {
	test.each([
		[true, false, true, true],
		[true, true, true, false],
		[false, true, true, false],
		[false, false, false, false],
	])('許可 %s・連携 %s のとき、カードは %s、「連携する」は %s', async (enabled, linked, card, canLink) => {
		instance.enableConcrntSignin = enabled;
		mocks.api[SHOW] = () => linked ? linkedInfo : { linked: false };
		const { root } = await mount();
		expect(countOf(SHOW)).toBe(1);
		expect(signinCard(root) != null).toBe(card);
		expect(othersCard(root)).toBeDefined();
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(canLink);
		expect(hasButton(root, copy.unlinkAction)).toBe(linked);
	});

	test('許可が切でも、連携していれば解除できる', async () => {
		instance.enableConcrntSignin = false;
		mocks.api[SHOW] = () => linkedInfo;
		mocks.api[UNLINK] = () => undefined;
		const { root } = await mount();
		await click(root, copy.unlinkAction);
		await submit(root);
		expect(lastOf(UNLINK)).toEqual({ password: 'PASSWORD-SECRET' });
		// 連携が無くなったら、許可の切られたカードは消える。知らせは残す
		expect(signinCard(root)).toBeUndefined();
		expect(notice(root)).toBe(copy.unlinkedNotice);
	});

	test('答えが届くまでは「未連携」と言い切らない', async () => {
		const answer = deferred<unknown>();
		mocks.api[SHOW] = () => answer.promise;
		const { root } = await mount();
		expect(status(root)).toBe(copy.settingsChecking);
		expect(has(root, i18n.ts._hata._externalAccount.statusUnlinked)).toBe(false);
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(false);
		answer.resolve({ linked: false });
		await settle();
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusUnlinked);
	});

	test('許可が切のとき、答えが届くまでカードを出さない（使えない機能を一瞬見せない）', async () => {
		instance.enableConcrntSignin = false;
		mocks.api[SHOW] = () => new Promise(() => {});
		const { root } = await mount();
		expect(signinCard(root)).toBeUndefined();
		expect(root.querySelector('[role="status"]')?.textContent).toContain(i18n.ts._hata._concrnt._settings.checking);
		expect(othersCard(root)).toBeDefined();
	});

	test.each([true, false])('読み込めなかったら、未連携とせずに再試行を出す（許可 %s）', async enabled => {
		instance.enableConcrntSignin = enabled;
		let ok = false;
		mocks.api[SHOW] = () => { if (!ok) throw new TypeError('network'); return linkedInfo; };
		const { root } = await mount();
		expect(alerts(root)).toBe(i18n.ts._hata._concrnt._settings.loadFailed);
		expect(has(root, i18n.ts._hata._externalAccount.statusUnlinked)).toBe(false);
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(false);
		ok = true;
		await click(root, i18n.ts.retry);
		expect(alerts(root)).toBe('');
		expect(hasButton(root, copy.unlinkAction)).toBe(true);
		expect(window.document.activeElement).toBe(signinCard(root)!.querySelector('h2'));
	});

	test('再試行でまた読み込めなくても、連携が無いと分かってカードが消えても、フォーカスを見出しに置く', async () => {
		instance.enableConcrntSignin = false;
		mocks.api[SHOW] = () => { throw new TypeError('network'); };
		const { root } = await mount();
		expect(window.document.activeElement).toBe(window.document.body);
		await click(root, i18n.ts.retry);
		expect(alerts(root)).toBe(i18n.ts._hata._concrnt._settings.loadFailed);
		expect(window.document.activeElement).toBe(signinCard(root)!.querySelector('h2'));
		mocks.api[SHOW] = () => ({ linked: false });
		await click(root, i18n.ts.retry);
		expect(signinCard(root)).toBeUndefined();
		expect(window.document.activeElement).toBe(othersCard(root)!.querySelector('h2'));
	});

	test('再試行の返事を待つ間に離れたら、フォーカスを動かさない', async () => {
		mocks.api[SHOW] = () => { throw new TypeError('network'); };
		const { root, view } = await mount();
		const answer = deferred<unknown>();
		mocks.api[SHOW] = () => answer.promise;
		await click(root, i18n.ts.retry);
		view.shown = false;
		await settle();
		answer.resolve({ linked: false });
		await settle();
		expect(window.document.activeElement).toBe(window.document.body);
	});

	test('連携済み：ID・日付・最後の使用を、表示の言語の書き方で出す', async () => {
		mocks.api[SHOW] = () => linkedInfo;
		const { root } = await mount();
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(has(root, 'ふゆ')).toBe(true);
		expect(has(root, 'concrnt.example')).toBe(true);
		expect(has(root, CCID)).toBe(true);
		expect(root.textContent).toMatch(/2026年12月16日/u);
		expect(root.textContent).toMatch(/2026年12月1[67]日 \d{1,2}:40/u);
		expect(root.querySelector('img')).toBeNull();
		expect(root.querySelector('details')?.textContent).toContain(copy.detailsBody);
	});

	test('一度も使っていなければ「未使用」、名前が無ければ ID を出す', async () => {
		mocks.api[SHOW] = () => ({ ...linkedInfo, name: null, domain: null, lastUsedAt: null });
		const { root } = await mount();
		expect(has(root, i18n.ts.unused)).toBe(true);
		expect(root.querySelector('.connection-identity strong')?.textContent).toBe(CCID);
	});

	test.each([
		[false, false, false, copy.otherPasskeyNone, copy.otherTwoFactorOff],
		[true, false, false, copy.otherPasskeyNone, copy.otherTwoFactorOn],
		[true, true, false, copy.otherPasskeySecondFactor, copy.otherTwoFactorOn],
		[true, true, true, copy.otherPasskeySet, copy.otherTwoFactorOn],
	])('そのほかのログイン方法：二要素 %s・鍵 %s・パスワードレス %s', async (twoFactorEnabled, securityKeys, usePasswordLessLogin, passkey, twoFactor) => {
		Object.assign(me, { twoFactorEnabled, securityKeys, usePasswordLessLogin });
		const { root } = await mount();
		const values = [...othersCard(root)!.querySelectorAll('.connection-value')].map(e => e.textContent?.trim());
		expect(values).toEqual([copy.otherPasswordSet, passkey, twoFactor]);
		const link = othersCard(root)!.querySelector('a');
		expect(link?.getAttribute('href')).toBe('/settings/security');
		expect(link?.textContent?.trim()).toBe(copy.openSecurity);
	});

	test('新しい設定画面では、「セキュリティを開く」は新しい画面の「ログインとセキュリティ」へ', async () => {
		const { root } = await mount({ securityPath: '/settings/account/security' });
		expect(othersCard(root)!.querySelector('a')?.getAttribute('href')).toBe('/settings/account/security');
	});

	test('見出しは「カードの名前」が h2、連携先の名前はその下の h3', async () => {
		const { root } = await mount();
		expect([...root.querySelectorAll('h2')].map(e => e.textContent?.trim())).toEqual([copy.settingsCardTitle, copy.othersTitle]);
		expect(root.querySelector('h2')?.getAttribute('tabindex')).toBe('-1');
		expect(root.querySelector('.connection-service h3')?.textContent?.trim()).toBe(i18n.ts._hata._externalAccount.serviceConcrnt);
	});

	test('設定の検索からは、読み込みの間でも、タブの根へフォーカスを置ける', async () => {
		mocks.api[SHOW] = () => new Promise(() => {});
		const { root } = await mount();
		const tab = root.querySelector<HTMLElement>('.signin-connection')!;
		expect(tab.getAttribute('tabindex')).toBe('-1');
		expect(tab.hasAttribute('data-settings-search-focus')).toBe(true);
		expect(tab.getAttribute('role')).toBe('group');
		expect(tab.getAttribute('aria-label')).toBe(copy.signinButton);
	});

	test('根の名前は、出しているカードに合わせる（許可が切で連携も無ければ、ログインの名前を付けない）', async () => {
		instance.enableConcrntSignin = false;
		const { root } = await mount();
		expect(root.querySelector('.signin-connection')!.getAttribute('aria-label')).toBe(copy.othersTitle);
	});
});

describe('連携する', () => {
	test('未連携 → パスワード → 承認待ち → ID の確認 → 連携済み', async () => {
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(has(root, copy.confirmTitle)).toBe(true);
		expect(has(root, copy.confirmLead)).toBe(true);
		expect(window.document.activeElement).toBe(password(root));
		expect(code(root)).toBeNull();
		await submit(root);
		expect(lastOf(START)).toEqual({ password: 'PASSWORD-SECRET' });
		expect(status(root)).toBe(copy.settingsChecking);
		expect(has(root, copy.waitTitle)).toBe(true);
		expect(root.querySelector('.concrnt-approval-qr')).not.toBeNull();
		expect(has(root, copy.openHere)).toBe(false);
		expect(has(root, '🐙')).toBe(true);
		expect(lastOf(STATUS)).toEqual({ pollToken: 'POLL-SECRET' });
		mocks.api[STATUS] = () => confirm;
		await settle(2100);
		// 承認した ID を見せるだけで、まだ連携しない
		expect(has(root, 'このコンカレントのアカウントを連携しますか？')).toBe(true);
		expect(has(root, 'アカウントIDが、ご自身のものと一致することを確認してください。連携すると、このアカウントでHataskeyにログインできます。')).toBe(true);
		expect(has(root, CCID)).toBe(true);
		expect(countOf(CONFIRM)).toBe(0);
		mocks.api[CONFIRM] = () => ({ status: 'linked' });
		mocks.api[SHOW] = () => linkedInfo;
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(lastOf(CONFIRM)).toEqual({ proofToken: 'LINK-SECRET' });
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(notice(root)).toBe(i18n.ts._hata._concrnt._settings.linkedNotice);
		expect(window.document.activeElement?.textContent?.trim()).toBe(copy.settingsCardTitle);
		const polls = countOf(STATUS);
		await settle(10_000);
		expect(countOf(STATUS)).toBe(polls);
	});

	test('スマホでは「アプリを開く」と絵文字を出す', async () => {
		mocks.device.kind = 'smartphone';
		const { root } = await mount();
		await toWaiting(root);
		expect(root.querySelector('.concrnt-approval-qr')).toBeNull();
		expect(root.querySelector('a.concrnt-approval-open')?.getAttribute('href')).toContain('concrnt-auth://post/');
		expect(has(root, '🐙')).toBe(true);
	});

	test('二要素認証が有効なら確認コードも送る。どちらも空では送らない', async () => {
		me.twoFactorEnabled = true;
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(code(root)?.getAttribute('inputmode')).toBe('numeric');
		await submit(root, 'PASSWORD-SECRET');
		expect(countOf(START)).toBe(0);
		await submit(root, 'PASSWORD-SECRET', '123456');
		expect(lastOf(START)).toEqual({ password: 'PASSWORD-SECRET', token: '123456' });
	});

	// 送るボタンが押せないと、Enter でも何も起きない。空の欄を知らせてそこへ移すのは、required を見るブラウザーに任せる。
	test.each([
		['連携', START, copy.continue],
		['解除', UNLINK, copy.unlinkAction],
		['確認済みの ID との連携', LINK, i18n.ts._hata._externalAccount.link],
	])('確認コードを間違えたあとも、送るボタンは押せて、空の欄は必須のまま（%s）', async (how, endpoint, action) => {
		me.twoFactorEnabled = true;
		mocks.api[endpoint] = fail(ERR.wrongTotp);
		if (how === '解除') mocks.api[SHOW] = () => linkedInfo;
		if (how === '確認済みの ID との連携') handOver();
		const { root } = await mount();
		if (how === '連携') await click(root, i18n.ts._hata._externalAccount.link);
		if (how === '解除') await click(root, copy.unlinkAction);
		await submit(root, 'PASSWORD-SECRET', '000000');
		expect(alerts(root)).toBe(i18n.ts.incorrectTotp);
		expect(window.document.activeElement).toBe(code(root));
		const form = root.querySelector('form')!;
		expect(form.noValidate).toBe(false);
		expect(password(root)).toMatchObject({ value: '', required: true, disabled: false });
		expect(code(root)).toMatchObject({ value: '', required: true, disabled: false });
		const send = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
		expect(send.textContent?.trim()).toBe(action);
		expect(send.disabled).toBe(false);
		// ブラウザーが止めなくても、空のままでは送らない
		await submit(root, '', '123456');
		expect(countOf(endpoint)).toBe(1);
	});

	test('確認コードの代わりにバックアップコードを入れられる', async () => {
		me.twoFactorEnabled = true;
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		await click(root, i18n.ts.useBackupCode);
		expect(code(root)?.hasAttribute('inputmode')).toBe(false);
		expect(hasButton(root, i18n.ts.useTotp)).toBe(true);
	});

	test('パスワードとコードは、送った直後に欄から消す', async () => {
		me.twoFactorEnabled = true;
		const answer = deferred<unknown>();
		mocks.api[START] = () => answer.promise;
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		await submit(root, 'PASSWORD-SECRET', '123456');
		// 返事を待っている間も残さない
		expect(password(root)?.value).toBe('');
		expect(code(root)?.value).toBe('');
		expect(password(root)?.disabled).toBe(true);
		// 待っている間にもう一度送らない
		root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
		expect(countOf(START)).toBe(1);
	});

	test('キャンセルすると消え、開き直しても残っていない', async () => {
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		type(password(root), 'PASSWORD-SECRET');
		await click(root, i18n.ts.cancel);
		expect(password(root)).toBeNull();
		expect(window.document.activeElement).toBe(button(root, i18n.ts._hata._externalAccount.link));
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(password(root)?.value).toBe('');
	});

	test.each([
		['パスワード', ERR.wrongPassword, i18n.ts.incorrectPassword, password],
		['確認コード', ERR.wrongTotp, i18n.ts.incorrectTotp, code],
	])('%s が違えば同じ画面に残り、読み上げて、その欄へ戻す', async (_, id, message, field) => {
		me.twoFactorEnabled = true;
		mocks.api[START] = fail(id);
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		await submit(root, 'PASSWORD-SECRET', '123456');
		expect(has(root, copy.confirmTitle)).toBe(true);
		expect(alerts(root)).toBe(message);
		const input = field(root)!;
		expect(input.getAttribute('aria-invalid')).toBe('true');
		expect(root.querySelector(`[id="${input.getAttribute('aria-describedby')}"]`)?.textContent).toBe(message);
		expect(input.disabled).toBe(false);
		expect(window.document.activeElement).toBe(input);
		expect(password(root)?.value).toBe('');
	});

	test.each([
		['通信の失敗', () => { throw new TypeError('Failed to fetch'); }, copy.startFailed],
		['回数の制限', fail(ERR.rateLimit), i18n.ts.rateLimitExceeded],
		['知らないエラー', fail('00000000-0000-0000-0000-000000000000'), i18n.ts._hata._concrnt._settings.actionFailed],
	])('始められなければ、同じ画面で知らせる：%s', async (_, handler, message) => {
		mocks.api[START] = handler;
		const { root } = await mount();
		await toWaiting(root);
		expect(has(root, copy.confirmTitle)).toBe(true);
		expect(alerts(root)).toBe(message);
	});

	test.each([
		['通信の失敗', () => { throw new TypeError('Failed to fetch'); }],
		['回数の制限', fail(ERR.rateLimit)],
	])('続けて始められないとき（%s）も、知らせを作り直し、パスワードの欄へ戻す', async (_, handler) => {
		mocks.api[START] = handler;
		const { root } = await mount();
		await toWaiting(root);
		const first = root.querySelector('[role="alert"]');
		expect(first).not.toBeNull();
		password(root)!.blur();
		await submit(root);
		const second = root.querySelector('[role="alert"]');
		expect(second?.textContent).toBe(first?.textContent);
		expect(second).not.toBe(first);
		expect(window.document.activeElement).toBe(password(root));
	});

	test.each(['始めるとき', '承認待ち', 'ID の確認', '連携先の変更', '引き継いだ ID'])('%sに許可が切られていたら、利用できないことを知らせ、できない「連携する」は出さない', async when => {
		const off = fail(ERR.unavailable);
		mocks.api[START] = when === '始めるとき' ? off : request;
		mocks.api[STATUS] = when === '承認待ち' ? off : () => when === '連携先の変更' ? taken : confirm;
		mocks.api[CONFIRM] = off;
		mocks.api[MOVE] = off;
		mocks.api[LINK] = off;
		if (when === '引き継いだ ID') handOver();
		const { root } = await mount();
		if (when === '引き継いだ ID') await submit(root);
		else await toWaiting(root);
		if (when === 'ID の確認') await click(root, i18n.ts._hata._externalAccount.link);
		if (when === '連携先の変更') {
			await click(root, copy.moveAction);
			await click(root, copy.moveAction);
		}
		expect(alerts(root)).toBe(copy.unavailable);
		expect(buttons(root)).toEqual([]);
		expect(password(root)).toBeNull();
		expect(window.document.activeElement).toBe(signinCard(root)!.querySelector('h2'));
		// 入に戻ったら続けられるように、引き継ぎは残す
		if (when === '引き継いだ ID') expect(readPendingLink('user1')).not.toBeNull();
	});

	test('すでに連携していたら、読み直して出す', async () => {
		const { root } = await mount();
		mocks.api[START] = fail(ERR.hasLink);
		mocks.api[SHOW] = () => linkedInfo;
		await toWaiting(root);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(password(root)).toBeNull();
		expectAlreadyLinked(root);
	});

	test('承認待ちのキャンセルで取得をやめ、遅れて届いた結果も使わない', async () => {
		const answer = deferred<unknown>();
		mocks.api[STATUS] = () => answer.promise;
		const { root } = await mount();
		await toWaiting(root);
		await click(root, i18n.ts.cancel);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusUnlinked);
		const shows = countOf(SHOW);
		answer.resolve({ status: 'linked' });
		await settle(5000);
		expect(countOf(STATUS)).toBe(1);
		expect(countOf(SHOW)).toBe(shows);
		expect(notice(root)).toBe('');
	});

	test.each([
		['アプリで拒否', () => ({ status: 'denied' }), copy.linkRefusedTitle, copy.refusedLead],
		['期限切れ・待っている間の解除', fail(ERR.requestExpired), copy.expiredTitle, copy.expiredLead],
	])('%s なら知らせて、もう一度パスワードから始める', async (_, handler, title, lead) => {
		mocks.api[STATUS] = handler;
		const { root } = await mount();
		await toWaiting(root);
		expect(alerts(root)).toContain(title);
		expect(alerts(root)).toContain(lead);
		await click(root, copy.retry);
		expect(password(root)).not.toBeNull();
		expect(alerts(root)).toBe('');
	});

	test('期限が過ぎたら期限切れを出す', async () => {
		const { root } = await mount();
		await toWaiting(root);
		await settle(310_000);
		expect(alerts(root)).toContain(copy.expiredTitle);
	});

	test('待っている間にほかの画面で連携されていたら、読み直して出す', async () => {
		mocks.api[STATUS] = fail(ERR.hasLink);
		const { root } = await mount();
		mocks.api[SHOW] = () => linkedInfo;
		await toWaiting(root);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expectAlreadyLinked(root);
	});

	test('連携は済んだのに読み直せなかったら、読み込みの失敗と並べて、連携したことを知らせる', async () => {
		mocks.api[STATUS] = () => ({ status: 'linked' });
		const { root } = await mount();
		mocks.api[SHOW] = () => { throw new TypeError('network'); };
		await toWaiting(root);
		expectLinkedButUnread(root);
		mocks.api[SHOW] = () => linkedInfo;
		await click(root, i18n.ts.retry);
		expect(alerts(root)).toBe('');
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
	});

	test('Esc で途中の手順を取り消す。変換中の Esc では取り消さない', async () => {
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		password(root)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true }));
		await settle();
		expect(password(root)).not.toBeNull();
		password(root)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(password(root)).toBeNull();
	});
});

describe('連携する前の ID の確認', () => {
	async function toConfirm(result: unknown = confirm) {
		mocks.api[STATUS] = () => result;
		const mounted = await mount();
		await toWaiting(mounted.root);
		expect(has(mounted.root, copy.linkCheckTitle)).toBe(true);
		return mounted;
	}

	const link = i18n.ts._hata._externalAccount.link;

	test('見出しへフォーカスを置き、「連携する」と「キャンセル」を出す。ほかの人の ID が承認されていたら、その ID が見える', async () => {
		const { root } = await toConfirm({ ...confirm, ccid: 'con1someoneelse', name: null });
		const heading = [...root.querySelectorAll('h3')].find(e => e.textContent === copy.linkCheckTitle)!;
		expect(window.document.activeElement).toBe(heading);
		expect(root.querySelector('.concrnt-id-code code')?.textContent).toBe('con1someoneelse');
		expect(hasButton(root, link)).toBe(true);
		expect(hasButton(root, i18n.ts.cancel)).toBe(true);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusUnlinked);
	});

	test('続けて押しても 1 回しか送らない。待つ間はキャンセルも Esc も効かない', async () => {
		const { root } = await toConfirm();
		const answer = deferred<unknown>();
		mocks.api[CONFIRM] = () => answer.promise;
		const target = button(root, link);
		target.click();
		target.click();
		await settle();
		expect(target.disabled).toBe(true);
		expect(button(root, i18n.ts.cancel).disabled).toBe(true);
		target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(countOf(CONFIRM)).toBe(1);
		expect(has(root, copy.linkCheckTitle)).toBe(true);
		mocks.api[SHOW] = () => linkedInfo;
		answer.resolve({ status: 'linked' });
		await settle();
		expect(notice(root)).toBe(i18n.ts._hata._concrnt._settings.linkedNotice);
	});

	test.each(['キャンセル', 'Esc', '画面を離れる'])('%s では連携せず、引換券を捨てる', async how => {
		const { root, view } = await toConfirm();
		if (how === 'キャンセル') await click(root, i18n.ts.cancel);
		else if (how === 'Esc') {
			root.querySelector('h3')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await settle();
		} else {
			view.shown = false;
			await settle();
			view.shown = true;
			await settle();
		}
		expect(has(root, copy.linkCheckTitle)).toBe(false);
		expect(has(root, CCID)).toBe(false);
		await settle(400_000);
		expect(alerts(root)).toBe('');
		expect(countOf(CONFIRM)).toBe(0);
		// もう一度「連携する」を押しても、捨てた引換券では進まない
		await click(root, link);
		expect(password(root)).not.toBeNull();
	});

	test.each([0, 7200, -7200])('放っておくと期限で捨て、知らせる（端末の時計のずれ %i 秒）', async skew => {
		const { root } = await toConfirm({ ...confirm, proofExpiresAt: NOW + 300 + skew });
		await settle(290_000);
		expect(has(root, copy.linkCheckTitle)).toBe(true);
		await settle(11_000);
		expect(has(root, copy.linkCheckTitle)).toBe(false);
		expect(alerts(root)).toBe(copy.applyTicketExpired);
		expect(countOf(CONFIRM)).toBe(0);
		expect(window.document.activeElement).toBe(button(root, link));
	});

	test('送っている間に期限が来ても、返事を待って結果を出す', async () => {
		const { root } = await toConfirm();
		const answer = deferred<unknown>();
		mocks.api[CONFIRM] = () => answer.promise;
		await settle(299_000);
		await click(root, link);
		await settle(2000);
		mocks.api[SHOW] = () => linkedInfo;
		answer.resolve({ status: 'linked' });
		await settle();
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(alerts(root)).toBe('');
	});

	test('確認の間にほかの人と連携されていたら、使用中と出す。この引換券では変更できない', async () => {
		const { root } = await toConfirm();
		mocks.api[CONFIRM] = () => ({ status: 'taken' });
		await click(root, link);
		expect(alerts(root)).toBe(copy.takenError);
		expect(hasButton(root, copy.moveAction)).toBe(false);
		expect(countOf(MOVE)).toBe(0);
		expect(hasButton(root, copy.applyAnotherAccount)).toBe(true);
	});

	test.each([
		['引換券の期限切れ', fail(ERR.proofExpired), copy.applyTicketExpired],
		['通信の失敗', () => { throw new TypeError('network'); }, i18n.ts._hata._concrnt._settings.actionFailed],
		['回数の制限', fail(ERR.rateLimit), i18n.ts.rateLimitExceeded],
	])('失敗したら、どれも連携の最初からやり直す：%s', async (_, handler, message) => {
		const { root } = await toConfirm();
		mocks.api[CONFIRM] = handler;
		await click(root, link);
		expect(alerts(root)).toBe(message);
		await click(root, link);
		expect(password(root)).not.toBeNull();
	});

	test('返事だけ届かなかったときと、ほかの画面で連携されていたときは、読み直して出す', async () => {
		const first = await toConfirm();
		mocks.api[CONFIRM] = () => { throw new TypeError('network'); };
		mocks.api[SHOW] = () => linkedInfo;
		await click(first.root, link);
		expect(status(first.root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		first.unmount();

		mocks.api[SHOW] = () => ({ linked: false });
		const second = await toConfirm();
		mocks.api[CONFIRM] = fail(ERR.hasLink);
		mocks.api[SHOW] = () => linkedInfo;
		await click(second.root, link);
		expectAlreadyLinked(second.root);
	});

	test('引換券を、画面・URL・保存・ログに出さない', async () => {
		const { root } = await toConfirm();
		const seen = [root.innerHTML, window.location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
		mocks.api[CONFIRM] = fail('5d37dbcb-891e-41ca-a3d6-e690c97775ac');
		await click(root, link);
		seen.push(root.innerHTML);
		expect(seen.join('\n') + logs.flat().map(String).join('\n')).not.toContain('LINK-SECRET');
	});
});

describe('すでに使用中のアカウント', () => {
	async function toTaken(result: unknown = taken) {
		mocks.api[STATUS] = () => result;
		const mounted = await mount();
		await toWaiting(mounted.root);
		return mounted;
	}

	test('使用中 → 連携先を変更 → 連携済み', async () => {
		const { root } = await toTaken();
		expect(alerts(root)).toBe(copy.takenError);
		await click(root, copy.moveAction);
		expect(has(root, copy.moveTitle)).toBe(true);
		expect(has(root, copy.moveLead)).toBe(true);
		expect(has(root, CCID)).toBe(true);
		expect(has(root, copy.verified)).toBe(true);
		mocks.api[MOVE] = () => ({ status: 'linked' });
		mocks.api[SHOW] = () => linkedInfo;
		await click(root, copy.moveAction);
		expect(lastOf(MOVE)).toEqual({ proofToken: 'MOVE-SECRET' });
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(notice(root)).toBe(i18n.ts._hata._concrnt._settings.linkedNotice);
	});

	test('「別のアカウントで連携」は、パスワードから始める', async () => {
		const { root } = await toTaken();
		await click(root, copy.applyAnotherAccount);
		expect(has(root, copy.confirmTitle)).toBe(true);
	});

	test('変更できないもの（movable: false）には「連携先を変更」を出さず、凍結の文言を出す', async () => {
		const { root } = await toTaken({ status: 'taken', movable: false });
		expect(alerts(root)).toBe(copy.moveForbidden);
		expect(hasButton(root, copy.moveAction)).toBe(false);
		expect(hasButton(root, copy.applyAnotherAccount)).toBe(true);
	});

	test('変更をキャンセルすると、引換券を捨てて最初に戻る', async () => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		await click(root, i18n.ts.cancel);
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(true);
		expect(hasButton(root, copy.moveAction)).toBe(false);
	});

	test.each([
		['引換券の期限切れ', fail(ERR.proofExpired), copy.applyTicketExpired],
		['通信の失敗', () => { throw new TypeError('network'); }, i18n.ts._hata._concrnt._settings.actionFailed],
		['回数の制限', fail(ERR.rateLimit), i18n.ts.rateLimitExceeded],
	])('変更に失敗したら、どれも連携の最初からやり直す：%s', async (_, handler, message) => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		mocks.api[MOVE] = handler;
		await click(root, copy.moveAction);
		expect(alerts(root)).toBe(message);
		expect(hasButton(root, copy.moveAction)).toBe(false);
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(alerts(root)).toBe('');
		await submit(root);
		expect(countOf(START)).toBe(2);
	});

	test('変更の返事だけ届かなかったときは、読み直して連携済みを出す', async () => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		mocks.api[MOVE] = () => { throw new TypeError('network'); };
		mocks.api[SHOW] = () => linkedInfo;
		await click(root, copy.moveAction);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(alerts(root)).toBe('');
	});

	test('変更は済んだのに読み直せなかったら、読み込みの失敗と並べて、連携したことを知らせる', async () => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		mocks.api[MOVE] = () => ({ status: 'linked' });
		mocks.api[SHOW] = () => { throw new TypeError('network'); };
		await click(root, copy.moveAction);
		expectLinkedButUnread(root);
	});

	test('変更する前にほかの画面で連携されていたら、読み直して知らせる', async () => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		mocks.api[MOVE] = fail(ERR.hasLink);
		mocks.api[SHOW] = () => linkedInfo;
		await click(root, copy.moveAction);
		expectAlreadyLinked(root);
	});

	test('変更する直前に凍結されていたら、凍結の文言を出す', async () => {
		const { root } = await toTaken();
		await click(root, copy.moveAction);
		mocks.api[MOVE] = fail(ERR.moveForbidden);
		await click(root, copy.moveAction);
		expect(alerts(root)).toBe(copy.moveForbidden);
		expect(hasButton(root, copy.moveAction)).toBe(false);
	});
});

describe('連携を解除', () => {
	async function toUnlink() {
		mocks.api[SHOW] = () => linkedInfo;
		const mounted = await mount();
		await click(mounted.root, copy.unlinkAction);
		return mounted;
	}

	test('連携済み → 解除の確認 → 未連携', async () => {
		const { root } = await toUnlink();
		expect(has(root, copy.unlinkTitle)).toBe(true);
		expect(has(root, copy.unlinkLead)).toBe(true);
		expect(has(root, CCID)).toBe(true);
		expect(buttons(root).filter(b => b.textContent?.trim() === copy.unlinkAction)).toHaveLength(1);
		expect(window.document.activeElement).toBe(password(root));
		mocks.api[UNLINK] = () => undefined;
		mocks.api[SHOW] = () => ({ linked: false });
		await submit(root);
		expect(lastOf(UNLINK)).toEqual({ password: 'PASSWORD-SECRET' });
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusUnlinked);
		expect(notice(root)).toBe(copy.unlinkedNotice);
		expect(password(root)).toBeNull();
	});

	test('パスワードが違えば、解除の画面に残る', async () => {
		const { root } = await toUnlink();
		mocks.api[UNLINK] = fail(ERR.wrongPassword);
		await submit(root);
		expect(has(root, copy.unlinkTitle)).toBe(true);
		expect(alerts(root)).toBe(i18n.ts.incorrectPassword);
		expect(window.document.activeElement).toBe(password(root));
	});

	test('サーバーの失敗のときは読み直す。解除できていれば未連携を出す', async () => {
		const { root } = await toUnlink();
		mocks.api[UNLINK] = fail('5d37dbcb-891e-41ca-a3d6-e690c97775ac');
		mocks.api[SHOW] = () => ({ linked: false });
		await submit(root);
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusUnlinked);
		expect(notice(root)).toBe(copy.unlinkedNotice);
	});

	test('サーバーの失敗で解除できていなければ、解除の画面で知らせる', async () => {
		const { root } = await toUnlink();
		mocks.api[UNLINK] = fail('5d37dbcb-891e-41ca-a3d6-e690c97775ac');
		const shows = countOf(SHOW);
		await submit(root);
		expect(countOf(SHOW)).toBe(shows + 1);
		expect(has(root, copy.unlinkTitle)).toBe(true);
		expect(alerts(root)).toBe(i18n.ts._hata._concrnt._settings.actionFailed);
	});

	test('キャンセルすると「連携を解除」に戻る', async () => {
		const { root } = await toUnlink();
		await click(root, i18n.ts.cancel);
		expect(window.document.activeElement).toBe(button(root, copy.unlinkAction));
	});
});

describe('未連携の画面から来たとき', () => {
	test('確認した ID を見せ、パスワードを確かめて連携する', async () => {
		handOver();
		const { root } = await mount();
		expect(has(root, copy.linkConfirmTitle)).toBe(true);
		expect(has(root, copy.linkConfirmLead)).toBe(true);
		expect(has(root, CCID)).toBe(true);
		expect(countOf(LINK)).toBe(0);
		mocks.api[LINK] = () => ({ status: 'linked' });
		mocks.api[SHOW] = () => linkedInfo;
		await submit(root);
		expect(lastOf(LINK)).toEqual({ password: 'PASSWORD-SECRET', proofToken: 'IDENTITY-SECRET' });
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
		expect(readPendingLink('user1')).toBeNull();
	});

	test.each([0, 7200, -7200])('ログインしている間に期限が過ぎていたら、期限切れを知らせ、「連携する」から始められる（時計のずれ %i 秒）', async skew => {
		vi.setSystemTime((NOW + skew) * 1000);
		handOver();
		const early = await mount();
		expect(has(early.root, copy.linkConfirmTitle)).toBe(true);
		early.unmount();
		vi.setSystemTime((NOW + skew + 3600) * 1000);
		const { root } = await mount();
		expect(has(root, copy.linkConfirmTitle)).toBe(false);
		expect(alerts(root)).toBe(copy.applyTicketExpired);
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(password(root)).not.toBeNull();
		expect(alerts(root)).toBe('');
	});

	test.each([['別の人', 'someone-else', false], ['連携済み', 'user1', true]])('期限が過ぎた引き継ぎでも、%sなら何も知らせない', async (_, owner, already) => {
		handOver(owner);
		if (already) mocks.api[SHOW] = () => linkedInfo;
		vi.setSystemTime((NOW + 3600) * 1000);
		const { root } = await mount();
		expect(alerts(root)).toBe('');
	});

	test('別の人の引き継ぎは出さない', async () => {
		handOver('someone-else');
		const { root } = await mount();
		expect(has(root, copy.linkConfirmTitle)).toBe(false);
		expect(has(root, CCID)).toBe(false);
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(true);
	});

	test('許可が切なら出さない', async () => {
		handOver();
		instance.enableConcrntSignin = false;
		const { root } = await mount();
		expect(has(root, copy.linkConfirmTitle)).toBe(false);
	});

	test('すでに連携していれば出さず、引き継ぎを捨てる', async () => {
		handOver();
		mocks.api[SHOW] = () => linkedInfo;
		const { root } = await mount();
		expect(has(root, copy.linkConfirmTitle)).toBe(false);
		expect(readPendingLink('user1')).toBeNull();
	});

	test('キャンセルで引き継ぎを捨てる', async () => {
		handOver();
		const { root } = await mount();
		await click(root, i18n.ts.cancel);
		expect(readPendingLink('user1')).toBeNull();
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(true);
	});

	test('Esc では取り消さない（確認した ID を、1 回のキーで失わせない）', async () => {
		handOver();
		const { root } = await mount();
		password(root)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await settle();
		expect(has(root, copy.linkConfirmTitle)).toBe(true);
		expect(readPendingLink('user1')).not.toBeNull();
	});

	test('ほかの画面で先に連携されていたら、読み直して知らせる', async () => {
		handOver();
		mocks.api[LINK] = fail(ERR.hasLink);
		const { root } = await mount();
		mocks.api[SHOW] = () => linkedInfo;
		await submit(root);
		expectAlreadyLinked(root);
		expect(readPendingLink('user1')).toBeNull();
	});

	test('パスワードが違えば同じ画面に残り、引き継ぎも残す', async () => {
		handOver();
		mocks.api[LINK] = fail(ERR.wrongPassword);
		const { root } = await mount();
		await submit(root);
		expect(has(root, copy.linkConfirmTitle)).toBe(true);
		expect(alerts(root)).toBe(i18n.ts.incorrectPassword);
		expect(readPendingLink('user1')).not.toBeNull();
	});

	test('すでに使用中なら、変更は出さず「別のアカウントで連携」から始める', async () => {
		handOver();
		mocks.api[LINK] = () => ({ status: 'taken' });
		const { root } = await mount();
		await submit(root);
		expect(alerts(root)).toBe(copy.takenError);
		expect(hasButton(root, copy.moveAction)).toBe(false);
		expect(hasButton(root, copy.applyAnotherAccount)).toBe(true);
		expect(readPendingLink('user1')).toBeNull();
	});

	test('引換券の期限切れは、文言と「連携する」を出す', async () => {
		handOver();
		mocks.api[LINK] = fail(ERR.proofExpired);
		const { root } = await mount();
		await submit(root);
		expect(alerts(root)).toBe(copy.applyTicketExpired);
		expect(hasButton(root, i18n.ts._hata._externalAccount.link)).toBe(true);
		expect(readPendingLink('user1')).toBeNull();
	});

	test('返事が届かなかったら読み直し、連携できていなければ同じ画面で知らせる', async () => {
		handOver();
		mocks.api[LINK] = () => { throw new TypeError('network'); };
		const { root } = await mount();
		const shows = countOf(SHOW);
		await submit(root);
		expect(countOf(SHOW)).toBe(shows + 1);
		expect(has(root, copy.linkConfirmTitle)).toBe(true);
		expect(alerts(root)).toBe(i18n.ts._hata._concrnt._settings.actionFailed);
	});
});

describe('秘密の扱いと、画面を離れたとき', () => {
	test.each(['破棄', 'KeepAlive'])('離れたら取得をやめ、遅れた返事を使わない（%s）', async how => {
		const answer = deferred<unknown>();
		mocks.api[STATUS] = () => answer.promise;
		const { root, view, unmount } = await mount();
		await toWaiting(root);
		if (how === '破棄') unmount();
		else view.shown = false;
		await settle();
		const before = mocks.calls.length;
		answer.resolve({ status: 'linked' });
		await settle(10_000);
		expect(mocks.calls.length).toBe(before);
	});

	test('始めている途中で離れたら、返事が届いても取得を始めない', async () => {
		const answer = deferred<unknown>();
		mocks.api[START] = () => answer.promise;
		const { root, unmount } = await mount();
		await toWaiting(root);
		unmount();
		answer.resolve(request());
		await settle(5000);
		expect(countOf(STATUS)).toBe(0);
	});

	test('KeepAlive で戻ったら、入力を残さずに読み直す', async () => {
		const { root, view } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		type(password(root), 'PASSWORD-SECRET');
		view.shown = false;
		await settle();
		mocks.api[SHOW] = () => linkedInfo;
		view.shown = true;
		await settle();
		expect(countOf(SHOW)).toBe(2);
		expect(password(root)).toBeNull();
		expect(status(root)).toBe(i18n.ts._hata._externalAccount.statusLinked);
	});

	test('パスワード・コード・引換券・pollToken を、画面・URL・保存・ログに出さない', async () => {
		me.twoFactorEnabled = true;
		mocks.api[STATUS] = () => taken;
		const { root } = await mount();
		const seen: string[] = [];
		const look = () => seen.push(root.innerHTML, [...root.querySelectorAll('input')].map(i => i.value).join(' '), window.location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }));
		await click(root, i18n.ts._hata._externalAccount.link);
		mocks.api[STATUS] = () => ({ status: 'pending' });
		await submit(root, 'PASSWORD-SECRET', '424242');
		look();
		mocks.api[STATUS] = () => taken;
		await settle(2100);
		look();
		await click(root, copy.moveAction);
		look();
		mocks.api[MOVE] = fail(ERR.proofExpired);
		await click(root, copy.moveAction);
		look();
		const all = seen.join('\n') + logs.flat().map(String).join('\n');
		for (const secret of ['PASSWORD-SECRET', '424242', 'POLL-SECRET', 'MOVE-SECRET']) expect(all).not.toContain(secret);
	});

	test('引き継ぎの引換券も、画面とログに出さない', async () => {
		handOver();
		mocks.api[LINK] = fail('5d37dbcb-891e-41ca-a3d6-e690c97775ac');
		const { root } = await mount();
		await submit(root);
		expect(root.innerHTML + logs.flat().map(String).join('\n')).not.toContain('IDENTITY-SECRET');
	});

	test('パスワードの欄の autocomplete は、今あるパスワードの欄と同じ', async () => {
		const { root } = await mount();
		await click(root, i18n.ts._hata._externalAccount.link);
		expect(password(root)?.getAttribute('autocomplete')).toBe('current-password webauthn');
	});
});
