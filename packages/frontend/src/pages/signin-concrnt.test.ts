/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { VNode } from 'vue';
import SigninConcrnt from './signin-concrnt.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { captureConcrntLanding, takeConcrntLanding } from '@/utility/concrnt-signin/landing-hash.js';
import type { HandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { discardHandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { rememberBrowserToken } from '@/utility/concrnt-signin/browser-token.js';
import { readPendingLink } from '@/utility/concrnt-signin/pending-link.js';

// 旗鯖fork: コンカレントのアプリから戻る着地のページ。サーバーの API は偽物で、ログインの窓（MkSignin）は本物を使う。
const NOW = 1_800_000_000;
const EXPIRED = '844e17d8-d336-4e51-b4c8-261573aec72c';
const PROOF_EXPIRED = 'eb3ea5f0-0356-4771-824d-01361da2e05b';
const UNAVAILABLE = 'b15a57c7-50dd-474d-a475-1e964d32878b';
const RATE_LIMIT = '22d05606-fbcf-421a-a2db-b32610dcfd1b';
const SUSPENDED = 'e03a5f46-d309-4865-9b69-56282d94e1eb';
const WRONG_TOTP = 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f';

type Handler = (data: Record<string, unknown>) => unknown;
const mocks = vi.hoisted(() => ({
	api: {} as Record<string, unknown>,
	calls: [] as { endpoint: string; data: Record<string, unknown> }[],
	me: null as { id: string } | null,
	login: vi.fn(),
	addSignedInAccount: vi.fn(),
	getAccountWithSignupDialog: vi.fn(),
	alert: vi.fn(),
	popup: vi.fn((..._args: unknown[]) => ({ dispose: vi.fn() })),
	webauthn: { supported: true, get: vi.fn() },
}));

vi.mock('cherrypick-js', () => ({}));
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: async (endpoint: string, data: Record<string, unknown>) => {
		mocks.calls.push({ endpoint, data });
		const handler = mocks.api[endpoint] as Handler | undefined;
		if (handler == null) throw new Error(`unexpected api: ${endpoint}`);
		return handler(data);
	},
}));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.me; } }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/accounts.js', () => ({ login: mocks.login, addSignedInAccount: mocks.addSignedInAccount, getAccountWithSignupDialog: mocks.getAccountWithSignupDialog }));
vi.mock('@/os.js', () => ({ alert: mocks.alert, popup: mocks.popup }));
vi.mock('@/utility/scoped-popup-theme.js', () => ({ useScopedPopupTheme: () => mocks.popup }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/hatakyu-assets.js', () => ({ useHatakyuBranding: () => false }));
vi.mock('@/utility/media-proxy.js', () => ({ getStaticImageUrl: (url: string) => url }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { dataSaver: {}, showingAnimatedImages: 'always' } } }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ enableConcrntSignin: true, registrationClosed: false, disableRegistration: true }) }));
vi.mock('@github/webauthn-json/browser-ponyfill', () => ({
	supported: () => mocks.webauthn.supported,
	parseRequestOptionsFromJSON: (v: unknown) => v,
	get: mocks.webauthn.get,
}));
vi.mock('etiket/qr', () => ({ qrcode: () => '<svg></svg>' }));
vi.mock('@/components/MkHatakyuIllustration.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkCaptcha.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	props: { disabled: Boolean, type: String, primary: Boolean, gradate: Boolean, large: Boolean, rounded: Boolean, inline: Boolean, transparent: Boolean },
	emits: ['click'],
	setup: (props, { slots, emit }) => () => h('button', { type: props.type ?? 'submit', disabled: props.disabled, 'data-primary': props.primary || undefined, onClick: () => emit('click') }, slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: { modelValue: null, type: String, autofocus: Boolean },
	emits: ['update:modelValue', 'enter'],
	setup: (props, { emit, slots }) => () => h('div', [h('input', { onVnodeMounted: vnode => { if (props.autofocus) (vnode.el as HTMLInputElement).focus(); }, type: props.type ?? 'text', value: props.modelValue, onInput: (ev: Event) => emit('update:modelValue', (ev.target as HTMLInputElement).value) }), slots.caption?.()]),
}) }));

