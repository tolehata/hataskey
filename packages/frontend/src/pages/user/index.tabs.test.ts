/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import UserPage from './index.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/os.js', () => ({ popupMenu: vi.fn() }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({}) }));
vi.mock('@/filters/user.js', () => ({ acct: () => 'alice' }));
vi.mock('@/server-context.js', () => ({ serverContext: null, assertServerContext: () => false }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/get-user-menu.js', () => ({ getUserMenu: vi.fn() }));
const alice = vi.hoisted(() => ({ id: 'alice', username: 'alice', name: null, host: null, isBlocked: false }));
const loaded = vi.hoisted(() => new Set<string>());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => alice) }));
vi.mock('@/components/HataSlidingPill.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataPillLabel.vue', () => ({ default: { template: '<span><slot/></span>' } }));
vi.mock('./home.vue', () => { loaded.add('home'); return { __esModule: true, default: { template: '<div data-tab="home"></div>' } }; });
vi.mock('./index.timeline.vue', () => { loaded.add('timeline'); return { __esModule: true, default: { template: '<div></div>' } }; });
vi.mock('./notes.vue', () => ({ __esModule: true, default: { template: '<div data-tab="notes"></div>' } }));

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(page?: string) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(UserPage, { acct: 'alice', ...(page ? { page } : {}) }) });
	app.component('PageWithHeader', { template: '<main><slot/></main>' });
	app.component('MkStickyContainer', { template: '<div><slot name="header"/><slot/></div>' });
	app.component('MkError', { template: '<p data-error></p>' });
	app.component('MkLoading', { template: '<p data-loading></p>' });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	return target;
}

describe('ユーザーページのタブ', () => {
	// 読み込みは 1 度きりなので、この 2 つを先に置く
	it('別のタブで開いたときは、概要の部品を読まない', async () => {
		const target = mount('notes');
		await vi.waitFor(() => expect(target.querySelector('[data-tab="notes"]')).not.toBeNull());
		expect([...loaded]).toEqual([]);
	});

	it('概要の部品と投稿一覧は、users/show の返事を待たずに読み始める', async () => {
		let respond: (user: typeof alice) => void = () => {};
		vi.mocked(misskeyApi).mockReturnValueOnce(new Promise(resolve => { respond = resolve; }) as never);
		const target = mount();
		await vi.waitFor(() => expect([...loaded].sort()).toEqual(['home', 'timeline']));
		expect(target.querySelector('[data-tab="home"]')).toBeNull();
		respond(alice);
		await vi.waitFor(() => expect(target.querySelector('[data-tab="home"]')).not.toBeNull());
	});

	it('イベントのタブは無く、前後のタブは残る', async () => {
		const target = mount();
		await vi.waitFor(() => expect(target.querySelector('[data-tab="home"]')).not.toBeNull());
		const titles = [...target.querySelectorAll('button')].map(button => button.title);
		expect(titles).not.toContain('イベント');
		expect(titles.slice(0, 4)).toEqual([i18n.ts.overview, i18n.ts.notes, i18n.ts.files, i18n.ts.activity]);
	});

	it.each([['events', 'home', 'overview'], ['notes', 'notes', 'notes']] as const)('/@ユーザー/%s を開くと %s のタブを出す', async (page, shown, title) => {
		const target = mount(page);
		await vi.waitFor(() => expect(target.querySelector(`[data-tab="${shown}"]`)).not.toBeNull());
		expect(target.querySelector<HTMLButtonElement>('button[aria-current="page"]')?.title).toBe(i18n.ts[title]);
	});
});
