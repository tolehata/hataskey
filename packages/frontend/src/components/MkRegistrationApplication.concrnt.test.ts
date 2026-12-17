/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import MkRegistrationApplication from './MkRegistrationApplication.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';

// 旗鯖fork: 登録申請の、コンカレントのアカウントと連携する段。申請の画面は本物を使い、サーバーの API だけを偽物にする。
const NOW = 1_800_000_000;
const EXPIRED = '844e17d8-d336-4e51-b4c8-261573aec72c';
const UNAVAILABLE = 'b15a57c7-50dd-474d-a475-1e964d32878b';
const RATE_LIMIT = '22d05606-fbcf-421a-a2db-b32610dcfd1b';

type Handler = (data: Record<string, unknown>) => unknown;
const mocks = vi.hoisted(() => ({
	api: {} as Record<string, unknown>,
	calls: [] as { endpoint: string; data: Record<string, unknown> }[],
	alert: vi.fn(),
	fetchInstance: vi.fn(),
	device: { kind: 'desktop' },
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
vi.mock('@/os.js', () => ({ alert: mocks.alert }));
vi.mock('@/utility/scoped-popup-theme.js', () => ({ useScopedPopupTheme: () => undefined }));
vi.mock('@/utility/device-kind.js', () => ({ get deviceKind() { return mocks.device.kind; } }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation: { value: false } } } }));
vi.mock('@/instance.js', async () => ({
	instance: (await import('vue')).reactive({ enableConcrntSignin: true, registrationClosed: false, disableRegistration: true, serverRules: [], tosUrl: null, privacyPolicyUrl: null, enableTestcaptcha: true }),
	fetchInstance: mocks.fetchInstance,
}));
vi.mock('etiket/qr', () => ({ qrcode: () => '<svg></svg>' }));
vi.mock('@/components/MkRegistrationRules.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkCaptcha.vue', () => ({ default: defineComponent({
	props: ['modelValue'], emits: ['update:modelValue'],
	setup: (props, { emit, expose }) => { expose({ reset: () => {} }); return () => h('button', { 'data-captcha': props.modelValue ?? '', onClick: () => emit('update:modelValue', 'CAPTCHA') }); },
}) }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	props: { disabled: Boolean, wait: Boolean, primary: Boolean, rounded: Boolean },
	emits: ['click'],
	setup: (props, { slots, emit }) => () => h('button', { disabled: props.disabled || props.wait, 'data-primary': props.primary || undefined, onClick: (ev: MouseEvent) => emit('click', ev) }, slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: ['modelValue', 'type'], emits: ['update:modelValue', 'enter'],
	setup: (props, { emit }) => () => h('input', { type: props.type, value: props.modelValue, onInput: (ev: Event) => emit('update:modelValue', (ev.target as HTMLInputElement).value) }),
}) }));

const copy = i18n.ts._hata._concrnt._signin;
const flow = i18n.ts._hata._registrationApplications._flow;
/** 確認の画面に入ってから、送信を受け付けるまでの時間（500 ms）より少し長く待つ */
const AFTER_GUARD = 600;
const submitLabel = i18n.ts._hata._registrationApplications._application.submit;
const proof = (patch = {}) => ({ proofToken: 'PROOF-SECRET', proofExpiresAt: Math.floor(Date.now() / 1000) + 3600, ccid: 'con1q9f3kx7m2v8r4tzn5w0pyl6dh3c8ae2jq7s4', name: 'ふゆ', domain: 'concrnt.example', receivedAt: Date.now(), ...patch });
const apiError = (fields: { id?: string; code?: string }) => Object.assign(new Error('api'), fields);
const cleanup: (() => void)[] = [];
let status: () => unknown;

async function settle(ms = 0) { await vi.advanceTimersByTimeAsync(ms); await nextTick(); await nextTick(); }

function mount(props: Record<string, unknown> = {}) {
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(MkRegistrationApplication, props) });
	app.config.errorHandler = err => { throw err; };
	app.component('MkLoading', { render: () => h('i', { 'data-loading': '' }) });
	app.mount(container);
	let done = false;
	const unmount = () => { if (!done) { done = true; app.unmount(); container.remove(); } };
	cleanup.push(unmount);
	return { container, unmount };
}

const visible = (el: HTMLElement | null) => { for (let e = el; e != null; e = e.parentElement) if (e.style.display === 'none') return false; return el != null; };
const currentStep = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-step]')].filter(visible).map(e => e.dataset.step).join();
const stepEl = (root: Element) => root.querySelector<HTMLElement>('[data-step="concrnt"]')!;
const buttonsOf = (root: Element) => [...root.querySelectorAll<HTMLButtonElement>('button')].filter(visible);

function button(root: Element, text: string): HTMLButtonElement {
	const found = buttonsOf(root).find(b => b.textContent?.trim() === text);
	if (found == null) throw new Error(`no button: ${text} in ${buttonsOf(root).map(b => b.textContent?.trim()).join(' / ')}`);
	return found;
}

