/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスの板の読みやすさを、後ろの明るさに合わせて調整する（小さなUI 仕様 5.5）。
// 新しい明るさの地図が届いたら、見えている板の位置をまとめて読み、目標の値を出す（読みと書きを交互にしない）。
// 値は毎コマ寄せ（読みやすくなる向きは 0.2 秒、薄くする向きは 0.6 秒の時定数）、変わったときだけ CSS の変数（--rd-sheen・--rd-dim・--rd-dark・--rd-shadow）に書く。
// 後処理のない低の段と、地図がまだないときは、景色の状態から推し量った明るさを全部の板に当てる。

import { readability } from '../logic/contrast.js';
import { regionLum, bandLums, pathRects } from '../logic/luminance-map.js';
import { easeSafer, changedEnough, aheadToward, holdPeak } from '../logic/ease-toward.js';

/** 調整する板。ほかの板の中にあるもの（パネルの中のボタンなど）は、外の板の値を受け継ぐので飛ばす */
export const READ_TARGETS = '.glass, .glass3d, .cap, .glass-btn, .page-dots, .notify-island';
const KEYS = ['sheen', 'dim', 'dark', 'shadow'];
const BANDS = ['top', 'mid', 'bot'];
const SCAN_MS = 100; // まだ見ていない板を探す間合い
const SWEEP_MS = 400; // 地図がないときに、全部の板を見直す間合い
const FORGET_MS = 2000;
// 動いている板は、道の途中と 2 秒先でも、マスの半分だけ広げて測る（地図の間合い 0.4 秒と寄せ 0.6 秒が、行き着く前に済むように）。
// 先読みはマス 2 つ分まで（すぐ止まる短い滑り込みを遠くまで延ばさない）
const LEAD_MS = 2000;
const MAX_SHIFT_CELLS = 2;
// 焚き火の明かりのゆらぎで後ろの明るさは数 % 上下するので、この間のいちばん明るい値に合わせる（地図 4 枚分）
const HOLD_MS = 1600;
// 読みやすくなる向き（濃くする・照りを弱める）は 0.2 秒、薄くする向きは 0.6 秒で寄せる。照りだけは小さいほど読みやすい
const ATTACK_MS = 200;
const RELEASE_MS = 600;
const RELEASE_RATE = 0.2; // 薄くする向きは 1 秒に 0.2 まで（0.2 秒で 0.04。カプセルが明るい所から出ても、ガラスの濃さがちらつかない）
const SAFER = { sheen: -1, dim: 1, dark: 1, shadow: 1, top: 1, mid: 1, bot: 1 };
// 目標は、確かめる式（後ろを 1.15 倍の明るさとみる）より少し明るめ（1.18 倍）とみて出す。
// ゆらぎが新しい山を作ったとき、寄せきるまでの一瞬に 4.5 をわずかに割らない分の余裕。夜の暗い空では今の見た目のまま（0.015 まで変えない）
const TARGET = { margin: 1.18 };
// 写しのページは、ガラスの上に本物のカードの地が乗る（ガラスの層で白の .07。入れ子で 3 枚まで重なり、
// ホームの数のバッジは縁の色 .18 の上にさらに .07）。いちばん重なった所（測って 0.237）でも読めるよう、その分を入れて濃さを決める
const SNAP_GROUND = 0.24;
// 通知の島は、ガラスの上に通知のカードの地（白の .06）が乗る
const NOTE_GROUND = 0.06;
const groundOf = (el, big) => (big && el.querySelector('.gp-snap') ? SNAP_GROUND : el.classList.contains('notify-island') ? NOTE_GROUND : 0);

/**
 * @param {{ probe: { map: object | null }, estimate: () => number, isLow: () => boolean, debug?: { button(label: string, fn: () => void): HTMLElement } }} opts
 */
