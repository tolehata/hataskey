/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import RegistrationApplications from './registration-applications.vue';
import { i18n } from '@/i18n.js';

// 旗鯖fork: 審査の画面に、申請に添えられたコンカレントのアカウントを出す。
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/i.js', () => ({ $i: { id: 'moderator', isAdmin: false, isModerator: true } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({ alert: vi.fn(), confirm: vi.fn() }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ disableRegistration: true, registrationClosed: false }), fetchInstance: vi.fn() }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('./registration-applications.vote-dialog.vue', () => ({ default: { render: () => null } }));

const copy = i18n.ts._hata._concrnt._signin;
const ccid = 'con1q9f3kx7m2v8r4tzn5w0pyl6dh3c8ae2jq7s4';
const cleanup: (() => void)[] = [];

function application(patch: Record<string, unknown>) {
	return {
		id: 'app1', username: 'fuyu', status: 'pending', createdAt: '2026-12-16T00:40:00Z', email: null, reason: '参加したい', additionalContacts: '@fuyu@misskey.example',
		notificationStatus: null, notificationRetryAvailable: false, concrnt: null,
		review: { revision: 'r1', voters: [], requiredCount: 1, agreeCount: 0, opposeCount: 0, waitingCount: 1, myChoice: null, canVote: false, canFinalize: false, isRoot: false, decidedBy: null, decidedAt: null },
		...patch,
	};
}

async function open(patch: Record<string, unknown>) {
	mocks.api.mockResolvedValue([application(patch)]);
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(RegistrationApplications) });
	app.component('PageWithHeader', { setup: (_, { slots }) => () => h('div', slots.default?.()) });
	app.component('MkLoading', { render: () => null });
	app.component('MkA', { setup: (_, { slots }) => () => h('a', slots.default?.()) });
	app.mount(container);
	cleanup.push(() => { app.unmount(); container.remove(); });
	for (let i = 0; i < 4; i++) await nextTick();
	expect(container.textContent).toContain('@fuyu');
	return container;
}

const field = (root: Element) => root.querySelector('[data-concrnt]');

beforeEach(() => { mocks.api.mockReset(); });
afterEach(() => { cleanup.splice(0).forEach(f => f()); });

test('ID・表示名・サーバー名と注記を出し、「確認済み」は ID にだけ付ける', async () => {
	const el = field(await open({ concrnt: { ccid, name: 'ふゆ', domain: 'concrnt.example' } }))!;
	for (const text of [copy.adminLabel, ccid, 'ふゆ', 'concrnt.example', copy.adminHint]) expect(el.textContent).toContain(text);
	const marks = [...el.querySelectorAll('.concrnt-ok')];
	expect(marks.map(e => e.textContent?.trim())).toEqual([copy.verified]);
	expect(marks[0].parentElement?.textContent).toContain(ccid);
	expect(marks[0].parentElement?.textContent).not.toContain('ふゆ');
	expect(marks[0].parentElement?.textContent).not.toContain('concrnt.example');
	// 日本語では全角のかっこで囲む
	expect(el.querySelector('strong')?.parentElement?.textContent).toBe('ふゆ（concrnt.example）');
});

test.each([
	['連携なし', { concrnt: null }],
	['審査中でない', { status: 'approved', concrnt: null }],
])('%s では何も出さない', async (_, patch) => {
	const container = await open(patch);
	expect(field(container)).toBeNull();
	expect(container.textContent).not.toContain(copy.adminLabel);
	expect(container.textContent).not.toContain(copy.adminHint);
});

test('表示名・サーバー名が無ければ ID だけを出し、伏せられた名前と HTML は字のまま出す', async () => {
	const idOnly = field(await open({ concrnt: { ccid, name: null, domain: null } }))!;
	expect(idOnly.textContent).toContain(ccid);
	expect(idOnly.textContent).not.toMatch(/[()（）]/u);
	expect(idOnly.querySelector('strong')).toBeNull();
	const html = field(await open({ concrnt: { ccid, name: '<img src=x onerror=alert(1)>', domain: '[REDACTED]' } }))!;
	expect(html.querySelector('img')).toBeNull();
	expect(html.textContent).toContain('<img src=x onerror=alert(1)>');
	expect(html.textContent).toContain('[REDACTED]');
});