async function press(root: Element, text: string) { button(root, text).click(); await settle(); }

function input(root: Element, selector: string, value: string) {
	const el = root.querySelector<HTMLInputElement>(selector)!;
	el.value = value;
	el.dispatchEvent(new Event('input', { bubbles: true }));
}

const FIELDS: [string, string][] = [
	['[data-step="reason"] textarea', '参加したいです'], ['[data-step="username"] input', 'fuyu'],
	['[data-step="password"] input', 'PW-SECRET-1'], ['[data-step="password"] input:nth-of-type(2)', 'PW-SECRET-1'], ['[data-step="email"] input', 'fuyu@example.test'],
];
const typed = (root: Element) => FIELDS.map(([selector]) => root.querySelector<HTMLInputElement>(selector)?.value);

/** 入力をすべて済ませ、連携の段まで進む */
async function toConcrnt(props: Record<string, unknown> = {}) {
	const mounted = mount(props);
	const root = mounted.container;
	root.querySelector<HTMLElement>('[data-relation="new"]')!.click();
	for (const [selector, value] of FIELDS) input(root, selector, value);
	await settle();
	for (let i = 0; i < 5; i++) await press(root, flow.next);
	expect(currentStep(root)).toBe('concrnt');
	return mounted;
}

/** 確認まで進み、CAPTCHA も済ませる */
async function toReview(props: Record<string, unknown> = {}) {
	const mounted = await toConcrnt(props);
	await press(mounted.container, props.concrnt != null ? flow.next : copy.applySkip);
	expect(currentStep(mounted.container)).toBe('review');
	mounted.container.querySelector<HTMLElement>('[data-captcha]')!.click();
	await settle(AFTER_GUARD);
	return mounted;
}

const countOf = (endpoint: string) => mocks.calls.filter(c => c.endpoint === endpoint).length;
const applied = () => mocks.calls.filter(c => c.endpoint === 'registration/apply').map(c => c.data);
const row = (root: Element) => [...root.querySelectorAll('[data-step="review"] dl > div')].find(e => e.querySelector('dt')?.textContent === copy.reviewRow);
const noteCounts = (root: Element) => [...root.querySelectorAll('[data-case]')].map(e => e.querySelectorAll('li').length);

beforeEach(() => {
	vi.useFakeTimers({ now: NOW * 1000 });
	mocks.calls.length = 0;
	mocks.alert.mockReset().mockResolvedValue(undefined);
	mocks.fetchInstance.mockReset().mockResolvedValue({});
	mocks.device.kind = 'desktop';
	Object.assign(instance, { enableConcrntSignin: true, registrationClosed: false, disableRegistration: true });
	status = () => ({ status: 'pending' });
	mocks.api = {
		'username/available': () => ({ available: true }),
		'signin-with-concrnt/start': () => ({ postUri: 'concrnt-auth://post/hata.example/signin/concrnt?n=nonce1', displayCode: '🐙🌵🎈🍙🚲🔔', exp: Math.floor(Date.now() / 1000) + 300, pollToken: 'POLL-SECRET' }),
		'signin-with-concrnt/status': () => status(),
		'registration/apply': () => ({}),
	};
});
afterEach(() => {
	cleanup.splice(0).forEach(f => f());
	vi.restoreAllMocks();
	vi.useRealTimers();
	localStorage.clear();
	sessionStorage.clear();
});

