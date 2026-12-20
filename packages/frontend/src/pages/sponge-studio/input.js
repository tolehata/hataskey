// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { clamp } from './mold.js';
const distance = (x, y) => Math.hypot(x, y);
const gap = (a, b) => distance(a.x - b.x, a.y - b.y);
const subtract = (a, b) => a.map((x, i) => x - b[i]);

// 中断済みの指では例外にならず、追跡も始まらない場合がある。
export function capturePointer(canvas, id) {
	try {
		canvas.setPointerCapture(id);
		return canvas.hasPointerCapture(id);
	} catch {
		return false;
	}
}

export function throwVelocity(hand, t, inside) {
	const history = hand.history;
	if (!inside || !history.length || t - history.at(-1).t > 74) return null;
	const from = history.find((sample) => sample.t >= t - 120);
	if (!from || t - from.t < 8) return null;
	const travel = subtract(hand.p, from.p);
	const v = travel.map((x) => (x * 1000) / (t - from.t));
	const speed = Math.hypot(...v);
	if (speed < 2.25 || Math.hypot(...travel) < 0.15) return null;
	const scale = Math.min(1, 17 / speed);
	return [v[0] * scale, v[1] * scale, clamp(v[2] * scale + speed * 0.29, 1.3, 8.8)];
}

// 見えている向きで、切れ目の少しずつ両側にある二点を選ぶ。
// 投影された局所の格子を使えば、裏返した型でも指の向きに裂ける。
export function assist(world, scene, hit, dx, dy) {
	const c = world.cols[hit.id];
	const split = [(hit.u - 0.5) * world.mold.sx, (0.5 - hit.v) * world.mold.sy];
	const origin = scene.project(world.position(c.id, hit.layer));
	const scale = gap(origin, scene.project(world.position(c.id, hit.layer).map((x, i) => x + (i ? 0 : 1))));
	const len = distance(dx, dy);
	if (len < 0.01) return null;
	const side = (sign) => {
		let id = null,
			best = Infinity;
		for (const d of world.cols) if (d.part === c.part) {
				const r = distance(d.x - split[0], d.y - split[1]);
				if (r > 1.31 || r < 0.033) continue;
				const p = scene.project(world.position(d.id, hit.layer));
				const u = p.x - origin.x,
					v = p.y - origin.y;
				const along = (sign * (dx * u + dy * v)) / len;
				if (along <= 0) continue;
				const across = Math.abs(dx * v - dy * u) / len;
				const score =
					Math.abs(r - 0.47) +
					(2.3 * across) / Math.max(scale * 0.35, distance(u, v)) +
					0.16 * Math.abs(along / Math.max(1, scale) - 0.45);
				if (score < best) {
					id = d.id;
					best = score;
				}
			}
		return id;
	};
	const left = side(-1),
		right = side(1);
	return left !== null && right !== null ? { left, right, split } : null;
}

export function centerPieces(world) {
	world.cancel();
	// 型の配置に合わせて切れ端を並べ直す。接合、水量、厚み、色は変えない。
	const offset = new Map();
	for (const p of world.pieces()) {
		let x = 0,
			y = 0;
		for (const id of p.cols) {
			x += world.cols[id].x;
			y += world.cols[id].y;
		}
		const k = 0.114 / Math.max(0.6, distance(x, y));
		offset.set(p.id, world.cuts.length ? [x * k, y * k] : [0, 0]);
	}
	for (const n of world.nodes) {
		const [x, y] = offset.get(n.col.part);
		n.x = n.px = n.rx + x;
		n.y = n.py = n.ry + y;
		n.z = n.pz = n.rz + 0.012;
		n.col.press = n.col.load = 0;
	}
	world.fibres.length = 0;
}

function movement(scene, hand, dx, dy, wipe = false) {
	const { point } = hand.hit,
		x = hand.origin.x + dx,
		y = hand.origin.y + dy;
	const flat = scene.unproject(x, y, point);
	if (wipe) {
		// 接地していた面を手で滑らせる。速く放した際の投げ上げは解放時に加える。
		const plane = scene.plane(x, y, point[2]);
		if (plane) return [
				clamp(plane[0] - point[0], -6, 6),
				clamp(plane[1] - point[1], -6, 6),
				-Math.min(0.126, 0.2 * distance(plane[0] - point[0], plane[1] - point[1])),
			];
	}
	// 横に運ぶ間は少し持ち上げる。水平線付近では水平面と交わらないので
	// 画面に平行な面に寄せる。いずれの点も同じ射線上にある。
	const h = Math.min(1, distance(dx, dy) / 92) * 0.35;
	const plane = scene.plane(x, y, point[2] + h);
	const blend = plane ? clamp((Math.abs(Math.sin(scene.view.pitch)) - 0.25) * 2.6) * 0.76 : 0;
	return flat.map((q, i) => clamp((plane ? q + (plane[i] - q) * blend : q) - point[i], -6, 6));
}

