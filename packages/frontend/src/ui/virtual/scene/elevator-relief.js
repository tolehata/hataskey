/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */


// 左右のブロンズ扉は一枚の型を裏返して使う。R = 地金の濃淡、G = 磨いた真鍮、B = 溝の深さ。
// 光源や階によらない装飾をここで焼き、毎画素での三角関数・細線の微分を省く。
// 型の縦横は固定。外周の縁は扉に合わせ、街の意匠は等倍のまま中央に置く。
import * as THREE from 'three/webgpu';

export function newRelief() {
	const cv = document.createElement('canvas');
	cv.width = 768;
	cv.height = 1280;
	const t = new THREE.CanvasTexture(cv);
	t.anisotropy = 2;
	return t;
}

export function castRelief(t, doorH) {
	const g = t.image.getContext('2d');
	const shade = '#3800ae';
	const bevel = '#b1d20b';
	const line = (points, width, color) => {
		g.beginPath();
		g.moveTo(points[0], points[1]);
		for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
		g.strokeStyle = color;
		g.lineWidth = width;
		g.stroke();
	};
	const rect = (x, y, w, h, color) => {
		g.fillStyle = color;
		g.fillRect(x, y, w, h);
	};
	const etch = (points, width) => {
		line(points, width + 5, shade);
		line(points, width, bevel);
	};
	const arc = (x, y, r, width, color, end = 0) => {
		g.beginPath();
		g.arc(x, y, r, -Math.PI / 2, end);
		g.lineWidth = width;
		g.strokeStyle = color;
		g.stroke();
	};
	// 1024 × 2048。図案の上端と下端には余白を持たせ、長い扉では外周の縁だけを延ばす。
	g.setTransform(t.image.width / 1024, 0, 0, t.image.height / 2048, 0, 0);
	const bronze = g.createLinearGradient(0, 0, 1024, 0);
	for (const [x, c] of [[0, '#6b0012'], [0.12, '#840000'], [0.36, '#7a0000'], [0.59, '#990000'], [0.88, '#700016'], [1, '#550038']]) {
		bronze.addColorStop(x, c);
	}
	g.fillStyle = bronze;
	g.fillRect(0, 0, 1024, 2048);

	// 冠の段と細い真鍮の縁。蝶番側の溝には鈍い影を残す。
	for (const side of [1, -1]) {
		g.save();
		if (side < 0) { g.translate(0, 2048); g.scale(1, -1); }
		for (let i = 0; i < 3; i++) {
			const pad = i * 17;
			const x = 855 - pad;
			const y = 78 + pad;
			etch([25, y, x - 110, y, x - 110, y + 42, x - 42, y + 42, x - 42, y + 110, x, y + 110, x, 1025], i === 1 ? 8 : 2);
		}
		for (let j = 0; j < 4; j++) {
			rect(890 + j * 16, 36, 8, 989, '#420069');
			rect(898 + j * 16, 36, 3, 989, '#9d6b0b');
		}
		g.restore();
	}
	// 屋上から見た街の稜線。朝日から伸びる筋は奥の街、空中回廊、手前の塔の順に隠れる。
	const sx = Math.min(1, doorH * 1.12);
	const sy = Math.min(1, 1.03 / doorH);
	const cy = 1024 - 1024 * sy;
	g.save();
	g.translate(0, cy);
	g.scale(sx, sy);
	const horizon = 1240;
	const r = 679;
	for (let i = 0; i < 24; i++) {
		const a = (i + 0.5) * Math.PI / 48;
		const x = Math.sin(a), y = Math.cos(a);
		line([x * 180, horizon - y * 180, x * 667, horizon - y * 667], i % 4 === 0 ? 5 : 2.5, '#52004a');
		line([x * 180 + 4, horizon - y * 180, x * 656 + 4, horizon - y * 656], 2, '#969000');
	}
	for (const rad of [r, r + 14, r + 45, r + 52, 229, 248]) {
		arc(0, horizon, rad, 8, shade);
		arc(0, horizon, rad - 2, 3.5, bevel);
	}
	for (let i = 0; i < 55; i++) {
		const a = Math.PI * (i + 0.5) / 110;
		const x = Math.sin(a), y = Math.cos(a);
		line([x * 699, horizon - y * 699, x * 716, horizon - y * 716], 5, '#ac9e12');
	}
	g.beginPath();
	g.arc(0, horizon, 214, Math.PI, Math.PI * 2);
	g.fillStyle = '#c6be00';
	g.fill();
	for (let i = 0; i < 15; i++) {
		const h = 62 + Math.round(115 * (0.5 + 0.5 * Math.sin(37 * i)));
		rect(29 + 37 * i, horizon - h, 42, h, '#620049');
	}
	// 双塔のセットバックと、窓を縦に連ねた細い浮き彫り。
	for (const [x, w, h] of [[410, 94, 286], [206, 63, 200], [292, 114, 442], [555, 59, 164], [154, 88, 122], [256, 64, 106]]) {
		const y = horizon - h;
		rect(x + w * 0.48, y - 61, 4, 68, bevel);
		for (let k = 2; k >= 0; k--) {
			const dx = w * 0.117 * k;
			rect(x + dx, y - k * 17, w - dx * 2, h + k * 17, '#420066');
			rect(x + dx, y - k * 17, w - dx * 2, 4, bevel);
			rect(x + dx, y - k * 17, 5, h + k * 17, '#af9e0e');
		}
		rect(x + w * 0.47, y + 4, w * 0.48, h - 4, '#33007f');
		for (let j = 1; j < 5; j++) {
			const xx = x + (w * j) / 5;
			rect(xx, y + 12, 3, h - 12, '#836b02');
			for (let yy = y + 26; yy < horizon - 15; yy += 21) {
				if (Math.sin(xx + yy) > 0) rect(xx, yy, 4, 10, bevel);
			}
		}
	}
	for (const dy of [0, 16]) etch([26, horizon + dy, 727, horizon + dy], 4);

	// 水面に落ちる街の影と、足もとの扇。磨きの向きが違う帯を彫る。
	for (let i = 0; i < 12; i++) {
		const y = horizon + 40 + i * 15;
		const x = 84 + 13 * i;
		line([x, y, 728 - 29 * i, y], i % 4 === 0 ? 5 : 2, '#5b003e');
		line([x + 7, y + 4, 246 + Math.sin(i * 19) * 80, y + 4], 3, '#a39500');
	}
	for (const [x, y, h] of [[134, 536, 132], [371, 428, 65], [645, 590, 42]]) {
		const w = h * 0.34;
		const diamond = [x, y - h, x + w, y, x, y + h, x - w, y, x, y - h];
		etch(diamond, 4);
		line([x, y - h * 0.66, x, y + h * 0.66], 5, bevel);
	}
	g.restore();
	for (let i = 0; i < 9; i++) {
		const x = 102 + 18 * i;
		const y = 1772 + 13 * i;
		etch([x, 1960, x, y, 762, cy + (1325 + i * 35) * sy], i === 4 ? 7 : 2);
	}
	rect(14, 0, 6, 2048, shade);
	rect(21, 0, 3, 2048, '#9c8815');
	t.needsUpdate = true;
}