const copy = i18n.ts._hata._concrnt._signin;
const proof = { proofToken: 'PROOF-SECRET', proofExpiresAt: NOW + 3600, ccid: 'con1q9f3kx7m2v8r4tzn5w0pyl6dh3c8ae2jq7s4', name: 'ふゆ', domain: 'concrnt.example' };
const success = { finished: true as const, id: 'user1', i: 'LOGIN-SECRET' };
const signedIn = { status: 'signed-in', signinResponse: success, returnTo: '/notes/1?a=b#c', mode: 'switch' };
const secondFactor = { status: 'second-factor', proofToken: 'SF-SECRET', returnTo: '/notes/1', mode: 'switch' };
const unlinked = { status: 'unlinked', returnTo: '/notes/1', mode: 'switch', ...proof };
const elsewhere = { status: 'elsewhere', proofToken: 'ELSEWHERE-SECRET', user: { name: 'ふゆ', username: 'fuyu' } };
const SECRETS = /SECRET|NONCE/u;

const apiError = (id: string) => Object.assign(new Error('api'), { id });
const dump = (calls: unknown[][]) => calls.flat().map(v => v instanceof Error ? `${v.stack} ${JSON.stringify(v)}` : typeof v === 'string' ? v : JSON.stringify(v)).join(' ');
const cleanup: (() => void)[] = [];
let replace: ReturnType<typeof vi.spyOn>;

async function settle(ms = 100) { await vi.advanceTimersByTimeAsync(ms); await nextTick(); }

function mount() {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp(SigninConcrnt);
	app.config.errorHandler = err => { throw err; };
	app.component('PageWithAnimBg', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkLoading', { render: () => h('i', { 'data-loading': '' }) });
	app.component('I18n', { render: () => h('span') });
	app.component('Mfm', { render: () => h('span') });
	app.mount(container);
	cleanup.push(() => { app.unmount(); container.remove(); });
	return container;
}

/** アプリから戻ったことにして開く。exchange は result を返す（Error なら失敗する） */
async function land(result: unknown, o: { hash?: string; token?: boolean } = {}) {
	if (o.token !== false) rememberBrowserToken('concrnt-auth://fragment/hata.example/signin/concrnt?n=NONCE', 'BROWSER-SECRET', NOW + 300);
	mocks.api['signin-with-concrnt/exchange'] = () => { if (result instanceof Error) throw result; return result; };
	window.history.replaceState(null, '', `/signin/concrnt?n=NONCE#${o.hash ?? 'id_token=ID-SECRET'}`);
	captureConcrntLanding(window.location, window.history);
	const container = mount();
	await settle();
	return container;
}

function button(root: Element, text: string): HTMLButtonElement {
	const found = [...root.querySelectorAll('button')].find(b => b.textContent?.trim() === text) ?? [...root.querySelectorAll('button')].find(b => b.textContent?.includes(text));
	if (found == null) throw new Error(`no button: ${text} in ${root.textContent}`);
	return found;
}

const closeButton = (root: Element) => root.querySelector<HTMLButtonElement>('button:has(.ti-x)')!;
const has = (root: Element, text: string) => root.textContent?.includes(text) ?? false;
const callsOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).map(c => c.data);
const inputPage = (root: Element) => root.querySelector('[data-cy-signin-page-input]');

