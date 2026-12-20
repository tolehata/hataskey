/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import MkSignin from './MkSignin.vue';
import MkSigninDialog from './MkSigninDialog.vue';
import MkSigninConcrnt from './MkSignin.concrnt.vue';
import type { Component } from 'vue';
import type { ConcrntSigninView } from './MkSignin.concrnt.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import type { HandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { discardHandedProof } from '@/utility/concrnt-signin/handed-proof.js';
import { readPendingLink } from '@/utility/concrnt-signin/pending-link.js';
import { takeBrowserToken } from '@/utility/concrnt-signin/browser-token.js';

// 旗鯖fork: ログインの窓の「コンカレントでログイン」。サーバーの API は偽物で、型とエラーの id だけを合わせる。
const NOW = 1_800_000_000;
const EXPIRED = '844e17d8-d336-4e51-b4c8-261573aec72c';
const PROOF_EXPIRED = 'eb3ea5f0-0356-4771-824d-01361da2e05b';
const UNAVAILABLE = 'b15a57c7-50dd-474d-a475-1e964d32878b';
const RATE_LIMIT = '22d05606-fbcf-421a-a2db-b32610dcfd1b';
const INTERNAL = '5d37dbcb-891e-41ca-a3d6-e690c97775ac';
const SUSPENDED = 'e03a5f46-d309-4865-9b69-56282d94e1eb';
const WRONG_PASSKEY = '93b86c4b-72f9-40eb-9815-798928603d1e';
const WRONG_TOTP = 'cdf1235b-ac71-46d4-a3a6-84ccce48df6f';

type Handler = (data: Record<string, unknown>) => unknown;
const mocks = vi.hoisted(() => ({
	api: {} as Record<string, unknown>,
	calls: [] as { endpoint: string; data: Record<string, unknown> }[],
	login: vi.fn(),
	alert: vi.fn(),
	popup: vi.fn((..._args: unknown[]) => ({ dispose: vi.fn() })),
	device: { kind: 'desktop' },
	webauthn: { supported: true, get: vi.fn() },
	modalClose: vi.fn(),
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
vi.mock('@/accounts.js', () => ({ login: mocks.login }));
vi.mock('@/os.js', () => ({ alert: mocks.alert, popup: mocks.popup }));
vi.mock('@/utility/scoped-popup-theme.js', () => ({ useScopedPopupTheme: () => mocks.popup }));
vi.mock('@/utility/device-kind.js', () => ({ get deviceKind() { return mocks.device.kind; } }));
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
	setup: (props, { slots, emit }) => () => h('button', { type: props.type ?? 'submit', disabled: props.disabled, 'data-primary': props.primary || undefined, 'data-gradate': props.gradate || undefined, onClick: () => emit('click') }, slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: { modelValue: null, type: String, autofocus: Boolean },
	emits: ['update:modelValue', 'enter'],
	setup: (props, { emit, slots }) => () => h('div', [h('input', { onVnodeMounted: vnode => { if (props.autofocus) (vnode.el as HTMLInputElement).focus(); }, type: props.type ?? 'text', value: props.modelValue, onInput: (ev: Event) => emit('update:modelValue', (ev.target as HTMLInputElement).value) }), slots.caption?.()]),
}) }));
vi.mock('@/components/MkModal.vue', () => ({ default: defineComponent({
	emits: ['closed'],
	setup: (_, { slots, expose }) => { expose({ close: mocks.modalClose }); return () => h('div', slots.default?.()); },
}) }));

const copy = i18n.ts._hata._concrnt._signin;
const proof = { proofToken: 'PROOF-SECRET', proofExpiresAt: NOW + 3600, ccid: 'con1q9f3kx7m2v8r4tzn5w0pyl6dh3c8ae2jq7s4', name: 'ふゆ', domain: 'concrnt.example' };
/** 未連携の画面が持つ形（受け取った時刻つき） */
const handed: HandedProof = { ...proof, receivedAt: NOW * 1000 };
const success = { finished: true as const, id: 'user1', i: 'LOGIN-TOKEN' };
const startResponse = () => ({
	postUri: 'concrnt-auth://post/hata.example/signin/concrnt?n=nonce1',
	fragmentUri: 'concrnt-auth://fragment/hata.example/signin/concrnt?n=nonce1',
	displayCode: '🐙🌵🎈🍙🚲🔔',
	exp: Math.floor(Date.now() / 1000) + 300,
	pollToken: 'POLL-SECRET',
	browserToken: 'BROWSER-SECRET',
});

const apiError = (id: string) => Object.assign(new Error('api'), { id });

/** ログや案内に渡された値を、中身ごと文字にする（Error の文も含める） */
const dump = (calls: unknown[][]) => calls.flat().map(v => v instanceof Error ? `${v.stack} ${JSON.stringify(v)}` : typeof v === 'string' ? v : JSON.stringify(v)).join(' ');
const CONSOLE = ['log', 'warn', 'error', 'info', 'debug'] as const;

const cleanup: (() => void)[] = [];
/** 今のログイン（tryLogin）は、案内を出したあと同じエラーを Vue へ投げ直す。それを見込む試しだけが、ここに入れる */
const expectedErrors = new Set<unknown>();

function mount(component: Component, props: Record<string, unknown> = {}) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const state = reactive({ ...props });
	const app = createApp({ render: () => h(component, { ...state }) });
	app.config.errorHandler = err => { if (!expectedErrors.has(err)) throw err; };
	app.component('MkLoading', { render: () => h('i', { 'data-loading': '' }) });
	app.component('I18n', { render: () => h('span') });
	app.component('Mfm', { render: () => h('span') });
	app.mount(container);
	let done = false;
	const unmount = () => { if (!done) { done = true; app.unmount(); container.remove(); } };
	cleanup.push(unmount);
	return { container, unmount, state };
}

async function settle(ms = 100) { await vi.advanceTimersByTimeAsync(ms); await nextTick(); }

function button(root: Element, text: string): HTMLButtonElement {
	const found = [...root.querySelectorAll('button')].find(b => b.textContent?.includes(text));
	if (found == null) throw new Error(`no button: ${text} in ${root.textContent}`);
	return found;
}

const has = (root: Element, text: string) => root.textContent?.includes(text) ?? false;
const countOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).length;
const lastOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).at(-1)?.data;

async function typeAndSubmit(root: Element, value: string) {
	const input = root.querySelector<HTMLInputElement>('form input:not([type="hidden"])')!;
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	await nextTick();
	root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
	await settle();
}

