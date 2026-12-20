// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { clamp } from './mold.js';
import { capturePointer } from './input.js';

const span = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const center = (a, b) => ({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });

export function bindBrush(canvas, edit) {
	const fingers = new Map(),
		signal = edit.signal;
	let mode, last;
	const at = (e) => {
		const r = canvas.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};

	function stop(keep = false) {
		if (mode === 'paint') edit.end(keep);
		mode = null;
		last = null;
		edit.showCursor(null);
	}

	function cancel() {
		stop();
		for (const id of fingers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
		fingers.clear();
	}

	// 距離に応じて筆を送る。端末のイベント頻度で盛り上がりが変わらないようにする。
	function stroke(p) {
		if (!p) {
			last = null;
			return;
		}
		if (!last) {
			edit.mark(p);
			last = p;
			return;
		}
		const step = Math.max(0.8, edit.radius * 0.48);
		const d = span(last, p);
		if (d < step) return;
		const dx = ((p.x - last.x) * step) / d,
			dy = ((p.y - last.y) * step) / d;
		for (let i = 1; i <= d / step && i <= 4096; i++) {
			last = { x: last.x + dx, y: last.y + dy };
			edit.mark(last);
		}
	}

	function detach(id, keep = false) {
		// ピンチの片方だけ追跡を失っても、残る指を離すまで筆に戻さない。
		fingers.delete(id);
		if (!fingers.size) stop(keep);
	}

	// 動いていない指の解除通知より先に、別の指の操作が届くことがある。
	function discardLost() {
		for (const id of fingers.keys()) if (!canvas.hasPointerCapture(id)) detach(id);
	}

	function start(e) {
		discardLost();
		if (e.button !== 0 || fingers.size >= 2) return;
		e.preventDefault();
		const p = at(e);
		canvas.focus({ preventScroll: true });
		if (!capturePointer(canvas, e.pointerId)) return;
		fingers.set(e.pointerId, p);
		if (fingers.size === 2) {
			// 二本目が来たら最初の接触も取り消し、指を全部離すまで拡大操作にする。
			stop();
			mode = 'pinch';
			return;
		}
		if (!edit.tool || ['pan', 'orbit'].includes(edit.tool)) {
			mode = 'view';
			return;
		}
		const m = edit.point(p);
		if (!m) {
			mode = 'view';
			return;
		}
		mode = 'paint';
		edit.begin();
		edit.showCursor(p);
		stroke(m);
	}

	function move(e) {
		discardLost();
		const from = fingers.get(e.pointerId),
			to = at(e);
		if (!from) {
			if (!fingers.size && e.pointerType !== 'touch') edit.showCursor(to);
			return;
		}
		fingers.set(e.pointerId, to);
		if (mode === 'pinch' && fingers.size === 2) {
			const peer = [...fingers].find(([id]) => e.pointerId !== id)[1];
			edit.navigate(center(from, peer), center(to, peer), Math.max(4, span(to, peer)) / Math.max(4, span(from, peer)));
		} else if (mode === 'view') edit.navigate(from, to);
		else if (mode === 'paint') {
			edit.showCursor(to);
			stroke(edit.point(to));
		}
	}

	function end(e) {
		if (!fingers.has(e.pointerId)) return;
		if (e.type === 'pointercancel') return cancel();
		detach(e.pointerId, e.type === 'pointerup' && canvas.hasPointerCapture(e.pointerId));
	}

	canvas.addEventListener('pointerdown', start, { signal });
	canvas.addEventListener('pointermove', move, { signal });
	canvas.addEventListener(
		'pointerleave',
		(e) => {
			if (fingers.has(e.pointerId) && !canvas.hasPointerCapture(e.pointerId)) return end(e);
			if (!fingers.size) edit.showCursor(null);
		},
		{ signal },
	);
	for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, end, { signal });
	canvas.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			if (!fingers.size) edit.navigate(at(e), at(e), Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -180, 180) * 0.0022));
		},
		{ signal, passive: false },
	);
	canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
	return {
		cancel,
		get active() {
			return fingers.size > 0;
		},
	};
}
