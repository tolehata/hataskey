/* SPDX-License-Identifier: AGPL-3.0-only */
/* eslint-disable vue/one-component-per-file, vue/require-prop-types -- Lightweight field and button stubs exercise the settings form. */
// 旗鯖fork(2026-11-28 利用者の指示): 花まつりの開催期間と目標数を管理画面から変える。期間が終わったあとでも、延ばして続けられる。
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FestivalScheduleSettings from './settings.festival-schedule.vue';
import type { App } from 'vue';

const api = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@/components/MkButton.vue', () => ({ default: defineComponent({
	setup: (_, { slots }) => () => h('button', slots.default?.()),
}) }));
vi.mock('@/components/MkInput.vue', () => ({ default: defineComponent({
	props: ['type', 'modelValue', 'disabled'], emits: ['update:modelValue'],
	setup: (props, { slots, emit }) => () => h('label', [slots.label?.(), h('input', {
		type: props.type, value: props.modelValue, disabled: props.disabled,
		onInput: (event: Event) => { const input = event.target as HTMLInputElement; emit('update:modelValue', props.type === 'number' ? input.valueAsNumber : input.value); },
	})]),
}) }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const messages = new Proxy({}, { get: (_, key) => String(key) });
	const formatted = new Proxy({}, { get: (_, key) => (args: Record<string, unknown>) => [key, ...Object.values(args)].join(' ') });
	return { i18n: { ts: { save: 'save', saved: 'saved', loading: 'loading', reload: 'reload', _serverSettings: { _hataskFestivalSchedule: messages } }, tsx: { _serverSettings: { _hataskFestivalSchedule: formatted } } } };
})().i18n));