/** 「コンカレントでログイン」を押し、status が順に results を返す（尽きたら pending） */
async function openConcrnt(props: Record<string, unknown> = {}, results: unknown[] = [], component: Component = MkSignin) {
	const queue = [...results];
	mocks.api['signin-with-concrnt/status'] = () => {
		const next = queue.shift() ?? { status: 'pending' };
		if (next instanceof Error || (next as { id?: string }).id != null) throw next;
		return next;
	};
	const view = mount(component, props);
	await settle();
	button(view.container, copy.signinButton).click();
	await settle();
	return view;
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW * 1000 });
	Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => false });
	mocks.calls.length = 0;
	mocks.api = { 'signin-with-concrnt/start': startResponse };
	mocks.login.mockReset().mockResolvedValue(undefined);
	mocks.alert.mockReset().mockResolvedValue(undefined);
	mocks.popup.mockClear();
	mocks.modalClose.mockReset();
	mocks.device.kind = 'desktop';
	mocks.webauthn.supported = true;
	mocks.webauthn.get.mockReset().mockReturnValue(new Promise(() => {}));
	Object.assign(instance, { enableConcrntSignin: true, registrationClosed: false, disableRegistration: true });
});
afterEach(() => {
	cleanup.splice(0).forEach(f => f());
	expectedErrors.clear();
	vi.useRealTimers();
	vi.restoreAllMocks();
	localStorage.clear();
	sessionStorage.clear();
	delete (window.document as { hidden?: boolean }).hidden;
});

