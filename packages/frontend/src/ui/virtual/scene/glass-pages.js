/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスのページ。視線を回した先に、ガラスの板が浮かぶ。並びはページの輪（logic/page-ring.js。焚き火が 0 番で、右へ順に並び、
// 最後のページが焚き火の左どなり）で、setRing で組み直す。1 ページごとの向きは、輪のページの数で均等に割る。
// 板は HTML を 3D の位置に置き（CSS3D）、後ろの景色をにじませて透かす。止まったときは正面を向き、文字がくっきり読める。
// 板に枠は付けない（縁の線・角の飾りなし）。--edge（夜は暖かい色、昼は澄んだ色）は、写しのアクセントの色に使う。
// 臨時のページ（設計 4.9）の板は、外に [拡大｜×] のカプセルを持ち、appear・vanish で 0.92 倍の薄い姿から広がる・縮んで消える。
// カプセルは、上のナビの段に入るなら Vue がそこに出し（chrome/VTempControls.vue）、板の外のものは隠す（#v-css3d[data-temp-ctrl-up]）。
// 拡大（setMax）は、板を置いてよい上下いっぱい・窓の横いっぱいに板を広げる（logic/temp-max.js）。中の画面は板の大きさに組み直す。
// 板の向きはページ送りの yawOf（間隔を動かしている間も、幅に合わせて動く）。

import * as THREE from 'three/webgpu';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { ringDistance } from '../logic/pager.js';
import { panelSize } from '../logic/panel-size.js';
import { ringYawStep } from '../logic/page-ring.js';
import { pageFit } from '../logic/page-top.js';
import { maxedBox } from '../logic/temp-max.js';
import { iconButton } from '../world/icons.js';

const DIST = { land: 2.7, port: 2.5 };
// 板の 1px が何 m か。板の大きさ（px）は写しの置き方（panelSize）に合わせる。お気に入りの横長だけ、縦に細い
const PX_M = { land: 0.0026, port: 0.001645 };
const smooth = v => v * v * (3 - 2 * v);
// 臨時のページの板が現れる前・消えたあとの大きさ
const TEMP_SCALE = 0.92;
// 大きくする・戻すときの、板が広がり直す時間
const MAX_BUMP_MS = 220;
const sizeOf = (id, port) => [...panelSize({ page: id, portrait: port }).box, port ? PX_M.port : PX_M.land];

const mixHex = (a, b, t) => {
	const ca = new THREE.Color(a);
	const cb = new THREE.Color(b);
	return `#${ca.lerp(cb, t).getHexString()}`;
};

/**
 * 板は setRing で渡す並び（輪の順）から組む。中身のない項目（焚き火）は、板を持たずに輪の場所だけ取る。
 * snap は写しのページ（createSnapPage の返すもの）。keepContent は回っている途中も中身を見せる板（タイムライン）
 * clear は、板を置いてよい上と下の端（画面の px。上のナビの下の縁＋あきと、下のページの点の上−あき）を返す
 * onNear(uid) は、板が輪の上で 1 ページより近づいたとき、板ごとに一度だけ呼ぶ（写しを前もって組むための知らせ）
 * closeLabel は臨時のページの × の名前（aria-label・ツールチップ）。外から字を渡すための口で、省くと日本語（モックと同じ）
 * maximizeLabel・restoreLabel は拡大のボタンの名前（大きくする・戻す）、controlsLabel は [拡大｜×] のカプセルの名前
 * onMaxChange(uid, maxed) は、板を大きくした・戻したときに呼ぶ（板の外のカプセルの拡大のボタンでも、setMax でも）
 */
