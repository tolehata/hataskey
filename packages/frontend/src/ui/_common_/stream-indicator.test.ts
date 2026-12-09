/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'vue';
import StreamIndicator from './stream-indicator.vue';
import { connectionHosts, connectionStatus } from '@/utility/connection-status.js';
import { globalEvents } from '@/events.js';
import { prefer } from '@/preferences.js';

const mocks = vi.hoisted(() => ({
	store: { s: { realtimeMode: true } },
	handlers: new Map<string, () => void>(),
	on: null as null | ReturnType<typeof import('vitest').vi.fn>,
}));

vi.mock('@/store.js', () => ({ store: mocks.store }));
vi.mock('@/preferences.js', async () => {
	const { reactive, ref } = await import('vue');
	const r = { animation: ref(true), serverDisconnectedBehavior: ref('quiet'), requireRefreshBehavior: ref('quiet') };
	const s = reactive({
		get animation() { return r.animation.value; },
		get serverDisconnectedBehavior() { return r.serverDisconnectedBehavior.value; },
		get requireRefreshBehavior() { return r.requireRefreshBehavior.value; },
	});
	return { prefer: { s, r } };
});
vi.mock('@/i18n.js', () => ({ i18n: { ts: { disconnectedFromServer: 'サーバーから切断されました', reload: 'リロード', doNothing: 'なにもしない', reloadToApplySetting2: '設定を反映するにはリロード' } } }));
vi.mock('@/os.js', () => ({ claimZIndex: () => 3000000 }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button type="button"><slot/></button>' } }));
vi.mock('@/stream.js', () => ({
	useStream: () => ({
		on: mocks.on,
		off: vi.fn((type: string) => { mocks.handlers.delete(type); }),
	}),
}));

let app: App | undefined;
const releases: (() => void)[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	mocks.store.s.realtimeMode = true;
	mocks.handlers.clear();
	mocks.on = vi.fn((type: string, fn: () => void) => { mocks.handlers.set(type, fn); });
	prefer.r.serverDisconnectedBehavior.value = 'quiet';
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	for (const release of releases.splice(0)) release();
	connectionStatus.reset();
	window.document.body.innerHTML = '';
	vi.useRealTimers();
});

async function mount() {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h(StreamIndicator) });
	app.mount(root);
	await nextTick();
	return root;
}

async function goDown() {
	mocks.handlers.get('_disconnected_')?.();
	vi.advanceTimersByTime(10_000);
	await nextTick();
}

describe('stream-indicator', () => {
	it('shows the old board only when no host owns the status', async () => {
		const root = await mount();
		await goDown();
		expect(root.textContent).toContain('サーバーから切断されました');
		releases.push(connectionHosts.register({ kind: 'page', active: ref(true) }));
		await nextTick();
		expect(root.textContent).not.toContain('サーバーから切断されました');
	});

	it('dismisses the old board on click', async () => {
		const root = await mount();
		await goDown();
		const board = [...root.querySelectorAll('div')].find(el => el.textContent?.includes('サーバーから切断されました') && el.querySelector('button'));
		board?.click();
		expect(connectionStatus.phase.value).toBe('dismissed');
	});

	it('resets when the setting leaves quiet', async () => {
		await mount();
		await goDown();
		expect(connectionStatus.phase.value).toBe('down');
		prefer.r.serverDisconnectedBehavior.value = 'dialog';
		await nextTick();
		expect(connectionStatus.phase.value).toBe('idle');
	});

	it('binds to the stream only in realtime mode', async () => {
		mocks.store.s.realtimeMode = false;
		await mount();
		expect(mocks.on).not.toHaveBeenCalled();
	});

	it('keeps the reload-to-apply board as it is', async () => {
		const root = await mount();
		globalEvents.emit('hasRequireRefresh', true);
		await nextTick();
		expect(root.textContent).toContain('設定を反映するにはリロード');
	});
});