describe('ログインの窓の「コンカレントでログイン」', () => {
	test('許可されていなければボタンを出さない', async () => {
		instance.enableConcrntSignin = false;
		const { container } = mount(MkSignin);
		await settle();
		expect(has(container, copy.signinButton)).toBe(false);
		expect(has(container, i18n.ts.signinWithPasskey)).toBe(true);
	});

	test('許可されていれば、パスキーの下にグラデーションなしで出す', async () => {
		const { container } = mount(MkSignin);
		await settle();
		const buttons = [...container.querySelectorAll('button')];
		const own = button(container, copy.signinButton);
		expect(buttons.indexOf(own)).toBe(buttons.indexOf(button(container, i18n.ts.signinWithPasskey)) + 1);
		expect(own.dataset.gradate).toBeUndefined();
		expect(own.type).toBe('button');
	});

	test('start に目的・mode・今の場所を渡し、開始したブラウザの値を置く。QR の画面の見出しにフォーカスを移す', async () => {
		window.history.replaceState(null, '', '/notes/1?a=b#c');
		const { container } = await openConcrnt({ concrntMode: 'add' });
		expect(lastOf('signin-with-concrnt/start')).toEqual({ purpose: 'signin', mode: 'add', returnTo: '/notes/1?a=b#c' });
		expect(window.document.activeElement?.textContent).toBe(copy.qrTitle);
		expect(has(container, copy.openHere)).toBe(true);
		expect(has(container, copy.trouble)).toBe(true);
		expect(container.querySelector('[inert]')).toBeNull();
		expect(takeBrowserToken('nonce1')).toBe('BROWSER-SECRET');
		window.history.replaceState(null, '', '/');
	});

	test('続けて押しても、始める要求は 1 つだけ。始め終わったら、また始められる', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/start'] = () => new Promise(r => { resolve = r; });
		mocks.api['signin-with-concrnt/status'] = () => ({ status: 'pending' });
		const { container } = mount(MkSignin);
		await settle();
		const start = button(container, copy.signinButton);
		// 待ちの印（inert）が描かれる前の、間のない 3 回
		start.click();
		start.click();
		start.click();
		await settle();
		expect(countOf('signin-with-concrnt/start')).toBe(1);
		resolve(startResponse());
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
		button(container, i18n.ts.goBack).click();
		await settle();
		button(container, copy.signinButton).click();
		await settle();
		expect(countOf('signin-with-concrnt/start')).toBe(2);
	});

	test('mode の既定は switch', async () => {
		await openConcrnt();
		expect(lastOf('signin-with-concrnt/start')?.mode).toBe('switch');
	});

	test('signed-in で login が 1 回だけ出て、signin-flow は呼ばれない', async () => {
		const onLogin = vi.fn();
		await openConcrnt({ autoSet: true, onLogin }, [{ status: 'pending' }, { status: 'signed-in', signinResponse: success, returnTo: '/evil', mode: 'switch' }]);
		expect(onLogin).not.toHaveBeenCalled();
		await settle(6000);
		expect(onLogin).toHaveBeenCalledOnce();
		expect(onLogin).toHaveBeenCalledWith(success);
		expect(mocks.login).toHaveBeenCalledOnce();
		expect(mocks.login).toHaveBeenCalledWith('LOGIN-TOKEN');
		expect(countOf('signin-flow')).toBe(0);
		expect(countOf('signin-with-concrnt/status')).toBe(2);
	});

	test('signed-in になったら、ログインの終わりを待たずに browserToken を消し、画面は残す', async () => {
		mocks.login.mockReturnValue(new Promise(() => {}));
		const { container } = await openConcrnt({ autoSet: true }, [{ status: 'pending' }, { status: 'signed-in', signinResponse: success, returnTo: '/', mode: 'switch' }]);
		expect(localStorage.length).toBe(1);
		await settle(3000);
		expect(mocks.login).toHaveBeenCalledOnce();
		expect(localStorage.length).toBe(0);
		expect(has(container, copy.qrTitle)).toBe(true);
		expect(container.querySelector('[data-loading]')).not.toBeNull();
	});

	test('signed-in のあとのログインに失敗したら、案内を出して最初の画面に戻り、操作できる', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mocks.login.mockRejectedValue(new Error('failed'));
		const { container } = await openConcrnt({ autoSet: true }, [{ status: 'signed-in', signinResponse: success, returnTo: '/', mode: 'switch' }]);
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ type: 'error', title: i18n.ts.loginFailed });
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
		expect(container.querySelector('[data-loading]')).toBeNull();
		expect(container.querySelector('[inert]')).toBeNull();
	});

	test('「戻る」で取得をやめ、置いた値も消して最初の画面に戻る', async () => {
		const { container } = await openConcrnt();
		button(container, i18n.ts.goBack).click();
		await settle();
		const before = countOf('signin-with-concrnt/status');
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(before);
		expect(takeBrowserToken('nonce1')).toBeNull();
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
	});

	test('「アプリで承認できない場合」の間も承認を待ち、戻ると同じ画面に戻る', async () => {
		const { container } = await openConcrnt();
		button(container, copy.trouble).click();
		await settle();
		expect(has(container, copy.troubleItem1)).toBe(true);
		const before = countOf('signin-with-concrnt/status');
		await settle(4000);
		expect(countOf('signin-with-concrnt/status')).toBeGreaterThan(before);
		button(container, i18n.ts.goBack).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
		expect(countOf('signin-with-concrnt/start')).toBe(1);
		button(container, copy.trouble).click();
		await settle();
		button(container, copy.passwordLogin).click();
		await settle();
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
	});

	test('スマホの「別の端末で承認する」は、要求を作り直さずに QR に替える', async () => {
		mocks.device.kind = 'smartphone';
		const { container } = await openConcrnt();
		expect(has(container, copy.waitTitle)).toBe(true);
		expect(container.querySelector('a')?.getAttribute('href')).toBe(startResponse().fragmentUri);
		expect(container.querySelector('a')?.hasAttribute('target')).toBe(false);
		button(container, copy.otherDevice).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
		expect(has(container, copy.openHere)).toBe(false);
		expect(window.document.activeElement?.textContent).toBe(copy.qrTitle);
		expect(countOf('signin-with-concrnt/start')).toBe(1);
	});

	test('status の CONCRNT_REQUEST_EXPIRED は期限切れの画面にし、もう一度確認で始め直す', async () => {
		const { container } = await openConcrnt({}, [{ id: EXPIRED, code: 'CONCRNT_REQUEST_EXPIRED' }]);
		expect(has(container, copy.expiredTitle)).toBe(true);
		expect(mocks.alert).not.toHaveBeenCalled();
		button(container, copy.retry).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
		expect(countOf('signin-with-concrnt/start')).toBe(2);
	});

	test('5 分たっても承認されなければ期限切れにし、もう一度確認の間も画面を消さない', async () => {
		const { container } = await openConcrnt();
		await settle(301_000);
		await settle(3000);
		expect(has(container, copy.expiredTitle)).toBe(true);
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/start'] = () => new Promise(r => { resolve = r; });
		button(container, copy.retry).click();
		await settle(500);
		expect(has(container, copy.expiredTitle)).toBe(true);
		expect(container.querySelector('[data-loading]')).not.toBeNull();
		resolve(startResponse());
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
	});

	test.each([
		['通信の失敗', new TypeError('network')],
		['回数の制限', { id: RATE_LIMIT }],
	])('始められないとき（%s）は「確認を開始できませんでした」を出す', async (_, error) => {
		mocks.api['signin-with-concrnt/start'] = () => { throw error; };
		const { container } = await openConcrnt();
		expect(has(container, copy.startFailed)).toBe(true);
		expect(mocks.alert).not.toHaveBeenCalled();
		mocks.api['signin-with-concrnt/start'] = startResponse;
		button(container, copy.retry).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
	});

	test.each([
		['通信の失敗', new TypeError('network')],
		['回数の制限', { id: RATE_LIMIT }],
	])('もう一度確認しても始められないとき（%s）は、見出しにフォーカスを戻す', async (_, error) => {
		mocks.api['signin-with-concrnt/start'] = () => { throw error; };
		const { container } = await openConcrnt();
		const retry = button(container, copy.retry);
		retry.focus();
		expect(window.document.activeElement).toBe(retry);
		retry.click();
		await settle();
		expect(countOf('signin-with-concrnt/start')).toBe(2);
		expect(window.document.activeElement?.textContent).toBe(copy.startFailed);
	});

	test.each(['denied', 'expired'])('%s のあと、もう一度確認して始められないときも、見出しにフォーカスを移す', async kind => {
		const { container } = await openConcrnt({}, [kind === 'denied' ? { status: 'denied' } : { id: EXPIRED }]);
		mocks.api['signin-with-concrnt/start'] = () => { throw new TypeError('network'); };
		for (let i = 0; i < 2; i++) {
			const retry = button(container, copy.retry);
			retry.focus();
			retry.click();
			await settle();
			expect(window.document.activeElement?.textContent).toBe(copy.startFailed);
		}
	});

	test.each([RATE_LIMIT, INTERNAL])('待っている間の一時的なエラー %s では終わらせず、次の取得でログインする', async id => {
		const onLogin = vi.fn();
		const { container } = await openConcrnt({ onLogin }, [{ id }, { status: 'signed-in', signinResponse: success, returnTo: '/', mode: 'switch' }]);
		expect(has(container, copy.qrTitle)).toBe(true);
		await settle(2000);
		expect(onLogin).toHaveBeenCalledExactlyOnceWith(success);
		expect(mocks.alert).not.toHaveBeenCalled();
	});

	test.each(['始めるとき', '待っている間', '二要素認証', 'パスキーの再試行'])('%sに許可が切られていたら、利用できないことだけを知らせ、「もう一度」は出さない', async when => {
		const off = () => { throw apiError(UNAVAILABLE); };
		if (when === '始めるとき') mocks.api['signin-with-concrnt/start'] = off;
		mocks.api['signin-with-concrnt/second-factor'] = when === 'パスキーの再試行' ? () => { throw apiError(WRONG_PASSKEY); } : off;
		mocks.api['signin-with-concrnt/second-factor-challenge'] = off;
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		const second = { status: 'second-factor', proofToken: 'SF-SECRET', returnTo: '/', mode: 'switch' };
		const { container } = await openConcrnt({}, when === '待っている間' ? [{ id: UNAVAILABLE }] : when === '二要素認証' ? [second] : when === 'パスキーの再試行' ? [{ ...second, authRequest: { challenge: 'c' } }] : []);
		if (when === '二要素認証') await typeAndSubmit(container, '123456');
		if (when === 'パスキーの再試行') {
			await settle();
			mocks.alert.mockClear();
			button(container, i18n.ts.retry).click();
			await settle();
		}
		expect(has(container, copy.unavailable)).toBe(true);
		expect(window.document.activeElement?.textContent).toBe(copy.unavailable);
		expect(has(container, copy.startFailed)).toBe(false);
		expect([...container.querySelectorAll('button')].map(b => b.textContent?.trim())).toEqual([i18n.ts.goBack]);
		expect(mocks.alert).not.toHaveBeenCalled();
		const polls = countOf('signin-with-concrnt/status');
		await settle(5000);
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
		button(container, i18n.ts.goBack).click();
		await settle();
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
	});

	test('凍結されたアカウントは今の案内を出し、最初の画面に戻す', async () => {
		const { container } = await openConcrnt({}, [{ id: SUSPENDED }]);
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ title: i18n.ts.yourAccountSuspendedTitle });
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
	});

	test('pollToken・引換券・browserToken をログにも URL にも DOM にも出さない', async () => {
		const spies = CONSOLE.map(k => vi.spyOn(console, k).mockImplementation(() => {}));
		const { container } = await openConcrnt({}, [{ status: 'unlinked', returnTo: '/', mode: 'switch', ...proof }]);
		button(container, copy.haveAccount).click();
		await settle();
		const seen = `${spies.flatMap(s => s.mock.calls).flat().map(String).join(' ')} ${window.location.href} ${container.innerHTML}`;
		expect(seen).not.toMatch(/POLL-SECRET|PROOF-SECRET|BROWSER-SECRET/u);
	});
});

