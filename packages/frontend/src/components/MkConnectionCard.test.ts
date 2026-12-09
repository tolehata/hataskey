/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'vue';
import MkConnectionCard from './MkConnectionCard.vue';
import { connectionStatus } from '@/utility/connection-status.js';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: true, serverDisconnectedBehavior: 'quiet' }, r: { animation: ref(true), serverDisconnectedBehavior: ref('quiet') } } };
});
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));
vi.mock('@/i18n.js', () => ({
	i18n: { ts: {
		disconnectedFromServer: 'サーバーから切断されました',
		reload: 'リロード',
		close: '閉じる',
		_hata: { connectionStatus: { reconnecting: '自動で再接続しています…', reconnected: '再接続しました' } },
	} },
}));

let app: App | undefined;
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	vi.stubGlobal('ResizeObserver', class {
		observe() {}
		disconnect() {}
	});
	Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).hasAttribute('data-connection-card') ? 120 : 40; } });
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	connectionStatus.reset();
	window.document.body.innerHTML = '';
	window.document.documentElement.style.removeProperty('--hata-connection-card-space');
	if (offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight);
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function reloadButton() {
	const button = window.document.createElement('button');
	button.type = 'button';
	Object.defineProperty(button, 'offsetWidth', { configurable: true, get: () => 40 });
	window.document.body.append(button);
	return button;
}

async function mount(remnantTarget: HTMLElement | null = null) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(MkConnectionCard, { remnantTarget }) });
	app.mount(root);
	await nextTick();
}

async function goDown() {
	connectionStatus.disconnected();
	vi.advanceTimersByTime(10_000);
	await nextTick();
	await nextTick();
}

const card = () => window.document.querySelector<HTMLElement>('[data-connection-card]');

describe('MkConnectionCard', () => {
	it('opens in the bottom-right with three rows when down', async () => {
		await mount();
		expect(card()?.dataset.open).toBe('false');
		await goDown();
		expect(card()?.dataset.open).toBe('true');
		expect(card()?.getAttribute('role')).toBe('status');
		expect(card()?.getAttribute('aria-live')).toBe('polite');
		expect(card()?.querySelector('[data-connection-body]')?.getAttribute('data-layout')).toBe('card');
		expect(card()?.closest('body')).not.toBeNull();
	});

	it('publishes its height for the toast stack', async () => {
		await mount();
		await goDown();
		expect(window.document.documentElement.style.getPropertyValue('--hata-connection-card-space')).toBe('128px');
		connectionStatus.reset();
		await nextTick();
		await nextTick();
		expect(window.document.documentElement.style.getPropertyValue('--hata-connection-card-space')).toBe('');
	});

	it('leaves only the remnant ring on the reload button after closing', async () => {
		const reload = reloadButton();
		await mount(reload);
		await goDown();
		card()!.querySelectorAll('button')[1].click();
		await nextTick();
		await nextTick();
		expect(reload.querySelector('svg[data-connection-outline]')?.getAttribute('data-phase')).toBe('dismissed');
	});

	it('moves focus to the reload button after ×', async () => {
		const reload = reloadButton();
		await mount(reload);
		await goDown();
		const close = card()!.querySelectorAll('button')[1];
		close.focus();
		close.click();
		await nextTick();
		expect(window.document.activeElement).toBe(reload);
	});

	it('traces the corner the card actually has (the glass look makes it 20px)', async () => {
		const resizers: (() => void)[] = [];
		vi.stubGlobal('ResizeObserver', class {
			constructor(callback: () => void) { resizers.push(callback); }
			observe() {}
			disconnect() {}
		});
		const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
		Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return (this as HTMLElement).hasAttribute('data-connection-card') ? 300 : 0; } });
		try {
			await mount();
			await goDown();
			// ガラスの見た目（html.hataGlassUi の article の決まり）がカードの角を 20px にした状態
			card()!.style.borderTopLeftRadius = '20px';
			for (const resize of resizers) resize();
			await nextTick();
			expect(card()!.querySelector('svg[data-connection-outline] rect')?.getAttribute('rx')).toBe('20');
		} finally {
			if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth);
		}
	});

	it('lifts the floating toast stack above the card', () => {
		const toasts = readFileSync(resolve(process.cwd(), 'src/components/MkHataskeyNotificationToasts.vue'), 'utf8');
		expect(toasts.replace(/\s+/g, '')).toContain('bottom:calc(max(20px,env(safe-area-inset-bottom,0px))+var(--hata-connection-card-space,0px));');
	});
});
