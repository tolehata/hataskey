/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { i18n } from '@/i18n.js';

// 旗鯖fork: コンカレントの写しの削除の窓。MkModal は中身をそのまま出す代わりにして、選びと送る値だけを試す。
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['click', 'closed', 'esc'], setup: (_p, { slots, expose }) => { expose({ close: () => {} }); return () => h('div', { 'data-modal': '' }, slots.default?.()); } }) };
});

vi.mock('@/components/MkButton.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ setup: (_p, { slots, attrs }) => () => h('button', { type: 'button', ...attrs }, slots.default?.()) }) };
});

const Dialog = (await import('./ConcrntCopyDeleteDialog.vue')).default;
const copy = i18n.ts._hata._concrnt._copyDelete;
const roots: HTMLElement[] = [];
afterEach(() => { roots.splice(0).forEach(root => root.remove()); });

function mount(props: { kind: 'delete' | 'deleteAndEdit'; connected: boolean; pending?: boolean }) {
	const done = vi.fn();
	const root = window.document.createElement('div');
	window.document.body.append(root);
	roots.push(root);
	createApp(defineComponent({ render: () => h(Dialog, { ...props, onDone: done }) })).mount(root);
	return { root, done };
}

const click = (root: HTMLElement, selector: string) => (root.querySelector(selector) as HTMLElement).click();

describe('ConcrntCopyDeleteDialog', () => {
	test('says plainly that the note was also posted to Concrnt, and selects "delete from both" first', () => {
		const { root } = mount({ kind: 'delete', connected: true });
		expect(root.textContent).toContain('このノートはコンカレントにも同時投稿されています。');
		expect((root.querySelector('[data-choice="both"]') as HTMLInputElement).checked).toBe(true);
		expect((root.querySelector('[data-choice="hataskey"]') as HTMLInputElement).checked).toBe(false);
		expect(root.textContent).toContain('両方から削除');
		expect(root.textContent).toContain('Hataskeyのみ削除');
		expect(root.textContent).toContain('コンカレントの投稿は削除すると元に戻せません');
	});

	test('the delete button sends the selected choice, the cancel button sends cancel', async () => {
		const first = mount({ kind: 'delete', connected: true });
		click(first.root, '[data-concrnt-copy-delete-ok]');
		expect(first.done).toHaveBeenLastCalledWith('both');
		const second = mount({ kind: 'delete', connected: true });
		click(second.root, '[data-choice="hataskey"]');
		await nextTick();
		click(second.root, '[data-concrnt-copy-delete-ok]');
		expect(second.done).toHaveBeenLastCalledWith('hataskey');
		const third = mount({ kind: 'delete', connected: true });
		click(third.root, '[data-concrnt-copy-delete-cancel]');
		expect(third.done).toHaveBeenLastCalledWith('cancel');
	});

	test('delete and edit says the Concrnt post is not edited; plain delete does not', () => {
		expect(mount({ kind: 'deleteAndEdit', connected: true }).root.querySelector('[data-concrnt-copy-delete-edit-note]')!.textContent).toBe(copy.editNote);
		expect(mount({ kind: 'delete', connected: true }).root.querySelector('[data-concrnt-copy-delete-edit-note]')).toBeNull();
	});

	test('not connected: "delete from both" says it will be deleted the next time a connected device opens; hataskey-only does not', async () => {
		const { root } = mount({ kind: 'delete', connected: false });
		expect(root.querySelector('[data-concrnt-copy-delete-offline]')!.textContent).toContain('コンカレントに接続している端末で、次に開いたときに削除します。');
		click(root, '[data-choice="hataskey"]');
		await nextTick();
		expect(root.querySelector('[data-concrnt-copy-delete-offline]')).toBeNull();
		expect(mount({ kind: 'delete', connected: true }).root.querySelector('[data-concrnt-copy-delete-offline]')).toBeNull();
	});

	test('a waiting (not yet sent) post: same dialog, worded as cancelling the post', () => {
		const { root } = mount({ kind: 'delete', connected: false, pending: true });
		expect(root.textContent).toContain(copy.leadWaiting);
		expect(root.textContent).toContain(copy.bothHintWaiting);
		expect(root.querySelector('[data-concrnt-copy-delete-offline]')).toBeNull();
		// Hataskey のみ削除でも、ノートが無くなるので同時投稿は送られない。そのとおりに書く。
		expect(root.textContent).toContain(copy.hataskeyHintWaiting);
		expect(copy.hataskeyHintWaiting).toBe('Hataskeyのノートのみ削除します。ノートが削除されるため、コンカレントへの同時投稿も送信されません。');
	});
});
