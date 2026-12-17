/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, shallowRef } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import SetToast from './SetToast.vue';
import type { SettingNotice } from '@/settings/change.js';

vi.mock('@/settings/change.js', () => ({}));

const notice = shallowRef<SettingNotice | null>(null);
const dismiss = vi.fn();
const onError = vi.fn();
let root: HTMLElement;
let unmount: () => void;

beforeEach(() => {
	notice.value = null;
	root = window.document.createElement('div');
	const app = createApp({ render: () => h(SetToast, { notice: notice.value, onDismiss: dismiss }) });
	app.config.errorHandler = onError;
	app.mount(root);
	unmount = () => app.unmount();
});
afterEach(() => {
	unmount();
	vi.clearAllMocks();
});

const region = (role: string) => root.querySelector<HTMLElement>(`[role="${role}"]`)!;
const buttons = (role: string) => [...region(role).querySelectorAll('button')];
/** 名前（aria-label、無ければ中の字） */
const names = (role: string) => buttons(role).map(b => b.getAttribute('aria-label') ?? b.textContent!.trim());

test('保存したら role="status" で知らせ、「元に戻す」を出す', async () => {
	const undo = vi.fn(async () => {});
	notice.value = { id: 1, kind: 'saved', label: 'リノート', undo };
	await nextTick();
	expect(region('status').textContent).toContain('リノート');
	expect(region('status').textContent).toContain('保存しました');
	expect(region('alert').textContent).toBe('');
	expect(names('status')).toEqual(['元に戻す']);
	buttons('status')[0].click();
	expect(undo).toHaveBeenCalledTimes(1);
	expect(dismiss).not.toHaveBeenCalled();
});

test('失敗したら role="alert" で知らせ、「再試行」と「閉じる」を出す', async () => {
	const retry = vi.fn(async () => {});
	notice.value = { id: 1, kind: 'failed', label: 'リノート', retry };
	await nextTick();
	expect(region('alert').textContent).toContain('リノート');
	expect(region('alert').textContent).toContain('保存できませんでした');
	expect(region('status').textContent).toBe('');
	expect(names('alert')).toEqual(['再試行', '閉じる']);
	buttons('alert')[0].click();
	expect(retry).toHaveBeenCalledTimes(1);
	expect(dismiss).not.toHaveBeenCalled();
	buttons('alert')[1].click();
	expect(dismiss).toHaveBeenCalledTimes(1);
});

test('message があれば、それを字で出す', async () => {
	notice.value = { id: 1, kind: 'saved', label: '2件の変更', message: '反映しました' };
	await nextTick();
	expect(region('status').textContent).toContain('反映しました');
	expect(region('status').textContent).not.toContain('保存しました');
	expect(buttons('status')).toHaveLength(0);
	notice.value = { id: 2, kind: 'failed', label: '2件の変更', message: '反映できませんでした' };
	await nextTick();
	expect(region('alert').textContent).toContain('反映できませんでした');
	expect(names('alert')).toEqual(['閉じる']);
});

test('知らせが無い間は何も出さず、読み上げの場所だけを先に置く', () => {
	expect(region('status')).not.toBeNull();
	expect(region('alert')).not.toBeNull();
	expect(root.textContent).toBe('');
	expect(root.querySelectorAll('button')).toHaveLength(0);
});

test('消えていく間にもう一度押しても、誤りにならない', async () => {
	const undo = vi.fn(async () => {});
	notice.value = { id: 1, kind: 'saved', label: 'リノート', undo };
	await nextTick();
	const button = buttons('status')[0];
	notice.value = null;
	await nextTick();
	button.click();
	notice.value = { id: 2, kind: 'failed', label: 'リノート', retry: vi.fn(async () => {}) };
	await nextTick();
	button.click();
	expect(undo).not.toHaveBeenCalled();
	expect(onError).not.toHaveBeenCalled();
});
