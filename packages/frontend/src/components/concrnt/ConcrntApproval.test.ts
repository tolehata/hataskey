/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import ConcrntApproval from './ConcrntApproval.vue';
import ConcrntVerifiedId from './ConcrntVerifiedId.vue';
import type { ConcrntApprovalRequest } from '@/utility/concrnt-signin/approval.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork: コンカレントのアプリでの承認待ちの部品。
const qrcode = vi.hoisted(() => vi.fn((text: string, _options?: object) => `<svg data-text="${text.length}"></svg>`));
vi.mock('etiket/qr', () => ({ qrcode }));
const copy = i18n.ts._hata._concrnt._signin;
const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(r => r.remove()); });

const request = (extra: Partial<ConcrntApprovalRequest> = {}): ConcrntApprovalRequest => ({
	postUri: 'concrnt-auth://post/hata.example/signin/concrnt?n=abc',
	fragmentUri: 'concrnt-auth://fragment/hata.example/signin/concrnt?n=abc',
	displayCode: '🐙🌵🎈🍙🚲🔔',
	exp: 1_800_000_300,
	pollToken: 'poll-secret',
	...extra,
});

async function mount(component: object, props: Record<string, unknown>): Promise<HTMLElement> {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(component as never, props) })).mount(root);
	await nextTick();
	await vi.dynamicImportSettled();
	await new Promise(r => window.setTimeout(r, 0));
	await nextTick();
	return root;
}