describe('二要素認証', () => {
	const secondFactor = { status: 'second-factor', proofToken: 'SF-SECRET', returnTo: '/', mode: 'switch' };

	test('確認コードは second-factor へ行き、ログインできる', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => ({ signinResponse: success });
		const onLogin = vi.fn();
		const { container } = await openConcrnt({ autoSet: true, onLogin }, [secondFactor]);
		expect(has(container, copy.confirmedChip)).toBe(true);
		await typeAndSubmit(container, '123456');
		expect(lastOf('signin-with-concrnt/second-factor')).toEqual({ proofToken: 'SF-SECRET', token: '123456' });
		expect(onLogin).toHaveBeenCalledExactlyOnceWith(success);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-TOKEN');
		expect(countOf('signin-flow')).toBe(0);
	});

	test('パスキーがあればパスキーから始め、確認コードへ切り替えられる', async () => {
		mocks.webauthn.get.mockRejectedValue(new Error('cancelled'));
		const rejection = vi.fn();
		process.on('unhandledRejection', rejection);
		mocks.api['signin-with-concrnt/second-factor'] = () => ({ signinResponse: success });
		const { container } = await openConcrnt({}, [{ ...secondFactor, authRequest: { challenge: 'c' } }]);
		expect(has(container, i18n.ts.useSecurityKey)).toBe(true);
		expect(has(container, copy.confirmedChip)).toBe(true);
		button(container, i18n.ts.useTotp).click();
		await settle();
		expect(has(container, copy.confirmedChip)).toBe(true);
		await typeAndSubmit(container, '654321');
		expect(lastOf('signin-with-concrnt/second-factor')).toEqual({ proofToken: 'SF-SECRET', token: '654321' });
		process.off('unhandledRejection', rejection);
	});

	test('パスキーの結果も second-factor へ行く', async () => {
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		mocks.api['signin-with-concrnt/second-factor'] = () => ({ signinResponse: success });
		const onLogin = vi.fn();
		await openConcrnt({ onLogin }, [{ ...secondFactor, authRequest: { challenge: 'c' } }]);
		await settle();
		expect(lastOf('signin-with-concrnt/second-factor')).toEqual({ proofToken: 'SF-SECRET', credential: { id: 'cred' } });
		expect(onLogin).toHaveBeenCalledOnce();
		expect(countOf('signin-with-passkey')).toBe(0);
	});

	test('パスキーの再試行は、新しい問いをもらってから使う。押すまではもらわない', async () => {
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		let answers = 0;
		mocks.api['signin-with-concrnt/second-factor'] = () => { if (++answers < 3) throw apiError(WRONG_PASSKEY); return { signinResponse: success }; };
		mocks.api['signin-with-concrnt/second-factor-challenge'] = () => ({ authRequest: { challenge: `fresh${answers}` } });
		const onLogin = vi.fn();
		const { container } = await openConcrnt({ onLogin }, [{ ...secondFactor, authRequest: { challenge: 'first' } }]);
		await settle();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: i18n.ts.passkeyVerificationFailed });
		expect(countOf('signin-with-concrnt/second-factor-challenge')).toBe(0);
		for (let i = 0; i < 2; i++) {
			button(container, i18n.ts.retry).click();
			await settle();
		}
		expect(lastOf('signin-with-concrnt/second-factor-challenge')).toEqual({ proofToken: 'SF-SECRET' });
		expect(mocks.webauthn.get.mock.calls.map(c => c[0].publicKey.challenge)).toEqual(['first', 'fresh1', 'fresh2']);
		expect(onLogin).toHaveBeenCalledExactlyOnceWith(success);
	});

	test.each([
		['引換券の失効', () => { throw apiError(PROOF_EXPIRED); }, 'input', copy.applyTicketExpired],
		['回数の制限', () => { throw apiError(RATE_LIMIT); }, 'passkey', i18n.ts.rateLimitExceeded],
		['パスキーが無くなった', () => ({}), 'totp', null],
	])('再試行で新しい問いをもらえないとき（%s）は、進める画面に移し、古い問いは使わない', async (_, handler, next, text) => {
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(WRONG_PASSKEY); };
		mocks.api['signin-with-concrnt/second-factor-challenge'] = handler;
		const { container } = await openConcrnt({}, [{ ...secondFactor, authRequest: { challenge: 'first' } }]);
		await settle();
		mocks.alert.mockClear();
		button(container, i18n.ts.retry).click();
		await settle();
		expect(mocks.webauthn.get).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls.map(c => c[0].text)).toEqual(text != null ? [text] : []);
		if (next === 'input') expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
		else if (next === 'totp') expect(has(container, i18n.ts['2fa'])).toBe(true);
		else {
			expect(button(container, i18n.ts.retry).disabled).toBe(false);
			expect(button(container, i18n.ts.useTotp).disabled).toBe(false);
		}
	});

	test('新しい問いを待つ間に窓を閉じたら、パスキーを尋ねない', async () => {
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(WRONG_PASSKEY); };
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/second-factor-challenge'] = () => new Promise(r => { resolve = r; });
		const { container } = await openConcrnt({}, [{ ...secondFactor, authRequest: { challenge: 'first' } }], MkSigninDialog);
		await settle();
		button(container, i18n.ts.retry).click();
		await settle();
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		resolve({ authRequest: { challenge: 'fresh' } });
		await settle();
		expect(mocks.webauthn.get).toHaveBeenCalledOnce();
	});

	test('ふつうのログインのパスキーの再試行は、今までどおり同じ問いを使い、コンカレントの API は呼ばない', async () => {
		const rejection = vi.fn();
		process.on('unhandledRejection', rejection);
		mocks.webauthn.get.mockRejectedValue(new Error('cancelled'));
		mocks.api['users/show'] = () => ({ id: 'user1', username: 'fuyu', name: null, avatarUrl: '/a' });
		mocks.api['signin-flow'] = () => ({ finished: false, next: 'passkey', authRequest: { challenge: 'ordinary' } });
		const { container } = mount(MkSignin);
		await settle();
		await typeAndSubmit(container, 'fuyu');
		button(container, i18n.ts.retry).click();
		await settle();
		expect(mocks.webauthn.get.mock.calls.map(c => c[0].publicKey.challenge)).toEqual(['ordinary', 'ordinary']);
		expect(mocks.calls.some(c => c.endpoint.startsWith('signin-with-concrnt/'))).toBe(false);
		process.off('unhandledRejection', rejection);
	});

	test('パスキーを使えないブラウザでは確認コードから始める', async () => {
		mocks.webauthn.supported = false;
		const { container } = await openConcrnt({}, [{ ...secondFactor, authRequest: { challenge: 'c' } }]);
		expect(has(container, i18n.ts['2fa'])).toBe(true);
		expect(has(container, i18n.ts.useSecurityKey)).toBe(false);
	});

	test('確認コードの誤りは今の案内を出し、入力の画面に残る', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(WRONG_TOTP); };
		const { container } = await openConcrnt({}, [secondFactor]);
		await typeAndSubmit(container, '000000');
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: i18n.ts.incorrectTotp });
		expect(has(container, copy.confirmedChip)).toBe(true);
		expect(container.querySelector('[data-loading]')).toBeNull();
	});

	test.each([
		['知らないエラー', apiError('00000000-0000-0000-0000-000000000000')],
		['通信の失敗', new TypeError('network')],
	])('second-factor の%sで、引換券と確認コードをログにも案内にも出さない', async (_, error) => {
		const spies = CONSOLE.map(k => vi.spyOn(console, k).mockImplementation(() => {}));
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw error; };
		const { container } = await openConcrnt({}, [secondFactor]);
		await typeAndSubmit(container, '918273');
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(dump([...spies.flatMap(s => s.mock.calls), ...mocks.alert.mock.calls.map(c => [c[0]])])).not.toMatch(/SF-SECRET|POLL-SECRET|BROWSER-SECRET|918273/u);
		expect(container.querySelector('[data-loading]')).toBeNull();
	});

	test('引換券が失効したら理由を出して最初の画面に戻り、次のふつうのログインの二要素認証は signin-flow へ行く', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(PROOF_EXPIRED); };
		const { container } = await openConcrnt({}, [secondFactor]);
		await typeAndSubmit(container, '123456');
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: copy.applyTicketExpired });
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
		mocks.api['users/show'] = () => ({ id: 'user1', username: 'fuyu', name: null, avatarUrl: '/a' });
		mocks.api['signin-flow'] = data => data.token != null ? success : { finished: false, next: 'totp' };
		await typeAndSubmit(container, 'fuyu');
		expect(has(container, i18n.ts['2fa'])).toBe(true);
		expect(has(container, copy.confirmedChip)).toBe(false);
		await typeAndSubmit(container, '111111');
		expect(lastOf('signin-flow')).toMatchObject({ username: 'fuyu', token: '111111' });
		expect(countOf('signin-with-concrnt/second-factor')).toBe(1);
	});

	test('二要素認証の途中で凍結されたら、案内を出して最初の画面に戻す', async () => {
		mocks.api['signin-with-concrnt/second-factor'] = () => { throw apiError(SUSPENDED); };
		const { container } = await openConcrnt({}, [secondFactor]);
		await typeAndSubmit(container, '123456');
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ title: i18n.ts.yourAccountSuspendedTitle });
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
	});
});

