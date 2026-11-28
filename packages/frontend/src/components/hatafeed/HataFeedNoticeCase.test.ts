/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { computed, createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import type { HataskeyNotificationToasts } from '@/utility/hataskey-notification-toast.js';
import { createHataskeyNotificationToasts, hataskeyNotificationToastsKey } from '@/utility/hataskey-notification-toast.js';
import HataFeedNoticeCase from './HataFeedNoticeCase.vue';

let context: HataskeyNotificationToasts;
let target: HTMLElement;
let unmount: () => void;
/** シェルが届け出る、お知らせの場所 */
const shellTarget = shallowRef<HTMLElement | null>(null);

async function flush() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

function mount(provided = true) {
	context = createHataskeyNotificationToasts(computed(() => false), computed(() => false));
	context.registerSurface({ active: computed(() => true), target: shellTarget, outline: shellTarget, animations: computed(() => true) });
	target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp(defineComponent({ setup: () => () => h(HataFeedNoticeCase, null, { default: () => h('div', { role: 'tablist' }, 'タブ') }) }));
	if (provided) app.provide(hataskeyNotificationToastsKey, context);
	app.mount(target);
	unmount = () => { app.unmount(); target.remove(); };
}

const outline = () => target.querySelector<HTMLElement>('[data-notice-outline]')!;
const host = () => target.querySelector<HTMLElement>('[data-panel-notice]')!;
const bloom = () => outline().querySelector<HTMLElement>('[aria-hidden="true"]');

beforeEach(() => {
	vi.useFakeTimers();
	shellTarget.value = null;
	vi.spyOn(window.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width: 358, height: 52, top: 0, left: 0, right: 358, bottom: 52, x: 0, y: 0, toJSON: () => ({}) }));
});
afterEach(() => { unmount(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('面の中のお知らせの入れ物', () => {
	test('お知らせの場所はタブと同じ入れ物の中。来ると伸びて光り、消えると縮む', async () => {
		mount();
		expect(outline().querySelector('[role="tablist"]')).not.toBeNull();
		expect(outline().contains(host())).toBe(true);
		shellTarget.value = host();
		await flush();
		expect([outline().dataset.notice, host().style.height]).toEqual(['false', '0px']);
		context.enqueueStatus('書き出しを始めました');
		context.height.value = 80;
		await flush();
		expect([outline().dataset.notice, host().style.height]).toEqual(['true', '80px']);
		expect(bloom()?.querySelectorAll('path').length).toBe(2);
		expect(bloom()?.dataset.leaving).toBe('false');
		context.dismiss(context.items.value[0].id);
		await flush();
		// 消える動きのあいだは、高さを保つ
		expect([bloom()?.dataset.leaving, host().style.height]).toEqual(['true', '80px']);
		await vi.advanceTimersByTimeAsync(550);
		await flush();
		expect([outline().dataset.notice, host().style.height, bloom()]).toEqual(['false', '0px', null]);
	});

	test('低いお知らせでも、シェルの入れ物と同じ高さ（64px）を取る', async () => {
		mount();
		shellTarget.value = host();
		context.enqueueStatus('保存しました');
		context.height.value = 40;
		await flush();
		expect(host().style.height).toBe('64px');
	});

	test('残り時間に合わせて光の線が減る', async () => {
		mount();
		shellTarget.value = host();
		context.enqueueStatus('保存しました', 0);
		await flush();
		const offset = () => Number(bloom()!.querySelector('path')!.style.strokeDashoffset);
		expect(offset()).toBe(100);
		context.tick(2500, new Set());
		await flush();
		expect(offset()).toBe(50);
	});

	test('お知らせが別の場所に出ているときは、何もしない（陽性対照つき）', async () => {
		mount();
		shellTarget.value = window.document.createElement('div');
		context.enqueueStatus('ほかの場所');
		await flush();
		expect(outline().dataset.notice).toBe('false');
		// この場所に移ったら出る・離れたらすぐ消す
		shellTarget.value = host();
		await flush();
		expect(outline().dataset.notice).toBe('true');
		shellTarget.value = window.document.createElement('div');
		await flush();
		expect([outline().dataset.notice, host().style.height]).toEqual(['false', '0px']);
	});

	test('お知らせの仕組みが無いところでも、中身だけ出す', async () => {
		mount(false);
		await flush();
		expect(outline().querySelector('[role="tablist"]')).not.toBeNull();
		expect(outline().dataset.notice).toBe('false');
	});
});