describe('連携の段の画面', () => {
	test('連携前は任意であることを示し、「連携せずに進む」を目立たせない。開いただけでは何も始めない', async () => {
		const { container } = await toConcrnt();
		const el = stepEl(container);
		expect(el.querySelector('h2')?.textContent).toContain(copy.applyLinkTitle);
		expect(el.querySelector('h2')?.textContent).toContain(copy.applyOptional);
		expect(el.textContent).toContain(copy.applyLinkBox);
		expect(button(container, copy.applyLinkAction).dataset.primary).toBe('true');
		expect(button(container, copy.applySkip).dataset.primary).toBeUndefined();
		expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toBe(`6 / 7 ${copy.applyStepLabel}`);
		expect(window.document.activeElement).toBe(el.querySelector('h2'));
		expect(countOf('signin-with-concrnt/start')).toBe(0);
	});

	test('「コンカレントと連携」で QR と絵文字を出し、承認されたら確認済みのアカウントと「次へ」を出す', async () => {
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		expect(mocks.calls.find(c => c.endpoint === 'signin-with-concrnt/start')?.data).toEqual({ purpose: 'apply' });
		expect(mocks.calls.find(c => c.endpoint === 'signin-with-concrnt/status')?.data).toEqual({ pollToken: 'POLL-SECRET' });
		const el = stepEl(container);
		expect(el.querySelector('h2')?.textContent?.trim()).toBe(copy.waitTitle);
		expect(el.textContent).toContain(copy.applyScanLead);
		expect(el.querySelector('img')).not.toBeNull();
		expect(el.textContent).not.toContain(copy.openHere);
		expect(button(container, copy.applySkip).dataset.primary).toBeUndefined();
		expect(window.document.activeElement).toBe(el.querySelector('h2'));

		status = () => ({ status: 'verified', ...proof() });
		await settle(2000);
		expect(el.querySelector('h2')?.textContent?.trim()).toBe(copy.applyLinkedTitle);
		expect(el.textContent).toContain(proof().ccid);
		expect(el.textContent).toContain(copy.applyLinkedHint);
		expect(button(container, flow.next).dataset.primary).toBe('true');
		expect(window.document.activeElement).toBe(el.querySelector('h2'));
		const polls = countOf('signin-with-concrnt/status');
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
	});

	test('スマホでは「アプリを開く」と絵文字を出し、入力中の画面を失わない post で承認する', async () => {
		mocks.device.kind = 'smartphone';
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		const el = stepEl(container);
		expect(el.querySelector<HTMLAnchorElement>('a')?.getAttribute('href')).toMatch(/^concrnt-auth:\/\/post\//u);
		expect(el.textContent).not.toContain(copy.applyScanLead);
		expect(el.querySelector('img')).toBeNull();
	});

	test('続けて 2 回押しても、確認は 1 つだけ始める', async () => {
		const { container } = await toConcrnt();
		const start = button(container, copy.applyLinkAction);
		start.click();
		start.click();
		await settle();
		expect(countOf('signin-with-concrnt/start')).toBe(1);
	});

	test('「キャンセル」で取得をやめ、連携前に戻る', async () => {
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		await press(container, i18n.ts.cancel);
		expect(stepEl(container).querySelector('h2')?.textContent).toContain(copy.applyLinkTitle);
		expect(window.document.activeElement).toBe(stepEl(container).querySelector('h2'));
		const polls = countOf('signin-with-concrnt/status');
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
	});

	test.each([
		['拒否', () => ({ status: 'denied' }), [copy.linkRefusedTitle, copy.applyRefusedLead], copy.retry],
		['連携済みの ID', () => ({ status: 'taken' }), [copy.applyTaken], copy.applyAnotherAccount],
		['サーバーでの期限切れ', () => { throw apiError({ id: EXPIRED }); }, [copy.expiredTitle, copy.expiredLead], copy.retry],
		['知らないエラー', () => { throw apiError({ id: '00000000-0000-0000-0000-000000000000' }); }, [copy.startFailed], copy.retry],
		['知らない結果', () => ({ status: 'linked' }), [copy.startFailed], copy.retry],
	])('%s は理由を知らせ、もう一度始めることも、連携せずに進むこともできる', async (_, result, texts, retry) => {
		const { container } = await toConcrnt();
		status = result;
		await press(container, copy.applyLinkAction);
		const alert = stepEl(container).querySelector('[role="alert"]');
		for (const text of texts) expect(alert?.textContent).toContain(text);
		expect(button(container, copy.applySkip).disabled).toBe(false);
		status = () => ({ status: 'pending' });
		await press(container, retry);
		expect(countOf('signin-with-concrnt/start')).toBe(2);
		expect(stepEl(container).querySelector('[role="alert"]')).toBeNull();
		await press(container, copy.applySkip);
		expect(currentStep(container)).toBe('review');
		expect(row(container)?.querySelector('dd')?.textContent).toBe(copy.reviewNone);
	});

	test.each([['通信の失敗', new TypeError('network')], ['回数の制限', apiError({ id: RATE_LIMIT })]])('始めるときの%sは「確認を開始できませんでした」にする', async (_, error) => {
		mocks.api['signin-with-concrnt/start'] = () => { throw error; };
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(copy.startFailed);
		expect(button(container, copy.retry).disabled).toBe(false);
	});

	// 理由が同じでも変わっても画面の種類は替わらないので、そのままでは知らせもフォーカスも動かない
	test.each([
		['始められなかった', null],
		['拒否された', 'denied'],
		['連携済みだった', 'taken'],
	].flatMap(([label, first]) => ([['通信の失敗', new TypeError('network')], ['回数の制限', apiError({ id: RATE_LIMIT })]] as const).map(([kind, error]) => [label, kind, first, error] as const)))('%sあと、また始められないとき（%s）も、見出しへフォーカスを戻し、知らせを作り直す', async (_, __, first, error) => {
		const { container } = await toConcrnt();
		const fail = () => { throw error; };
		if (first != null) status = () => ({ status: first });
		else mocks.api['signin-with-concrnt/start'] = fail;
		await press(container, copy.applyLinkAction);
		mocks.api['signin-with-concrnt/start'] = fail;
		const seen = [stepEl(container).querySelector('[role="alert"]')!];
		for (let i = 0; i < 2; i++) {
			const retry = button(container, i === 0 && first === 'taken' ? copy.applyAnotherAccount : copy.retry);
			// 始めている間はボタンが押せなくなり、ブラウザーはフォーカスを外す
			retry.focus();
			retry.click();
			retry.blur();
			expect(window.document.activeElement).toBe(window.document.body);
			await settle();
			const alert = stepEl(container).querySelector('[role="alert"]')!;
			expect(alert.textContent).toContain(copy.startFailed);
			expect(seen).not.toContain(alert);
			seen.push(alert);
			expect(window.document.activeElement).toBe(stepEl(container).querySelector('h2'));
		}
		expect(countOf('signin-with-concrnt/start')).toBe(3);
	});

	test('5 分たっても承認されなければ、期限切れを知らせる', async () => {
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		await settle(304_000);
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(copy.expiredLead);
	});

	test('「連携を取り消す」で確認済みのアカウントを外し、別のアカウントを選び直せる', async () => {
		const { container } = await toConcrnt({ concrnt: proof() });
		await press(container, copy.applyUnlink);
		expect(stepEl(container).querySelector('h2')?.textContent).toContain(copy.applyLinkTitle);
		expect(stepEl(container).textContent).not.toContain(proof().ccid);
		status = () => ({ status: 'verified', ...proof({ ccid: 'con1another', proofToken: 'OTHER-SECRET' }) });
		await press(container, copy.applyLinkAction);
		expect(stepEl(container).textContent).toContain('con1another');
		await press(container, flow.next);
		container.querySelector<HTMLElement>('[data-captcha]')!.click();
		await settle(AFTER_GUARD);
		await press(container, submitLabel);
		expect(applied()).toEqual([expect.objectContaining({ concrntProofToken: 'OTHER-SECRET' })]);
	});
});

describe('段を離れる・窓を閉じる', () => {
	test('承認待ちのまま進むと取得をやめ、遅れて届いた確認の結果を使わない', async () => {
		let resolve!: (v: unknown) => void;
		status = () => new Promise(r => { resolve = r; });
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		const skip = button(container, copy.applySkip);
		skip.click();
		resolve({ status: 'verified', ...proof() });
		await settle(10_000);
		expect(currentStep(container)).toBe('review');
		expect(row(container)?.querySelector('dd')?.textContent).toBe(copy.reviewNone);
		expect(noteCounts(container)).toEqual([4, 4, 3, 2]);
		expect(countOf('signin-with-concrnt/status')).toBe(1);
		container.querySelector<HTMLElement>('[data-captcha]')!.click();
		await settle();
		await press(container, submitLabel);
		expect(applied()[0]).not.toHaveProperty('concrntProofToken');
	});

	test('「戻る」でも取得をやめ、もう一度来たときは連携前から始める', async () => {
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		const polls = countOf('signin-with-concrnt/status');
		buttonsOf(container).find(b => b.querySelector('.ti-arrow-left'))!.click();
		await settle(10_000);
		expect(currentStep(container)).toBe('email');
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
		await press(container, flow.next);
		expect(button(container, copy.applyLinkAction).disabled).toBe(false);
	});

	test.each(['始めている途中', '承認待ち'])('%s に窓を閉じたら、それ以上取りに行かない', async when => {
		const { container, unmount } = await toConcrnt();
		if (when === '始めている途中') button(container, copy.applyLinkAction).click();
		else await press(container, copy.applyLinkAction);
		const polls = countOf('signin-with-concrnt/status');
		unmount();
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
	});

	test('申請の受け付けが止まったら、承認待ちもやめる', async () => {
		const { container } = await toConcrnt();
		await press(container, copy.applyLinkAction);
		const polls = countOf('signin-with-concrnt/status');
		instance.registrationClosed = true;
		await settle(10_000);
		expect(countOf('signin-with-concrnt/status')).toBe(polls);
		instance.registrationClosed = false;
		await settle();
		expect(currentStep(container)).toBe('concrnt');
	});
});

describe('確認の画面', () => {
	test('連携なしは「連携しない」とし、情報の扱いは今と同じ行数', async () => {
		const { container } = await toReview();
		expect(row(container)?.querySelector('dd')?.textContent).toBe(copy.reviewNone);
		expect(row(container)?.querySelector('button')?.textContent).toBe(copy.reviewChange);
		expect(noteCounts(container)).toEqual([4, 4, 3, 2]);
	});

	test('連携ありは表示名とサーバー名を出し、情報の扱いに 3 行を足す。「変更」で連携の段へ行き、「次へ」で戻る', async () => {
		const { container } = await toReview({ concrnt: proof() });
		expect(row(container)?.querySelector('dd')?.textContent).toBe('ふゆ\nconcrnt.example');
		expect(noteCounts(container)).toEqual([5, 5, 4, 2]);
		row(container)!.querySelector('button')!.click();
		await settle();
		expect(currentStep(container)).toBe('concrnt');
		expect(stepEl(container).textContent).toContain(copy.applyLinkedTitle);
		await press(container, flow.next);
		expect(currentStep(container)).toBe('review');
	});

	test('表示名が無ければ ID を出す', async () => {
		const { container } = await toReview({ concrnt: proof({ name: null, domain: null }) });
		expect(row(container)?.querySelector('dd')?.textContent).toBe(proof().ccid);
	});

	test('許可が無いサーバーでは、段も行も出さない', async () => {
		instance.enableConcrntSignin = false;
		const { container } = mount({ concrnt: proof() });
		expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('6');
		expect(row(container)).toBeUndefined();
		expect(noteCounts(container)).toEqual([4, 4, 3, 2]);
	});
});

describe('確認の期限', () => {
	test('入力の途中で期限が過ぎたら、その時点で確認済みの表示をやめて知らせる', async () => {
		const { container } = await toConcrnt({ concrnt: proof() });
		await settle(3590_000);
		expect(stepEl(container).textContent).toContain(copy.applyLinkedTitle);
		await settle(8000);
		expect(stepEl(container).textContent).not.toContain(proof().ccid);
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(copy.applyTicketExpired);
		expect(button(container, copy.applySkip).disabled).toBe(false);
	});

	test('確認の画面で過ぎたら行に出し、送信しても送らずに連携の段へ戻す。入力と CAPTCHA は残す', async () => {
		const { container } = await toReview({ concrnt: proof() });
		await settle(3600_000);
		expect(currentStep(container)).toBe('review');
		expect(row(container)?.querySelector('dd')?.textContent).toBe(copy.expiredTitle);
		expect(noteCounts(container)).toEqual([4, 4, 3, 2]);
		await press(container, submitLabel);
		expect(applied()).toEqual([]);
		expect(currentStep(container)).toBe('concrnt');
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(copy.applyTicketExpired);
		expect(window.document.activeElement).toBe(stepEl(container).querySelector('h2'));
		expect(typed(container)).toEqual(FIELDS.map(([, value]) => value));
		expect(container.querySelector<HTMLElement>('[data-captcha]')?.dataset.captcha).toBe('CAPTCHA');
		// 連携せずに進むことを選べば、そのまま送れる
		await press(container, copy.applySkip);
		await settle(AFTER_GUARD);
		await press(container, submitLabel);
		expect(applied()).toHaveLength(1);
		expect(applied()[0]).not.toHaveProperty('concrntProofToken');
	});

	test('止まっていた画面から戻ってすぐ送っても、時計を見て送らない', async () => {
		const { container } = await toReview({ concrnt: proof() });
		// タイマーが進まないまま時刻だけが過ぎる（スリープなど）
		vi.setSystemTime((NOW + 3598) * 1000);
		button(container, submitLabel).click();
		await settle();
		expect(applied()).toEqual([]);
		expect(currentStep(container)).toBe('concrnt');
	});

	test('「次へ」を押したときに過ぎていたら、連携なしで進まずに知らせる', async () => {
		const { container } = await toConcrnt({ concrnt: proof() });
		vi.setSystemTime((NOW + 3598) * 1000);
		button(container, flow.next).click();
		await settle();
		expect(currentStep(container)).toBe('concrnt');
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(copy.applyTicketExpired);
	});

	test('端末の時計が遅れていても、受け取ってから 60 分で期限切れにする', async () => {
		const { container } = await toConcrnt();
		status = () => ({ status: 'verified', ...proof({ proofExpiresAt: NOW + 3600 + 1800 }) });
		await press(container, copy.applyLinkAction);
		await settle(3580_000);
		expect(stepEl(container).textContent).toContain(copy.applyLinkedTitle);
		await settle(20_000);
		expect(stepEl(container).textContent).toContain(copy.applyTicketExpired);
	});

	test.each([['進んでいて', -7200], ['遅れていて', 7200]])('端末の時計が%sも、渡された確認の期限は、受け取ったときから数える', async (_, skew) => {
		const { container } = await toConcrnt({ concrnt: proof({ proofExpiresAt: NOW + 3600 + skew, receivedAt: (NOW - 600) * 1000 }) });
		expect(stepEl(container).textContent).toContain(copy.applyLinkedTitle);
		await settle(2980_000);
		expect(stepEl(container).textContent).toContain(copy.applyLinkedTitle);
		await settle(20_000);
		expect(stepEl(container).textContent).toContain(copy.applyTicketExpired);
	});

	test('渡された確認の期限がもう過ぎていたら、確認済みとして始めない', async () => {
		const { container } = mount({ concrnt: proof({ proofExpiresAt: NOW - 1, receivedAt: (NOW - 3601) * 1000 }) });
		expect(row(container)?.querySelector('dd')?.textContent).toBe(copy.expiredTitle);
		expect(container.textContent).not.toContain('ふゆ');
	});
});

describe('確認を見ないまま送信しない', () => {
	const MODES = [['連携の段があるとき', true], ['連携の段が無いとき', false]] as const;

	/** 確認のひとつ前の段まで進む。ボタンは「連携せずに進む」か「次へ」 */
	async function toLast(withConcrnt: boolean) {
		instance.enableConcrntSignin = withConcrnt;
		// 入力がそろっていれば送れてしまう、CAPTCHA の無いサーバーで確かめる
		instance.enableTestcaptcha = false;
		if (withConcrnt) return (await toConcrnt()).container;
		const { container } = mount();
		container.querySelector<HTMLElement>('[data-relation="new"]')!.click();
		for (const [selector, value] of FIELDS) input(container, selector, value);
		await settle();
		for (let i = 0; i < 4; i++) await press(container, flow.next);
		expect(currentStep(container)).toBe('email');
		return container;
	}

	const footerButton = (root: Element) => buttonsOf(root).at(-1)!;
	/** ブラウザーと同じく、続けて押した回数を detail に入れる */
	const clickTimes = (el: HTMLElement, detail: number) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));
	/** ブラウザーは、ボタンの上の Enter を（押し続けている間の繰り返しも）detail 0 の click にする */
	const enter = (el: HTMLElement, repeat = false) => {
		if (el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat, bubbles: true, cancelable: true }))) clickTimes(el, 0);
	};

	beforeEach(() => { instance.enableTestcaptcha = false; });
	afterEach(() => { instance.enableTestcaptcha = true; });

	test.each(MODES)('%s、ダブルクリックしても確認で止まる。そのあとの 1 回のクリックでは送る', async (_, withConcrnt) => {
		const container = await toLast(withConcrnt);
		const next = footerButton(container);
		clickTimes(next, 1);
		await settle(120);
		expect(currentStep(container)).toBe('review');
		expect(footerButton(container)).toBe(next);
		clickTimes(next, 2);
		await settle(AFTER_GUARD);
		expect(applied()).toEqual([]);
		clickTimes(next, 1);
		await settle();
		expect(applied()).toHaveLength(1);
	});

	test.each(MODES)('%s、ダブルクリックの間隔を長くした端末でも、同じ連打の続きでは送らない', async (_, withConcrnt) => {
		const container = await toLast(withConcrnt);
		const next = footerButton(container);
		clickTimes(next, 1);
		await settle(900);
		clickTimes(next, 2);
		await settle();
		expect(applied()).toEqual([]);
		// 押し直せば、続けて押してもふつうに送る
		clickTimes(next, 1);
		clickTimes(next, 2);
		await settle();
		expect(applied()).toHaveLength(1);
	});

	test.each(MODES)('%s、確認に入ってすぐの押し直し（タッチ・Enter）でも送らない。500 ms たてば送る', async (_, withConcrnt) => {
		const container = await toLast(withConcrnt);
		const next = footerButton(container);
		enter(next);
		await settle(200);
		enter(next);
		clickTimes(next, 1);
		await settle(250);
		expect(currentStep(container)).toBe('review');
		expect(applied()).toEqual([]);
		await settle(50);
		enter(next);
		await settle();
		expect(applied()).toHaveLength(1);
	});

	test.each(MODES)('%s、Enter を押し続けても送らない。離して押し直せば送る', async (_, withConcrnt) => {
		const container = await toLast(withConcrnt);
		const next = footerButton(container);
		enter(next);
		for (let i = 0; i < 40; i++) {
			await settle(50);
			enter(next, true);
		}
		expect(currentStep(container)).toBe('review');
		expect(applied()).toEqual([]);
		next.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
		enter(next);
		await settle();
		expect(applied()).toHaveLength(1);
	});

	test('「変更」から確認へ戻るボタンでも、ダブルクリックでは送らない', async () => {
		const container = await toLast(true);
		await press(container, copy.applySkip);
		container.querySelector<HTMLElement>('[data-edit="email"]')!.click();
		await settle(AFTER_GUARD);
		const back = footerButton(container);
		expect(back.textContent?.trim()).toBe(flow.backToReview);
		clickTimes(back, 1);
		await settle(100);
		clickTimes(back, 2);
		await settle();
		expect(currentStep(container)).toBe('review');
		expect(applied()).toEqual([]);
	});
});

