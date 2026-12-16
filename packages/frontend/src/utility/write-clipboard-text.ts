/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// HTTP でプライベートネットワークから開く場合など、Clipboard API が使えない環境にも対応する。
// クリック時に同期で選択できるよう、非対応の場合は await を挟まない。
export async function writeClipboardText(text: string): Promise<void> {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return;
		}
	} catch {
		// WebView などでは API が存在しても書き込めない場合がある。
	}
	const doc = window.document;
	if (typeof doc.execCommand !== 'function') throw new Error('Clipboard unavailable');
	const focus = doc.activeElement;
	const input = focus instanceof HTMLTextAreaElement || focus instanceof HTMLInputElement ? focus : null;
	const start = input?.selectionStart;
	const end = input?.selectionEnd;
	const direction = input?.selectionDirection;
	const selection = window.getSelection();
	const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
	const field = doc.createElement('textarea');
	field.value = text;
	field.readOnly = true;
	field.tabIndex = -1;
	field.style.cssText = 'position:fixed;inset:0 auto auto 0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;user-select:text;';
	(doc.querySelector('dialog[open]') ?? doc.body).appendChild(field);
	// WebKit が選択範囲から空の文字列を生成する場合にも、平文を明示して渡す。
	const onCopy = (event: ClipboardEvent) => {
		if (doc.activeElement !== field || !event.clipboardData) return;
		event.clipboardData.setData('text/plain', text);
		event.preventDefault();
	};
	doc.addEventListener('copy', onCopy, true);
	try {
		field.focus({ preventScroll: true });
		field.select();
		field.setSelectionRange(0, text.length);
		if (!doc.execCommand('copy')) throw new Error('Copy failed');
	} finally {
		doc.removeEventListener('copy', onCopy, true);
		field.remove();
		if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
		if (input && start != null && end != null) input.setSelectionRange(start, end, direction ?? undefined);
		else if (selection) {
			selection.removeAllRanges();
			for (const range of ranges) selection.addRange(range);
		}
	}
}
