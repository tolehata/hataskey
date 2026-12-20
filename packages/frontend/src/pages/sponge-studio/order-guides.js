// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only
import { cloneMold, sample } from './mold.js';

// 見本には配置と高低を陰影で表す。完成時の立体は工房と同じメッシュで確認する。
export function thumbnail(canvas, m) {
	const w = (canvas.width = m.width),
		h = (canvas.height = m.height);
	const ctx = canvas.getContext('2d'),
		image = ctx.createImageData(w, h);
	for (let i = 0; i < m.mask.length; i++) if (m.mask[i] >= 128) {
			const shade = 1 + (m.relief[i + w] - m.relief[i - w] + (m.relief[i + 1] - m.relief[i - 1])) * 2;
			for (let k = 0; k < 3; k++) image.data[i * 4 + k] = m.pixels[i * 4 + k] * shade;
			image.data[i * 4 + 3] = m.mask[i];
		}
	ctx.putImageData(image, 0, 0);
}

export function orderDraft(order, initial) {
	// 確定した型には切り捨てた所の色がない。注文の元の生地から補う。
	const draft = cloneMold(initial);
	draft.pixels = order.source.pixels.slice();
	return draft;
}

export function placeHoles(root, order, ctx, { x, y, scale, field }) {
	const holes = root.querySelectorAll('[data-hole]');
	const size = scale * field.width;
	for (const [i, h] of order.holes.entries()) {
		const cx = x + h.u * size,
			cy = y + h.v * size;
		const r = (size * h.size) / 200;
		ctx.save();
		ctx.lineWidth = 4;
		ctx.strokeStyle = '#fff8e9';
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.lineWidth = 2.5;
		ctx.strokeStyle = '#893739';
		ctx.setLineDash([6, 5]);
		ctx.stroke();
		ctx.restore();
		place(holes[i], cx, cy);
	}
}
export function placeMarks(root, order, scene) {
	const points = root.querySelectorAll('[data-mark]');
	const m = scene.world.mold,
		rect = scene.canvas.getBoundingClientRect();
	for (const [i, { u, v }] of order.marks.entries()) {
		const p = scene.project([(u - 0.5) * m.sx, (0.5 - v) * m.sy, m.thickness * sample(m, m.relief, u, v)]);
		points[i].hidden = scene.view.pitch < 0.57;
		place(points[i], p.x - rect.left, p.y - rect.top);
	}
}

function place(node, x, y) {
	node.style.left = x + 'px';
	node.style.top = y + 'px';
}
