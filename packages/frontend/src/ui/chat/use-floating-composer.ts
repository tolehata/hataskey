/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, watch } from 'vue';
import type { Ref } from 'vue';

/** キーボードが出入りする動きの長さ（iOS・Android とも 0.5 秒ほど）に余裕を足した時間 */
const settleTime = 700;

// 最後の一件だけを入力欄の上まで引き上げる。読み返しているときは入力欄の裏までスクロールできる。
export function useFloatingComposer(
	host: Ref<HTMLElement | null>,
	dock: Ref<HTMLElement | null>,
	pinnedToEnd: () => boolean,
	end: () => void,
) {
	let observer: ResizeObserver | undefined;
	let frame = 0;
	let active = false;
	let settleUntil = 0;
	let nudged = false;
	let poll: number | undefined;
	const viewport = window.visualViewport;

	function put(root: HTMLElement, key: string, value: number) {
		const text = value + 'px';
		if (root.style.getPropertyValue(key) === text) return false;
		root.style.setProperty(key, text);
		return true;
	}

	// キーボードで隠れている高さ。拡大表示中は見えている範囲が狭まるため、拡大の分を除いてからキーボードの有無を判断する。
	function keyboardOverlap(rect: DOMRect) {
		if (!viewport) return 0;
		if (Math.abs(viewport.scale - 1) < .01) return Math.max(0, Math.round(rect.bottom - viewport.height - viewport.offsetTop));
		const layout = window.document.documentElement.clientHeight;
		const keyboard = layout - viewport.height * viewport.scale;
		return keyboard > 100 ? Math.max(0, Math.round(rect.bottom - layout + keyboard)) : 0;
	}

	function measure() {
		frame = 0;
		const root = host.value;
		if (!root || !active) return;
		const rect = root.getBoundingClientRect();
		const visual = viewport && Math.abs(viewport.scale - 1) < .01 ? viewport : null;
		const bottom = keyboardOverlap(rect);
		const hiddenTop = visual ? Math.max(0, visual.offsetTop - rect.top) : 0;
		const limit = Math.max(100, Math.floor(rect.height - hiddenTop - bottom - 8));
		// 値が同じときは書き込まず、見張っている間も余計な再計算を起こさない。
		let changed = put(root, '--chat-keyboard', bottom);
		changed = put(root, '--chat-dock-limit', limit) || changed;
		const panel = dock.value;
		const height = panel?.offsetHeight ?? 0;
		changed = put(root, '--chat-dock', height) || changed;
		if (panel && panel.scrollHeight > height) {
			const input = window.document.activeElement;
			if (input instanceof HTMLElement && panel.contains(input)) {
				const bounds = panel.getBoundingClientRect();
				// 本文だけでなく、下の操作の列（送るボタン）まで見えるようにする。
				const pill = input.closest('[data-composer-pill]')?.getBoundingClientRect();
				const field = pill && pill.height <= bounds.height ? pill : input.getBoundingClientRect();
				if (field.bottom > bounds.bottom) panel.scrollTop += field.bottom - bounds.bottom;
				else if (field.top < bounds.top) panel.scrollTop -= bounds.top - field.top;
			}
		}
		if ((changed || nudged) && pinnedToEnd()) end();
		nudged = false;
		// キーボードの出入りが終わるまで測り続ける。途中の高さのまま止めない。
		if (window.performance.now() < settleUntil) request();
	}

	function request() {
		if (active && !frame) frame = window.requestAnimationFrame(measure);
	}

	function schedule() {
		settleUntil = window.performance.now() + settleTime;
		nudged = true;
		request();
	}

	// iOS は画面を送ってから visualViewport の通知を省くことがある。入力している間だけ、位置のずれを定期的に確かめる。
	function focusChanged() {
		schedule();
		window.clearInterval(poll);
		poll = undefined;
		if (viewport && dock.value?.contains(window.document.activeElement)) poll = window.setInterval(request, 250);
	}

	function focusLeft() {
		window.clearInterval(poll);
		poll = undefined;
		schedule();
	}

	function connect() {
		if (active) return;
		active = true;
		observer = new ResizeObserver(schedule);
		if (host.value) observer.observe(host.value);
		if (dock.value) observer.observe(dock.value);
		viewport?.addEventListener('resize', schedule);
		viewport?.addEventListener('scroll', schedule);
		window.addEventListener('scroll', schedule, { passive: true });
		window.addEventListener('resize', schedule);
		window.addEventListener('pageshow', schedule);
		host.value?.addEventListener('focusin', focusChanged);
		host.value?.addEventListener('focusout', focusLeft);
		void nextTick(schedule);
	}

	function disconnect() {
		active = false;
		observer?.disconnect();
		observer = undefined;
		viewport?.removeEventListener('resize', schedule);
		viewport?.removeEventListener('scroll', schedule);
		window.removeEventListener('scroll', schedule);
		window.removeEventListener('resize', schedule);
		window.removeEventListener('pageshow', schedule);
		host.value?.removeEventListener('focusin', focusChanged);
		host.value?.removeEventListener('focusout', focusLeft);
		window.clearInterval(poll);
		poll = undefined;
		window.cancelAnimationFrame(frame);
		frame = 0;
	}

	watch(dock, (current, previous) => {
		if (previous) observer?.unobserve(previous);
		if (current) observer?.observe(current);
		schedule();
	}, { flush: 'post' });
	onMounted(connect);
	onActivated(connect);
	onDeactivated(disconnect);
	onBeforeUnmount(disconnect);
}