export function createGlassPages({ container, camera, glassBlur = true, clear = () => null, onNear = null, closeLabel = 'このページを閉じる', maximizeLabel = '大きくする', restoreLabel = '元の大きさに戻す', controlsLabel = 'ページの操作', onMaxChange = null }) {
	const css = new CSS3DRenderer();
	css.domElement.style.pointerEvents = 'none';
	css.domElement.className = 'css3d-root glass-pages';
	container.appendChild(css.domElement);
	const scene = new THREE.Scene();

	let panels = [];
	let ringN = 1;
	let step = ringYawStep(1);
	let blur = glassBlur;
	const byUid = new Map();
	function makePanel({ uid, name, content, snap = null, keepContent = false, layoutPage, onClose = null }) {
		const box = document.createElement('div');
		box.className = `gpage glass3d${blur ? '' : ' no-blur'}`;
		box.setAttribute('role', 'region');
		box.setAttribute('aria-label', name);
		const inner = document.createElement('div');
		inner.className = snap ? 'gp-inner gp-snap' : 'gp-inner';
		inner.appendChild(content);
		box.appendChild(inner);
		// 臨時のページは、板の外の [拡大｜×] のカプセルで大きくする・閉じる（開いたボタンは別のページにあるので、ボタンを × に変えられない）
		let maxBtn = null;
		if (onClose) {
			box.classList.add('gp-temp');
			const ctrl = document.createElement('div');
			ctrl.className = 'gp-ctrl';
			ctrl.setAttribute('role', 'group');
			ctrl.setAttribute('aria-label', controlsLabel);
			maxBtn = iconButton('arrows-maximize', maximizeLabel, 'gp-max');
			maxBtn.setAttribute('aria-pressed', 'false');
			maxBtn.addEventListener('click', () => setMax(uid, !byUid.get(uid)?.max));
			const sep = document.createElement('span');
			sep.className = 'gp-ctrl-sep';
			sep.setAttribute('aria-hidden', 'true');
			const x = iconButton('x', closeLabel, 'gp-close');
			x.addEventListener('click', () => onClose());
			ctrl.append(maxBtn, sep, x);
			box.appendChild(ctrl);
		}
		const obj = new CSS3DObject(box);
		obj.visible = false;
		scene.add(obj);
		return { uid, i: 0, box, inner, obj, snap, layoutPage, maxBtn, max: false, maxBox: null, w: 0, h: 0, hideWhileTurning: !keepContent, pres: { v: 1, from: 1, to: 1, t: 0, dur: 0, onDone: null } };
	}
	/** 板の大きさ（板の px）。大きくした板は、測った大きさ（なければふだんの大きさ） */
	const boxOf = (p, port) => {
		if (p.max && p.maxBox) return p.maxBox;
		const [w, h] = sizeOf(p.layoutPage, port);
		return [w, h];
	};
	/** 板の大きさを DOM に書く（変わったときだけ。中の画面が組み直しになるので） */
	const applyBox = (p, port) => {
		const [w, h] = boxOf(p, port);
		if (w === p.w && h === p.h) return;
		p.w = w;
		p.h = h;
		p.box.style.width = `${w}px`;
		p.box.style.height = `${h}px`;
	};
	/** 大きくする・戻す。大きさが変わる間の動きは、薄く 0.96 倍ほどの姿から広がる（appear の短いもの）。中の画面は 1 度だけ組み直す */
	function setMax(uid, on) {
		const p = byUid.get(uid);
		if (!p?.maxBtn || p.max === !!on) return;
		p.max = !!on;
		if (!p.max) {
			p.maxBox = null;
			if (lastPortrait !== null) applyBox(p, lastPortrait);
		}
		const label = p.max ? restoreLabel : maximizeLabel;
		p.maxBtn.querySelector('.ti').className = `ti ti-arrows-${p.max ? 'minimize' : 'maximize'}`;
		p.maxBtn.setAttribute('aria-label', label);
		p.maxBtn.title = label;
		p.maxBtn.setAttribute('aria-pressed', String(p.max));
		p.box.classList.toggle('gp-maxed', p.max);
		if (p.pres.to === 1 && p.pres.v === 1) Object.assign(p.pres, { v: 0.5, from: 0.5, to: 1, t: 0, dur: MAX_BUMP_MS, onDone: null });
		onMaxChange?.(uid, p.max);
	}
	const dir = new THREE.Vector3();
	const probe = new THREE.Vector3();
	let PAGE_Y = 1.45; // 板の真ん中の高さ（m）。2F では書斎の目の高さに合わせて上げる（setBaseY）
	const NO_FIT = { scale: 1, lift: 0 };
	let lastW = 0;
	let lastH = 0;
	let lastPortrait = null;
	let lastK = 0;
	// 近づいたと知らせ済みの板（onNear は板ごとに一度だけ）
	const nearSent = new Set();
	let snapPanels = [];
	let lastEdge = null;
	let hostEdge = null;
	let hiddenAt = null;

	const layoutPanel = (p, port) => {
		applyBox(p, port);
		p.box.classList.toggle('portrait', port);
		p.snap?.setLayout({ portrait: port });
	};

	return {
		/** 板の真ん中の高さ（m）を変える（階を移ったとき） */
		setBaseY(y) {
			PAGE_Y = y;
		},
		/**
		 * 輪を組み直す。同じ uid の板は作り直さずに使い回し（写しを組み直さない）、なくなった uid の板は景色と DOM から外す。
		 * @param {Array<{ uid: string, name: string, content: HTMLElement | null, snap?: object | null, keepContent?: boolean, layoutPage: string }>} list
		 */
		setRing(list) {
			hiddenAt = null;
			ringN = Math.max(1, list.length);
			step = ringYawStep(ringN);
			const keep = new Set();
			const next = [];
			list.forEach((item, i) => {
				if (!item.content) return;
				let p = byUid.get(item.uid);
				if (!p) {
					p = makePanel(item);
					byUid.set(item.uid, p);
					if (lastPortrait !== null) layoutPanel(p, lastPortrait);
				}
				p.i = i;
				p.box.setAttribute('aria-label', item.name);
				keep.add(item.uid);
				next.push(p);
			});
			for (const [uid, p] of byUid) {
				if (keep.has(uid)) continue;
				scene.remove(p.obj);
				p.box.remove();
				byUid.delete(uid);
				nearSent.delete(uid);
			}
			panels = next;
			snapPanels = panels.filter(p => p.snap);
			// 写しのアクセントの色は、新しく入った板にも書き直す
			hostEdge = null;
		},
		/**
		 * pagerPos はページの位置（輪の上の小数。ページの数を超えても、0 を下回ってもよい）。portrait は縦長の度合い、day は昼の度合い、hide は退ける度合い。
		 * yawOf は輪のページの向き、viewYaw は今見ている向き（ページ送りの yawOf・yaw。省くと輪を均等に割った向き）
		 */
		update(dtMs, pagerPos, { portrait, day, hide = 0, yawOf = i => i * step, viewYaw = pagerPos * step }) {
			const port = portrait > 0.5;
			// 景色だけのページで全ての板を退け終えたら、街を周回しても
			// 板の投影・ナビの採寸・CSS3D の更新は不要。幅や並びが変われば再計算する。
			if (hiddenAt === pagerPos && port === lastPortrait && lastW === innerWidth && lastH === innerHeight &&
				panels.every(p => p.pres.v === p.pres.to)) return;
			hiddenAt = null;
			if (port !== lastPortrait) {
				lastPortrait = port;
				for (const p of panels) layoutPanel(p, port);
			}
			const dist = port ? DIST.port : DIST.land;
			const edge = mixHex('#ffd9a8', '#c8f4ff', day);
			if (edge !== lastEdge) {
				lastEdge = edge;
				css.domElement.style.setProperty('--edge', edge);
			}
			// 止まっているかどうか（ページの位置が整数のすぐそば）。写しの中まで及ぶ書き替えは、止まっている間だけにする
			const resting = Math.abs(pagerPos - Math.round(pagerPos)) < 0.002;
			// 板の 1px が画面の上で何 px に見えるか。押す部品が画面の上で小さくなりすぎないよう、CSS で下限に使う
			const k = (port ? PX_M.port : PX_M.land) * innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
			const kBoard = k;
			if (Math.abs(k - lastK) > 0.005) {
				lastK = k;
				css.domElement.style.setProperty('--gp-k', k.toFixed(3));
			}
			// 板は、上のナビ（左右のカプセル）の下と下のページの点の上のあいだに収める。かかるなら下げ、背が高すぎれば縮める（logic/page-top.js）。
			// 正面の向きで、板の上と下の縁の真ん中を画面に写して測る（カメラが少し下を向いているので、真ん中から半分を引くより正確）。高さごとに 1 コマ 1 回
			const room = clear();
			const pxPerM = innerHeight / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
			dir.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, viewYaw);
			const fx = camera.position.x + dir.x * dist;
			const fz = camera.position.z + dir.z * dist;
			const fits = new Map();
			const fitFor = hM => {
				if (!room) return NO_FIT;
				let f = fits.get(hM);
				if (f) return f;
				probe.set(fx, PAGE_Y + hM / 2, fz).project(camera);
				const topPx = (1 - probe.y) / 2 * innerHeight;
				probe.set(fx, PAGE_Y - hM / 2, fz).project(camera);
				const bottomPx = (1 - probe.y) / 2 * innerHeight;
				f = pageFit({ topPx, bottomPx, clearTop: room.top, clearBottom: room.bottom, pxPerM });
				fits.set(hM, f);
				return f;
			};
			for (const p of panels) {
				// 臨時のページの板の現れ方・消え方
				const pr = p.pres;
				if (pr.v !== pr.to) {
					pr.t = Math.min(pr.dur, pr.t + dtMs);
					pr.v = pr.dur > 0 && pr.t < pr.dur ? pr.from + (pr.to - pr.from) * smooth(pr.t / pr.dur) : pr.to;
					if (pr.v === pr.to && pr.onDone) {
						const f = pr.onDone;
						pr.onDone = null;
						f();
					}
				}
				// 輪の上の近さ（つなぎ目をまたいでも続けて測る）
				const off = ringDistance(pagerPos, p.i, ringN);
				if (off < 1 && onNear && !nearSent.has(p.uid)) {
					nearSent.add(p.uid);
					onNear(p.uid);
				}
				// 写しは、前もって組めていなければ、輪の上で 1 ページより近づいたときに組む。正面で止まるまでは動きを止めておく
				if (p.snap) {
					p.snap.setNear(off < 1);
					p.snap.setSettled(off < 0.02);
				}
				// 写しの板は、遠くても display:none にしない（出し直すたびに約 1,900 要素の組み直しと並べが走り、回る途中でつかえるため）。
				// 代わりに透明のまま残し、後ろをにじませる処理だけ止める（.gp-far）。視界に入るときの手間は 1ms 未満になる
				const far = off >= 0.98;
				p.obj.visible = !far || !!p.snap;
				if (far && p.far && p.pe === 'none') continue;
				p.far = far;
				if (p.snap) p.box.classList.toggle('gp-far', far);
				if (!p.obj.visible) continue;
				const yaw = yawOf(p.i);
				dir.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
				const pxM = port ? PX_M.port : PX_M.land;
				// 大きくした板は、板を置いてよい上下いっぱい・窓の横いっぱい（窓の大きさ・ナビの高さが変わったら測り直す）
				if (p.max) {
					p.maxBox = room ? maxedBox({ top: room.top, bottom: room.bottom, viewportWidth: innerWidth, k: kBoard }) : null;
					applyBox(p, port);
				}
				const fit = fitFor(p.h * pxM);
				p.obj.position.set(camera.position.x + dir.x * dist, PAGE_Y - fit.lift, camera.position.z + dir.z * dist);
				p.obj.rotation.set(0, yaw, 0);
				p.obj.scale.setScalar(pxM * fit.scale * (TEMP_SCALE + (1 - TEMP_SCALE) * pr.v));
				// 近づくほど、くっきり現れる
				// お知らせのダイアログの間（hide）は、板を退ける
				const k = (1 - Math.min(1, Math.max(0, (off - 0.2) / 0.75))) * (1 - hide) * pr.v;
				// 変わったときだけ書く（止まっている間は毎コマ同じ値。CSS の transition は掛けていない：VPageHost.vue の .gpage）
				const op = k.toFixed(3);
				if (op !== p.op) {
					p.op = op;
					p.box.style.opacity = op;
				}
				// 見えなくなる板にフォーカスが残っていたら外す（残ったまま aria-hidden にすると、読み上げから見えないものを選んでいることになる）
				const gone = off > 0.3 || pr.to === 0;
				if (gone !== p.gone) {
					p.gone = gone;
					p.box.setAttribute('aria-hidden', String(gone));
					if (gone && p.box.contains(document.activeElement)) {
						let a = document.activeElement;
						while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
						a?.blur();
					}
				}
				// pointer-events は子に受け継がれるので、写しの板で切り替えると写しの全要素が組み直しになる。写しの板は止まっている間だけ切り替える
				const pe = off < 0.3 && hide < 0.5 && pr.to !== 0 ? 'auto' : 'none';
				if (pe !== p.pe && (!p.snap || resting)) {
					p.pe = pe;
					p.box.style.pointerEvents = pe;
				}
				p.box.classList.toggle('settled', off < 0.02);
				if (p.hideWhileTurning) p.inner.classList.toggle('gp-empty', off >= 0.5);
			}
			// 写しのアクセントの色（--edge）は、写しの根で止めてあるので、止まっている間に変わっていたら書き替える
			if (resting && hostEdge !== lastEdge) {
				hostEdge = lastEdge;
				for (const p of snapPanels) p.snap.el.style.setProperty('--edge', lastEdge);
			}
			if (innerWidth !== lastW || innerHeight !== lastH) {
				lastW = innerWidth;
				lastH = innerHeight;
				css.setSize(lastW, lastH);
			}
			css.render(scene, camera);
			if (Number.isInteger(pagerPos) && panels.every(p => ringDistance(pagerPos, p.i, ringN) >= 1)) hiddenAt = pagerPos;
		},
		/** 臨時のページの板を大きくする・戻す（logic/temp-max.js）。臨時でない・ない板なら何もしない */
		setMax,
		/** 臨時のページの板を、0.92 倍の透明な姿から ms かけて広げる（0 ならその場で） */
		appear(uid, ms) {
			const p = byUid.get(uid);
			if (!p) return;
			Object.assign(p.pres, { v: ms > 0 ? 0 : 1, from: 0, to: 1, t: 0, dur: ms, onDone: null });
		},
		/** 臨時のページの板を、ms かけて 0.92 倍へ縮めながら薄れさせ、消えたら onDone（0 ならその場で） */
		vanish(uid, ms, onDone = null) {
			const p = byUid.get(uid);
			if (!p) return onDone?.();
			Object.assign(p.pres, { from: p.pres.v, to: 0, t: 0, dur: ms, onDone });
			if (!(ms > 0)) {
				p.pres.v = 0;
				p.pres.onDone = null;
				onDone?.();
			}
		},
		setGlassBlur(on) {
			blur = on;
			for (const p of panels) p.box.classList.toggle('no-blur', !on);
		},
		/** そのページの板までの距離（ピント合わせに使う） */
		distance(portrait) {
			return portrait > 0.5 ? DIST.port : DIST.land;
		},
	};
}
