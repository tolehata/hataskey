/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 操作中は時刻だけを更新する。画面が隠れたときや層を開いたときはタイマーを止め、
// 戻ったら最初から待つ。メニューをキーで閉じたときも、元のボタンにいる間は待ち続ける。
const idleMs = 15_000;

export function waitForRoofTour(ready: () => boolean, start: () => void) {
	const held = new Set<number>();
	let keyboard = false;
	let last = Date.now();
	let timer: number | undefined;
	const touch = () => { last = Date.now(); };
	const reset = () => { held.clear(); schedule(); };
	const press = (event: PointerEvent) => { keyboard = false; held.add(event.pointerId); touch(); };
	const release = (event: PointerEvent) => { held.delete(event.pointerId); touch(); };
	const key = () => { keyboard = true; touch(); };

	function schedule() {
		window.clearTimeout(timer);
		touch();
		if (!window.document.hidden && ready()) timer = window.setTimeout(check, idleMs);
	}

	function check() {
		if (window.document.hidden || !ready()) return;
		const remaining = idleMs - (Date.now() - last);
		if (remaining > 0) {
			timer = window.setTimeout(check, Math.min(idleMs, remaining));
			return;
		}
		schedule();
		const active = window.document.activeElement;
		if (held.size || (keyboard && active && active !== window.document.body && active !== window.document.documentElement)) return;
		if (active?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
		start();
	}

	const events = ['pointermove', 'wheel', 'focusin', 'focusout', 'input'] as const;
	for (const name of events) window.addEventListener(name, touch, { capture: true, passive: true });
	window.addEventListener('keydown', key, true);
	window.addEventListener('pointerdown', press, true);
	window.addEventListener('pointerup', release, true);
	window.addEventListener('pointercancel', release, true);
	window.document.addEventListener('visibilitychange', reset);
	window.addEventListener('blur', reset);
	window.addEventListener('focus', touch);
	schedule();

	function dispose() {
		window.clearTimeout(timer);
		for (const name of events) window.removeEventListener(name, touch, true);
		window.removeEventListener('keydown', key, true);
		window.removeEventListener('pointerdown', press, true);
		window.removeEventListener('pointerup', release, true);
		window.removeEventListener('pointercancel', release, true);
		window.document.removeEventListener('visibilitychange', reset);
		window.removeEventListener('blur', reset);
		window.removeEventListener('focus', touch);
	}

	return { schedule, dispose };
}
