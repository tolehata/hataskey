/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computed, createApp, nextTick } from 'vue';
import Common from './common.vue';
import type { App } from 'vue';
import type * as Misskey from 'cherrypick-js';
import { globalEvents } from '@/events.js';
import { pendingApiRequestsCount } from '@/utility/misskey-api.js';
import { createHataskeyNotificationToasts, hataskeyNotificationToastsKey } from '@/utility/hataskey-notification-toast.js';

const state = vi.hoisted(() => ({ cardLoads: 0, renders: 0 }));

vi.mock('@@/js/config.js', () => ({ isSafeMode: false }));
vi.mock('./sw-inject.js', () => ({ swInject: vi.fn() }));
vi.mock('./notification.vue', async () => {
	state.cardLoads++;
	const { defineComponent, h } = await import('vue');
	return { __esModule: true, default: defineComponent({
		props: { notification: { type: Object, required: true } },
		setup: props => () => h('b', { 'data-card': props.notification.id }),
	}) };
});
vi.mock('./stream-indicator.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('./widgets.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('@/ui/_common_/navbar.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkHataskeyNotificationToasts.vue', () => ({ default: { props: ['context'], render: () => null } }));
vi.mock('@/components/MkExternalNotificationToastContainer.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('@/components/concrnt/ConcrntNotificationToasts.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('@/components/MkMascotFloating.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('@/os.js', async () => ({ popups: (await import('vue')).ref([]) }));
vi.mock('@/utility/unison-reload.js', () => ({ unisonReload: vi.fn() }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { removeItem: vi.fn() } }));
vi.mock('@/utility/misskey-api.js', async () => ({ misskeyApi: vi.fn(), pendingApiRequestsCount: (await import('vue')).ref(0) }));
vi.mock('@/utility/sound.js', () => ({ playMisskeySfx: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', isBot: false } }));
vi.mock('@/stream.js', () => ({ useStream: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
// template は描き直すたびに animation を読む。その回数で描き直しを数える
vi.mock('@/preferences.js', () => ({ prefer: { s: {
	get animation() { state.renders++; return false; },
	notificationPosition: 'rightBottom',
	notificationStackAxis: 'vertical',
} } }));
vi.mock('@/events.js', async () => ({ globalEvents: new (await import('eventemitter3')).EventEmitter() }));
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: false } } }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/mascot-store.js', () => ({ announceNotification: vi.fn(), shouldSuppressStandardToast: () => false, loadMascot: vi.fn(), loadDisplaySettings: vi.fn() }));

let app: App | undefined;
let host: HTMLElement;

function mount(props: Record<string, unknown> = {}, withHataskeyToasts = false) {
	app = createApp(Common, props);
	if (withHataskeyToasts) {
		const hidden = computed(() => false);
		app.provide(hataskeyNotificationToastsKey, createHataskeyNotificationToasts(hidden, hidden));
	}
	app.mount(host);
}

beforeEach(() => {
	host = window.document.createElement('div');
	window.document.body.append(host);
	pendingApiRequestsCount.value = 0;
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	globalEvents.removeAllListeners();
	host.remove();
});

describe('通知の札の読み込み', () => {
	// 読み込みは一度きりなので、読まない方を先に確かめる
	test('自前のトーストを持つ Hataskey UI では読まない', async () => {
		mount({}, true);
		await nextTick();
		await new Promise(done => window.setTimeout(done, 0));
		expect(state.cardLoads).toBe(0);
	});

	test('ほかの UI では、通知が届く前から mount の直後に読み始める', async () => {
		mount();
		await vi.waitFor(() => expect(state.cardLoads).toBe(1));
	});

	test('mount の直後に届いた通知も出る', async () => {
		mount();
		globalEvents.emit('clientNotification', { id: 'n1' } as Misskey.entities.Notification);
		await vi.waitFor(() => expect(host.querySelector('[data-card="n1"]')).not.toBeNull());
	});
});

describe('通信中の輪', () => {
	test('出す・出さないが変わったときだけ描き直す', async () => {
		mount();
		await nextTick();
		expect(host.querySelector('#wait')).toBeNull();
		pendingApiRequestsCount.value = 1;
		await nextTick();
		expect(host.querySelector('#wait')).not.toBeNull();
		const renders = state.renders;
		pendingApiRequestsCount.value = 2;
		await nextTick();
		pendingApiRequestsCount.value = 1;
		await nextTick();
		expect(state.renders).toBe(renders);
		pendingApiRequestsCount.value = 0;
		await nextTick();
		expect(host.querySelector('#wait')).toBeNull();
	});

	test('ナビバーに任せる間は、通信が増えても描き直さず、輪も出さない', async () => {
		mount({ loadingIntegrated: true });
		await nextTick();
		const renders = state.renders;
		pendingApiRequestsCount.value = 1;
		await nextTick();
		expect(state.renders).toBe(renders);
		expect(host.querySelector('#wait')).toBeNull();
	});
});
