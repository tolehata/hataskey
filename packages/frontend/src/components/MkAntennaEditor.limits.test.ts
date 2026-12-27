/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ api: vi.fn(), alert: vi.fn() }));
vi.mock('@/os.js', () => ({ apiWithDialog: mocks.api, alert: mocks.alert }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => []) }));
vi.mock('@/preferences.js', () => ({ prefer: { s: {} } }));
vi.mock('@/i18n.js', () => {
	const tsx = new Proxy({}, { get: (_, key) => (args: object) => `${String(key)} ${JSON.stringify(args)}` });
	return { i18n: {
		ts: {
			save: 'Save', users: 'Users', antennaKeywords: 'Keywords', antennaExcludeKeywords: 'Exclude',
			_antennaSources: {}, _antennaLimits: { exceeded: 'exceeded' },
		},
		tsx: { _antennaLimits: tsx },
	} };
});
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkSelect.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: defineComponent({
	props: ['modelValue'],
	emits: ['update:modelValue'],
	setup: (props, { slots, emit }) => () => h('div', { 'data-field': '' }, [
		h('b', slots.label?.()),
		h('textarea', { value: props.modelValue, onInput: (ev: Event) => emit('update:modelValue', (ev.target as HTMLTextAreaElement).value) }),
		h('small', slots.caption?.()),
	]),
}) }));

import MkAntennaEditor from './MkAntennaEditor.vue';

let cleanup = () => {};
beforeEach(() => { mocks.api.mockReset().mockResolvedValue({}); mocks.alert.mockReset(); });
afterEach(() => cleanup());

const groups = (count: number) => Array.from({ length: count }, (_, i) => [`word${i}`]);

async function mount(antenna: object) {
	const host = window.document.body.appendChild(window.document.createElement('div'));
	const app = createApp({ render: () => h(MkAntennaEditor, { antenna }) });
	app.directive('tooltip', {});
	app.mount(host);
	cleanup = () => { app.unmount(); host.remove(); };
	await nextTick();
	const field = (label: string) => [...host.querySelectorAll<HTMLElement>('[data-field]')].find(x => x.querySelector('b')!.textContent === label)!;
	return {
		field,
		async input(label: string, value: string) {
			const textarea = field(label).querySelector('textarea')!;
			textarea.value = value;
			textarea.dispatchEvent(new Event('input'));
			await nextTick();
		},
		async save() {
			[...host.querySelectorAll('button')].find(x => x.textContent!.trim() === 'Save')!.click();
			await nextTick();
		},
	};
}

test('上限を欄の説明に出し、超えていれば、送らずに欄と数を示す', async () => {
	const view = await mount({ src: 'users', keywords: groups(120), excludeKeywords: [['x'.repeat(200)]] });
	expect(view.field('Users').textContent).toContain('users {"max":"1,000"}');
	expect(view.field('Keywords').textContent).toContain('keywords {"lines":"100","words":"16","length":"128"}');
	expect(view.field('Exclude').textContent).toContain('keywords {"lines":"100"');
	await view.save();
	expect(mocks.api).not.toHaveBeenCalled();
	expect(mocks.alert).toHaveBeenCalledWith({ type: 'warning', title: 'exceeded', text: [
		'tooManyLines {"field":"Keywords","count":"120","max":"100"}',
		'tooLong {"field":"Exclude","line":"1","count":"200","max":"128"}',
	].join('\n') });
	await view.input('Keywords', 'a b');
	await view.input('Exclude', '');
	await view.save();
	expect(mocks.api).toHaveBeenCalledWith('antennas/create', expect.objectContaining({ keywords: [['a', 'b']], excludeKeywords: [['']] }));
});

test('上限を設ける前に保存したアンテナは、超えた欄を変えなければ、その欄を送らずに保存できる', async () => {
	const view = await mount({ id: 'old', keywords: groups(120), excludeKeywords: [['no']] });
	await view.input('Exclude', 'no more');
	await view.save();
	expect(mocks.alert).not.toHaveBeenCalled();
	const [endpoint, params] = mocks.api.mock.calls[0];
	expect(endpoint).toBe('antennas/update');
	expect(params).toMatchObject({ antennaId: 'old', excludeKeywords: [['no', 'more']] });
	expect(params.keywords).toBeUndefined();
	expect(params.users).toEqual(['']);

	// 変えたときは、上限に収めるまで保存しない
	mocks.api.mockClear();
	await view.input('Keywords', groups(119).join('\n'));
	await view.save();
	expect(mocks.api).not.toHaveBeenCalled();
	expect(mocks.alert).toHaveBeenCalledTimes(1);
	await view.input('Keywords', groups(100).join('\n'));
	await view.save();
	expect(mocks.api.mock.calls[0][1].keywords).toHaveLength(100);
});