describe('ConcrntApproval', () => {
	test("view が 'app' のリンクは fragmentUri、'app-emoji' は postUri をそのまま開く", async () => {
		const app = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'app' });
		const a = [...app.querySelectorAll('a')].find(x => x.textContent?.includes(copy.openApp));
		expect(a?.getAttribute('href')).toBe('concrnt-auth://fragment/hata.example/signin/concrnt?n=abc');
		expect(a?.hasAttribute('target')).toBe(false);
		const emoji = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'app-emoji' });
		const b = [...emoji.querySelectorAll('a')].find(x => x.textContent?.includes(copy.openApp));
		expect(b?.getAttribute('href')).toBe('concrnt-auth://post/hata.example/signin/concrnt?n=abc');
	});

	test('fragmentUri が無いときの app は postUri を開く', async () => {
		const root = await mount(ConcrntApproval, { request: request({ fragmentUri: undefined }), remaining: 290, view: 'app' });
		const a = [...root.querySelectorAll('a')].find(x => x.textContent?.includes(copy.openApp));
		expect(a?.getAttribute('href')).toContain('concrnt-auth://post/');
	});

	test('絵文字は 6 個に分かれ、🐿️・☀️ のような異体字セレクタ付きも 1 個ずつ', async () => {
		const root = await mount(ConcrntApproval, { request: request({ displayCode: '🐿️☀️🎈🍙🚲🔔' }), remaining: 290, view: 'app-emoji' });
		const spans = root.querySelectorAll('.concrnt-approval-emoji > span');
		expect([...spans].map(s => s.textContent)).toEqual(['🐿️', '☀️', '🎈', '🍙', '🚲', '🔔']);
		expect(spans.length).toBe(6);
	});

	test('絵文字の読み上げ名は 1 つの aria-label にまとめ、残り時間は aria-live に入れない', async () => {
		const root = await mount(ConcrntApproval, { request: request(), remaining: 292, view: 'app-emoji', compact: true });
		const holder = root.querySelector('.concrnt-approval-emoji');
		const label = holder?.getAttribute('aria-label') ?? '';
		expect(label.length).toBeGreaterThan(6);
		expect(holder?.getAttribute('role')).toBe('img');
		expect(holder?.querySelectorAll('[aria-label]').length).toBe(0);
		expect(root.querySelector('[aria-live]')).toBeNull();
		expect(root.textContent).toContain('4:52');
	});

	test('qr では QR の画像（白地）と絵文字を出し、allowFragment のときだけ「この端末のアプリで開く」を出す', async () => {
		const plain = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'qr' });
		expect(plain.querySelector('.concrnt-approval-qr img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
		expect(plain.querySelector('.concrnt-approval-qr img')?.getAttribute('alt')).toBe(copy.qrAlt);
		expect(plain.textContent).not.toContain(copy.openHere);
		const withFragment = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'qr', allowFragment: true });
		const a = [...withFragment.querySelectorAll('a')].find(x => x.textContent?.includes(copy.openHere));
		expect(a?.getAttribute('href')).toBe(request().fragmentUri);
	});

	test('QR に載せるのは postUri だけ', async () => {
		qrcode.mockClear();
		await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'qr' });
		expect(qrcode.mock.calls.length).toBeGreaterThan(0);
		expect(qrcode.mock.calls.every(c => c[0] === request().postUri)).toBe(true);
		// 白地に黒、まわりの白は 4 マス、マスは四角（角を丸くしない）
		expect(qrcode.mock.calls[0][1]).toMatchObject({ color: '#111', background: '#fff', margin: 4, dotType: 'square' });
		expect((qrcode.mock.calls[0][1] as { corners?: unknown }).corners).toBeUndefined();
	});

	test('QR を作る部品は、QR を出すときにだけ読み込む（だれもが最初に読み込む分に入れない）', async () => {
		const source = (await import('./ConcrntApproval.vue?raw')).default;
		expect(source).not.toMatch(/^import (?!type).*'etiket/mu);
		let loaded = 0;
		vi.doMock('etiket/qr', () => { loaded++; return { qrcode }; });
		await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'app' });
		await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'app-emoji' });
		expect(loaded).toBe(0);
		// 読み込む間も、QR と同じ大きさの枠を先に置く
		const root = window.document.createElement('div');
		window.document.body.append(root);
		roots.push(root);
		createApp(defineComponent({ render: () => h(ConcrntApproval, { request: request(), remaining: 290, view: 'qr' }) })).mount(root);
		expect(root.querySelector('.concrnt-approval-qr')).not.toBeNull();
		expect(root.querySelector('.concrnt-approval-qr img')).toBeNull();
		await vi.waitFor(() => expect(root.querySelector('.concrnt-approval-qr img')).not.toBeNull());
		expect(loaded).toBe(1);
	});

	test.each([
		['ログイン（PC）', { allowFragment: true }, request().fragmentUri],
		['ログイン（スマホで「別の端末で承認する」を選んだあと）', {}, request().fragmentUri],
		['設定・申請', { request: request({ fragmentUri: undefined }), compact: true }, request().postUri],
	])('QR を読み込めなかったら、同じ枠で知らせ、アプリを開くリンクを出す。絵文字と残り時間は残す：%s', async (_, props, href) => {
		vi.doMock('etiket/qr', () => { throw new Error('chunk failed'); });
		const root = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'qr', ...props });
		await vi.waitFor(() => expect(root.querySelector('.concrnt-approval-qr')?.textContent?.trim()).toBe(copy.qrFailed));
		expect(root.querySelector('.concrnt-approval-qr [role="alert"]')).not.toBeNull();
		expect(root.querySelector('img')).toBeNull();
		const links = [...root.querySelectorAll('a')];
		expect(links.map(a => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([[copy.openApp, href]]);
		expect(root.querySelector('.concrnt-approval-emoji')).not.toBeNull();
		expect(root.textContent).toContain('4:50');
		vi.doMock('etiket/qr', () => ({ qrcode }));
	});

	test('app と app-emoji では QR を出さない', async () => {
		const root = await mount(ConcrntApproval, { request: request(), remaining: 290, view: 'app' });
		expect(root.querySelector('.concrnt-approval-qr')).toBeNull();
	});
});

describe('ConcrntVerifiedId', () => {
	test('「確認済み」は ID の行にだけ付き、頭文字を出す', async () => {
		const root = await mount(ConcrntVerifiedId, { ccid: 'con1abc', name: 'ふゆ', domain: 'concrnt.example' });
		expect(root.querySelector('.concrnt-id-face')?.textContent).toBe('ふ');
		expect(root.querySelectorAll('.concrnt-ok').length).toBe(1);
		expect(root.querySelector('.concrnt-id-code')?.textContent).toContain(copy.verified);
		expect(root.querySelector('.concrnt-id-code code')?.textContent).toBe('con1abc');
		expect(root.querySelector('.concrnt-id-text')?.textContent).not.toContain(copy.verified);
		expect(root.querySelector('img')).toBeNull();
	});

	test('name が null なら ID を見出しにする。ccid が無ければ「確認済み」を出さない', async () => {
		const root = await mount(ConcrntVerifiedId, { ccid: 'con1abc', name: null, domain: null });
		expect(root.querySelector('.concrnt-id-text strong')?.textContent).toBe('con1abc');
		const none = await mount(ConcrntVerifiedId, { name: 'ふゆ', domain: 'concrnt.example' });
		expect(none.querySelector('.concrnt-ok')).toBeNull();
	});
});