describe('未連携の画面から続けるログイン', () => {
	const unlinked = { status: 'unlinked', returnTo: '/', mode: 'switch', ...proof };
	const TO = '/settings/account/security?open=concrntSignin';

	/** ふつうのログイン画面。連携の案内も、引き継ぎも残っていない */
	function expectLoginScreen(container: Element) {
		expect(container.querySelector('[data-cy-signin-page-input]')).not.toBeNull();
		expect(has(container, copy.unlinkedTitle)).toBe(false);
		expect(has(container, copy.linkLoginLead)).toBe(false);
		expect(has(container, proof.ccid)).toBe(false);
		expect(sessionStorage.length).toBe(0);
		expect(button(container, copy.signinButton).disabled).toBe(false);
		expect(window.document.activeElement).toBe(container.querySelector('form input'));
	}

	async function toLinkLogin(props: Record<string, unknown> = {}, component: Component = MkSignin) {
		mocks.api['users/show'] = () => ({ id: 'user1', username: 'fuyu', name: null, avatarUrl: '/a' });
		mocks.api['signin-flow'] = data => data.password != null ? success : { finished: false, next: 'password' };
		const view = await openConcrnt(props, [unlinked], component);
		button(view.container, copy.haveAccount).click();
		await settle();
		return view;
	}

	test.each(['switch', 'add'])('concrntMode: %s でも、パスワードでログインしたら設定のログインのタブへ移り、login は出さない', async concrntMode => {
		const onLogin = vi.fn();
		const { container, unmount } = await toLinkLogin({ concrntMode, onLogin });
		expect(has(container, copy.linkLoginLead)).toBe(true);
		expect(has(container, proof.ccid)).toBe(true);
		expect(has(container, copy.signinButton)).toBe(false);
		expect(readPendingLink('user1')).toBeNull();
		await typeAndSubmit(container, 'fuyu');
		await typeAndSubmit(container, 'password');
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-TOKEN', TO);
		expect(onLogin).not.toHaveBeenCalled();
		unmount();
		expect(readPendingLink('user1')).toEqual({ ...proof, receivedAt: expect.any(Number) });
		expect(readPendingLink('user2')).toBeNull();
	});

	test('ログインの画面で期限が過ぎても、ログインして設定のタブへ移り、そこで期限切れと分かる', async () => {
		const { container } = await toLinkLogin();
		await typeAndSubmit(container, 'fuyu');
		await settle(3600_000);
		await typeAndSubmit(container, 'password');
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-TOKEN', TO);
		expect(readPendingLink('user1')).toBe('expired');
	});

	test('パスキーでログインしても同じ', async () => {
		const onLogin = vi.fn();
		mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
		mocks.api['signin-with-passkey'] = data => data.credential != null ? { signinResponse: success } : { context: 'ctx', option: { challenge: 'c' } };
		const { container } = await toLinkLogin({ onLogin });
		button(container, i18n.ts.signinWithPasskey).click();
		await settle(500);
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-TOKEN', TO);
		expect(onLogin).not.toHaveBeenCalled();
		expect(readPendingLink('user1')).toEqual({ ...proof, receivedAt: expect.any(Number) });
	});

	test('引き継ぎを置けないブラウザでも、ログインして設定のタブへ移る', async () => {
		const deny = () => { throw new DOMException('denied', 'SecurityError'); };
		vi.stubGlobal('sessionStorage', { getItem: deny, setItem: deny, removeItem: deny, clear: () => {} });
		const { container } = await toLinkLogin();
		await typeAndSubmit(container, 'fuyu');
		await typeAndSubmit(container, 'password');
		expect(mocks.login).toHaveBeenCalledExactlyOnceWith('LOGIN-TOKEN', TO);
		vi.unstubAllGlobals();
	});

	test.each([
		['signin-flow', false], ['signin-flow', true], ['signin-with-passkey', false], ['signin-with-passkey', true],
	])('%s の応答を待つ間に閉じたら、ログインも移動もしない（部品が消えたあとに届く: %s）', async (endpoint, gone) => {
		let resolve!: (v: unknown) => void;
		const held = new Promise(r => { resolve = r; });
		const { container, unmount } = await toLinkLogin({ autoSet: true }, MkSigninDialog);
		if (endpoint === 'signin-flow') {
			await typeAndSubmit(container, 'fuyu');
			mocks.api['signin-flow'] = () => held;
			await typeAndSubmit(container, 'password');
		} else {
			mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
			mocks.api['signin-with-passkey'] = data => data.credential != null ? held : { context: 'ctx', option: { challenge: 'c' } };
			button(container, i18n.ts.signinWithPasskey).click();
			await settle(500);
			expect(lastOf('signin-with-passkey')).toHaveProperty('credential');
		}
		expect(sessionStorage.length).toBe(1);
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		const left = sessionStorage.length;
		if (gone) unmount();
		resolve(endpoint === 'signin-flow' ? success : { signinResponse: success });
		await settle();
		expect(mocks.login).not.toHaveBeenCalled();
		// 引き継ぎは、閉じるボタンを押した時点で消えている
		expect(left).toBe(0);
		expect(sessionStorage.length).toBe(0);
	});

	test.each(['signin-flow', 'signin-with-passkey'])('%s のあとのログインに失敗したら、案内を出して操作できる画面に戻り、閉じると引き継ぎも消える', async endpoint => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const failed = new Error('failed');
		expectedErrors.add(failed);
		mocks.login.mockRejectedValue(failed);
		const { container } = await toLinkLogin({}, MkSigninDialog);
		if (endpoint === 'signin-flow') {
			await typeAndSubmit(container, 'fuyu');
			await typeAndSubmit(container, 'password');
		} else {
			mocks.webauthn.get.mockResolvedValue({ toJSON: () => ({ id: 'cred' }) });
			mocks.api['signin-with-passkey'] = data => data.credential != null ? { signinResponse: success } : { context: 'ctx', option: { challenge: 'c' } };
			button(container, i18n.ts.signinWithPasskey).click();
			await settle(500);
		}
		expect(mocks.login).toHaveBeenCalledOnce();
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ type: 'error', title: i18n.ts.loginFailed });
		expect(container.querySelector('[data-loading]')).toBeNull();
		expect(container.querySelector('[inert]')).toBeNull();
		expect(container.querySelector('form')).not.toBeNull();
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		expect(sessionStorage.length).toBe(0);
	});

	test('ログインせずに閉じたら引き継ぎを消す', async () => {
		const { unmount } = await toLinkLogin();
		expect(sessionStorage.length).toBe(1);
		unmount();
		expect(sessionStorage.length).toBe(0);
	});

	test.each([
		['申請', { disableRegistration: true }, { autoSet: true, concrnt: { ...proof, receivedAt: expect.any(Number) } }],
		['通常の登録', { disableRegistration: false }, { autoSet: true }],
	])('%s を選ぶと登録の窓を開き、ログインの窓は cancelled を出さずに閉じる', async (_, meta, expected) => {
		Object.assign(instance, meta);
		const onCancelled = vi.fn();
		const { container } = await openConcrnt({ onCancelled }, [unlinked], MkSigninDialog);
		button(container, 'concrnt' in expected ? copy.applyChoice : copy.registerChoice).click();
		await settle();
		expect(mocks.popup).toHaveBeenCalledOnce();
		expect(mocks.popup.mock.calls[0][1]).toEqual(expected);
		expect(mocks.modalClose).toHaveBeenCalledOnce();
		expect(onCancelled).not.toHaveBeenCalled();
	});

	test('「登録を申請する」を続けて 2 回押しても、登録の窓は 1 つだけ開く', async () => {
		const { container } = await openConcrnt({}, [unlinked], MkSigninDialog);
		const apply = button(container, copy.applyChoice);
		apply.click();
		apply.click();
		await settle();
		// 閉じる動きの間に、もう一度 Enter を押した
		apply.click();
		await settle();
		expect(mocks.popup).toHaveBeenCalledOnce();
	});

	test.each([true, false])('登録の窓が閉じたら、申請を受け付けたか（%s）を知らせ、申請せずに閉じたときだけもう一度開けるようにする', async finished => {
		const onSignupClosed = vi.fn();
		const { container } = await openConcrnt({ onSignupClosed }, [unlinked]);
		button(container, copy.applyChoice).click();
		await settle();
		const events = mocks.popup.mock.calls[0][2] as Record<string, () => void>;
		if (finished) events.applied();
		expect(onSignupClosed).not.toHaveBeenCalled();
		events.closed();
		expect(onSignupClosed).toHaveBeenCalledExactlyOnceWith(finished);
		button(container, copy.applyChoice).click();
		await settle();
		expect(mocks.popup).toHaveBeenCalledTimes(finished ? 1 : 2);
	});

	// 未連携の画面は「ログインして、このアカウントと連携します」と案内する。できなくなった画面は残さない
	test('登録の窓で引換券が捨てられ、申請せずに閉じたら、ログイン画面に戻し、ユーザー名の欄へフォーカスを移す', async () => {
		const before = Date.now();
		const { container } = await openConcrnt({}, [unlinked]);
		const receivedAt = Date.now() - 100;
		expect(receivedAt).toBeGreaterThanOrEqual(before);
		await settle(60_000);
		button(container, copy.applyChoice).click();
		await settle();
		const [, props, events] = mocks.popup.mock.calls[0] as [unknown, { concrnt: HandedProof }, Record<string, () => void>];
		// 受け取ったときの時刻。登録の窓を開いたときの時刻ではない
		expect(props.concrnt.receivedAt).toBe(receivedAt);
		discardHandedProof(props.concrnt);
		await settle();
		// 窓が開いている間は、下の画面を替えない
		expect(has(container, copy.unlinkedTitle)).toBe(true);
		events.closed();
		await settle(500);
		expectLoginScreen(container);
		// もう一度「コンカレントでログイン」から始められる
		button(container, copy.signinButton).click();
		await settle();
		expect(has(container, copy.qrTitle)).toBe(true);
	});

	test.each([
		['期限の前', 3500, '未連携の画面に残る'],
		['期限が過ぎた', 3600, 'ログイン画面に戻す'],
	])('登録の窓を開いている間に%s（%s 秒）とき、申請せずに閉じたら%s', async (_, seconds, next) => {
		// 端末の時計が 2 時間遅れていても、受け取ったときから数える
		const { container } = await openConcrnt({}, [{ ...unlinked, proofExpiresAt: NOW + 3600 + 7200 }]);
		button(container, copy.applyChoice).click();
		await settle(seconds * 1000);
		(mocks.popup.mock.calls[0][2] as Record<string, () => void>).closed();
		await settle(500);
		if (next === '未連携の画面に残る') expect(has(container, copy.unlinkedTitle)).toBe(true);
		else expectLoginScreen(container);
	});

	test.each([
		['時計が合っている', 0],
		['時計が 2 時間遅れている', 7200],
		['時計が 2 時間進んでいる', -7200],
	])('未連携の画面を開いたまま期限が過ぎてから「アカウントを持っている」を押したら、連携の案内を出さず、期限切れを知らせてログイン画面に戻す（%s）', async (_, skew) => {
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(r => { close = r; }));
		const { container } = await openConcrnt({}, [{ ...unlinked, proofExpiresAt: NOW + 3600 + skew }]);
		await settle(3600_000);
		const choice = button(container, copy.haveAccount);
		choice.click();
		choice.click();
		await settle();
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: copy.applyTicketExpired });
		close();
		await settle(500);
		expectLoginScreen(container);
	});

	test('期限切れの案内を出している間に窓を閉じたら、画面を替えない', async () => {
		let close!: () => void;
		mocks.alert.mockReturnValue(new Promise<void>(r => { close = r; }));
		const { container } = await openConcrnt({}, [unlinked], MkSigninDialog);
		await settle(3600_000);
		button(container, copy.haveAccount).click();
		await settle();
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		close();
		await settle(500);
		expect(has(container, copy.unlinkedTitle)).toBe(true);
	});

	test.each([
		['申請', { disableRegistration: true }, { ...proof, receivedAt: expect.any(Number) }],
		['通常の登録', { disableRegistration: false }, undefined],
	])('concrntMode: add で%sを選ぶと、自分では登録の窓を開かず、アカウントを追加する側に任せる', async (_, meta, expected) => {
		Object.assign(instance, meta);
		const onCancelled = vi.fn();
		const onSignupToAdd = vi.fn();
		const { container } = await openConcrnt({ concrntMode: 'add', onCancelled, onSignupToAdd }, [unlinked], MkSigninDialog);
		button(container, expected != null ? copy.applyChoice : copy.registerChoice).click();
		await settle();
		expect(onSignupToAdd).toHaveBeenCalledExactlyOnceWith(expected);
		expect(mocks.popup).not.toHaveBeenCalled();
		expect(mocks.modalClose).toHaveBeenCalledOnce();
		expect(onCancelled).not.toHaveBeenCalled();
	});
});

