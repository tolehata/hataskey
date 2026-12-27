/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 通知トーストの札を読み終える前・読めなかったときの動き
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { computed, createApp, h, nextTick, ref } from 'vue';
import type { App } from 'vue';
import type { entities } from 'misskey-js';
import MkHataskeyNotificationToasts from '@/components/MkHataskeyNotificationToasts.vue';
import { createHataskeyNotificationToasts } from '@/utility/hataskey-notification-toast.js';

const card = vi.hoisted(() => ({ value: null as unknown, load: null as unknown as () => Promise<void> }));

vi.mock('@/utility/hataskey-toast-card.js', async () => {
	const { shallowRef } = await import('vue');
	card.value = shallowRef(null);
	return { hataskeyToastCard: card.value, loadHataskeyToastCard: () => card.load() };
});
vi.mock('@/preferences.js', async () => {
	const { ref: r } = await import('vue');
	return { prefer: { s: { animation: false, 'external.disableNotificationToast': false }, r: { animation: r(false), 'external.disableNotificationToast': r(false) } } };
});
vi.mock('@/i18n.js', () => ({ i18n: { ts: { notifications: 'notifications' } } }));
vi.mock('@/components/MkNotificationToastRing.vue', () => ({ default: { render: () => null } }));

const note = (id: string) => ({ id, type: 'test', createdAt: '2026-09-07T00:00:00Z' }) as entities.Notification;
const loadedCard = () => card.value as { value: unknown };
let app: App | undefined;
let now = 0;

beforeEach(() => {
	now = 0;
	loadedCard().value = null;
	vi.useFakeTimers();
	vi.spyOn(performance, 'now').mockImplementation(() => now);
	vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
	vi.stubGlobal('cancelAnimationFrame', vi.fn());
	vi.spyOn(window.document, 'hidden', 'get').mockReturnValue(false);
});
afterEach(() => {
	app?.unmount();
	window.document.body.innerHTML = '';
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function mount() {
	const context = createHataskeyNotificationToasts(computed(() => false), computed(() => ref(false).value));
	app = createApp({ render: () => h(MkHataskeyNotificationToasts, { context }) });
	app.mount(window.document.body.appendChild(window.document.createElement('div')));
	return context;
}

async function pass(ms: number) {
	for (let elapsed = 0; elapsed < ms; elapsed += 250) {
		now += 250;
		await vi.advanceTimersByTimeAsync(250);
	}
}

test('読み終える前に届いた通知は、残り時間を減らさずに待ち、読み終えたら出す', async () => {
	let finish = () => {};
	card.load = vi.fn(() => new Promise<void>(resolve => {
		finish = () => { loadedCard().value = { render: () => h('article') }; resolve(); };
	}));
	const context = mount();
	expect(card.load).toHaveBeenCalled(); // 通知を待たずに読み始める
	context.enqueue(note('early'), 'local', 0);
	await pass(20_000);
	expect(context.items.value).toHaveLength(1);
	expect(context.items.value[0].elapsed).toBe(0);
	expect(window.document.querySelector('article')).toBeNull();
	finish();
	await nextTick();
	await nextTick();
	expect(window.document.querySelector('article')).not.toBeNull();
	await pass(6000);
	expect(context.items.value).toHaveLength(0);
});

test('読めなかったら溜めずに消し、次の通知でもう一度読む', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	card.load = vi.fn(async () => { throw new Error('offline'); });
	const context = mount();
	context.enqueue(note('lost'), 'local', 0);
	await vi.advanceTimersByTimeAsync(0);
	expect(context.items.value).toHaveLength(0);
	card.load = vi.fn(async () => { loadedCard().value = { render: () => h('article') }; });
	context.enqueue(note('next'), 'local', 0);
	await vi.advanceTimersByTimeAsync(0);
	expect(card.load).toHaveBeenCalledOnce();
	expect(window.document.querySelectorAll('article')).toHaveLength(1);
});
