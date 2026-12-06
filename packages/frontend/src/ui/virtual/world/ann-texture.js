/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 消える直前のお知らせの帯（本文をしまって、題だけになった板）を、欠片に貼る絵として canvas に描く（小さなUI 仕様 5.6）。
// 描くもの：ガラスの地（読みやすさの調整で決まった濃さ）、照り、縁、拡声器の絵、日付と時刻、題、満ちたチェック。
// 字と絵は、画面と同じ字形（計算済みのフォント）で描く。HTML の後ろのぼかしは描けないので、地は少し濃くする。

const px = v => parseFloat(v) || 0;

/** アイコンのフォントの字（::before の content）。'"\ea12"' のような値から、字そのものを取り出す */
function glyphOf(icon) {
	const c = getComputedStyle(icon, '::before').content;
	return c && c !== 'none' ? c.replace(/^["']|["']$/g, '') : '';
}

/** 角丸の四角の道を作る */
function roundRect(g, x, y, w, h, r) {
	const rr = Math.max(0, Math.min(r, w / 2, h / 2));
	g.beginPath();
	g.moveTo(x + rr, y);
	g.arcTo(x + w, y, x + w, y + h, rr);
	g.arcTo(x + w, y + h, x, y + h, rr);
	g.arcTo(x, y + h, x, y, rr);
	g.arcTo(x, y, x + w, y, rr);
	g.closePath();
}

/** 字を、枠の幅で折り返した行に分ける（日本語は字ごと、英語は語ごとに折る） */
function wrapLines(g, text, width) {
	const tokens = text.match(/[　-鿿＀-￯]|[^\s　-鿿＀-￯]+|\s+/g) ?? [];
	const lines = [];
	let line = '';
	for (const t of tokens) {
		const next = line + t;
		if (line && g.measureText(next).width > width) {
			lines.push(line.trimEnd());
			line = t.trimStart();
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	return lines;
}

/**
 * @param {HTMLElement} band お知らせの板（.ann-dialog）。本文はしまってある（題だけ）
 * @param {{ dark: number, sheen: number, scale?: number }} opts 板に書いてある --rd-dark・--rd-sheen と、絵の解像度（CSS の px あたり）
 * @returns {HTMLCanvasElement}
 */
export function drawAnnounceTexture(band, { dark, sheen, scale = 2 }) {
	const cs = getComputedStyle(band);
	const w = band.offsetWidth, h = band.offsetHeight;
	const border = px(cs.borderTopWidth);
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(w * scale));
	canvas.height = Math.max(1, Math.round(h * scale));
	const g = canvas.getContext('2d');
	g.scale(canvas.width / w, canvas.height / h);
	const radius = px(cs.borderTopLeftRadius);

	// ガラスの地・照り・縁
	roundRect(g, 0, 0, w, h, radius);
	g.fillStyle = `rgba(14,20,32,${(0.55 + 0.4 * dark).toFixed(3)})`;
	g.fill();
	const sh = g.createLinearGradient(0, 0, w * 0.18, h);
	sh.addColorStop(0, `rgba(255,255,255,${(0.14 * sheen).toFixed(3)})`);
	sh.addColorStop(0.45, `rgba(255,255,255,${(0.045 * sheen).toFixed(3)})`);
	sh.addColorStop(1, `rgba(255,210,160,${(0.05 * sheen).toFixed(3)})`);
	g.fillStyle = sh;
	g.fill();
	g.save();
	g.clip();
	g.fillStyle = 'rgba(255,255,255,.25)';
	g.fillRect(0, border, w, 2); // 上の縁の照り（inset 0 2px 0）
	g.restore();
	roundRect(g, border / 2, border / 2, w - border, h - border, radius - border / 2);
	g.lineWidth = border || 2;
	g.strokeStyle = 'rgba(255,255,255,.22)';
	g.stroke();

	// 中の要素の位置は、板の内側（padding の縁）からの offset に、縁の太さを足す
	const at = e => ({ x: border + e.offsetLeft, y: border + e.offsetTop, w: e.offsetWidth, h: e.offsetHeight });

	// 拡声器の絵
	const icon = band.querySelector('.ann-head > .ti');
	if (icon) {
		const ics = getComputedStyle(icon);
		const r = at(icon);
		g.save();
		g.font = `${ics.fontSize} ${ics.fontFamily}`;
		g.fillStyle = ics.color;
		g.textBaseline = 'middle';
		g.textAlign = 'center';
		g.shadowColor = 'rgba(255,180,100,.8)';
		g.shadowBlur = 18 * scale;
		g.fillText(glyphOf(icon), r.x + r.w / 2, r.y + r.h / 2);
		g.restore();
	}

	// 上段の日付と時刻、下段の題（読みやすさの調整で付いた文字の影も同じく）
	const shadow = px(cs.getPropertyValue('--rd-shadow'));
	for (const sel of ['.ann-when', '.ann-title']) {
		const t = band.querySelector(sel);
		if (!t) continue;
		const tcs = getComputedStyle(t);
		const r = at(t);
		g.save();
		g.font = `${tcs.fontStyle} ${tcs.fontWeight} ${tcs.fontSize} ${tcs.fontFamily}`;
		if ('letterSpacing' in g) g.letterSpacing = tcs.letterSpacing;
		g.fillStyle = tcs.color;
		g.textBaseline = 'middle';
		if (shadow > 0) {
			g.shadowColor = `rgba(0,0,0,${(shadow * 0.6).toFixed(3)})`;
			g.shadowBlur = shadow * 7 * scale;
			g.shadowOffsetY = 1 * scale;
		}
		const lh = px(tcs.lineHeight) || px(tcs.fontSize) * 1.35;
		const lines = wrapLines(g, t.textContent ?? '', r.w + 1);
		lines.forEach((line, i) => g.fillText(line, r.x, r.y + lh * (i + 0.5)));
		g.restore();
	}

	// 右端：満ちたチェックの丸（CSS の ::before と同じ色）
	const check = band.querySelector('.ann-check');
	if (check) {
		const r = at(check);
		const ty = new DOMMatrixReadOnly(getComputedStyle(check).transform === 'none' ? undefined : getComputedStyle(check).transform).m42;
		const cx = r.x + r.w / 2, cy = border + ty + r.h / 2, rad = r.w / 2 + 3;
		g.save();
		g.shadowColor = 'rgba(255,170,90,.7)';
		g.shadowBlur = 44 * scale;
		const fill = g.createRadialGradient(cx, cy - rad * 0.44, 0, cx, cy, rad);
		fill.addColorStop(0, '#ffe3b4');
		fill.addColorStop(0.62, '#ffb465');
		fill.addColorStop(1, '#f39445');
		g.fillStyle = fill;
		g.beginPath();
		g.arc(cx, cy, rad, 0, Math.PI * 2);
		g.fill();
		g.restore();
		const ci = check.querySelector('.ti');
		if (ci) {
			const ccs = getComputedStyle(ci);
			g.font = `${ccs.fontSize} ${ccs.fontFamily}`;
			g.fillStyle = '#2a1206';
			g.textAlign = 'center';
			g.textBaseline = 'middle';
			g.fillText(glyphOf(ci), cx, cy);
		}
	}
	return canvas;
}