describe('渡された引換券の後始末', () => {
	test.each([
		['「連携を取り消す」を押したら', async (root: Element) => { await press(root, copy.applyUnlink); }],
		['申請が済んだら', async (root: Element) => { await press(root, flow.next); root.querySelector<HTMLElement>('[data-captcha]')!.click(); await settle(AFTER_GUARD); await press(root, submitLabel); expect(applied()[0]).toMatchObject({ concrntProofToken: 'PROOF-SECRET' }); }],
		['期限が過ぎたら', async () => { await settle(3600_000); }],
	])('%s、渡した側の引換券も消す', async (_, act) => {
		const handed = proof();
		const { container } = await toConcrnt({ concrnt: handed });
		expect(handed.proofToken).toBe('PROOF-SECRET');
		await act(container);
		expect(handed.proofToken).toBe('');
		expect(handed.ccid).toBe(proof().ccid);
	});

	test('送っている間に窓を閉じても、受け付けられたら捨てる', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise(r => { resolve = r; });
		const handed = proof();
		const { container, unmount } = await toReview({ concrnt: handed });
		await press(container, submitLabel);
		unmount();
		expect(handed.proofToken).toBe('PROOF-SECRET');
		resolve({});
		await settle();
		expect(handed.proofToken).toBe('');
	});

	test('申請せずに窓を閉じたときは残す（未連携の画面から、もう一度開ける）', async () => {
		const handed = proof();
		const { unmount } = await toConcrnt({ concrnt: handed });
		unmount();
		expect(handed.proofToken).toBe('PROOF-SECRET');
	});
});

