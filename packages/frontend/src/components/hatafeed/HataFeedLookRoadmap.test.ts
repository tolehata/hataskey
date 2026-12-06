/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api.call }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _notificationGroup: text } } }, tsx: { _hata: { _hatafeed: { _shared: {}, _notificationGroup: {} } } } } };
})().i18n));

import HataFeedLookRoadmap from './HataFeedLookRoadmap.vue';

let cleanup: (() => void) | undefined;
let rows: unknown[] = [];
beforeEach(() => { rows = []; api.call.mockReset().mockImplementation(async (_endpoint: string, params: { query?: string }) => params.query ? [] : rows); });
afterEach(() => { cleanup?.(); cleanup = undefined; vi.useRealTimers(); });

async function settle() { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(plain = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataFeedLookRoadmap, { projectId: 'p', active: true, canAdd: false, plain }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await settle();
	return target;
}

describe('HataFeed roadmap (new design)', () => {
	// 利用者の指示（2026-11-25）：予定がまだ無いときは、犬と「?」を文の上に出す
	test.each([false, true])('予定がまだ無いとき（スマホの面 %s）：犬と「?」、その下に文', async plain => {
		const target = await mount(plain);
		const empty = target.querySelector<HTMLElement>('[role="status"]')!;
		expect([...empty.children].map(el => el.tagName)).toEqual(['SPAN', 'SPAN']);
		expect([...empty.children[0].querySelectorAll('i')].map(el => el.className)).toEqual(['ti ti-dog', 'ti ti-question-mark']);
		expect(empty.children[0].getAttribute('aria-hidden')).toBe('true');
		expect(empty.children[1].textContent).toBe('公開中の予定はまだありません');
	});

	test('探して見つからないときは文だけ。予定があれば、空の表示は出さない（陽性対照）', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		rows = [{ id: 'i1', number: 1, title: '予定', status: 'planned', category: 'improvement', agreementsCount: 0 }];
		const target = await mount();
		expect(target.querySelector('[role="status"]')).toBeNull();
		expect(target.textContent).toContain('予定');
		target.querySelector<HTMLButtonElement>('button[aria-label="ロードマップを検索"]')!.click();
		await settle();
		const input = target.querySelector<HTMLInputElement>('input[type="search"]')!;
		input.value = '無い言葉';
		input.dispatchEvent(new Event('input'));
		await settle();
		vi.advanceTimersByTime(1000);
		await settle();
		const empty = target.querySelector<HTMLElement>('[role="status"]')!;
		expect(empty.textContent?.trim()).toBe('見つかりませんでした');
		expect(empty.querySelector('i')).toBeNull();
	});
});