export function createReadability({ probe, estimate, isLow, debug }) {
	// 板ごとの状態：{ big, cur, target, written, peaks, seenAt, rect, rectAt }
	const items = new Map();
	const lastLb = new WeakMap();
	let clock = 0;
	let mapAt;
	let scanWait = 0;
	let sweepWait = 0;
	let overlay = null;

	const visible = el => el.isConnected && (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);
	function targets() {
		const out = [];
		for (const el of document.querySelectorAll(READ_TARGETS)) if (!el.parentElement?.closest(READ_TARGETS)) out.push(el);
		return out;
	}

	/** いまの地図での後ろの明るさ。小さな板は rects（今の位置と行く先）のうちいちばん明るい所、大きなページは上・中・下。見えていなければ null */
	function brightness(rect, rects, big, map, view) {
		if (big) {
			const bands = bandLums(map, rect, view);
			return bands.some(v => v != null) ? { bands } : null;
		}
		let lb = null;
		for (const r of rects) {
			const v = regionLum(map, r, view);
			if (v != null && (lb == null || v > lb)) lb = v;
		}
		return lb == null ? null : { lb };
	}

	/** 明るさから目標の値。ゆらぎの山（HOLD_MS の間のいちばん明るい値）に合わせる。大きなページは上・中・下の暗さも持つ */
	function targetOf(it, b) {
		const held = (key, v) => (v == null ? null : holdPeak(it.peaks[key] ??= [], v, clock, HOLD_MS));
		const opts = it.ground ? { ...TARGET, ground: it.ground } : TARGET;
		if (!b.bands) {
			const lb = held('lb', b.lb);
			return { ...readability(lb, opts), lb };
		}
		const bands = b.bands.map((v, i) => held(BANDS[i], v));
		const lb = Math.max(...bands.filter(v => v != null));
		const t = { ...readability(lb, opts), lb };
		BANDS.forEach((k, i) => { t[k] = bands[i] == null ? t.dark : readability(bands[i], opts).dark; });
		return t;
	}
	const fallbackTarget = f => ({ ...f, top: f.dark, mid: f.dark, bot: f.dark, lb: null });

	function write(el, it) {
		const step = it.big ? 0.03 : 0.01;
		const keys = it.big ? [...KEYS, ...BANDS] : KEYS;
		for (const k of keys) {
			// 目標の側へ 1 刻み先回りした値を書く（書いた値が今の値より遅れない）。
			// 小さな変化は書かない。ただし目標に着いたら、刻みより小さくても目標そのものを書く（足りないまま止まらない）
			const t = it.target[k];
			const v = aheadToward(it.cur[k], t, step);
			if (!changedEnough(it.written[k], v, step) && !(v === t && it.written[k] !== v)) continue;
			it.written[k] = v;
			el.style.setProperty(BANDS.includes(k) ? `--rd-dark-${k}` : `--rd-${k}`, v.toFixed(3));
		}
	}

	/** 板を測り直す。all なら見えている全部、そうでなければまだ見ていない板だけ（すぐに当てる） */
	function measure(all, map, fallback) {
		const view = { w: innerWidth, h: innerHeight };
		const list = targets().filter(el => all || !items.has(el));
		const cw = map ? view.w / map.w : 0, ch = map ? view.h / map.h : 0;
		const lead = { leadMs: LEAD_MS, view, pad: { x: cw / 2, y: ch / 2 }, maxShift: { x: cw * MAX_SHIFT_CELLS, y: ch * MAX_SHIFT_CELLS } };
		// 読む：見えているか・位置・後ろの明るさ（ここでは書かない）。小さな板は、動いていれば行く先でも測る
		const found = [];
		for (const el of list) {
			if (el.classList.contains('gp-far') || !visible(el)) continue;
			const big = el.classList.contains('gpage');
			const r = el.getBoundingClientRect();
			const rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
			if (fallback) { found.push([el, big, null, rect]); continue; }
			const it = items.get(el);
			const rects = big || !it ? [rect] : pathRects(rect, it.rect, clock - it.rectAt, lead);
			const b = brightness(rect, rects, big, map, view);
			if (b) found.push([el, big, b, rect]);
		}
		// 目標を決める。初めての板は寄せずにそのまま当てる
		for (const [el, big, b, rect] of found) {
			let it = items.get(el);
			const fresh = !it;
			if (!it) {
				it = { big, ground: groundOf(el, big), written: {}, peaks: {}, seenAt: clock };
				items.set(el, it);
			}
			const t = b ? targetOf(it, b) : fallbackTarget(readability(fallback.lb, { margin: 1.3, ground: it.ground }));
			if (fresh) it.cur = { ...t };
			it.target = t;
			it.seenAt = clock;
			it.rect = rect;
			it.rectAt = clock;
			if (t.lb != null) lastLb.set(el, t.lb);
		}
		if (all) for (const [el, it] of items) if (clock - it.seenAt > FORGET_MS || !el.isConnected) items.delete(el);
	}

	if (debug) debug.button('明るさの地図', () => toggleOverlay());
	function toggleOverlay() {
		if (overlay) { overlay.remove(); overlay = null; return; }
		overlay = document.createElement('canvas');
		overlay.className = 'rd-overlay';
		Object.assign(overlay.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '60' });
		document.body.append(overlay);
		drawOverlay();
	}
	function drawOverlay() {
		const map = probe.map;
		if (!overlay) return;
		const dpr = Math.min(2, devicePixelRatio || 1);
		overlay.width = Math.round(innerWidth * dpr);
		overlay.height = Math.round(innerHeight * dpr);
		const g = overlay.getContext('2d');
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, innerWidth, innerHeight);
		if (map) {
			const cw = innerWidth / map.w, ch = innerHeight / map.h;
			for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
				const v = Math.round(255 * map.lum[y * map.w + x] ** (1 / 2.2));
				g.fillStyle = `rgba(${v},${v},${v},.82)`;
				g.fillRect(x * cw, y * ch, Math.ceil(cw), Math.ceil(ch));
			}
		}
		g.font = '11px ui-monospace, Menlo, monospace';
		g.lineWidth = 1.5;
		for (const [el, it] of items) {
			const r = el.getBoundingClientRect();
			g.strokeStyle = 'rgba(255,90,90,.9)';
			g.strokeRect(r.left, r.top, r.width, r.height);
			const label = `lb ${it.target.lb == null ? '–' : it.target.lb.toFixed(2)} dark ${it.cur.dark.toFixed(2)}`;
			g.fillStyle = 'rgba(0,0,0,.7)';
			g.fillRect(r.left, r.top, g.measureText(label).width + 8, 15);
			g.fillStyle = '#fff';
			g.fillText(label, r.left + 4, r.top + 11);
		}
	}

	return {
		update(dtMs) {
			clock += dtMs;
			const map = probe.map;
			// 地図がないときは、景色から推し量った明るさ（板ごとに、写しのカードの地も入れて濃さを決める）
			const fallback = isLow() || !map ? { lb: estimate() } : null;
			const fresh = !fallback && map.at !== mapAt;
			if (fresh) mapAt = map.at;
			sweepWait -= dtMs;
			scanWait -= dtMs;
			if (fresh || (fallback && sweepWait <= 0)) {
				sweepWait = SWEEP_MS;
				scanWait = SCAN_MS;
				measure(true, map, fallback);
				if (fresh) drawOverlay();
			} else if (scanWait <= 0) {
				scanWait = SCAN_MS;
				measure(false, map, fallback);
			}
			// 寄せて、変わった分だけ書く
			for (const [el, it] of items) {
				if (el.classList.contains('gp-far')) continue;
				for (const k in it.target) {
					if (k === 'lb') continue;
					const v = easeSafer(it.cur[k], it.target[k], dtMs, SAFER[k], ATTACK_MS, RELEASE_MS, RELEASE_RATE);
					it.cur[k] = Math.abs(v - it.target[k]) < 0.002 ? it.target[k] : v;
				}
				write(el, it);
			}
		},
		get lastLb() { return lastLb; },
		/** 確認用：板ごとの今の値 */
		get items() { return items; },
	};
}
