/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import HyCapsule from './HyCapsule.vue';

vi.mock('@/preferences.js', async () => {
	const { ref: state } = await import('vue');
	return { prefer: { r: { animation: state(true) } } };
});

const cleanups: Array<() => void> = [];
const options = [
	{ value: 'mine', label: '自分の記録', icon: 'ti ti-user' },
	{ value: 'recent', label: 'みんな', icon: 'ti ti-users' },
	{ value: 'following', label: 'フォロー中', icon: 'ti ti-user-check' },
];

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
	vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(() => ({
		cancel: vi.fn(), finished: new Promise(() => {}),
	}) as unknown as Animation);
});
afterEach(() => {
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

async function mountCapsule() {
	const target = window.document.createElement('main');
	window.document.body.append(target);
	const selected = ref('mine');
	const app = createApp({ render: () => h('section', [
		h('h1', '日々の記録'),
		h(HyCapsule, { modelValue: selected.value, options, label: '記録の範囲', 'onUpdate:modelValue': value => { selected.value = value; } }),
		h('article', { 'data-content': '' }, `記録 ${selected.value}`),
	]) });
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await nextTick();
	return { target, selected };
}

describe('capsule selection', () => {
	test('switching in both directions keeps only the selected label and preserves every accessible name', async () => {
		const { target } = await mountCapsule();
		for (const value of ['recent', 'following', 'mine']) {
			const label = options.find(option => option.value === value)!.label;
			target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
			await nextTick();
			const buttons = Array.from(target.querySelectorAll('button'));
			expect(buttons.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent)).toEqual([label]);
			expect(buttons.filter(button => button.getAttribute('data-active') === 'false').every(button => !button.textContent)).toBe(true);
			expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(options.map(option => option.label));
		}
	});
});
