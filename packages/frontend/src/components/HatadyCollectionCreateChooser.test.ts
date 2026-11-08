/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HatadyCollectionCreateChooser from './HatadyCollectionCreateChooser.vue';

const fixture = vi.hoisted(() => ({ close: vi.fn(), finishClose: () => {} }));
vi.mock('@/components/HyDialog.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({
		props: ['title', 'centerTitle', 'anchorElement', 'floating', 'bare'],
		emits: ['close', 'closed'],
		setup(props, { emit, slots, expose }) {
			expose({ close: fixture.close });
			fixture.finishClose = () => emit('closed');
			return () => h('section', { role: 'dialog', 'aria-label': props.title, 'data-anchor-id': props.anchorElement?.id, 'data-floating': String(props.floating === true), 'data-bare': String(props.bare === true) }, [
				h('button', { 'aria-label': '閉じる', onClick: () => emit('close') }, '閉じる'),
				slots.default?.(),
			]);
		},
	}) };
});
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});

const cleanups: Array<() => void> = [];
afterEach(() => {
	cleanups.splice(0).reverse().forEach(cleanup => cleanup());
	fixture.close.mockClear();
	fixture.finishClose = () => {};
});

function mount(anchorElement?: HTMLElement) {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const choose = vi.fn();
	const closed = vi.fn();
	const app = createApp({ render: () => h(HatadyCollectionCreateChooser, { anchorElement, onChoose: choose, onClosed: closed }) });
	app.mount(host);
	let mounted = true;
	const unmount = () => { if (mounted) app.unmount(); mounted = false; };
	cleanups.push(() => { unmount(); host.remove(); });
	const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>('[data-collection-create-grid] button'));
	return { host, choose, closed, buttons, unmount };
}

describe('Hatady collection registration chooser', () => {
	test('anchors the compact panel to its launch control for placement and focus restoration', () => {
		const anchor = window.document.createElement('button');
		anchor.id = 'collection-create-launch';
		window.document.body.append(anchor);
		cleanups.push(() => anchor.remove());
		const view = mount(anchor);
		const dialog = view.host.querySelector('[role="dialog"]');
		expect(dialog?.getAttribute('data-anchor-id')).toBe(anchor.id);
		expect(dialog?.getAttribute('data-floating')).toBe('true');
		expect(dialog?.getAttribute('data-bare')).toBe('false');
	});

	test.each([
		['book', '本'], ['movie', '映画'], ['game', 'ゲーム'], ['work', '作業'],
	])('opens %s only after the chooser closes and ignores repeated choices', async (kind, label) => {
		const view = mount();
		expect(view.host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('作品を登録');
		expect(view.buttons().map(button => button.textContent?.trim())).toEqual(['本', '映画', 'ゲーム', '作業']);
		const button = view.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}を登録"]`)!;
		expect(button.querySelector('i')?.getAttribute('aria-hidden')).toBe('true');
		button.click();
		// A second click before Vue patches disabled must not replace the selected kind.
		view.buttons().find(other => other !== button)!.click();
		expect(fixture.close).toHaveBeenCalledOnce();
		expect(view.choose).not.toHaveBeenCalled();
		expect(view.closed).not.toHaveBeenCalled();
		await nextTick();
		expect(view.buttons().every(item => item.disabled)).toBe(true);
		fixture.finishClose();
		fixture.finishClose();
		expect(view.choose).toHaveBeenCalledExactlyOnceWith(kind);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(view.choose.mock.invocationCallOrder[0]).toBeLessThan(view.closed.mock.invocationCallOrder[0]);
	});

	test('cancels without opening a form and ignores choices during dismissal', () => {
		const view = mount();
		view.host.querySelector<HTMLButtonElement>('button[aria-label="閉じる"]')!.click();
		view.buttons()[0].click();
		fixture.finishClose();
		expect(fixture.close).toHaveBeenCalledOnce();
		expect(view.choose).not.toHaveBeenCalled();
		expect(view.closed).toHaveBeenCalledOnce();
	});

	test('does not open a pending form after the popup owner unmounts', () => {
		const view = mount();
		view.buttons()[0].click();
		const finish = fixture.finishClose;
		view.unmount();
		finish();
		expect(view.choose).not.toHaveBeenCalled();
		expect(view.closed).not.toHaveBeenCalled();
	});
});