describe('ログインの窓（MkSigninDialog）', () => {
	test('閉じるボタンを押した時点で取得をやめ、閉じる動きの間は画面を残す', async () => {
		const onCancelled = vi.fn();
		const { container, unmount } = await openConcrnt({ onCancelled }, [], MkSigninDialog);
		const before = countOf('signin-with-concrnt/status');
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		await settle(10_000);
		expect(onCancelled).toHaveBeenCalledOnce();
		expect(countOf('signin-with-concrnt/status')).toBe(before);
		expect(takeBrowserToken('nonce1')).toBeNull();
		expect(has(container, copy.qrTitle)).toBe(true);
		unmount();
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(before);
	});

	test('始めている途中で閉じたら、あとで届いた要求を使わない', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/start'] = () => new Promise(r => { resolve = r; });
		const { container } = await openConcrnt({}, [], MkSigninDialog);
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		resolve(startResponse());
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(0);
		expect(takeBrowserToken('nonce1')).toBeNull();
	});

	test('二要素認証の応答を待つ間に閉じたら、ログインしない', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['signin-with-concrnt/second-factor'] = () => new Promise(r => { resolve = r; });
		const onDone = vi.fn();
		const { container } = await openConcrnt({ autoSet: true, onDone }, [{ status: 'second-factor', proofToken: 'SF', returnTo: '/', mode: 'switch' }], MkSigninDialog);
		await typeAndSubmit(container, '123456');
		container.querySelector<HTMLButtonElement>('button:has(.ti-x)')!.click();
		resolve({ signinResponse: success });
		await settle();
		expect(onDone).not.toHaveBeenCalled();
		expect(mocks.login).not.toHaveBeenCalled();
	});

	test('窓の高さは QR と未連携で tall、未連携から続けるログインで link、ほかは今のまま', async () => {
		const { container } = await openConcrnt({}, [{ status: 'pending' }, { status: 'unlinked', returnTo: '/', mode: 'switch', ...proof }], MkSigninDialog);
		const size = () => container.querySelector('[data-signin-size]')?.getAttribute('data-signin-size');
		expect(size()).toBe('tall');
		button(container, copy.trouble).click();
		await settle();
		expect(size()).toBe('default');
		await settle(2500);
		expect(has(container, copy.unlinkedTitle)).toBe(true);
		expect(size()).toBe('tall');
		button(container, copy.haveAccount).click();
		await settle();
		expect(size()).toBe('link');
	});
});

