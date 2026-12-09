/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'vue';
import Hk3ConnectionBand from './Hk3ConnectionBand.vue';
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
	// 帯（role="status"）だけ 48px の高さを持つ
	Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).getAttribute('role') === 'status' ? 48 : 0; } });
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	connectionStatus.reset();
	window.document.body.innerHTML = '';
	if (offsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight);
	vi.useRealTimers();
});

async function mount(compact = false, onSpace: (space: number) => void = () => {}, focusFallback?: () => HTMLElement | null) {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(Hk3ConnectionBand, { compact, onSpace, focusFallback }) });
	app.mount(root);
	await nextTick();
	return root.querySelector<HTMLElement>('[data-connection-band]')!;
}

async function goDown() {
	connectionStatus.disconnected();
	vi.advanceTimersByTime(10_000);
	await nextTick();
	await nextTick();
}

describe('Hk3ConnectionBand', () => {
	it('opens a band with Lucide icons and an inline sub when down', async () => {
		const band = await mount();
		expect(band.dataset.open).toBe('false');
		await goDown();
		expect(band.dataset.open).toBe('true');
		expect(band.dataset.phase).toBe('down');
		const status = band.querySelector('[role="status"]');
		expect(status?.getAttribute('aria-live')).toBe('polite');
		const down = band.querySelector('[data-copy="down"]');
		expect(down?.textContent).toContain('サーバーから切断されました');
		expect(down?.textContent).toContain('自動で再接続しています…');
		expect(band.querySelector('svg.lucide-unplug')).not.toBeNull();
		expect(band.querySelector('svg.lucide-rotate-cw')).not.toBeNull();
		expect(band.querySelector('svg.lucide-x')).not.toBeNull();
		expect([...band.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))).toEqual(['リロード', '閉じる']);
	});

	it('hides the sub when compact', async () => {
		const band = await mount(true);
		await goDown();
		expect(band.dataset.compact).toBe('true');
		const down = band.querySelector('[data-copy="down"]');
		expect(down?.textContent).toContain('サーバーから切断されました');
		expect(down?.textContent).not.toContain('自動で再接続しています…');
	});

	it('switches to the light band when back', async () => {
		const band = await mount();
		await goDown();
		connectionStatus.connected();
		await nextTick();
		expect(band.dataset.phase).toBe('back');
		expect(band.querySelector('[role="status"]')?.getAttribute('data-back')).toBe('true');
		expect(band.querySelector('svg.lucide-check')).not.toBeNull();
		expect(band.querySelector('[data-copy="back"]')?.textContent).toContain('再接続しました');
		expect([...band.querySelectorAll('button')].every(button => button.disabled)).toBe(true);
	});

	it('keeps the dashed line after closing', async () => {
		const band = await mount();
		await goDown();
		const close = band.querySelectorAll('button')[1];
		close.focus();
		close.click();
		await nextTick();
		expect(band.dataset.open).toBe('false');
		const line = band.querySelector('[data-connection-line]');
		expect(line?.getAttribute('aria-hidden')).toBe('true');
		expect(line?.getAttribute('data-phase')).toBe('dismissed');
		expect(band.contains(window.document.activeElement)).toBe(false);
	});

	it('moves focus to the given fallback (the current tab) after ×, not to body', async () => {
		const tab = window.document.createElement('button');
		tab.type = 'button';
		window.document.body.append(tab);
		const band = await mount(true, () => {}, () => tab);
		await goDown();
		const close = band.querySelectorAll('button')[1];
		close.focus();
		close.click();
		await nextTick();
		expect(window.document.activeElement).toBe(tab);
	});

	it('emits the band height', async () => {
		const spaces: number[] = [];
		await mount(false, space => spaces.push(space));
		await goDown();
		expect(spaces.at(-1)).toBe(48);
		connectionStatus.dismiss();
		await nextTick();
		await nextTick();
		expect(spaces.at(-1)).toBe(0);
	});
});