describe('送信', () => {
	test('続けて 2 回押しても、Enter を押し続けても、1 回しか送らない', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise(r => { resolve = r; });
		const complete = vi.fn();
		const { container } = await toReview({ concrnt: proof(), onComplete: complete });
		const submit = button(container, submitLabel);
		submit.click();
		submit.click();
		await settle();
		submit.click();
		for (const b of buttonsOf(container)) expect(b.disabled || b.dataset.captcha != null).toBe(true);
		expect(applied()).toHaveLength(1);
		resolve({});
		await settle();
		submit.click();
		await settle();
		expect(applied()).toHaveLength(1);
		expect(complete).toHaveBeenCalledExactlyOnceWith('fuyu@example.test', true);
	});

	test('送っている間に期限が過ぎても、受け付けられたら連携ありの完了にする', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise(r => { resolve = r; });
		const complete = vi.fn();
		const { container } = await toReview({ concrnt: proof(), onComplete: complete });
		await settle(3585_000);
		await press(container, submitLabel);
		await settle(30_000);
		resolve({});
		await settle();
		expect(complete).toHaveBeenCalledExactlyOnceWith('fuyu@example.test', true);
	});

	test.each([
		['CONCRNT_TICKET_EXPIRED', copy.applyTicketExpired, copy.retry],
		['CONCRNT_ALREADY_LINKED', copy.applyTaken, copy.applyAnotherAccount],
	])('%s は連携の段へ戻し、確認済みの表示を消して理由を出す。ほかの入力は残る', async (code, text, retry) => {
		mocks.api['registration/apply'] = () => { throw apiError({ code }); };
		const { container } = await toReview({ concrnt: proof() });
		await press(container, submitLabel);
		expect(currentStep(container)).toBe('concrnt');
		expect(stepEl(container).querySelector('[role="alert"]')?.textContent).toContain(text);
		expect(stepEl(container).textContent).not.toContain(proof().ccid);
		expect(button(container, retry).dataset.primary).toBe('true');
		expect(mocks.alert).not.toHaveBeenCalled();
		expect(typed(container)).toEqual(FIELDS.map(([, value]) => value));
	});

	test('CONCRNT_SIGNIN_UNAVAILABLE は meta を読み直して段ごと消し、確認の画面で知らせる。勝手には送り直さない', async () => {
		mocks.api['registration/apply'] = () => { throw apiError({ code: 'CONCRNT_SIGNIN_UNAVAILABLE' }); };
		const { container } = await toReview({ concrnt: proof() });
		await press(container, submitLabel);
		expect(mocks.fetchInstance).toHaveBeenCalledExactlyOnceWith(true);
		expect(currentStep(container)).toBe('review');
		expect(row(container)).toBeUndefined();
		expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('6');
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: copy.applyUnavailable });
		expect(applied()).toHaveLength(1);
		expect(typed(container)).toEqual(FIELDS.map(([, value]) => value));
		mocks.api['registration/apply'] = () => ({});
		container.querySelector<HTMLElement>('[data-captcha]')!.click();
		await settle();
		await press(container, submitLabel);
		expect(applied()[1]).not.toHaveProperty('concrntProofToken');
	});

	test.each(['start', 'status'])('%s の CONCRNT_SIGNIN_UNAVAILABLE も、段ごと消して確認の画面へ進め、知らせる', async name => {
		const { container } = await toConcrnt();
		mocks.api[`signin-with-concrnt/${name}`] = () => { throw apiError({ id: UNAVAILABLE }); };
		await press(container, copy.applyLinkAction);
		expect(currentStep(container)).toBe('review');
		expect(row(container)).toBeUndefined();
		expect(mocks.alert).toHaveBeenCalledOnce();
		expect(mocks.alert.mock.calls[0][0]).toMatchObject({ text: copy.applyUnavailable });
	});

	test('開いている間に許可が切になったら、連携を外して知らせる。連携していなければ何も出さない', async () => {
		const linked = await toReview({ concrnt: proof() });
		const plain = await toReview();
		instance.enableConcrntSignin = false;
		await settle();
		expect(mocks.alert).toHaveBeenCalledOnce();
		await press(linked.container, submitLabel);
		expect(applied()[0]).not.toHaveProperty('concrntProofToken');
		expect(currentStep(plain.container)).toBe('review');
	});

	test.each([[true, 1], [false, 0]])('送っている間に許可が切になり、ほかの理由で失敗したら、連携が外れたことも知らせる（連携: %s）', async (linked, count) => {
		let reject!: (e: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise((_, r) => { reject = r; });
		const { container } = await toReview(linked ? { concrnt: proof() } : {});
		await press(container, submitLabel);
		instance.enableConcrntSignin = false;
		await settle();
		// 結果が出るまでは、どうなったか分からないので知らせない
		expect(mocks.alert).not.toHaveBeenCalled();
		reject(apiError({ code: 'USERNAME_ALREADY_EXISTS' }));
		await settle();
		expect(currentStep(container)).toBe('username');
		const texts = mocks.alert.mock.calls.map(([o]) => o.text);
		expect(texts).toHaveLength(1 + count);
		expect(texts.filter(text => text === copy.applyUnavailable)).toHaveLength(count);
	});

	test.each(['CONCRNT_TICKET_EXPIRED', 'CONCRNT_ALREADY_LINKED', 'CONCRNT_SIGNIN_UNAVAILABLE'])('送っている間に許可が切になり、%s が返っても、コードのままは出さず、連携できないことを 1 回だけ知らせる', async code => {
		let reject!: (e: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise((_, r) => { reject = r; });
		const { container } = await toReview({ concrnt: proof() });
		await press(container, submitLabel);
		instance.enableConcrntSignin = false;
		await settle();
		reject(apiError({ code }));
		await settle();
		expect(currentStep(container)).toBe('review');
		expect(mocks.alert.mock.calls.map(([o]) => o.text)).toEqual([copy.applyUnavailable]);
	});

	test('送っている間に許可が切になっても、受け付けられたら何も知らせない', async () => {
		let resolve!: (v: unknown) => void;
		mocks.api['registration/apply'] = () => new Promise(r => { resolve = r; });
		const complete = vi.fn();
		const { container } = await toReview({ concrnt: proof(), onComplete: complete });
		await press(container, submitLabel);
		instance.enableConcrntSignin = false;
		await settle();
		resolve({});
		await settle();
		expect(complete).toHaveBeenCalledExactlyOnceWith('fuyu@example.test', true);
		expect(mocks.alert).not.toHaveBeenCalled();
	});

	test('ほかの失敗（ユーザー ID の重複）では、確認済みのアカウントを残し、同じ引換券で送り直せる', async () => {
		mocks.api['registration/apply'] = () => { throw apiError({ code: 'USERNAME_ALREADY_EXISTS' }); };
		const { container } = await toReview({ concrnt: proof() });
		await press(container, submitLabel);
		expect(currentStep(container)).toBe('username');
		expect(row(container)?.querySelector('dd')?.textContent).toBe('ふゆ\nconcrnt.example');
		mocks.api['registration/apply'] = () => ({});
		input(container, '[data-step="username"] input', 'fuyu2');
		await settle();
		await press(container, flow.backToReview);
		expect(currentStep(container)).toBe('review');
		container.querySelector<HTMLElement>('[data-captcha]')!.click();
		await settle(AFTER_GUARD);
		await press(container, submitLabel);
		expect(applied().map(data => [data.username, data.concrntProofToken])).toEqual([['fuyu', 'PROOF-SECRET'], ['fuyu2', 'PROOF-SECRET']]);
	});
});

test('pollToken・引換券・パスワードを、ログ・保存・URL・DOM の字・案内に出さない', async () => {
	const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
	mocks.api['registration/apply'] = () => { throw apiError({ code: 'CONCRNT_TICKET_EXPIRED' }); };
	const { container } = await toConcrnt();
	let seen = '';
	const look = () => { seen += container.innerHTML + window.location.href + JSON.stringify(window.history.state) + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }); };
	await press(container, copy.applyLinkAction);
	look();
	status = () => ({ status: 'verified', ...proof() });
	await settle(2000);
	look();
	await press(container, flow.next);
	container.querySelector<HTMLElement>('[data-captcha]')!.click();
	await settle(AFTER_GUARD);
	look();
	await press(container, submitLabel);
	look();
	seen += JSON.stringify(spies.flatMap(s => s.mock.calls.map(call => call.map(String)))) + JSON.stringify(mocks.alert.mock.calls);
	expect(applied()).toHaveLength(1);
	expect(seen).not.toMatch(/POLL-SECRET|PROOF-SECRET/u);
});
