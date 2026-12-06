/* SPDX-License-Identifier: AGPL-3.0-only */
/* eslint-disable vue/one-component-per-file, vue/require-prop-types -- Lightweight field and button stubs exercise the settings form. */
import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FestivalBoostSettings from './settings.festival-boost.vue';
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
	return { i18n: { ts: { _serverSettings: { _hataskFestivalBoost: messages } }, tsx: { _serverSettings: { _hataskFestivalBoost: formatted } } } };
})().i18n));

const now = new Date('2026-11-12T12:00:00.000Z');
const show = 'admin/hatask/flowers/festival/show';
const update = 'admin/hatask/flowers/festival/update-boost';
const boost = { multiplier: 3, startsAt: '2026-11-10T11:00:22.000Z', endsAt: '2026-11-16T17:00:29.000Z' };
const season = { id: '2026-autumn', season: 'autumn', goal: 1000, total: 63, startsAt: '2026-09-01T00:00:00.000Z', endsAt: '2026-12-01T00:00:00.000Z', bloomedAt: null, boost: null };
const mounts: { app: App; element: HTMLDivElement }[] = [];
const localTime = (value: string) => {
	const date = new Date(value);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

async function settle() { await Promise.resolve(); await nextTick(); await Promise.resolve(); await nextTick(); }

function requiredControl<T extends Element>(element: Element, selector: string): T {
	const control = element.querySelector<T>(selector);
	if (!control) throw new Error(`Missing control: ${selector}`);
	return control;
}

async function mount() {
	const app = createApp(FestivalBoostSettings);
	const element = window.document.createElement('div');
	window.document.body.append(element);
	app.mount(element);
	mounts.push({ app, element });
	await settle();
	const input = (name: string) => requiredControl<HTMLInputElement>(element, `[data-field="${name}"] input`);
	const button = (name: string) => requiredControl<HTMLButtonElement>(element, `[data-action="${name}"]`);
	return {
		element, input, button,
		async edit(name: string, value: string) { input(name).value = value; input(name).dispatchEvent(new Event('input', { bubbles: true })); await settle(); },
		async click(name: string) { button(name).click(); await settle(); },
	};
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); api.mockReset(); });
afterEach(() => { for (const { app, element } of mounts.splice(0)) { app.unmount(); element.remove(); } vi.useRealTimers(); });

describe('admin festival boost', () => {
	it('saves an immediate boost with the season ID and local input, blocking duplicate submissions', async () => {
		api.mockResolvedValueOnce(season);
		const view = await mount();
		expect(api).toHaveBeenCalledExactlyOnceWith(show, {});
		expect(view.element.querySelector('[data-progress]')?.textContent).toBe('progress 63 1,000');
		expect(view.element.textContent).toContain('seasonPeriod');
		await view.click('now');
		expect(view.input('start').value).toBe(localTime(now.toISOString()));
		await view.edit('end', localTime(boost.endsAt));
		await view.edit('multiplier', '4');
		let finish!: (value: unknown) => void;
		api.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
		await view.click('save');
		expect(view.button('save').disabled).toBe(true);
		await view.click('save');
		const expected = { multiplier: 4, startsAt: now.toISOString(), endsAt: '2026-11-16T17:00:00.000Z' };
		expect(api.mock.calls).toEqual([[show, {}], [update, { festivalId: season.id, boost: expected }]]);
		finish({ ...season, boost: expected }); await settle();
		expect(view.button('clear').disabled).toBe(false);
		expect(view.button('save').disabled).toBe(true);
	});

	it('rejects out-of-season and reversed dates and non-integer or out-of-range multipliers', async () => {
		api.mockResolvedValueOnce(season);
		const view = await mount();
		await view.edit('start', localTime(boost.startsAt));
		for (const end of ['2026-12-02T00:00', '2026-11-01T00:00']) {
			await view.edit('end', end);
			expect(view.button('save').disabled).toBe(true);
		}
		await view.edit('end', localTime(boost.endsAt));
		for (const invalid of ['1', '2.5', '100001']) { await view.edit('multiplier', invalid); expect(view.button('save').disabled).toBe(true); }
		await view.edit('multiplier', '100000');
		expect(view.button('save').disabled).toBe(false);
		expect(api).toHaveBeenCalledTimes(1);
	});

	it('loads existing settings, preserves precision when changing the multiplier, and clears explicitly', async () => {
		api.mockResolvedValueOnce({ ...season, boost });
		const view = await mount();
		expect(view.input('start').value).toBe(localTime(boost.startsAt));
		expect(view.input('end').value).toBe(localTime(boost.endsAt));
		await view.edit('multiplier', '5');
		api.mockResolvedValueOnce({ ...season, boost: { ...boost, multiplier: 5 } });
		await view.click('save');
		expect(api).toHaveBeenLastCalledWith(update, { festivalId: season.id, boost: { ...boost, multiplier: 5 } });
		api.mockResolvedValueOnce(season);
		await view.click('clear');
		expect(api).toHaveBeenLastCalledWith(update, { festivalId: season.id, boost: null });
		expect(view.element.querySelector('[data-action="clear"]')).toBeNull();
	});

	it('retries failed loads and locks stale controls until the new season is loaded', async () => {
		api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...season, boost });
		const view = await mount();
		expect(view.element.querySelector('[role="alert"]')).not.toBeNull();
		expect(view.element.querySelector('[data-action="save"]')).toBeNull();
		await view.click('reload');
		await view.edit('multiplier', '5');
		api.mockRejectedValueOnce(new Error('offline'));
		await view.click('save');
		expect(view.input('multiplier').value).toBe('5');
		expect(view.button('save').disabled).toBe(false);
		api.mockRejectedValueOnce({ code: 'HATASK_FLOWER_FESTIVAL_CLOSED' });
		await view.click('save');
		expect(view.element.querySelector('[data-action="save"]')).toBeNull();
		api.mockResolvedValueOnce({ ...season, bloomedAt: now.toISOString() });
		await view.click('reload');
		expect(view.element.querySelector('[data-action="save"]')).toBeNull();
		expect(view.element.querySelector('[data-action="clear"]')).toBeNull();
	});

	it('stops edits at the season deadline and reloads the current season and its progress', async () => {
		api.mockResolvedValueOnce({ ...season, boost, endsAt: new Date(now.getTime() + 3000).toISOString() });
		const view = await mount();
		await view.edit('multiplier', '7');
		await vi.advanceTimersByTimeAsync(4000);
		await settle();
		expect(view.element.querySelector('[data-action="clear"]')).toBeNull();
		expect(view.element.querySelector('[data-action="save"]')).toBeNull();
		api.mockResolvedValueOnce({ ...season, id: 'next-season', total: 9, goal: 450 });
		await view.click('reload');
		expect(view.input('multiplier').value).toBe('2');
		expect(view.element.querySelector('[data-progress]')?.textContent).toBe('progress 9 450');
		expect(view.button('save').disabled).toBe(true);
	});
});
