/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeClipboardText } from './write-clipboard-text.js';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('テキストのコピー', () => {
	it.each([true, false])('Clipboard API がないときは選択コピーを試み、成功時だけ完了にする (%s)', async supported => {
		const input = window.document.createElement('textarea');
		window.document.body.append(input);
		input.value = '書きかけ';
		input.focus();
		input.setSelectionRange(1, 3);
		const copy = vi.fn((command: string) => command === 'copy' && (window.document.activeElement as HTMLTextAreaElement).value === '二行の\n本文' && supported);
		const previous = Object.getOwnPropertyDescriptor(window.document, 'execCommand');
		Object.defineProperty(window.document, 'execCommand', { configurable: true, value: copy });
		vi.stubGlobal('navigator', {});
		try {
			const writing = writeClipboardText('二行の\n本文');
			if (supported) await writing;
			else await expect(writing).rejects.toThrow('Copy failed');
			expect(copy).toHaveBeenCalledWith('copy');
			expect(window.document.activeElement).toBe(input);
			expect([input.selectionStart, input.selectionEnd, input.value]).toEqual([1, 3, '書きかけ']);
			expect(window.document.body.querySelectorAll('textarea')).toHaveLength(1);
		} finally {
			input.remove();
			vi.unstubAllGlobals();
			if (previous) Object.defineProperty(window.document, 'execCommand', previous);
			else Reflect.deleteProperty(window.document, 'execCommand');
		}
	});
	it('ブラウザが copy イベントを発火した時は平文を渡し、次のコピーには干渉しない', async () => {
		const previous = Object.getOwnPropertyDescriptor(window.document, 'execCommand');
		const setData = vi.fn();
		const copy = () => {
			const event = new Event('copy', { bubbles: true, cancelable: true });
			Object.defineProperty(event, 'clipboardData', { value: { setData } });
			return !window.document.activeElement!.dispatchEvent(event);
		};
		Object.defineProperty(window.document, 'execCommand', { configurable: true, value: copy });
		vi.spyOn(window.navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Denied'));
		try {
			await writeClipboardText('二行の\n本文');
			expect(setData).toHaveBeenCalledWith('text/plain', '二行の\n本文');
			expect(copy()).toBe(false);
			expect(setData).toHaveBeenCalledOnce();
		} finally {
			if (previous) Object.defineProperty(window.document, 'execCommand', previous);
			else Reflect.deleteProperty(window.document, 'execCommand');
		}
	});
});
