/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, watch } from 'vue';
import type { Ref } from 'vue';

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
	const viewport = window.visualViewport;

	function measure() {
		frame = 0;
		const root = host.value;
		if (!root || !active) return;
		const rect = root.getBoundingClientRect();
		const visual = viewport && Math.abs(viewport.scale - 1) < .01 ? viewport : null;
		const bottom = visual ? Math.max(0, Math.round(rect.bottom - visual.height - visual.offsetTop)) : 0;
		const hiddenTop = visual ? Math.max(0, visual.offsetTop - rect.top) : 0;
		const limit = Math.max(100, Math.floor(rect.height - hiddenTop - bottom - 8));
		root.style.setProperty('--chat-keyboard', bottom + 'px');
		root.style.setProperty('--chat-dock-limit', limit + 'px');
		const panel = dock.value;
		const height = panel?.offsetHeight ?? 0;
		root.style.setProperty('--chat-dock', height + 'px');
		if (panel && panel.scrollHeight > height) {
			const input = window.document.activeElement;
			if (input instanceof HTMLElement && panel.contains(input)) {
				const bounds = panel.getBoundingClientRect();
				const field = input.getBoundingClientRect();
				if (field.bottom > bounds.bottom) panel.scrollTop += field.bottom - bounds.bottom;
				else if (field.top < bounds.top) panel.scrollTop -= bounds.top - field.top;
			}
		}
		if (pinnedToEnd()) end();
	}

	function schedule() {
		if (active && !frame) frame = window.requestAnimationFrame(measure);
	}

	function connect() {
		if (active) return;
		active = true;
		observer = new ResizeObserver(schedule);
		if (host.value) observer.observe(host.value);
		if (dock.value) observer.observe(dock.value);
		viewport?.addEventListener('resize', schedule);
		viewport?.addEventListener('scroll', schedule);
		host.value?.addEventListener('focusin', schedule);
		void nextTick(schedule);
	}

	function disconnect() {
		active = false;
		observer?.disconnect();
		observer = undefined;
		viewport?.removeEventListener('resize', schedule);
		viewport?.removeEventListener('scroll', schedule);
		host.value?.removeEventListener('focusin', schedule);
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