const show = 'admin/hatask/flowers/festival/show';
const update = 'admin/hatask/flowers/festival/update';
const autumn = { id: '2026-autumn', season: 'autumn', goal: 1000, total: 63, startsAt: '2026-09-01T00:00:00.000Z', endsAt: '2026-12-01T00:00:00.000Z', bloomedAt: null, boost: null };
const winter = { id: '2026-winter', season: 'winter', goal: 1000, total: 0, startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-03-01T00:00:00.000Z', bloomedAt: null, boost: null };
const mounts: { app: App; element: HTMLDivElement }[] = [];
const changes: number[] = [];
const localTime = (value: string) => {
	const date = new Date(value);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

async function mount() {
	const app = createApp({ render: () => h(FestivalScheduleSettings, { onChanged: () => changes.push(1) }) });
	const element = window.document.createElement('div');
	window.document.body.append(element);
	app.mount(element);
	mounts.push({ app, element });
	await settle();
	const input = (name: string) => element.querySelector<HTMLInputElement>(`[data-field="${name}"] input`)!;
	const button = (name: string) => element.querySelector<HTMLButtonElement>(`[data-action="${name}"]`)!;
	return {
		element, input, button,
		async edit(name: string, value: string) { input(name).value = value; input(name).dispatchEvent(new Event('input', { bubbles: true })); await settle(); },
		async click(name: string) { button(name).click(); await settle(); },
	};
}

beforeEach(() => { vi.useFakeTimers(); api.mockReset(); changes.length = 0; });
afterEach(() => { for (const { app, element } of mounts.splice(0)) { app.unmount(); element.remove(); } vi.useRealTimers(); });

describe('admin festival schedule', () => {
	it('開催中の祭りの終了を延ばし、目標を10万まで上げられる。さわっていない日時は保存済みの値のまま送る', async () => {
		vi.setSystemTime(new Date('2026-11-12T12:00:00.000Z'));
		api.mockResolvedValueOnce({ ...autumn, resumable: null });
		const view = await mount();
		expect(api).toHaveBeenCalledExactlyOnceWith(show, {});
		expect(view.element.querySelector('[data-current]')?.textContent).toContain('63 1,000');
		expect(view.element.querySelector('[data-ended]')).toBeNull();
		expect([view.input('festivalStart').value, view.input('festivalEnd').value, view.input('festivalGoal').value]).toEqual([localTime(autumn.startsAt), localTime(autumn.endsAt), '1000']);
		expect(view.button('saveSchedule').disabled).toBe(true); // 変えていなければ保存できない

		await view.edit('festivalEnd', localTime('2026-12-20T15:00:00.000Z'));
		await view.edit('festivalGoal', '100000');
		const saved = { ...autumn, endsAt: '2026-12-20T15:00:00.000Z', goal: 100000, resumable: null };
		api.mockResolvedValueOnce(saved);
		await view.click('saveSchedule');
		expect(api).toHaveBeenLastCalledWith(update, { festivalId: autumn.id, startsAt: autumn.startsAt, endsAt: '2026-12-20T15:00:00.000Z', goal: 100000 });
		expect(changes).toEqual([1]);
		expect(view.element.querySelector('[data-saved]')).not.toBeNull();
		expect(view.element.querySelector('[data-current]')?.textContent).toContain('100,000');
	});

	it('目標は集まった数より大きい10万以下の整数だけ、終了は開始より後だけ', async () => {
		vi.setSystemTime(new Date('2026-11-12T12:00:00.000Z'));
		api.mockResolvedValueOnce({ ...autumn, resumable: null });
		const view = await mount();
		for (const invalid of ['63', '62', '100001', '70.5']) {
			await view.edit('festivalGoal', invalid);
			expect([invalid, view.button('saveSchedule').disabled, view.element.querySelector('[data-invalid]')?.textContent]).toEqual([invalid, true, 'invalidGoal']);
		}
		await view.edit('festivalGoal', '64');
		expect(view.button('saveSchedule').disabled).toBe(false); // 陽性対照：正しい値なら押せる
		await view.edit('festivalEnd', localTime(autumn.startsAt));
		expect([view.button('saveSchedule').disabled, view.element.querySelector('[data-invalid]')?.textContent]).toEqual([true, 'invalidPeriod']);
		expect(api).toHaveBeenCalledTimes(1);
	});

	it('期間が終わった祭りでも、終了を延ばして保存できる（終了の知らせを出すだけで、欄は閉じない）', async () => {
		vi.setSystemTime(new Date('2026-11-12T12:00:00.000Z'));
		const ended = { ...autumn, endsAt: '2026-11-10T00:00:00.000Z', resumable: null };
		api.mockResolvedValueOnce(ended);
		const view = await mount();
		expect(view.element.querySelector('[data-ended]')).not.toBeNull();
		await view.edit('festivalEnd', localTime('2026-11-30T00:00:00.000Z'));
		api.mockResolvedValueOnce({ ...ended, endsAt: '2026-11-30T00:00:00.000Z' });
		await view.click('saveSchedule');
		expect(api).toHaveBeenLastCalledWith(update, { festivalId: autumn.id, startsAt: autumn.startsAt, endsAt: '2026-11-30T00:00:00.000Z', goal: 1000 });
		expect(view.element.querySelector('[data-ended]')).toBeNull();
	});

	it('次の季節になったあとでも、満開にならずに終わった前の祭りを選んで続けられる', async () => {
		vi.setSystemTime(new Date('2026-12-05T01:00:00.000Z'));
		api.mockResolvedValueOnce({ ...winter, resumable: autumn });
		const view = await mount();
		expect(view.element.querySelector('[data-resumable]')?.textContent).toContain('63 1,000');
		expect(view.input('festivalEnd').value).toBe(localTime(winter.endsAt)); // はじめは、いまの祭り（冬）
		await view.click('resume');
		expect(view.element.querySelector('[data-resuming]')).not.toBeNull();
		expect([view.input('festivalStart').value, view.input('festivalEnd').value, view.input('festivalGoal').value]).toEqual([localTime(autumn.startsAt), localTime(autumn.endsAt), '1000']);
		expect(view.element.querySelector('[data-ended]')).not.toBeNull();
		// いまの祭りの編集へ戻れる
		await view.click('current');
		expect(view.input('festivalEnd').value).toBe(localTime(winter.endsAt));
		await view.click('resume');

		await view.edit('festivalEnd', localTime('2026-12-20T15:00:00.000Z'));
		// 延ばすと、秋の祭りが「いまの祭り」に戻る
		api.mockResolvedValueOnce({ ...autumn, endsAt: '2026-12-20T15:00:00.000Z', resumable: null });
		await view.click('saveSchedule');
		expect(api).toHaveBeenLastCalledWith(update, { festivalId: autumn.id, startsAt: autumn.startsAt, endsAt: '2026-12-20T15:00:00.000Z', goal: 1000 });
		expect(view.element.querySelector('[data-resuming]')).toBeNull();
		expect(view.element.querySelector('[data-resumable]')).toBeNull();
		expect(view.input('festivalEnd').value).toBe(localTime('2026-12-20T15:00:00.000Z'));
		expect(changes).toEqual([1]);
	});

	it('満開になった祭りは変えられない。保存に失敗したら入力を残して知らせる', async () => {
		vi.setSystemTime(new Date('2026-11-12T12:00:00.000Z'));
		api.mockResolvedValueOnce({ ...autumn, bloomedAt: '2026-11-01T00:00:00.000Z', resumable: null });
		const bloomed = await mount();
		expect(bloomed.element.querySelector('[data-bloomed]')).not.toBeNull();
		expect(bloomed.element.querySelector('[data-action="saveSchedule"]')).toBeNull();

		api.mockResolvedValueOnce({ ...autumn, resumable: null });
		const view = await mount();
		await view.edit('festivalGoal', '2000');
		api.mockRejectedValueOnce({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
		await view.click('saveSchedule');
		expect(view.element.querySelector('[role="alert"]')?.textContent).toBe('closed');
		api.mockRejectedValueOnce(new Error('offline'));
		await view.click('saveSchedule');
		expect(view.element.querySelector('[role="alert"]')?.textContent).toBe('saveFailed');
		expect(view.input('festivalGoal').value).toBe('2000');
		expect(changes).toEqual([]);
	});
});
