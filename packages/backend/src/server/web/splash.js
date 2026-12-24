/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

'use strict';

// 旗鯖fork: 読み込み画面（base.pug の #splash）で、アイコンのまわりに線の記号を並べる。
// 16 本の短い線が、読み込み中の回る輪から始まって、放射・枠・矢印・点線…と、互いに関係のない記号へ次々に組み替わる。
// 記号は全体がゆっくり回り続ける（回る輪の印の代わり）。どの記号がどの順に出るかは開くたびに変わる。
// 背景でも、48 本の淡い線が画面いっぱいに、同じ拍で別の図（同心の輪・放射・格子・波…）へ組み替わりながら、同じ向きにゆっくり回る。
// ここで行うのは、線ごとに「記号ごとの位置・向き・長さ」を CSS 変数で配ることだけ。動きは style.css の
// transform のアニメーションに任せる（アプリの読み込みでメインスレッドがふさがっている間も、動きが止まらない）。
// 失敗しても、base.pug のアイコンと回る印がそのまま残る。
(() => {
	const splash = document.getElementById('splash');
	const icon = document.getElementById('splashIcon');
	if (!splash || !icon || document.documentElement.dataset.bootUi === 'virtual') return;
	if (!window.CSS || !CSS.supports('color', 'color-mix(in oklab, red, blue)')) return;

	const N = 16;
	const STEPS = 6;
	const int = n => Math.floor(Math.random() * n);
	const rad = deg => deg * Math.PI / 180;
	/** 角度 deg・半径 r の点 */
	const at = (deg, r) => [r * Math.cos(rad(deg)), r * Math.sin(rad(deg))];
	const turn = i => i * 360 / N;

	// 記号。線 i（0〜15）の [x, y, 向き(度), 長さ(px)] を返す。原点はアイコンの中心、長さ 0 は「出さない」。
	// どれもアイコン（半径 58px の角丸四角）の外、半径 125px までに収める（下のサーバー名に重ねない）
	const glyphs = [
		// 読み込み中の回る輪（4 分の 3 の弧）。いつもここから始める
		i => [...at(turn(i) - 90, 100), turn(i), i < 12 ? 40 : 0],
		// 輪
		i => [...at(turn(i), 100), turn(i) + 90, 40],
		// 二重の点線の輪
		i => [...at(turn(i) + (i % 2 ? 11.25 : 0), i % 2 ? 112 : 94), turn(i) + 90, i % 2 ? 5 : 14],
		// 放射
		i => [...at(turn(i), i % 2 ? 110 : 100), turn(i), i % 2 ? 12 : 30],
		// 四角い枠
		i => {
			const side = i >> 2;
			const off = (i % 4 - 1.5) * 47;
			return [[off, -94], [94, off], [-off, 94], [-94, -off]][side].concat(side % 2 ? 90 : 0, 34);
		},
		// 四隅のかぎと、辺の十字
		i => {
			const c = i >> 2;
			const k = i % 4;
			const sx = c === 0 || c === 3 ? -1 : 1;
			const sy = c < 2 ? -1 : 1;
			if (k === 0) return [sx * 73, sy * 88, 0, 30];
			if (k === 1) return [sx * 88, sy * 73, 90, 30];
			return [...at(c * 90 - 90, 96), k === 2 ? 0 : 90, 12];
		},
		// 左右に伸びる信号
		i => {
			const row = i >> 1;
			const len = [18, 34, 26, 46, 40, 22, 36, 16][row];
			return [(i % 2 ? 1 : -1) * (74 + len / 2), (row - 3.5) * 21, 0, len];
		},
		// 同じ向きに回る矢印
		i => {
			const [x, y] = at((i >> 1) * 45, 102);
			const dir = (i >> 1) * 45 + 90 + (i % 2 ? 35 : -35);
			return [x - 8 * Math.cos(rad(dir)), y - 8 * Math.sin(rad(dir)), dir, 16];
		},
		// 十字
		i => [...at((i >> 1) * 45 + 22.5, 100), i % 2 ? 90 : 0, 14],
		// 斜線
		i => [...at(turn(i), 100), -45, 22],
		// 六角形と 4 つの点
		i => {
			if (i >= 12) return [...at(45 + 90 * (i - 12), 122), 45, 4];
			const side = i >> 1;
			const [x, y] = at(side * 60, 93.5);
			const along = (i % 2 ? 1 : -1) * 27;
			return [x + along * Math.cos(rad(side * 60 + 90)), y + along * Math.sin(rad(side * 60 + 90)), side * 60 + 90, 44];
		},
		// 渦
		i => [...at(turn(i), 84 + i * 2.5), turn(i) + 98, 24],
		// 向かい合う弧
		i => {
			const deg = (i < 8 ? -90 : 90) + (i % 8 - 3.5) * 14;
			return [...at(deg, 100), deg + 90, 25];
		},
		// 照準
		i => {
			if (i < 8) return [...at((i >> 1) * 90, i % 2 ? 110 : 84), (i >> 1) * 90, 18];
			const deg = 45 + 90 * ((i - 8) >> 1);
			return [...at(deg, i % 2 ? 106 : 96), deg + 90, 20];
		},
	];

	// 背景の図。線 j（0〜47）の [x, y, 向き, 長さ]。R は画面の中心から角までの長さ（回っても画面を覆う）
	const M = 48;
	const R = Math.hypot(window.innerWidth || 390, window.innerHeight || 844) / 2 + 64;
	const ringOf = j => {
		const [ring, k, count] = j < 12 ? [0, j, 12] : j < 28 ? [1, j - 12, 16] : [2, j - 28, 20];
		return [R * [0.34, 0.6, 0.86][ring], k * 360 / count + ring * 9, count];
	};
	const fields = [
		// 同心の輪。いつもここから始める
		j => {
			const [r, deg, count] = ringOf(j);
			return [...at(deg, r), deg + 90, 2 * Math.PI * r / count * 0.55];
		},
		// 放射
		j => {
			const [r, deg] = ringOf(j);
			return [...at(deg, r), deg, R * 0.12];
		},
		// 種の並び（点）
		j => [...at(j * 137.5, R * 0.95 * Math.sqrt((j + 6) / 54)), j * 137.5, 5],
		// 十字の格子
		j => {
			const p = j >> 1;
			return [(p % 6 - 2.5) / 2.5 * 0.8 * R, ((p / 6 | 0) - 1.5) / 1.5 * 0.8 * R, j % 2 ? 90 : 0, 16];
		},
		// 破線の横線
		j => [(j % 6 - 2.5) * R / 3, ((j / 6 | 0) - 3.5) / 3.5 * 0.85 * R, 0, R / 3 * 0.72],
		// 斜線の格子
		j => [(j % 8 - 3.5) / 3.5 * 0.85 * R, ((j / 8 | 0) - 2.5) / 2.5 * 0.85 * R, -45, 26],
		// 上下の波
		j => {
			const u = (j % 24) / 23;
			const slope = Math.atan2(0.12 * R * 3 * Math.PI * Math.cos(u * 3 * Math.PI), 1.9 * R) * 180 / Math.PI;
			return [(u - 0.5) * 1.9 * R, (j < 24 ? -0.45 : 0.45) * R + Math.sin(u * 3 * Math.PI) * 0.12 * R, slope, 1.9 * R / 24 * 0.7];
		},
	];

	/** 最初の図から始めて、残りから 5 つ選んで並べ、最後に最初の図へ戻る */
	const sequenceOf = list => {
		const order = list.map((_, i) => i).slice(1);
		for (let i = order.length - 1; i > 0; i--) {
			const j = int(i + 1);
			[order[i], order[j]] = [order[j], order[i]];
		}
		return [0, ...order.slice(0, STEPS - 1), 0].map(i => list[i]);
	};

	/** 線を count 本つくり、図ごとの位置・向き・長さを --t0〜--t6 に配る */
	const layer = (className, count, list, gap) => {
		const root = document.createElement('i');
		root.className = className;
		const spin = document.createElement('i');
		spin.className = 'sp-spin';
		root.append(spin);
		const sequence = sequenceOf(list);
		const tint = int(4);
		for (let i = 0; i < count; i++) {
			const vars = [`--w:${(i * gap).toFixed(3)}s`];
			let last = 0;
			sequence.forEach((shape, step) => {
				const [x, y, deg, len] = shape(i);
				// 線は半回転で同じ形。前の向きからいちばん近い向きへ回す
				last += ((deg - last) % 180 + 270) % 180 - 90;
				vars.push(`--t${step}:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${last.toFixed(1)}deg) scaleX(${(len / 40).toFixed(3)})`);
			});
			const bar = document.createElement('i');
			bar.className = `sp-bar sp-bar-${(i + tint) % 4}`;
			bar.style.cssText = vars.join(';');
			spin.append(bar);
		}
		return root;
	};

	const mark = layer('sp-glyph', N, glyphs, 0.028);
	icon.parentElement.prepend(layer('sp-field', M, fields, 0.012));
	icon.before(mark);
	splash.classList.add('sp-on');

	// 絵が届かなければ、透明な 1 画素に差し替えて、アイコンの場所は角丸の板だけにする
	const blank = () => { icon.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; };
	if (icon.complete && icon.naturalWidth === 0) blank();
	else icon.addEventListener('error', blank, { once: true });
})();
