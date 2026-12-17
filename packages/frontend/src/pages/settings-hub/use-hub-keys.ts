/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue';
import type { Ref } from 'vue';

/** 字を打つ所か */
function isEditable(el: Element | null): boolean {
	return el instanceof HTMLElement && (el.isContentEditable || el.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

/**
 * 設定の枠の / と Esc。document で聞くが、この枠の物とみなせるときだけ受ける。
 * - 枠の中に焦点があるとき
 * - 何にも焦点が無いか、設定を開いたリンクに残っているとき。ただし、最後に押したのが枠の外なら受けない。
 *   ウィンドウの中の枠は、本体の画面と一緒に開いているので、中を押すまで受けない
 */
export function useHubKeys(root: Ref<HTMLElement | null>, inWindow: boolean, handlers: {
	onSearch(): void;
	/** 閉じる物があって閉じたら true */
	onEscape(): boolean;
}): void {
	let opener: Element | null = null;
	let near = !inWindow;

	/** 枠か、枠を包む物（設定の region など）。body は、何にも焦点が無いとき */
	function isOurs(el: Element): boolean {
		return root.value != null && (root.value.contains(el) || el.contains(root.value));
	}

	function onPointerdown(ev: PointerEvent): void {
		near = ev.target instanceof Element && root.value?.contains(ev.target) === true;
	}

	function onKeydown(ev: KeyboardEvent): void {
		if (ev.key !== '/' && ev.key !== 'Escape') return;
		if (ev.defaultPrevented || ev.repeat || ev.isComposing || ev.keyCode === 229 || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
		const focused = window.document.activeElement;
		if (!(focused == null || focused === window.document.body || focused === opener ? near : isOurs(focused))) return;
		if (ev.key === '/') {
			// 折りたたんだデッキの列などで、つながったまま見えないことがある
			if (isEditable(focused) || root.value?.checkVisibility?.() === false) return;
			handlers.onSearch();
		} else if (!handlers.onEscape()) {
			return;
		}
		ev.preventDefault();
		// Esc でウィンドウごと閉じない
		ev.stopPropagation();
	}

	function listen(): void {
		opener = window.document.activeElement;
		near = !inWindow;
		// ウィンドウ（MkWindow）より先に受ける。同じ物を 2 度足しても、1 つのまま
		window.document.addEventListener('keydown', onKeydown, true);
		window.document.addEventListener('pointerdown', onPointerdown, true);
	}

	function unlisten(): void {
		window.document.removeEventListener('keydown', onKeydown, true);
		window.document.removeEventListener('pointerdown', onPointerdown, true);
	}

	onMounted(listen);
	onActivated(listen);
	onDeactivated(unlisten);
	onBeforeUnmount(unlisten);
}