async function typeAndSubmit(root: Element, value: string) {
	const input = root.querySelector<HTMLInputElement>('form input:not([type="hidden"])')!;
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await nextTick();
	root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
	await settle();
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW * 1000 });
	takeConcrntLanding();
	mocks.calls.length = 0;
	mocks.api = {};
	mocks.me = null;
	mocks.login.mockReset().mockResolvedValue(undefined);
	mocks.addSignedInAccount.mockReset().mockResolvedValue(undefined);
	mocks.getAccountWithSignupDialog.mockReset().mockResolvedValue(null);
	mocks.alert.mockReset().mockResolvedValue(undefined);
	mocks.popup.mockClear();
	mocks.webauthn.supported = true;
	mocks.webauthn.get.mockReset().mockReturnValue(new Promise(() => {}));
	Object.assign(instance, { registrationClosed: false, disableRegistration: true });
	replace = vi.spyOn(window.location, 'replace').mockImplementation(() => {});
});
afterEach(() => {
	cleanup.splice(0).forEach(f => f());
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.useRealTimers();
	localStorage.clear();
	sessionStorage.clear();
	window.history.replaceState(null, '', '/');
});

describe('exchange', () => {
	test('値が無ければ（直に開いた・読み込み直した）何も送らずに / へ移る', async () => {
		window.history.replaceState(null, '', '/signin/concrnt');
		captureConcrntLanding(window.location, window.history);
		const container = mount();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
		expect(mocks.calls).toEqual([]);
		expect(container.querySelector('button')).toBeNull();
	});

	test('n で置いた browserToken を付けて 1 回だけ送り、置いた値は消す', async () => {
		await land(signedIn);
		expect(callsOf('signin-with-concrnt/exchange')).toEqual([{ id_token: 'ID-SECRET', browserToken: 'BROWSER-SECRET' }]);
		expect(localStorage.length).toBe(0);
	});

	test('browserToken が無ければ、項目ごと送らない', async () => {
		await land(elsewhere, { token: false });
		expect(callsOf('signin-with-concrnt/exchange')).toEqual([{ id_token: 'ID-SECRET' }]);
	});

	test('localStorage を使えないブラウザでも止まらず、browserToken なしで送る', async () => {
		const deny = () => { throw new DOMException('denied', 'SecurityError'); };
		vi.stubGlobal('localStorage', { getItem: deny, setItem: deny, removeItem: deny, key: deny, get length() { return deny(); }, clear: () => {} });
		const container = await land(elsewhere);
		expect(callsOf('signin-with-concrnt/exchange')).toEqual([{ id_token: 'ID-SECRET' }]);
		expect(has(container, copy.elsewhereTitle)).toBe(true);
	});

	test('返事を待つ間は読み込み中を出し、閉じたらあとで届いた結果を使わない', async () => {
		let resolve!: (v: unknown) => void;
		const container = await land(new Promise(r => { resolve = r; }));
		expect(container.querySelector('[data-loading]')).not.toBeNull();
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
		resolve(signedIn);
		await settle();
		expect(mocks.login).not.toHaveBeenCalled();
	});
});

