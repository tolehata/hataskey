/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// CTL の小さな部品（プロフィールの板・サーバーのアイコン・通知）の画像も、メディアプロキシを通る。

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import ConcrntUserPopup from './ConcrntUserPopup.vue';
import ConcrntServerIdentity from './ConcrntServerIdentity.vue';
import ConcrntNotificationToast from './ConcrntNotificationToast.vue';
import ConcrntNotificationList from './ConcrntNotificationList.vue';
import type { Component } from 'vue';

const calls = vi.hoisted(() => ({ profile: vi.fn(), notifications: vi.fn(), push: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { notificationLimit: 20 }, r: { animation: { value: false } } } }));
vi.mock('@/os.js', () => ({ popup: vi.fn(), toast: vi.fn(), alert: vi.fn(), confirm: vi.fn() }));
vi.mock('@/router.js', () => ({ mainRouter: { push: vi.fn(), pushByPath: calls.push } }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', slots.default?.()); } }) };
});
vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({ status: 'connected', initialized: true, notifications: [], read: [], revision: 0, busy: false, settings: { profile: 'main', notifications: true }, connection: null }),
		initializeConcrnt: vi.fn(), markConcrntNotificationsRead: vi.fn(), runConcrntAction: (action: (client: unknown) => Promise<unknown>) => action({ getUserProfile: calls.profile, getNotifications: calls.notifications }),
	};
});

const cleanups: (() => void)[] = [];
const proxy = (url: string, type: string): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

async function mount(component: Component, props: Record<string, unknown>): Promise<HTMLElement> {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(component, props) });
	app.component('MkLoading', { render: () => h('p') });
	app.component('MkTime', { render: () => h('time') });
	app.directive('tooltip', {});
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	for (let tick = 0; tick < 10; tick++) { await Promise.resolve(); await nextTick(); }
	return target;
}

afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

describe('CTL の小さな部品の画像', () => {
	test('プロフィールの板は、アイコン・バナー・説明の絵文字をプロキシで読む', async () => {
		calls.profile.mockResolvedValue({
			ccid: 'con1a', profile: 'main', name: '旗茶', avatarUrl: 'https://cdn.example/face.png', bannerUrl: 'https://cdn.example/banner.png',
			description: 'こんにちは :neko:', emojis: { neko: { imageURL: 'https://cdn.example/neko.png' } },
		});
		const el = await mount(ConcrntUserPopup, { ccid: 'con1a', profileId: 'main', initialName: '旗茶' });
		const srcs = [...el.querySelectorAll('img')].map(img => img.getAttribute('src'));
		expect(srcs).toContain(proxy('https://cdn.example/face.png', 'avatar'));
		expect(srcs.every(src => src?.startsWith('https://proxy.example/'))).toBe(true);
		const banner = (el.querySelector('[class*="banner"]') as HTMLElement | null)?.getAttribute('style') ?? '';
		expect(banner).toContain('proxy.example');
		expect(banner).not.toContain('https://cdn.example');
	});

	test('プロフィールの板から、プロフィールのページを開ける', async () => {
		calls.profile.mockResolvedValue({ ccid: 'con1a', id: 'photo', name: '旗茶', visibility: 'unknown' });
		const el = await mount(ConcrntUserPopup, { ccid: 'con1a', profileId: 'photo', initialName: '旗茶' });
		(el.querySelector('[data-open-profile]') as HTMLButtonElement).click();
		for (let tick = 0; tick < 10; tick++) { await Promise.resolve(); await nextTick(); }
		expect(calls.push).toHaveBeenCalledExactlyOnceWith('/concrnt/users/con1a/photo');
	});

	test('サーバーのアイコンはプロキシで読み、安全でなければ代わりの絵を出す', async () => {
		const el = await mount(ConcrntServerIdentity, { server: { domain: 'social.example', name: '公開', iconUrl: 'https://social.example/logo.png' } });
		expect(el.querySelector('img')?.getAttribute('src')).toBe(proxy('https://social.example/logo.png', 'avatar'));
		const bad = await mount(ConcrntServerIdentity, { server: { domain: 'social.example', name: '公開', iconUrl: 'http://social.example/logo.png' } });
		expect(bad.querySelector('img')).toBeNull();
	});

	test('通知の書き手のアイコンとリアクションの絵も、プロキシで読む', async () => {
		const notification = { uri: 'cckv://n', type: 'reaction', authorName: '誰か', authorAvatarUrl: 'https://cdn.example/face.png', emoji: { shortcode: 'like', imageUrl: 'https://cdn.example/like.png' }, createdAt: '2026-12-13T00:00:00Z' };
		const toast = await mount(ConcrntNotificationToast, { notification });
		expect([...toast.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([proxy('https://cdn.example/face.png', 'avatar'), proxy('https://cdn.example/like.png', 'emoji')]);
		calls.notifications.mockResolvedValue({ items: [notification], next: null, unavailable: 0 });
		const list = await mount(ConcrntNotificationList, {});
		const srcs = [...list.querySelectorAll('img')].map(img => img.getAttribute('src'));
		expect(srcs.length).toBeGreaterThan(0);
		for (const src of srcs) expect(src?.startsWith('https://proxy.example/')).toBe(true);
	});
});
