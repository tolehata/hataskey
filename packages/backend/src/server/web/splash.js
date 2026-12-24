/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

'use strict';

// 旗鯖fork: 読み込み画面（base.pug の #splash）のアイコンと背景を並べる。
// ・アイコン：角丸の四角いサーバーアイコンを 5×5 の小片に分けたもの。小片が波のように小さくなっては戻る。
//   波の向きと縮み方は開くたびに変わる。小片の場所は変えない（顔の絵が崩れて見えないように）。
// ・背景：アイコンと同じ角丸の四角を、薄い色で大きく重ねたもの。内側から順に、ゆっくり向きを変える。
// ここで行うのは並べることと乱数を配ることだけ。動きは style.css の transform と opacity のアニメーションに任せる
// （アプリの読み込みでメインスレッドがふさがっている間も、動きが止まらない）。
// 失敗しても、base.pug のアイコンと回る印がそのまま残る。
(() => {
	const splash = document.getElementById('splash');
	const icon = document.getElementById('splashIcon');
	if (!splash || !icon || document.documentElement.dataset.bootUi === 'virtual') return;
	if (!window.CSS || !CSS.supports('color', 'color-mix(in oklab, red, blue)')) return;

	const rand = (min, max) => min + Math.random() * (max - min);
	const int = n => Math.floor(Math.random() * n);
	const pick = list => list[int(list.length)];
	const make = (className, vars) => {
		const el = document.createElement('i');
		el.className = className;
		if (vars) el.style.cssText = Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
		return el;
	};

	const N = 5;
	const last = N - 1;
	const fold = pick(['scale(0)', 'scale(0) rotate(90deg)', 'scale(0) rotate(-90deg)']);
	const order = pick([
		(x) => x / last,
		(x, y) => (x + y) / (last * 2),
		(x, y) => (last - x + y) / (last * 2),
		(x, y) => Math.hypot(x - 2, y - 2) / 2.83,
		(x, y) => 1 - Math.hypot(x - 2, y - 2) / 2.83,
		() => Math.random(),
	]);

	const mark = make('sp-mark');
	const image = `url(${JSON.stringify(icon.currentSrc || icon.src)})`;
	for (let y = 0; y < N; y++) {
		for (let x = 0; x < N; x++) {
			const piece = make('sp-piece', {
				'--x': x,
				'--y': y,
				'--f': fold,
				'--w': `${(order(x, y) * 0.45 + rand(0, 0.06)).toFixed(2)}s`,
				'--c': `${Math.round(rand(24, 60))}%`,
			});
			piece.style.backgroundImage = image;
			mark.append(piece);
		}
	}

	const turn = pick([1, -1]);
	const rings = [0, 1, 2, 3].map(i => make('sp-ring', {
		'--i': i,
		'--r': `${int(90)}deg`,
		'--q': `${turn * (i % 2 ? -1 : 1) * pick([30, 45, 60])}deg`,
	}));

	icon.parentElement.prepend(...rings.reverse());
	icon.after(mark);
	splash.classList.add('sp-on');

	// 絵が届くまでは、テーマの色の小片だけで動く。届かなければそのまま待つ
	const show = () => splash.classList.add('sp-icon');
	if (icon.complete && icon.naturalWidth > 0) show();
	else icon.addEventListener('load', show, { once: true });
})();