describe('MkSignin.concrnt の画面', () => {
	const request = { ...startResponse(), exp: NOW + 300 };
	const waiting = { kind: 'waiting', request, remaining: 292, allowFragment: false } as const;
	const cases: [string, ConcrntSigninView, string | null, string[]][] = [
		['waiting qr', { ...waiting, approval: 'qr', allowFragment: true }, copy.qrTitle, [copy.trouble, i18n.ts.goBack]],
		['waiting app', { ...waiting, approval: 'app' }, copy.waitTitle, [copy.otherDevice, copy.trouble, i18n.ts.goBack]],
		['waiting app-emoji', { ...waiting, approval: 'app-emoji' }, copy.waitTitle, [i18n.ts.goBack]],
		['expired', { kind: 'expired' }, copy.expiredTitle, [copy.retry, i18n.ts.goBack]],
		['denied', { kind: 'denied' }, copy.refusedTitle, [copy.retry, i18n.ts.goBack]],
		['start-failed', { kind: 'start-failed' }, null, [copy.retry, i18n.ts.goBack]],
		['unavailable', { kind: 'unavailable' }, null, [i18n.ts.goBack]],
		['trouble', { kind: 'trouble' }, copy.trouble, [copy.passwordLogin, copy.forgotPassword, i18n.ts.goBack]],
		['unlinked application', { kind: 'unlinked', proof: handed, registration: 'application' }, copy.unlinkedTitle, [copy.haveAccount + copy.haveAccountSub, copy.applyChoice + copy.applyChoiceSub, i18n.ts.goBack]],
		['unlinked open', { kind: 'unlinked', proof: handed, registration: 'open' }, copy.unlinkedTitle, [copy.haveAccount + copy.haveAccountSub, copy.registerChoice + copy.registerChoiceSub, i18n.ts.goBack]],
		['unlinked closed', { kind: 'unlinked', proof: handed, registration: 'closed' }, copy.unlinkedTitle, [copy.haveAccount + copy.haveAccountSub, i18n.ts.goBack]],
		['elsewhere', { kind: 'elsewhere', user: { name: 'ふゆ', username: 'fuyu' } }, copy.elsewhereTitle, [copy.noLogin, copy.loginAction]],
		['elsewhere-unlinked', { kind: 'elsewhere-unlinked' }, copy.elsewhereUnlinkedTitle, [copy.openSignin]],
		['landing-expired', { kind: 'landing-expired' }, null, [copy.openSignin]],
		['application-pending', { kind: 'application-pending', name: 'ふゆ', domain: 'concrnt.example' }, copy.pendingTitle, [i18n.ts.goBack]],
	];

	test.each(cases)('%s の見出しとボタンは ja-JP の訳のとおりで、見出しにフォーカスが移る', async (_, view, title, buttons) => {
		const { container } = mount(MkSigninConcrnt, { view });
		await settle();
		expect(container.querySelector('h2')?.textContent?.trim() ?? null).toBe(title);
		expect([...container.querySelectorAll('button')].map(b => b.textContent?.replace(/\s+/gu, ''))).toEqual(buttons.map(b => b.replace(/\s+/gu, '')));
		expect(window.document.activeElement?.textContent?.trim()).toBe(title ?? (view.kind === 'landing-expired' ? copy.landingExpired : view.kind === 'unavailable' ? copy.unavailable : copy.startFailed));
	});

	test.each([
		['expired', { kind: 'expired' }, [[copy.retry, 'retry'], [i18n.ts.goBack, 'back']]],
		['trouble', { kind: 'trouble' }, [[copy.passwordLogin, 'usePassword']]],
		['waiting app', { ...waiting, approval: 'app' }, [[copy.otherDevice, 'otherDevice'], [copy.trouble, 'trouble']]],
		['unlinked', { kind: 'unlinked', proof: handed, registration: 'application' }, [[copy.haveAccount, 'haveAccount'], [copy.applyChoice, 'register']]],
		['elsewhere', { kind: 'elsewhere', user: { name: null, username: 'fuyu' } }, [[copy.noLogin, 'decline']]],
		['elsewhere-unlinked', { kind: 'elsewhere-unlinked' }, [[copy.openSignin, 'retry']]],
		['landing-expired', { kind: 'landing-expired' }, [[copy.openSignin, 'retry']]],
	] as [string, ConcrntSigninView, [string, string][]][])('%s のボタンが知らせる', async (_, view, pairs) => {
		for (const [label, event] of pairs) {
			const spy = vi.fn();
			const { container } = mount(MkSigninConcrnt, { view, [`on${event[0].toUpperCase()}${event.slice(1)}`]: spy });
			await settle();
			button(container, label).click();
			expect(spy).toHaveBeenCalledOnce();
		}
	});

	test('開始したブラウザと確かめられないときの主ボタンは「ログインしない」で、「ログイン」は confirm を出す', async () => {
		const onConfirm = vi.fn();
		const { container } = mount(MkSigninConcrnt, { view: { kind: 'elsewhere', user: { name: 'ふゆ', username: 'fuyu' } }, onConfirm });
		await settle();
		expect([...container.querySelectorAll('[data-primary]')].map(b => b.textContent?.trim())).toEqual([copy.noLogin]);
		expect(has(container, '@fuyu')).toBe(true);
		expect(has(container, copy.verified)).toBe(false);
		[...container.querySelectorAll('button')].at(-1)!.click();
		expect(onConfirm).toHaveBeenCalledOnce();
	});

	test('登録を受け付けていないサーバーでは、その案内を出す', async () => {
		const { container } = mount(MkSigninConcrnt, { view: { kind: 'unlinked', proof: handed, registration: 'closed' } });
		await settle();
		expect(has(container, copy.closedNote)).toBe(true);
	});

	test('「パスワードを忘れた」は今の窓を開く', async () => {
		const { container } = mount(MkSigninConcrnt, { view: { kind: 'trouble' } });
		await settle();
		button(container, copy.forgotPassword).click();
		expect(mocks.popup).toHaveBeenCalledOnce();
	});

	test('残り時間が進むだけではフォーカスを動かさない', async () => {
		const { container, state } = mount(MkSigninConcrnt, { view: { ...waiting, approval: 'qr' } });
		await settle();
		button(container, i18n.ts.goBack).focus();
		state.view = { ...waiting, approval: 'qr', remaining: 291 };
		await settle();
		expect(window.document.activeElement?.textContent).toContain(i18n.ts.goBack);
	});
});