export function bindInput(canvas, app) {
	const hands = new Map(),
		scene = app.scene;
	const draw = () => app.requestRender();
	const fingers = () => [...hands.values()];
	const other = (h) => fingers().find((k) => h !== k && h.role === k.role);
	const hints = app.root.querySelector('.touchHints');
	const { signal } = app;

	function marker(x, y, kind = '') {
		const r = canvas.getBoundingClientRect();
		x -= r.left;
		y -= r.top;
		const el = canvas.ownerDocument.createElement('span');
		el.className = kind;
		el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
		hints.append(el);
		return el;
	}

	function grab(h, id = h.hit.id) {
		const w = app.world;
		w.grab(h.id, id, h.hit.layer);
		h.grip = w.grips.get(h.id);
		h.p = h.grip.start;
		h.history = [{ p: h.p, t: h.t }];
	}

	function pair(a, b) {
		if (a.role === 'camera') {
			const shared = { start: gap(a, b), zoom: scene.view.zoom };
			a.pinch = b.pinch = shared;
		} else if (a.role === 'hand') {
			for (const h of [a, b]) {
				// 拭き始めた指は同じ高さを保つ。新しい指は自由につまめる。
				if (!h.grip) {
					h.wipe = false;
					grab(h);
				}
				h.history.length = 0;
			}
		}
	}

	function soak(h, amount) {
		const w = app.world,
			hit = h.hit;
		const taken =
			h.role === 'pour' ? w.pour(hit.point[0], hit.point[1], Math.min(amount, h.left)) : w.wet(hit.id, amount, 0.94);
		if (h.role === 'pour') h.left -= taken;
		if (taken > 0) w.emit({ type: 'wet', p: hit.point, amount: taken, floor: h.role === 'pour' });
		h.wet = taken > 0;
	}

	function floorHit(x, y) {
		const w = app.world;
		if (
			!app.controls.play ||
			!app.controls.wet ||
			app.tool !== 'wet' ||
			!w.floor ||
			w.floor.mode === 'catch' ||
			Math.sin(scene.view.pitch) < 0.17
		) return null;
		const point = scene.plane(x, y);
		return point && Math.abs(point[0]) <= w.bounds.x && Math.abs(point[1]) <= w.bounds.y ? { point } : null;
	}

	// 片方が静止している間に追跡が切れても、その指で本数や距離を計算しない。
	function discardLost() {
		for (const h of hands.values()) if (!canvas.hasPointerCapture(h.id)) finish(h);
	}

	function down(e) {
		discardLost();
		if (
			!app.active || !app.gpuReady ||
			app.menu ||
			canvas.inert ||
			e.button !== 0 ||
			(!app.controls.camera && !app.controls.play) ||
			hands.has(e.pointerId) ||
			hands.size >= 2
		) return;
		const x = e.clientX,
			y = e.clientY;
		const hit = app.controls.play && (scene.pick(x, y) ?? floorHit(x, y));
		const first = fingers()[0];
		const role = first?.role === 'camera' || !hit ? 'camera' : hit.id == null ? 'pour' : app.tool;
		if (role === 'camera' && !app.controls.camera) return;
		if (first && (first.role !== role || !['hand', 'camera'].includes(role))) return;
		e.preventDefault();
		canvas.focus({ preventScroll: true, focusVisible: false });
		if (!capturePointer(canvas, e.pointerId)) return;
		app.feedback.unlock();
		app.tell('');
		const h = {
			id: e.pointerId,
			x,
			y,
			origin: { x, y },
			hit,
			role,
			t: e.timeStamp,
			elapsed: 0,
			history: [],
			pressure: e.pressure || 0.5,
		};
		hands.set(h.id, h);
		canvas.dataset.drag = role;
		if (role === 'hand') {
			const w = app.world;
			h.wipe =
				w.floor &&
				w.floor.mode !== 'catch' &&
				Math.sin(scene.view.pitch) > 0.34 &&
				w.nodes.some((n) => n.col.part === hit.part && n.z < 0.025);
			app.world.press(h.id, hit.id, 0.32, hit.layer, hit.normal);
			app.feedback.play('press');
		} else if (role === 'wet') soak(h, 5.5);
		else if (role === 'pour') {
			h.left = 12;
			soak(h, 1.35);
		} else if (role === 'twist') {
			const w = app.world,
				c = w.cols[hit.id];
			const candidates = w.cols.filter((d) => d.part === c.part && d !== c);
			if (!candidates.length) {
				cancel();
				return;
			}
			const score = (d) => distance(d.x - c.x, d.y - c.y) - Math.abs(c.y - d.y) * 0.48;
			const end = candidates.reduce((best, d) => (score(d) > score(best) ? d : best));
			const anchor = candidates.reduce((best, d) => {
				const len = (k) => distance(k.x - (c.x * 0.2 + end.x * 0.8), k.y - (c.y * 0.2 + end.y * 0.8));
				return len(d) < len(best) ? d : best;
			});
			support(h, anchor.id, hit.id);
			h.grip.noRip = true;
		} else if (role === 'tear') h.mark = marker(x, y, 'seam');
		if (first) pair(first, h);
		draw();
	}

	function support(h, left, right) {
		h.anchor = 'pin' + h.id;
		app.world.grab(h.anchor, left, h.hit.layer);
		grab(h, right);
		const pin = app.world.grips.get(h.anchor);
		h.pin = pin;
		const ref = scene.project(pin.start);
		h.hold = marker(ref.x, ref.y, 'pivot');
		h.dist = Math.max(20, gap(h.origin, ref));
	}

	function tear(h, dx, dy) {
		const w = app.world;
		if (!h.grip) {
			if (distance(dx, dy) < 9) return;
			const grip = assist(w, scene, h.hit, dx, dy);
			if (!grip) return;
			support(h, grip.left, grip.right);
			h.pin.split = grip.split;
		}
		const d = movement(scene, h, dx, dy);
		const far = h.grip.c.part !== h.pin.c.part;
		// 支える側も引き戻す。裂けた後はつかんでいる端に追従。
		const stretch = far ? 1 : 1.21;
		w.move(
			h.id,
			h.grip.start.map((x, i) => x + d[i] * stretch),
		);
		w.move(
			h.anchor,
			h.pin.start.map((x, i) => x - clamp(d[i] * 0.32, -0.39, 0.39)),
		);
		friction(h, d);
	}

	function friction(h, d) {
		const drift = Math.hypot(...subtract(d, h.last ?? [0, 0, 0]));
		if (drift > 0.018) app.feedback.play('rub', drift * 4 + 0.2);
		h.last = d;
	}

	function move(e) {
		discardLost();
		const h = hands.get(e.pointerId);
		if (!h) return;
		const prev = { x: h.x, y: h.y };
		h.x = e.clientX;
		h.y = e.clientY;
		if (e.pressure > 0) h.pressure = e.pressure;
		const dx = h.x - h.origin.x,
			dy = h.y - h.origin.y,
			w = app.world;
		if (h.role === 'camera') {
			if (h.pinch) {
				const m = other(h);
				if (m) scene.view = { zoom: (h.pinch.zoom * gap(m, h)) / Math.max(12, h.pinch.start) };
			} else orbit(h.x - prev.x, h.y - prev.y);
		} else if (h.role === 'pour') {
			const hit = !scene.pick(h.x, h.y) && floorHit(h.x, h.y);
			if (hit) {
				h.hit = hit;
				soak(h, Math.min(0.65, gap(h, prev) * 0.034));
			} else h.wet = false;
		} else if (h.role === 'wet') {
			const hit = scene.pick(h.x, h.y);
			if (hit && w.cols[hit.id].part === w.cols[h.hit.id].part) {
				h.hit = hit;
				soak(h, Math.min(2, gap(h, prev) * 0.095));
			} else h.wet = false;
		} else if (h.role === 'tear') tear(h, dx, dy);
		else {
			if (!h.grip && distance(dx, dy) < 6) return;
			if (!h.grip) grab(h);
			const d = movement(scene, h, dx, dy, h.wipe);
			if (h.role === 'twist') {
				const amount = clamp(((dx * 0.68 - dy) * 3.4) / Math.min(160, 0.8 * h.dist), -3.65, 3.65);
				w.turn(h.id, amount);
				w.move(
					h.id,
					h.grip.start.map((x, i) => x + clamp(d[i] * 0.51, -0.95, 0.95) + (i === 2 ? 0.13 : 0)),
				);
			} else {
				// 押し続けたあと、最初の大きな移動だけで放すフリックにも対応。
				// 一本だけ残った直後は履歴が空なので新たな動きが二点そろうまで投げない。
				const previous = h.history.at(-1);
				if (previous && e.timeStamp - previous.t > 96) h.history = [{ p: previous.p, t: e.timeStamp - 72 }];
				h.p = h.grip.start.map((x, i) => x + d[i]);
				w.move(h.id, h.p);
				h.history.push({ p: h.p, t: e.timeStamp });
				if (h.history.length > 32) h.history.shift();
			}
			friction(h, d);
		}
		draw();
	}

	function orbit(dx, dy) {
		const scale = 4.25 / Math.min(canvas.clientWidth, canvas.clientHeight);
		const v = scene.view;
		scene.view = { yaw: v.yaw - dx * scale, pitch: clamp(v.pitch - dy * scale, -1.565, 1.565) };
		draw();
	}

	function detach(h) {
		hands.delete(h.id);
		h.mark?.remove();
		h.hold?.remove();
		if (canvas.hasPointerCapture?.(h.id)) canvas.releasePointerCapture(h.id);
		if (!hands.size) delete canvas.dataset.drag;
	}

	function end(e) {
		const h = hands.get(e.pointerId);
		if (!h) return;
		// 追跡開始の通知より前に解除されると、離れた通知しか届かないことがある。
		if (e.type === 'pointerleave' && canvas.hasPointerCapture(h.id)) return;
		if (e.type !== 'pointerup' || !canvas.hasPointerCapture(h.id)) return finish(h);
		const r = canvas.getBoundingClientRect();
		const inside = e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
		finish(h, inside ? e : null);
	}

	function finish(h, up = null) {
		const peer = other(h),
			w = app.world;
		if (!up && !peer) {
			cancel();
			return;
		}
		if (up?.pointerType === 'touch') app.feedback.unlock(true);
		const speed = up && h.role === 'hand' && h.grip && !peer ? throwVelocity(h, up.timeStamp, true) : null;
		if (h.anchor) w.release(h.anchor);
		if (h.role !== 'camera') w.release(h.id, speed);
		detach(h);
		if (peer) {
			peer.pinch = null;
			peer.history.length = 0;
		}
		if (!h.grip && h.role === 'tear' && up) app.tell(app.copy.pullFurther);
		draw();
	}

	function cancel() {
		if (hands.size) {
			for (const h of fingers()) detach(h);
			app.world.cancel?.();
			draw();
		}
	}

	function step(dt) {
		// 指が動かない間も、追跡を失ったら押す力や給水を止める。
		discardLost();
		for (const h of hands.values()) {
			h.elapsed += dt;
			if (h.role === 'hand' && !h.grip) {
				const grip = app.world.grips.get(h.id);
				if (grip) grip.force = clamp(0.32 + Math.min(0.69, h.elapsed * 2.2) + 0.55 * (h.pressure - 0.5));
			} else if (h.role === 'wet' && h.wet) soak(h, dt * 17);
			else if (h.role === 'pour' && h.wet) soak(h, dt * 4.7);
		}
	}

	canvas.addEventListener('pointerdown', down, { signal });
	canvas.addEventListener('pointermove', move, { signal });
	for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) canvas.addEventListener(type, end, { signal });
	canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
	canvas.addEventListener(
		'wheel',
		(e) => {
			if (!app.active || !app.gpuReady || canvas.inert || app.menu || !app.controls.camera || hands.size) return;
			e.preventDefault();
			scene.view = { zoom: scene.view.zoom * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -180, 180) * 0.00145) };
			draw();
		},
		{ signal, passive: false },
	);
	canvas.addEventListener(
		'keydown',
		(e) => {
			if (
				!app.active || !app.gpuReady ||
				canvas.inert ||
				app.menu ||
				!app.controls.camera ||
				hands.size ||
				e.metaKey ||
				e.ctrlKey ||
				e.altKey
			) return;
			const keys = { ArrowRight: [-20, 0], ArrowLeft: [20, 0], ArrowDown: [0, 20], ArrowUp: [0, -20] };
			if (Object.hasOwn(keys, e.key)) orbit(...keys[e.key]);
			else if (['+', '=', '-'].includes(e.key)) scene.view = { zoom: scene.view.zoom * (e.key === '-' ? 0.9 : 1.11) };
			else if (e.key === 'Home') scene.resetView();
			else return;
			e.preventDefault();
			draw();
		},
		{ signal },
	);
	return {
		cancel,
		step,
		get active() {
			return hands.size > 0;
		},
	};
}