describe('signed-in', () => {
	test('ログインして returnTo へ移る', async () => {
		await land(signedIn);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/notes/1?a=b#c');
		expect(mocks.addSignedInAccount).not.toHaveBeenCalled();
	});

	test('ログイン中でも mode: switch なら切り替える', async () => {
		mocks.me = { id: 'me' };
		await land(signedIn);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/notes/1?a=b#c');
	});

	test('mode: add でログイン中なら、加えるだけで切り替えず、知らせてから returnTo へ移る', async () => {
		mocks.me = { id: 'me' };
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(r => { close = r; }));
		await land({ ...signedIn, mode: 'add' });
		expect(mocks.addSignedInAccount).toHaveBeenCalledExactlyOnceWith(success);
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toEqual({ type: 'success', text: copy.accountAdded });
		expect(replace).not.toHaveBeenCalled();
		close();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/notes/1?a=b#c');
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('mode: add でも、ログイン中でなければふつうにログインする', async () => {
		await land({ ...signedIn, mode: 'add' });
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/notes/1?a=b#c');
		expect(mocks.addSignedInAccount).not.toHaveBeenCalled();
	});

	test('returnTo がこのページなら / へ移る', async () => {
		await land({ ...signedIn, returnTo: '/signin/concrnt' });
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/');
	});

	test.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])('returnTo が %s なら、ログインしても加えても / へ移る', async to => {
		await land({ ...signedIn, returnTo: to });
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/');
		mocks.me = { id: 'me' };
		await land({ ...signedIn, returnTo: to, mode: 'add' });
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('加えている間に閉じたら、あとで加え終わっても知らせず、/ への移動も変えない', async () => {
		mocks.me = { id: 'me' };
		let resolve!: () => void;
		mocks.addSignedInAccount.mockReturnValue(new Promise<void>(r => { resolve = r; }));
		const container = await land({ ...signedIn, mode: 'add' });
		closeButton(container).click();
		resolve();
		await settle();
		expect(mocks.alert).not.toHaveBeenCalled();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('知らせている間に閉じたら、/ への移動を変えない', async () => {
		mocks.me = { id: 'me' };
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(r => { close = r; }));
		const container = await land({ ...signedIn, mode: 'add' });
		closeButton(container).click();
		close();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('ログインの処理が始まったら閉じられず、失敗したらまた閉じられる', async () => {
		let reject!: (e: Error) => void;
		mocks.login.mockReturnValue(new Promise((_, r) => { reject = r; }));
		const container = await land(signedIn);
		expect(closeButton(container).disabled).toBe(true);
		reject(new Error('failed'));
		await settle();
		expect(closeButton(container).disabled).toBe(false);
	});

	test.each(['login', 'addSignedInAccount'] as const)('%s に失敗したら、案内を出してログイン画面にする', async name => {
		if (name === 'addSignedInAccount') mocks.me = { id: 'me' };
		mocks[name].mockRejectedValue(new Error('failed'));
		const container = await land({ ...signedIn, mode: 'add' });
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ type: 'error', title: i18n.ts.loginFailed });
		expect(inputPage(container)).not.toBeNull();
		expect(replace).not.toHaveBeenCalled();
	});
});

describe('開始したブラウザと確かめられないとき', () => {
	test('どのアカウントに入るかを見せるだけで、待っていてもログインも confirm もしない。主ボタンは「ログインしない」', async () => {
		const container = await land(elsewhere, { token: false });
		await settle(600_000);
		expect(has(container, copy.elsewhereTitle)).toBe(true);
		expect(has(container, '@fuyu')).toBe(true);
		expect([...container.querySelectorAll('[data-primary]')].map(b => b.textContent?.trim())).toEqual([copy.noLogin]);
		expect(mocks.calls.map(c => c.endpoint)).toEqual(['signin-with-concrnt/exchange']);
		expect(mocks.login).not.toHaveBeenCalled();
		expect(mocks.addSignedInAccount).not.toHaveBeenCalled();
		button(container, copy.noLogin).click();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
		expect(callsOf('signin-with-concrnt/confirm')).toEqual([]);
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('「ログイン」を押したときだけ confirm を送り、ログインする', async () => {
		mocks.api['signin-with-concrnt/confirm'] = () => signedIn;
		const container = await land(elsewhere, { token: false });
		button(container, copy.loginAction).click();
		await settle();
		expect(callsOf('signin-with-concrnt/confirm')).toEqual([{ proofToken: 'ELSEWHERE-SECRET' }]);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/notes/1?a=b#c');
	});

	test('confirm のあとに二要素認証へ進める', async () => {
		mocks.api['signin-with-concrnt/confirm'] = () => secondFactor;
		const container = await land(elsewhere, { token: false });
		button(container, copy.loginAction).click();
		await settle();
		expect(has(container, copy.confirmedChip)).toBe(true);
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('confirm の引換券が失効していたら、やり直しの案内にする', async () => {
		mocks.api['signin-with-concrnt/confirm'] = () => { throw apiError(PROOF_EXPIRED); };
		const container = await land(elsewhere, { token: false });
		button(container, copy.loginAction).click();
		await settle();
		expect(has(container, copy.landingExpired)).toBe(true);
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('未連携なら、アカウントを見せずにやり直しを案内し、ログイン画面を開ける', async () => {
		const container = await land({ status: 'elsewhere' }, { token: false });
		expect(has(container, copy.elsewhereUnlinkedTitle)).toBe(true);
		button(container, copy.openSignin).click();
		await settle();
		expect(inputPage(container)).not.toBeNull();
		expect(has(container, copy.signinButton)).toBe(true);
		expect(replace).not.toHaveBeenCalled();
	});
});

describe('ログインの窓と同じ画面', () => {
	test('二要素認証は second-factor へ送り、returnTo へログインする', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => ({ signinResponse: success });
		const container = await land(secondFactor);
		expect(has(container, copy.confirmedChip)).toBe(true);
		await typeAndSubmit(container, '123456');
		expect(callsOf('signin-with-concrnt/second-factor')).toEqual([{ proofToken: 'SF-SECRET', token: '123456' }]);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/notes/1');
	});

	test('パスキーがある人はパスキーから始める。mode: add なら加えるだけ', async () => {
		mocks.me = { id: 'me' };
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		mocks.api['signin-with-concrnt/second-factor'] = () => ({ signinResponse: success });
		await land({ ...secondFactor, mode: 'add', authRequest: { challenge: 'c' } });
		await settle();
		expect(callsOf('signin-with-concrnt/second-factor')).toEqual([{ proofToken: 'SF-SECRET', credential: { id: 'cred' } }]);
		expect(mocks.addSignedInAccount).toHaveBeenCalledExactlyOnceWith(success);
		expect(mocks.login).not.toHaveBeenCalled();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/notes/1');
	});

	test('確認コードの誤りは入力の画面に残り、引換券の失効は理由を出してログイン画面にする', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(WRONG_TOTP); };
		const container = await land(secondFactor);
		await typeAndSubmit(container, '000000');
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: i18n.ts.incorrectTotp });
		expect(has(container, copy.confirmedChip)).toBe(true);
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(PROOF_EXPIRED); };
		await typeAndSubmit(container, '000000');
		expect(mocks.alert.mock.calls[1][0]).toMatchObject({ text: copy.applyTicketExpired });
		expect(inputPage(container)).not.toBeNull();
	});

	test('二要素認証の返事を待つ間に閉じたら、ログインしない', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/second-factor'] = () => new Promise(r => { resolve = r; });
		const container = await land(secondFactor);
		await typeAndSubmit(container, '123456');
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		resolve({ signinResponse: success });
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('未連携で「アカウントを持っている」を選ぶと、ログインしてから設定のタブへ移る', async () => {
		mocks.api['users/show'] = () => ({ id: 'user1', username: 'fuyu', name: null, avatarUrl: '/a' });
		mocks.api['signin-flow'] = data => data.password != null ? success : { finished: false, next: 'password' };
		const container = await land(unlinked);
		expect(has(container, copy.unlinkedTitle)).toBe(true);
		button(container, copy.haveAccount).click();
		await settle();
		expect(has(container, proof.ccid)).toBe(true);
		await typeAndSubmit(container, 'fuyu');
		await typeAndSubmit(container, 'password');
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-SECRET', '/settings/account/security?open=concrntSignin');
		expect(readPendingLink('user1')).toEqual({ ...proof, receivedAt: expect.any(Number) });
	});

	test('連携のためのログインをやめて閉じたら、引き継ぎを消す', async () => {
		const container = await land(unlinked);
		button(container, copy.haveAccount).click();
		await settle();
		expect(sessionStorage.length).toBe(1);
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		expect(sessionStorage.length).toBe(0);
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	test('未連携で登録の申請を選ぶと、登録の窓を引換券つきで開く', async () => {
		const container = await land(unlinked);
		button(container, copy.applyChoice).click();
		await settle();
		expect(mocks.popup).toHaveBeenCalledOnce();
		expect(mocks.popup.mock.calls[0][1]).toEqual({ autoSet: true, concrnt: { ...proof, receivedAt: expect.any(Number) } });
	});

	test('引換券は、ログインの窓の中身へ渡したら、このページには残さない', async () => {
		const container = await land(unlinked);
		const props: Record<string, unknown>[] = [];
		const walk = (vnode: VNode | undefined) => {
			if (vnode?.component != null) { props.push(vnode.component.props); walk(vnode.component.subTree); }
			if (Array.isArray(vnode?.children)) for (const child of vnode.children) walk(child as VNode);
		};
		walk((container as unknown as { _vnode: VNode })._vnode);
		const signin = props.find(p => 'concrntResume' in p);
		expect(signin).toBeDefined();
		expect(signin!.concrntResume).toBeUndefined();
		expect(has(container, copy.unlinkedTitle)).toBe(true);
	});

	test.each([[{ id: 'new', token: 't' }, true], [null, false]])('mode: add で登録したら、切り替えずに加えて知らせる（できたアカウント: %o）', async (created, added) => {
		mocks.me = { id: 'me' };
		mocks.getAccountWithSignupDialog.mockResolvedValue(created);
		const container = await land({ ...unlinked, mode: 'add' });
		button(container, copy.applyChoice).click();
		await settle();
		expect(mocks.getAccountWithSignupDialog).toHaveBeenCalledExactlyOnceWith({ ...proof, receivedAt: expect.any(Number) }, expect.any(Object));
		expect(mocks.alert).toHaveBeenCalledTimes(added ? 1 : 0);
		expect(replace.mock.calls).toEqual(added ? [['/notes/1']] : []);
		expect(mocks.login).not.toHaveBeenCalled();
		if (!added) expect(has(container, copy.unlinkedTitle)).toBe(true);
	});

	test('mode: add で登録している間に閉じたら、知らせず、/ への移動も変えない', async () => {
		mocks.me = { id: 'me' };
		let resolve!: (v: unknown) => void;
		mocks.getAccountWithSignupDialog.mockReturnValue(new Promise(r => { resolve = r; }));
		const container = await land({ ...unlinked, mode: 'add' });
		button(container, copy.applyChoice).click();
		await settle();
		closeButton(container).click();
		resolve({ id: 'new', token: 't' });
		await settle();
		expect(mocks.alert).not.toHaveBeenCalled();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	// ログインの窓から始めたときと同じく、申請が済んだら始めたページに戻る。未連携の画面を残すと、使い終えた確認でまた進めてしまう
	test.each([
		['申請を受け付けた', true, [['/notes/1']]],
		['申請せずに閉じた', false, []],
	])('登録の窓で%sとき、窓が閉じたら始めたページへ移る・未連携の画面に残る', async (_, applied, moves) => {
		const container = await land(unlinked);
		button(container, copy.applyChoice).click();
		await settle();
		const events = mocks.popup.mock.calls[0][2] as Record<string, () => void>;
		if (applied) events.applied();
		await settle();
		// 完了の画面を読んでいる間は移らない
		expect(replace).not.toHaveBeenCalled();
		events.closed();
		await settle();
		expect(replace.mock.calls).toEqual(moves);
		expect(has(container, copy.unlinkedTitle)).toBe(true);
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test.each([[true, [['/notes/1']]], [false, []]])('mode: add でも、申請を受け付けた（%s）窓が閉じたら同じ。続けて 2 回押しても登録の窓は 1 つだけ開く', async (applied, moves) => {
		mocks.me = { id: 'me' };
		const container = await land({ ...unlinked, mode: 'add' });
		button(container, copy.applyChoice).click();
		button(container, copy.applyChoice).click();
		await settle();
		expect(mocks.getAccountWithSignupDialog).toHaveBeenCalledOnce();
		const events = mocks.getAccountWithSignupDialog.mock.calls[0][1] as Record<string, () => void>;
		if (applied) events.applied();
		await settle();
		expect(replace).not.toHaveBeenCalled();
		events.closed();
		await settle();
		expect(replace.mock.calls).toEqual(moves);
		expect(mocks.alert).not.toHaveBeenCalled();
		button(container, copy.applyChoice).click();
		await settle();
		// 申請せずに閉じたときは、もう一度開ける
		expect(mocks.getAccountWithSignupDialog).toHaveBeenCalledTimes(applied ? 1 : 2);
	});

	// 登録の窓で取り消す・期限が過ぎるなどで使えなくなったあとは、「このアカウントと連携します」と案内する画面を残さない
	test.each(['switch', 'add'].flatMap(mode => ['捨てられた', '期限が過ぎた', 'まだ使える'].map(state => [mode, state])))('mode: %s で引換券が%sあと、申請せずに登録の窓を閉じたとき、使えなければログイン画面に戻す', async (mode, state) => {
		if (mode === 'add') mocks.me = { id: 'me' };
		const container = await land({ ...unlinked, mode });
		button(container, copy.applyChoice).click();
		await settle();
		const [handed, events] = mode === 'add'
			? mocks.getAccountWithSignupDialog.mock.calls[0] as [HandedProof, Record<string, () => void>]
			: [(mocks.popup.mock.calls[0][1] as { concrnt: HandedProof }).concrnt, mocks.popup.mock.calls[0][2] as Record<string, () => void>];
		if (state === '捨てられた') discardHandedProof(handed);
		if (state === '期限が過ぎた') await settle(3600_000);
		expect(has(container, copy.unlinkedTitle)).toBe(true);
		events.closed();
		await settle(500);
		expect(replace).not.toHaveBeenCalled();
		if (state === 'まだ使える') {
			expect(has(container, copy.unlinkedTitle)).toBe(true);
			return;
		}
		expect(inputPage(container)).not.toBeNull();
		expect(has(container, copy.unlinkedTitle)).toBe(false);
		expect(has(container, copy.linkLoginLead)).toBe(false);
		expect(window.document.activeElement).toBe(container.querySelector('form input'));
		expect(sessionStorage.length).toBe(0);
		mocks.api['signin-with-concrnt/start'] = () => ({ postUri: 'concrnt-auth://post/x', displayCode: '🐙🌵🎈🍙🚲🔔', exp: Math.floor(Date.now() / 1000) + 300, pollToken: 'POLL-SECRET' });
		mocks.api['signin-with-concrnt/status'] = () => ({ status: 'pending' });
		button(container, copy.signinButton).click();
		await settle();
		expect(callsOf('signin-with-concrnt/start')).toEqual([expect.objectContaining({ mode })]);
	});

	test('審査中を出し、「戻る」でログイン画面にする', async () => {
		const container = await land({ status: 'application-pending', name: 'ふゆ', domain: 'concrnt.example' });
		expect(has(container, copy.pendingTitle)).toBe(true);
		button(container, i18n.ts.goBack).click();
		await settle();
		expect(inputPage(container)).not.toBeNull();
	});

	test('拒否の応答は error と nonce を送って案内を出し、もう一度確認できる', async () => {
		mocks.api['signin-with-concrnt/start'] = () => ({ postUri: 'concrnt-auth://post/h/p?n=2', fragmentUri: 'concrnt-auth://fragment/h/p?n=2', displayCode: '🐙🌵🎈🍙🚲🔔', exp: NOW + 300, pollToken: 'p', browserToken: 'b' });
		mocks.api['signin-with-concrnt/status'] = () => ({ status: 'pending' });
		const container = await land({ status: 'denied' }, { hash: 'error=access_denied&nonce=NONCE' });
		expect(callsOf('signin-with-concrnt/exchange')).toEqual([{ error: 'access_denied', nonce: 'NONCE', browserToken: 'BROWSER-SECRET' }]);
		expect(has(container, copy.refusedTitle)).toBe(true);
		button(container, copy.retry).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
	});

	test.each([[null, 'switch'], [{ id: 'me' }, 'add']])('ログイン画面から始め直すとき、ログイン中なら加えるだけにする（%o）', async (me, mode) => {
		mocks.me = me;
		mocks.api['signin-with-concrnt/start'] = () => { throw new TypeError('network'); };
		const container = await land(apiError(EXPIRED));
		button(container, copy.openSignin).click();
		await settle();
		button(container, copy.signinButton).click();
		await settle();
		expect(callsOf('signin-with-concrnt/start')[0].mode).toBe(mode);
	});
});

describe('失敗', () => {
	test.each([
		['CONCRNT_REQUEST_EXPIRED', apiError(EXPIRED)],
		['サーバーの内部エラー', apiError('5d37dbcb-891e-41ca-a3d6-e690c97775ac')],
		['知らない結果', { status: 'taken' }],
	])('%s は期限切れ・使用済みの案内を出し、ログイン画面を開ける', async (_, result) => {
		const container = await land(result);
		expect(has(container, copy.landingExpired)).toBe(true);
		expect(window.document.activeElement?.textContent?.trim()).toBe(copy.landingExpired);
		expect(mocks.alert).not.toHaveBeenCalled();
		button(container, copy.openSignin).click();
		await settle();
		expect(inputPage(container)).not.toBeNull();
		expect(callsOf('signin-with-concrnt/exchange')).toHaveLength(1);
	});

	// misskeyApi は応答の error をそのまま投げる。Fastify の既定のエラーでは、文字だけになる
	test.each(['Internal Server Error', undefined])('id の無い API のエラー（%s）でも、送り直さずログイン画面へ案内する', async error => {
		const container = await land(Promise.reject(error));
		expect(has(container, copy.landingExpired)).toBe(true);
	});

	test('凍結は今の案内を出し、閉じたら / へ移る', async () => {
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(r => { close = r; }));
		await land(apiError(SUSPENDED));
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ title: i18n.ts.yourAccountSuspendedTitle });
		expect(replace).not.toHaveBeenCalled();
		close();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
	});

	test.each([
		['通信の失敗', new TypeError('network')],
		['回数の制限', apiError(RATE_LIMIT)],
	])('%s は、もう一度確認するで同じ内容を送り直せる', async (_, error) => {
		const container = await land(error);
		expect(has(container, copy.startFailed)).toBe(true);
		mocks.api['signin-with-concrnt/exchange'] = () => signedIn;
		button(container, copy.retry).click();
		await settle();
		const sent = callsOf('signin-with-concrnt/exchange');
		expect(sent).toHaveLength(2);
		expect(sent[1]).toEqual(sent[0]);
		expect(mocks.login).toHaveBeenCalledOnce();
	});

	test('許可が切られていたら、利用できないことを知らせ、送り直しは出さない。「戻る」で / へ移る', async () => {
		const container = await land(apiError(UNAVAILABLE));
		expect(has(container, copy.unavailable)).toBe(true);
		expect(has(container, copy.startFailed)).toBe(false);
		expect([...container.querySelectorAll('button')].map(b => b.textContent?.trim()).filter(Boolean)).toEqual([i18n.ts.goBack]);
		button(container, i18n.ts.goBack).click();
		await settle();
		expect(replace).toHaveBeenCalledExactlyOnceWith('/');
		expect(callsOf('signin-with-concrnt/exchange')).toHaveLength(1);
	});

	test.each([
		['signed-in', signedIn], ['elsewhere', elsewhere], ['second-factor', secondFactor], ['unlinked', unlinked],
		['失敗', new TypeError('network')], ['期限切れ', apiError(EXPIRED)], ['知らないエラー', apiError('00000000-0000-0000-0000-000000000000')],
	])('%s のとき、秘密の値をログ・URL・DOM・案内に出さない', async (_, result) => {
		const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
		mocks.login.mockRejectedValue(new Error('failed'));
		const container = await land(result);
		const seen = `${dump(spies.flatMap(s => s.mock.calls))} ${dump(mocks.alert.mock.calls.map(c => [c[0]]))} ${window.location.href} ${JSON.stringify(window.history.state)} ${container.innerHTML}`;
		expect(seen).not.toMatch(SECRETS);
	});
});
