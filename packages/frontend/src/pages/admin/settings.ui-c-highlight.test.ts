/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { Locale } from '../../../../../locales/index.js';
import HighlightSettings from './settings.ui-c-highlight.vue';
import HighlightPanel from './ui-c-highlight.vue';
import { configuredHighlight } from '@/ui/chat/highlight.js';
import { i18n } from '@/i18n.js';

const save = vi.hoisted(() => vi.fn());
const load = vi.hoisted(() => vi.fn());
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: load }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/os.js', () => ({ apiWithDialog: save }));
vi.mock('@/utility/hatask-recap-status.js', () => ({ hataskRecapScreenVisible: () => true, loadHataskRecapStatus: vi.fn() }));
vi.mock('@/utility/autocomplete.js', () => ({ Autocomplete: vi.fn() }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/components/settings-redesign/SettingsControlRelated.vue', () => ({ default: () => null }));
vi.mock('@/navbar.js', () => ({ navbarItemDef: { hatabo: { title: 'HATabo', to: '/hatabo' } } }));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@/components/MkFolder.vue', () => ({
	default: defineComponent({
		props: ['defaultOpen', 'canPage'],
		setup: (props, { slots }) => () => h('section', { 'data-inline-open': props.defaultOpen && !props.canPage }, [slots.label?.(), slots.default?.(), slots.footer?.()]),
	}),
}));
vi.mock('@/components/MkSelect.vue', () => ({
	default: defineComponent({
		props: ['items', 'modelValue'],
		emits: ['update:modelValue'],
		setup: (props, { emit, slots }) => () => h('div', [
			slots.label?.(), slots.caption?.(),
			h('select', {
				value: props.modelValue,
				onChange: (ev: Event) => emit('update:modelValue', (ev.target as HTMLSelectElement).value),
			}, props.items.flatMap((group: { items?: unknown[] }) => group.items ?? [group])
				.map((item: { value: string; label: string }) => h('option', { value: item.value }, item.label))),
		]),
	}),
}));

let app: ReturnType<typeof createApp>;
let root: HTMLElement;
const field = () => root.querySelector('textarea')!;
const button = (name: string) => Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === name);
const preview = () => root.querySelector('[dir=auto]')?.textContent;

async function choose(target: string) {
	const select = root.querySelector('select')!;
	select.value = target;
	select.dispatchEvent(new Event('change'));
	await nextTick();
}

async function type(text: string) {
	field().value = text;
	field().dispatchEvent(new Event('input'));
	await nextTick();
}

const start = '2026-12-16T10:00';
const end = '2026-12-27T17:00';
const period = { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };

async function dates(from: string, to: string) {
	const fields = root.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]');
	expect(fields).toHaveLength(2);
	for (const [i, value] of [from, to].entries()) {
		fields[i].value = value;
		fields[i].dispatchEvent(new Event('input'));
	}
	await nextTick();
}

beforeEach(() => {
	save.mockReset().mockResolvedValue(undefined);
	root = window.document.createElement('div');
	app = createApp(HighlightSettings, { initial: { target: 'off', text: '' }, targets: ['off', 'hatask.recap', 'hatask.garden', 'hatabo'] });
	app.directive('adaptive-border', {});
	app.mount(root);
});
afterEach(() => {
	app.unmount();
	configuredHighlight.value = undefined;
});

describe('コンパネの UI C 機能ハイライト', () => {
	it('統合ページのタブで現在の機能・本文・端末の現地時刻を読み込む', async () => {
		app.unmount();
		load.mockResolvedValueOnce({ uiCHighlight: { target: 'hatabo', text: '相談してみよう', ...period }, uiCHighlightTargets: ['off', 'hatabo'] });
		const dirty = vi.fn();
		app = createApp(HighlightPanel, { 'onUpdate:dirty': dirty });
		app.directive('adaptive-border', {});
		app.component('MkLoading', defineComponent({ setup: () => () => h('div') }));
		app.mount(root);
		await vi.waitFor(() => expect(field()?.value).toBe('相談してみよう'));
		expect(load).toHaveBeenCalledExactlyOnceWith('admin/meta');
		expect(root.querySelector('[data-inline-open="true"]')).not.toBeNull();
		expect(root.querySelector('select')!.value).toBe('hatabo');
		expect(Array.from(root.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'), el => el.value)).toEqual([start, end]);
		expect(button(i18n.ts.save)).toBeUndefined();
		await type('変更した文');
		expect(dirty).toHaveBeenLastCalledWith(true);
		button(i18n.ts.discard)!.click();
		await nextTick();
		await nextTick();
		expect(dirty).toHaveBeenLastCalledWith(false);
	});

	it('開始と終了が揃い、順序が正しいときだけ案内を保存できる', async () => {
		await choose('hatabo');
		expect(button(i18n.ts.save)!.disabled).toBe(true);
		await dates(start, '');
		expect(button(i18n.ts.save)!.disabled).toBe(true);
		await dates(start, start);
		expect(button(i18n.ts.save)!.disabled).toBe(true);
		await dates(end, start);
		expect(button(i18n.ts.save)!.disabled).toBe(true);
		expect(root.querySelector('[role=alert]')?.textContent).toBe(i18n.ts._hata._uiC.highlightInvalidPeriod);
		await dates(start, end);
		expect(button(i18n.ts.save)!.disabled).toBe(false);
		expect(save).not.toHaveBeenCalled();
	});

	it('指定した機能だけを選択でき、空欄の案内をプレビューしてから破棄できる', async () => {
		expect(Array.from(root.querySelectorAll('option'), option => option.value)).toEqual(['off', 'hatabo', 'hatask.recap', 'hatask.garden']);
		expect(field()).toBeNull();
		await choose('hatask.recap');
		expect(preview()).toBe(i18n.ts._hata._uiC.recap);
		await choose('hatask.garden');
		expect(preview()).toBe(field().placeholder);
		expect(preview()).toContain(i18n.ts._hata._hatask._catalog.flowers);
		button(i18n.ts.discard)!.click();
		await nextTick();
		expect(field()).toBeNull();
		expect(save).not.toHaveBeenCalled();
	});
	it('吹き出しの上限を文字数で判定し、変更した案内だけを保存できる', async () => {
		await choose('hatabo');
		await dates(start, end);
		await type('\u{1F33B}'.repeat(181));
		expect(button(i18n.ts.save)!.disabled).toBe(true);
		await type('\u{1F33B}'.repeat(180));
		expect(button(i18n.ts.save)!.disabled).toBe(false);
		const text = '<b>依頼の例</b>\n試してみませんか？';
		await type('  ' + text + '  ');
		expect(preview()).toBe(text);
		expect(root.querySelector('b')).toBeNull();
		button(i18n.ts.save)!.click();
		await vi.waitFor(() => expect(button(i18n.ts.save)).toBeUndefined());
		expect(save).toHaveBeenCalledExactlyOnceWith('admin/update-meta', { uiCHighlight: { target: 'hatabo', text, ...period } });
		expect(configuredHighlight.value).toEqual({ target: 'hatabo', text, ...period });
		await choose('off');
		expect(field()).toBeNull();
		button(i18n.ts.save)!.click();
		await vi.waitFor(() => expect(configuredHighlight.value?.target).toBe('off'));
	});
});
