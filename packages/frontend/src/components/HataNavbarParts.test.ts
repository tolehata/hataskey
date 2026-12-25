/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref, shallowRef } from 'vue';
import type { Component } from 'vue';
import type { HataskeyTimelineNewNotes } from '@/utility/hataskey-timeline-new-notes.js';
import HataNavbarBusyRing from './HataNavbarBusyRing.vue';
import HataNavbarNewNotes from './HataNavbarNewNotes.vue';
import HataNavbarNotificationRing from './HataNavbarNotificationRing.vue';
import { pendingApiRequestsCount } from '@/utility/misskey-api.js';

vi.mock('@/i18n.js', () => ({ i18n: { ts: {}, tsx: { newNoteRecivedCount: ({ n }: { n: number }) => `${n} new` } } }));
vi.mock('@/utility/misskey-api.js', async () => ({ pendingApiRequestsCount: (await import('vue')).ref(0) }));
vi.mock('@/components/MkNavbarLoadingRing.vue', () => ({ default: { props: ['target', 'active', 'motion'], emits: ['visibleChange'], template: '<i data-loading :data-active="active" @click="$emit(\'visibleChange\', true)"></i>' } }));
vi.mock('@/components/MkNotificationToastRing.vue', () => ({ default: { props: ['target', 'elapsed', 'duration', 'integrated', 'motion'], template: '<i data-ring :data-elapsed="elapsed"></i>' } }));
vi.mock('@/components/MkTimelineNewNotesContent.vue', () => ({ default: { props: ['avatars', 'count', 'text', 'author', 'emojiUrls', 'icon', 'motion', 'compact', 'active'], template: '<b :data-active="active" :data-compact="compact">{{ text }}</b>' } }));

const cleanups: (() => void)[] = [];
beforeEach(() => { pendingApiRequestsCount.value = 0; });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

/** 親が描き直された回数も数える */
function mount(component: Component, props: () => Record<string, unknown>) {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const renders = vi.fn();
	const app = createApp({ render: () => { renders(); return h(component, props()); } });
	app.mount(host);
	const unmount = () => { app.unmount(); host.remove(); };
	cleanups.push(unmount);
	return { host, renders, unmount };
}

test('読み込みの輪は、待ちの有無だけを見て、枠の aria-busy を親を描き直さずに変える', async () => {
	const target = shallowRef<HTMLElement | null>(window.document.createElement('div'));
	const first = target.value!;
	const visible = vi.fn();
	const view = mount(HataNavbarBusyRing, () => ({ target: target.value, motion: true, onVisibleChange: visible }));
	expect(first.getAttribute('aria-busy')).toBe('false');
	pendingApiRequestsCount.value = 2;
	await nextTick();
	expect(first.getAttribute('aria-busy')).toBe('true');
	expect(view.host.querySelector<HTMLElement>('[data-loading]')!.dataset.active).toBe('true');
	expect(view.renders).toHaveBeenCalledTimes(1);
	view.host.querySelector<HTMLElement>('[data-loading]')!.click();
	expect(visible).toHaveBeenCalledExactlyOnceWith(true);
	const second = window.document.createElement('div');
	target.value = second;
	await nextTick();
	expect([first.getAttribute('aria-busy'), second.getAttribute('aria-busy')]).toEqual(['false', 'true']);
	cleanups.pop();
	view.unmount();
	expect(second.getAttribute('aria-busy')).toBe('false');
});

test('通知の輪は 1 秒に 16 回だけ進め、終わりはちょうどの値で閉じる', async () => {
	const elapsed = ref(0);
	const motion = ref(true);
	const view = mount(HataNavbarNotificationRing, () => ({ target: null, motion: motion.value, source: { elapsed, duration: ref(5000) } }));
	const shown = () => Number(view.host.querySelector<HTMLElement>('[data-ring]')!.dataset.elapsed);
	const values = new Set<number>();
	for (let time = 0; time < 1000; time += 1000 / 60) {
		elapsed.value = time;
		await nextTick();
		values.add(shown());
		expect(time - shown()).toBeGreaterThanOrEqual(0);
		expect(time - shown()).toBeLessThan(62.5);
	}
	expect(values.size).toBe(16);
	elapsed.value = 1500;
	await nextTick();
	expect(shown()).toBe(1500);
	elapsed.value = 5000;
	await nextTick();
	expect(shown()).toBe(5000);
	elapsed.value = 100;
	motion.value = false;
	await nextTick();
	expect(shown()).toBe(5000);
});

test('新着の帯は、件数が変わっても親を描き直さず、消える間は中身を残して操作だけを外す', async () => {
	const notice = shallowRef<HataskeyTimelineNewNotes | null>(null);
	const content = shallowRef<HataskeyTimelineNewNotes | null>(null);
	const show = vi.fn();
	const view = mount(HataNavbarNewNotes, () => ({ source: { notice, content }, motion: false, compact: true, onShow: show }));
	const strip = view.host.querySelector<HTMLElement>('[data-navbar-new-notes]')!;
	const button = strip.querySelector('button')!;
	expect(strip.dataset.active).toBe('false');
	expect(strip.getAttribute('aria-hidden')).toBe('true');
	expect(button.disabled).toBe(true);
	expect(strip.querySelector('b')!.dataset.active).toBe('false');

	for (const count of [1, 2]) {
		notice.value = content.value = { count, text: 'text', icon: 'ti', show: vi.fn() };
		await nextTick();
		expect(button.getAttribute('aria-label')).toBe(`${count} new`);
		expect(strip.querySelector('[role="status"]')!.textContent).toBe(`${count} new`);
	}
	expect(view.renders).toHaveBeenCalledTimes(1);
	expect(strip.dataset.active).toBe('true');
	expect(strip.querySelector('b')!.dataset.active).toBe('true');
	button.click();
	expect(show).toHaveBeenCalledOnce();

	notice.value = null;
	await nextTick();
	expect(strip.dataset.active).toBe('false');
	expect(strip.querySelector('b')!.textContent).toBe('text');
	expect(strip.querySelector('[role="status"]')!.textContent).toBe('');
	expect(button.disabled).toBe(true);
	content.value = null;
	await nextTick();
	expect(strip.querySelector('b')!.dataset.active).toBe('false');
});
