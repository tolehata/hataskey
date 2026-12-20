/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// エレベーターの扉（フロアの設計 5.3）。カメラの子として景色の中に置き、景色と同じ色の調子・後処理（にじみ・粒・周辺の暗さ）で仕上げる。
// 奥から すりガラス（細い真鍮の枠と横桟 2 本。乳白の畝越しに奥が透ける）→ 真鍮の蛇腹の格子（閉まるにつれて菱形が横に伸び、影がすりガラスに落ちる）
// → 胡桃の木（木目・漆の艶・真鍮の象嵌の縁取り 2 重）→ ブロンズ（縦の細い筋と筋に沿って伸びる光沢・合わせ目の真鍮の帯・左右で対になる街並みの浮き彫り）。
// 上にブロンズのまぐさと針の階数計（真鍮の縁・ガラスの蓋・数字 1・2・針の影）。縦長の画面では、まぐさの上のかごの胡桃の壁と、足もとの真鍮の敷居と床が見える。
// 光らせるのは state.lamp の数字だけ。上がる（下がる）間は、まぐさの下の隙間と合わせ目から通り過ぎる階の明かりが流れる（上がるときは上から下）。
// 光は扉の素材だけに当てる（かごの天井の灯り 1 つと、弱い回り込み。景色の灯りは当てない。灯りを景色に足すと景色の素材がすべて組み直しになるため、
// 灯りは景色の木に入れず、位置を毎コマ自分で合わせる）。映り込みは、かごの中を描いた小さな絵から。
// 寸法は logic/doorway.js（出入口の幅を 1 とした比）。カメラの前 DIST の所に、画面の幅いっぱいに置く（カメラの画角と縦横比から毎コマ大きさを合わせる）。
// 画面の縦横比が変わったら、扉が開いて見えていない間に組み直す（閉じている間は縦に伸ばしてしのぐ）。低い段（すりガラスなし）は格子とブロンズの 2 重。
// 木目と筋は素材の座標で描く。扉の浮き彫りは縦横比が変わったときだけ同じ型に焼き直す。

import * as THREE from 'three/webgpu';
import { uniform, float, vec2, vec3, positionLocal, abs, fract, smoothstep, step, mix, fwidth, max, min, exp, mx_noise_float, lights, uv, texture } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fitInstanceBuffers } from './instance-buffers.js';
import { castRelief, newRelief } from './elevator-relief.js';
import { doorwayFit } from '../logic/doorway.js';

/** カメラから扉の表（ブロンズ）までの距離（m）。景色の物はこれより近くに来ない */
const DIST = 0.35;
/** 扉 1 枚が出入口の端から戸袋に入っている分（出入口の幅 1 に対して）。奥の扉が遠近で小さく見えても画面の端に隙間を作らない */
const POCKET = 0.22;
/** 開いたときに扉がずれる量（画面の外まで） */
const OPEN = 0.66;
/** ブロンズの合わせ目の細い隙間（片側）。ここから通り過ぎる階の明かりが見える */
const SEAM_GAP = 0.0016;
/** 層の表の z（扉の手前の面を 0 とした奥行き）と厚み */
const Z = { bronze: 0, walnut: -0.017, lattice: -0.034, glass: -0.05 };
const THICK = { bronze: 0.012, walnut: 0.013, glass: 0.006 };
/** 蛇腹：戸袋の奥の留め（合わせ目からの距離）と、たたんだ幅 */
const L_ANCHOR = 0.72;
const L_MIN = 0.13;
const BAR = { w: 0.0042, d: 0.004, post: 0.0062, postD: 0.009, rail: 0.011, railD: 0.01, dz: 0.0024 };
/** 階の数字の灯り（琥珀色・一点の光）と、灯る・消える速さ（秒） */
const AMBER = new THREE.Color(0.86, 0.335, 0.037);
const LAMP_GAIN = 1.65;
const LAMP_TAU = 0.16;
/** 針の振れ（1F は左、2F は中央、3F は右。操作盤と同じ）。書斎の奥の壁の扉の階数計も同じ */
export const NEEDLE_DEG = 64;
/** 天井の灯りが扉の真ん中に当てる明るさ（扉の大きさ・画角が変わっても同じになるよう、距離の 2 乗で強さを合わせる） */
const CEIL_E = 1.1;
const FILL = 0.32;

// ── 色（線形） ──
const BRONZE = new THREE.Color(0.41, 0.245, 0.135);
const BRASS = new THREE.Color(0.79, 0.545, 0.243);
const WALNUT_DARK = new THREE.Color(0.042, 0.021, 0.011);
const WALNUT_LIGHT = new THREE.Color(0.13, 0.068, 0.034);

const clamp01 = x => (x <= 0 ? 0 : x >= 1 ? 1 : x);
const c3 = c => vec3(c.r, c.g, c.b);

/**
 * かごの中を描いた映り込みの絵（正距円筒。u=0.75 がカメラの後ろ＝扉に映る向き。扉には u 0.65〜0.85・v 0.34〜0.66 ほどが映る）。
 * 金属はこの絵だけで光る（点の灯りの鋭い照り返しは後処理で光の輪になるため）。暗い胡桃の壁に、後ろの壁の縦長のすりガラスの灯り（扉に縦の光沢の帯を作る）と、
 * 左右の控えめな灯り、腰の高さの真鍮の手すり（筋に沿って縦にぼける）、天井のほの明るさ、暗い床。いちばん明るい所でも、後処理の光の輪が出ない明るさに抑える
 */
function interiorEnv() {
	const w = 1024, h = 512;
	const cv = document.createElement('canvas');
	cv.width = w;
	cv.height = h;
	const g = cv.getContext('2d');
	const wall = g.createLinearGradient(0, 0, 0, h);
	wall.addColorStop(0, '#3a2414');
	wall.addColorStop(0.3, '#2c1b0e');
	wall.addColorStop(0.5, '#24160b');
	wall.addColorStop(0.62, '#120b06');
	wall.addColorStop(1, '#050302');
	g.fillStyle = wall;
	g.fillRect(0, 0, w, h);
	// 壁の板の目地
	g.fillStyle = 'rgba(0,0,0,.35)';
	for (let x = 0; x < w; x += 44) g.fillRect(x, h * 0.14, 3, h * 0.4);
	// 縦長のすりガラスの灯り（後ろの壁の真ん中と、左右に弱く）。左右の縁はやわらかく（上下は筋に沿ってぼける）
	const panel = (u, du, v0, v1, a) => {
		const x0 = (u - du / 2) * w, x1 = (u + du / 2) * w;
		const y0 = (1 - v1) * h, y1 = (1 - v0) * h;
		const gx = g.createLinearGradient(x0, 0, x1, 0);
		gx.addColorStop(0, 'rgba(240,214,174,0)');
		gx.addColorStop(0.3, `rgba(240,214,174,${a})`);
		gx.addColorStop(0.7, `rgba(240,214,174,${a})`);
		gx.addColorStop(1, 'rgba(240,214,174,0)');
		g.fillStyle = gx;
		g.fillRect(x0, y0, x1 - x0, y1 - y0);
	};
	panel(0.75, 0.05, 0.3, 0.86, 0.95);
	panel(0.64, 0.025, 0.36, 0.8, 0.32);
	panel(0.86, 0.025, 0.36, 0.8, 0.32);
	// 真鍮の手すり（腰の高さ）
	const rail = g.createLinearGradient(0, h * 0.535, 0, h * 0.565);
	rail.addColorStop(0, 'rgba(220,170,100,0)');
	rail.addColorStop(0.5, 'rgba(220,170,100,.35)');
	rail.addColorStop(1, 'rgba(220,170,100,0)');
	g.fillStyle = rail;
	g.fillRect(0, h * 0.535, w, h * 0.03);
	// 天井のほの明るさ（後ろ上）
	const gr = g.createRadialGradient(0.75 * w, 0, 4, 0.75 * w, 0, h * 0.4);
	gr.addColorStop(0, 'rgba(240,210,165,.6)');
	gr.addColorStop(1, 'rgba(220,170,120,0)');
	g.fillStyle = gr;
	g.fillRect(0, 0, w, h * 0.4);
	const t = new THREE.CanvasTexture(cv);
	t.mapping = THREE.EquirectangularReflectionMapping;
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}

/** 階数計の文字盤（暗い琺瑯に、真鍮の細い弧と目盛り）。円の絵の上半分を使う。灯った数字だけが浮かぶように暗くする（書斎の扉の上の階数計も使う） */
export function dialFaceTexture() {
	const s = 512;
	const cv = document.createElement('canvas');
	cv.width = s;
	cv.height = s;
	const g = cv.getContext('2d');
	const c = s / 2;
	const face = g.createRadialGradient(c, c, 10, c, c, c);
	face.addColorStop(0, '#161e23');
	face.addColorStop(0.73, '#102227');
	face.addColorStop(1, '#070f13');
	g.fillStyle = face;
	g.fillRect(0, 0, s, s);
	const arc = (r, w, color) => {
		g.beginPath();
		g.arc(c, c, r * c, Math.PI, Math.PI * 2);
		g.strokeStyle = color;
		g.lineWidth = w;
		g.stroke();
	};
	for (let r = 14; r < c; r += 5) arc(r / c, 1, 'rgba(180,205,207,.065)');
	arc(0.958, 4, '#d5b979');
	arc(0.872, 2, '#a07a3c');
	arc(0.43, 2, '#947144');
	for (let k = -12; k <= 12; k++) {
		const a = k * NEEDLE_DEG / 10 * Math.PI / 180;
		const major = k % 10 === 0;
		const r = major ? 0.827 : k % 5 === 0 ? 0.85 : 0.88;
		g.beginPath();
		g.moveTo(c + Math.sin(a) * c * r, c - Math.cos(a) * c * r);
		g.lineTo(c + Math.sin(a) * c * 0.93, c - Math.cos(a) * c * 0.93);
		g.lineWidth = major ? 8 : 3;
		g.strokeStyle = major ? '#ffe6a7' : '#cca371';
		g.stroke();
	}
	const light = g.createLinearGradient(c * 0.4, c * 0.6, c * 1.6, c);
	light.addColorStop(0, 'rgba(222,227,240,.09)');
	light.addColorStop(0.4, 'rgba(222,227,240,0)');
	g.fillStyle = light;
	g.fillRect(0, 0, s, c);
	const t = new THREE.CanvasTexture(cv);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 4;
	return t;
}

/** 階数計の 3 文字を 1 枚にまとめる。原点は針の軸、UV の各 1/3 が 1 文字。 */
export function dialNumbers(width, height, reach, drop) {
	const tiles = [-1, 0, 1].map((sign, i) => {
		const a = sign * NEEDLE_DEG * Math.PI / 180;
		const tile = new THREE.PlaneGeometry(width, height);
		const st = tile.attributes.uv;
		for (let k = 0; k < st.count; k++) st.setX(k, (st.getX(k) + i) / 3);
		return tile.translate(Math.sin(a) * reach, Math.cos(a) * reach - drop, 0);
	});
	const geometry = mergeGeometries(tiles);
	for (const tile of tiles) tile.dispose();
	return geometry;
}

/** 階数計の数字（白の字。不透明度として使う）。Righteous が読めたら描き直す（書斎の扉の上の階数計も使う） */
export function digitTexture(ch) {
	const digits = [...ch];
	const cv = document.createElement('canvas');
	cv.width = 128 * digits.length;
	cv.height = 160;
	const t = new THREE.CanvasTexture(cv);
	const draw = () => {
		const g = cv.getContext('2d');
		g.clearRect(0, 0, cv.width, cv.height);
		g.fillStyle = '#fff';
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.font = '400 132px "Camp Righteous", system-ui, sans-serif';
		digits.forEach((digit, i) => g.fillText(digit, 64 + 128 * i, 84));
		t.needsUpdate = true;
	};
	draw();
	document.fonts?.load('400 132px "Camp Righteous"', ch).then(draw, () => {});
	return t;
}

/**
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ glassBlur?: boolean }} quality
 * @param {{ layers?: 2|4, renderer?: THREE.WebGPURenderer }} [opts] layers を省くと画質から（すりガラスがあれば 4 重、なければ 2 重）。
 *   renderer：映り込みの絵を先に PMREM にする（素材に任せた自動の PMREM は、この組み立てでは黒のままだった）
 */
export function createElevatorDoors(scene, camera, quality, { layers, renderer = null } = {}) {
	if (!camera.parent) scene.add(camera);
	const layersFor = q => (q.glassBlur ? 4 : 2);
	let wantLayers = layers ?? layersFor(quality);

	// ── 組み立ての入れ物：root（カメラの子。大きさを毎コマ合わせる）→ stretch（閉じている間の縦の伸ばし）→ body（着いたときの沈み） ──
	const root = new THREE.Group();
	root.name = 'elevator-doors';
	root.visible = false;
	camera.add(root);
	const stretch = new THREE.Group();
	const body = new THREE.Group();
	root.add(stretch);
	stretch.add(body);

	// ── 灯り：景色の木には入れない（入れると景色の素材がすべて組み直しになる）。位置は毎コマ root から計算する ──
	const ceil = new THREE.PointLight(0xffd3a2, 0, 0, 2);
	const fill = new THREE.HemisphereLight(0xffe0bc, 0x160c06, FILL);
	fill.position.set(0, 1, 0);
	fill.updateMatrixWorld();
	// 木・文字盤（照り返しの穏やかな物）には天井の灯り、金属には回り込みだけ（金属は映り込みの絵で光る）
	const lightsNode = lights([ceil, fill]);
	const metalLights = lights([fill]);
	const envSrc = interiorEnv();
	const generator = renderer ? new THREE.PMREMGenerator(renderer) : null;
	const reflections = generator?.fromEquirectangular(envSrc);
	generator?.dispose();
	const env = reflections?.texture ?? envSrc;
	if (reflections) envSrc.dispose();
	let lightK = 1;
	const dialC = new THREE.Vector3();
	const dialE = new THREE.Vector3();

	const uYb = uniform(-0.3); // 扉の下端（出入口の座標）
	const uYt = uniform(0.2); // 扉の上端（まぐさの下）
	const relief = newRelief();
	const uRide = uniform(0); // 通り過ぎる階の明かりの強さ（0〜1）
	const uRidePhase = uniform(0);
	const uLight = uniform(1);
	const uLit = [uniform(0), uniform(0), uniform(0)]; // 数字 1・2・3 の灯り

	/** 映り込みの絵を使う素材（起動の灯りが点く間は、映り込みも灯りと一緒に弱める） */
	const envMats = [];
	const prep = m => {
		m.lightsNode = m.metalness >= 0.5 ? metalLights : lightsNode;
		m.envMap = env;
		m.fog = false;
		envMats.push(m);
		return m;
	};
	/** 線を画面の画素に合わせて滑らかに描く：中心からの距離 d が半幅 w の内側で 1 */
	const line = (d, w) => {
		const fw = max(fwidth(d), 1e-5);
		return float(1).sub(smoothstep(float(w).sub(fw), float(w).add(fw), d));
	};

	// ── 素材 ──
	// ブロンズの扉：縦の細い筋（粗さと色のゆらぎ）、筋に沿って縦に伸びる光沢（異方性）、合わせ目の真鍮の帯、日輪の彫り
	const bronzeLeafMat = (() => {
		const m = prep(new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: 0.3 }));
		m.anisotropy = 0.6;
		m.anisotropyRotation = Math.PI / 2;
		m.envMapIntensity = 1.35;
		const p = positionLocal;
		const x = abs(p.x); // 合わせ目からの距離
		const y = p.y.sub(uYb); // 扉の下端からの高さ
		const st = vec2(x.mul(2), y.div(uYt.sub(uYb))).clamp(0, 1);
		const patina = texture(relief, st).rgb;
		const streak = mx_noise_float(vec3(x.mul(470), y.mul(4.5), 0.0));
		const band = line(x, 0.004);
		const groove = line(abs(x.sub(0.005)), 0.0012);
		const matte = max(groove, patina.b);
		const bright = max(band, patina.g);
		const base = c3(BRONZE).mul(streak.mul(0.18).add(1)).mul(patina.r.mul(1.66).add(0.11));
		m.colorNode = mix(base, c3(BRASS), bright).mul(float(1).sub(matte.mul(0.6)));
		m.roughnessNode = mix(float(0.34).add(streak.mul(0.12)), float(0.19), bright).add(matte.mul(0.26));
		return m;
	})();
	// まぐさ：同じブロンズ。筋は横（長い向き）
	const bronzePlainMat = (() => {
		const m = prep(new THREE.MeshPhysicalNodeMaterial({ metalness: 1, roughness: 0.38 }));
		m.envMapIntensity = 0.85;
		const p = positionLocal;
		const streak = mx_noise_float(vec3(p.x.mul(0.7), p.y.mul(260), 0.0)).mul(0.6).add(mx_noise_float(vec3(p.x.mul(2.2), p.y.mul(860), 2.0)).mul(0.4));
		m.colorNode = c3(BRONZE).mul(streak.mul(0.07).add(0.96));
		m.roughnessNode = float(0.38).add(streak.mul(0.07));
		return m;
	})();
	// 胡桃：縦の木目（ゆらいだ年輪の縞・導管の細かい点・ゆるい杢）に漆の艶。扉は真鍮の象嵌の縁取りを 2 重、壁と床は板の目地
	const walnutNodes = ({ grooves = 0, inlay = false, along = 'y' } = {}) => {
		const p = positionLocal;
		const a = along === 'y' ? abs(p.x) : p.x; // 木目を横切る向き
		const b = along === 'y' ? p.y : p.z; // 木目に沿う向き
		const warp = mx_noise_float(vec3(a.mul(3.0), b.mul(0.55), 1.7)).mul(0.16).add(mx_noise_float(vec3(a.mul(11.0), b.mul(2.1), 5.1)).mul(0.035));
		const g = fract(a.add(warp).mul(89));
		const ring = smoothstep(0.0, 0.67, g).mul(float(1).sub(smoothstep(0.7, 1, g)));
		const pores = mx_noise_float(vec3(a.mul(380), b.mul(12), 9.0)).mul(0.5).add(0.5);
		const figure = mx_noise_float(vec3(a.mul(1.6), b.mul(0.3), 2.0)).mul(0.5).add(0.5);
		let color = mix(c3(WALNUT_DARK), c3(WALNUT_LIGHT), ring.mul(0.5).add(figure.mul(0.5))).mul(pores.mul(0.16).add(0.9));
		let rough = float(0.5).add(pores.mul(0.08));
		let metal = float(0);
		if (grooves > 0) {
			const gx = abs(fract(a.div(grooves)).sub(0.5)).mul(grooves);
			const gl = line(abs(gx.sub(grooves / 2)), 0.0016);
			color = mix(color, color.mul(0.25), gl);
		}
		if (inlay) {
			// 見えている扉の四辺からの距離（合わせ目・出入口の端・上・下）
			const d = min(min(abs(p.x), float(0.5).sub(abs(p.x))), min(p.y.sub(uYb), uYt.sub(p.y)));
			const l = max(line(abs(d.sub(0.03)), 0.0017), line(abs(d.sub(0.043)), 0.0011)).mul(smoothstep(0.0, 0.004, d));
			color = mix(color, c3(BRASS), l);
			rough = mix(rough, float(0.42), l);
			metal = l;
		}
		return { color, rough, metal };
	};
	const walnutMat = (opts, clearcoat = 1, clearcoatRoughness = 0.24) => {
		const m = prep(new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5, clearcoat, clearcoatRoughness }));
		m.envMapIntensity = 0.8;
		const n = walnutNodes(opts);
		m.colorNode = n.color;
		m.roughnessNode = n.rough;
		m.metalnessNode = n.metal;
		return m;
	};
	const walnutLeafMat = walnutMat({ inlay: true });
	// かごの壁は天井の灯りに近く、鏡のように照り返す所が壁の上に来る（縦長）ので、艶は控えめに
	const walnutWallMat = walnutMat({ grooves: 0.11 }, 0.3, 0.45);
	const floorMat = walnutMat({ grooves: 0.09, along: 'z' }, 0.4);
	// 真鍮（格子・枠・敷居・階数計の縁）
	const brassMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.3 }));
		m.envMapIntensity = 1;
		const n = mx_noise_float(positionLocal.mul(vec3(60, 60, 60)));
		m.colorNode = c3(BRASS).mul(n.mul(0.05).add(1));
		m.roughnessNode = float(0.3).add(n.mul(0.05));
		return m;
	})();
	// まぐさの上下の縁：古びた真鍮（明るすぎると後処理の色ずれで縁が光って見える）
	const brassDimMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.4 }));
		m.colorNode = c3(BRASS).mul(0.55);
		return m;
	})();
	// 敷居：真鍮に戸の溝 2 本
	const sillMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.34 }));
		const z = positionLocal.z;
		const gr = max(line(abs(z.sub(-0.012)), 0.0022), line(abs(z.sub(-0.034)), 0.0022));
		m.colorNode = mix(c3(BRASS).mul(0.9), c3(BRASS).mul(0.18), gr);
		m.roughnessNode = mix(float(0.34), float(0.7), gr);
		return m;
	})();
	// 縦の細い畝をつけたすりガラス。背景を複写して縮小する透過パスは使わず、
	// かごの映り込みと半透明の乳白を重ねる。HDR の階からも同じ材質で開閉できる。
	const glassMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({
			transparent: true, depthWrite: false, metalness: 0.18, roughness: 0.52,
		}));
		const x = abs(positionLocal.x);
		const rib = line(abs(fract(x.mul(78)).sub(0.5)), 0.084);
		const frost = mx_noise_float(vec3(x.mul(513), positionLocal.y.mul(95), 0.7));
		m.colorNode = mix(vec3(0.48, 0.49, 0.42), vec3(0.87, 0.79, 0.61), rib);
		m.roughnessNode = float(0.55).add(frost.mul(0.08)).sub(rib.mul(0.16));
		m.opacityNode = float(0.56).add(frost.mul(0.082)).add(rib.mul(0.22));
		return m;
	})();
	const latticeShadowMat = (() => {
		const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
		m.colorNode = vec3(0.01, 0.006, 0.003);
		m.opacityNode = float(1).sub(smoothstep(0.12, 0.5, abs(uv().y.sub(0.5)))).mul(0.34);
		m.fog = false;
		return m;
	})();
	const hubMat = prep(new THREE.MeshStandardNodeMaterial({ color: 0xc69350, metalness: 0.72, roughness: 0.28, emissive: 0x79481e }));
	const needleMat = prep(new THREE.MeshStandardNodeMaterial({ color: 0xffd59a, metalness: 0.54, roughness: 0.22, emissive: 0xe7994a }));
	const needleShadowMat = (() => {
		const m = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
		m.fog = false;
		return m;
	})();
	const faceMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.62 }));
		m.map = dialFaceTexture();
		m.emissiveMap = m.map;
		m.emissive.setScalar(0.46);
		return m;
	})();
	const dialGlassMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.075, depthWrite: false }));
		m.envMapIntensity = 1.2;
		m.lightsNode = metalLights; // ガラスの蓋も映り込みだけ（点の灯りの照り返しは光の輪になる）
		return m;
	})();
	// 数字：真鍮色の字。灯ると琥珀色（光らせるのはこれだけ）
	// 数字ごとの点灯は維持し、3枚の小さな平面を一つの素材と画像にまとめる。
	const digits = digitTexture('123');
	const digitMat = (() => {
		const m = prep(new THREE.MeshStandardNodeMaterial({ metalness: 0.2, roughness: 0.5, transparent: true, depthWrite: false }));
		const x = uv().x;
		const lit = mix(mix(uLit[0], uLit[1], step(1 / 3, x)), uLit[2], step(2 / 3, x));
		m.colorNode = vec3(0.27, 0.19, 0.09);
		m.emissiveNode = mix(vec3(0.24, 0.217, 0.19), c3(AMBER).mul(LAMP_GAIN), lit).mul(uLight);
		m.opacityNode = texture(digits).a;
		return m;
	})();
	// 通り過ぎる階の明かり：合わせ目の奥とまぐさの下の隙間。動いていないときは暗い隙間に見える
	const rideColor = y => {
		const f = fract(y.mul(0.95).add(uRidePhase));
		const bandL = exp(f.sub(0.5).mul(f.sub(0.5)).mul(-38));
		return vec3(1.0, 0.64, 0.33).mul(bandL.mul(uRide).mul(0.44)).add(vec3(0.004, 0.003, 0.002));
	};
	const seamMat = (() => {
		const m = new THREE.MeshBasicNodeMaterial();
		m.colorNode = rideColor(positionLocal.y);
		m.fog = false;
		return m;
	})();
	const slitMat = (() => {
		const m = new THREE.MeshBasicNodeMaterial();
		// 横いっぱいの細い線なので、合わせ目より控えめに（光の筋に見せない）
		m.colorNode = rideColor(uYt.add(0.02)).mul(0.55);
		m.fog = false;
		return m;
	})();
	// 動きを減らす設定の入れ替えの幕は、DOM の幕（index.html の #floor-veil）。景色の幕にすると、
	// ガラスのページや人の札（DOM）の上に掛からず、入れ替えが透けて見えるため

	// ── 組み立て（寸法が変わったら作り直す） ──
	let built = null; // { aspect, viewH, fit, layers, leaves, gates, top, bottom, geos }
	const unitBox = new THREE.BoxGeometry(1, 1, 1);
	const shadowPlane = new THREE.PlaneGeometry(1, 2.6);
	const mat4 = new THREE.Matrix4();
	const qz = new THREE.Quaternion();
	const vpos = new THREE.Vector3();
	const vscl = new THREE.Vector3();
	const Zaxis = new THREE.Vector3(0, 0, 1);

	function boxMesh(geos, mat, x0, x1, y0, y1, z0, z1) {
		const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		if (mat.anisotropy > 0) g.computeTangents();
		geos.push(g);
		const mesh = new THREE.Mesh(g, mat);
		mesh.frustumCulled = false;
		return mesh;
	}

	// 位置を頂点に焼いた箱だけをまとめる。動く針・扉の異なる層は別のまま。
	function joinTrim(group, geos, mat) {
		const parts = group.children.filter(child => child.material === mat);
		if (parts.length < 2) return;
		const merged = mergeGeometries(parts.map(p => p.geometry));
		geos.push(merged);
		group.remove(...parts);
		for (const part of parts) {
			geos.splice(geos.indexOf(part.geometry), 1);
			part.geometry.dispose();
		}
		const mesh = new THREE.Mesh(merged, mat);
		mesh.frustumCulled = false;
		group.add(mesh);
	}
	function clearBody() {
		body.remove(...body.children);
		for (const gate of built.gates) {
			for (const side of gate.sides) {
				side.bars.dispose();
				side.shadow?.dispose();
			}
		}
		for (const g of built.geos) g.dispose();
	}

	function build(aspect, layerCount) {
		if (built) clearBody();
		const fit = doorwayFit({ aspect });
		const viewH = 1 / Math.max(0.2, Math.min(5, aspect));
		const yTop = viewH / 2;
		const yt = yTop - fit.wallAbove - fit.lintelH;
		const yb = yt - fit.doorH;
		const lintelTop = yt + fit.lintelH;
		const geos = [];
		uYb.value = yb;
		uYt.value = yt;
		if (!built || Math.abs(fit.doorH - built.fit.doorH) > 1e-4) castRelief(relief, fit.doorH);
		const kinds = layerCount >= 4 ? ['glass', 'lattice', 'walnut', 'bronze'] : ['lattice', 'bronze'];
		// 扉の下の逃がし：床が見える縦長では床の下へ少し、横長では画面の下の外まで
		const below = fit.floorBelow > 0.01 ? 0.02 : 0.08;
		const leaves = [];
		const gates = [];
		for (const kind of kinds) {
			if (kind === 'lattice') {
				gates.push(makeGate(geos, fit, yb, yt, kinds.includes('glass')));
				leaves.push({ kind, gate: gates[gates.length - 1] });
				continue;
			}
			const pair = [-1, 1].map(side => {
				const grp = new THREE.Group();
				const far = 0.5 + POCKET;
				const inner = kind === 'bronze' ? SEAM_GAP : 0;
				const x0 = side < 0 ? -far : inner;
				const x1 = side < 0 ? -inner : far;
				const z1 = Z[kind];
				const z0 = z1 - THICK[kind];
				if (kind === 'glass') {
					const glass = boxMesh(geos, glassMat, x0, x1, yb - below, yt + 0.01, z0, z1 - 0.001);
					glass.renderOrder = 1;
					grp.add(glass);
					// 細い真鍮の枠：合わせ目の縦框・上と下の框・横桟 2 本
					const fz0 = z1 - 0.004, fz1 = z1 + 0.002;
					const sx0 = side < 0 ? -0.012 : 0, sx1 = side < 0 ? 0 : 0.012;
					grp.add(boxMesh(geos, brassMat, sx0, sx1, yb - below, yt + 0.01, fz0, fz1));
					grp.add(boxMesh(geos, brassMat, x0, x1, yt - 0.012, yt + 0.01, fz0, fz1));
					grp.add(boxMesh(geos, brassMat, x0, x1, yb - below, yb + 0.018, fz0, fz1));
					for (const k of [1 / 3, 2 / 3]) {
						const ym = yb + fit.doorH * k;
						grp.add(boxMesh(geos, brassMat, x0, x1, ym - 0.004, ym + 0.004, fz0, fz1));
					}
					joinTrim(grp, geos, brassMat);
				} else {
					const mat = kind === 'bronze' ? bronzeLeafMat : walnutLeafMat;
					grp.add(boxMesh(geos, mat, x0, x1, yb - below, yt + 0.012, z0, z1));
				}
				body.add(grp);
				return grp;
			});
			leaves.push({ kind, pair });
		}
		// 合わせ目の奥の明かり（ブロンズの細い隙間からだけ見える）
		const seam = boxMesh(geos, seamMat, -SEAM_GAP * 1.4, SEAM_GAP * 1.4, yb - below, yt + 0.01, Z.bronze - THICK.bronze - 0.003, Z.bronze - THICK.bronze - 0.002);
		body.add(seam);

		// ── 上：かごの壁・まぐさ・階数計（まぐさの値で上から下りてくる） ──
		const top = new THREE.Group();
		const W = 0.9; // 横の端（画面の外まで）
		const lz0 = -0.004, lz1 = 0.026;
		top.add(boxMesh(geos, bronzePlainMat, -W, W, yt, lintelTop, lz0, lz1));
		top.add(boxMesh(geos, brassDimMat, -W, W, yt - 0.001, yt + 0.0055, lz0, lz1 + 0.0003));
		top.add(boxMesh(geos, brassDimMat, -W, W, lintelTop - 0.007, lintelTop, lz0, lz1 + 0.0003));
		top.add(boxMesh(geos, slitMat, -W, W, yt - 0.006, yt - 0.001, 0.0004, 0.0016));
		// かごの壁（胡桃の板張り。縦長で見える）
		top.add(boxMesh(geos, walnutWallMat, -W, W, lintelTop, yTop * 1.3 + 0.1, lz0 - 0.004, 0.012));
		// 階数計：半円の文字盤・真鍮の縁と台・ガラスの蓋・数字・針と針の影
		const R = fit.dialR;
		const piv = new THREE.Vector3(0, lintelTop - fit.dialDrop, lz1);
		const dial = new THREE.Group();
		dial.position.copy(piv);
		const faceGeo = new THREE.CircleGeometry(R, 64, 0, Math.PI);
		geos.push(faceGeo);
		const face = new THREE.Mesh(faceGeo, faceMat);
		face.position.z = 0.0008;
		dial.add(face);
		const ringGeo = new THREE.TorusGeometry(R, R * 0.061, 8, 52, Math.PI);
		geos.push(ringGeo);
		const ring = new THREE.Mesh(ringGeo, brassMat);
		ring.position.z = 0.002;
		dial.add(ring);
		dial.add(boxMesh(geos, brassMat, -R * 1.07, R * 1.07, -R * 0.095, 0, 0, 0.0028));
		const digitGeo = dialNumbers(R * 0.39, R * 0.485, R * 0.635, R * 0.012);
		geos.push(digitGeo);
		const numbers = new THREE.Mesh(digitGeo, digitMat);
		numbers.position.z = 0.0012;
		numbers.renderOrder = 3;
		dial.add(numbers);
		const hand = new THREE.Shape();
		hand.moveTo(-0.023 * R, -0.06 * R);
		hand.lineTo(-0.043 * R, 0.28 * R);
		hand.lineTo(0, 0.47 * R);
		hand.lineTo(0.043 * R, 0.28 * R);
		hand.lineTo(0.023 * R, -0.06 * R);
		hand.closePath();
		const needleGeo = new THREE.ShapeGeometry(hand);
		geos.push(needleGeo);
		const needle = new THREE.Mesh(needleGeo, needleMat);
		needle.position.z = 0.0032;
		const needleShadow = new THREE.Mesh(needleGeo, needleShadowMat);
		needleShadow.position.set(R * 0.03, -R * 0.045, 0.0015);
		needleShadow.renderOrder = 3;
		const hubGeo = new THREE.CylinderGeometry(R * 0.075, R * 0.075, 0.004, 24);
		hubGeo.rotateX(Math.PI / 2);
		geos.push(hubGeo);
		const hub = new THREE.Mesh(hubGeo, hubMat);
		hub.position.z = 0.0045;
		const glass = new THREE.Mesh(faceGeo, dialGlassMat);
		glass.position.z = 0.0062;
		glass.renderOrder = 4;
		dial.add(needleShadow, needle, hub, glass);
		// 計器の台座の三段の飾り。扉本体とは一緒に動かさない。
		for (const side of [-1, 1]) {
			for (let i = 0; i < 3; i++) {
				const inner = side * R * (1.02 - 0.05 * i);
				const outer = side * R * (2.28 - 0.35 * i);
				const y = piv.y + R * (0.06 + i * 0.104);
				top.add(boxMesh(geos, brassDimMat, Math.min(inner, outer), Math.max(inner, outer), y, y + R * 0.067, lz1, lz1 + 0.0026));
			}
		}
		joinTrim(top, geos, brassDimMat);
		top.add(dial);
		body.add(top);

		// ── 下：真鍮の敷居とかごの床（まぐさの値で下から上がってくる） ──
		const bottom = new THREE.Group();
		bottom.add(boxMesh(geos, sillMat, -W, W, yb - 0.014, yb, -0.06, 0.05));
		bottom.add(boxMesh(geos, floorMat, -1.6, 1.6, yb - 0.03, yb - 0.0005, 0.05, 3.2));
		body.add(bottom);

		fitInstanceBuffers(body, renderer);
		built = { aspect, viewH, fit, layers: layerCount, kinds, leaves, gates, top, bottom, seam, needle, needleShadow, dial, dialR: R, geos, yb, yt, topLift: fit.wallAbove + fit.lintelH + 0.06, bottomDrop: fit.floorBelow + 0.06 };
	}

	/** 蛇腹の格子 1 対（左右）。棒は InstancedMesh、影は同じ並びの平たい帯をすりガラスの上に */
	function makeGate(geos, fit, yb, yt, withShadow) {
		const colsAll = Math.max(4, Math.round((fit.latticeCols * L_ANCHOR) / 0.5));
		const rows = fit.latticeRows;
		const count = colsAll + 1 + colsAll * rows * 2 + 2;
		const sides = [-1, 1].map(side => {
			const grp = new THREE.Group();
			grp.position.z = Z.lattice;
			const bars = new THREE.InstancedMesh(unitBox, brassMat, count);
			bars.frustumCulled = false;
			grp.add(bars);
			let shadow = null;
			if (withShadow) {
				shadow = new THREE.InstancedMesh(shadowPlane, latticeShadowMat, count);
				shadow.instanceMatrix = bars.instanceMatrix;
				shadow.frustumCulled = false;
				shadow.position.set(0, -0.011, Z.glass + 0.0016 - Z.lattice);
				shadow.scale.z = 0.01;
				shadow.renderOrder = 2;
				grp.add(shadow);
			}
			body.add(grp);
			return { side, grp, bars, shadow };
		});
		return { sides, colsAll, rows, yb, yt, last: -1 };
	}

	function setBar(mesh, i, x, y, z, len, thick, depth, ang) {
		qz.setFromAxisAngle(Zaxis, ang);
		vpos.set(x, y, z);
		vscl.set(len, thick, depth);
		mat4.compose(vpos, qz, vscl);
		mesh.setMatrixAt(i, mat4);
	}

	/** 蛇腹を v（0＝たたんで戸袋、1＝閉じて合わせ目まで）に合わせて並べ直す。閉まるにつれて菱形が横に伸びる */
	function layoutGate(gate, v) {
		if (Math.abs(gate.last - v) < 1e-5) return;
		gate.last = v;
		const { colsAll: cols, rows, yb, yt } = gate;
		const h = yt - yb;
		const w = L_MIN + (L_ANCHOR - L_MIN) * v;
		const inner = L_ANCHOR - w;
		const cw = w / cols;
		const ch = h / rows;
		const len = Math.hypot(cw, ch);
		const ang = Math.atan2(ch, cw);
		for (const s of gate.sides) {
			const sd = s.side;
			let i = 0;
			for (let c = 0; c <= cols; c++) setBar(s.bars, i++, sd * (inner + c * cw), yb + h / 2, 0, h, BAR.post, BAR.postD, Math.PI / 2);
			for (let c = 0; c < cols; c++) {
				const cx = sd * (inner + (c + 0.5) * cw);
				for (let r = 0; r < rows; r++) {
					const cy = yb + (r + 0.5) * ch;
					setBar(s.bars, i++, cx, cy, BAR.dz, len, BAR.w, BAR.d, ang);
					setBar(s.bars, i++, cx, cy, -BAR.dz, len, BAR.w, BAR.d, -ang);
				}
			}
			setBar(s.bars, i++, sd * (inner + w / 2), yb + BAR.rail / 2, 0, w, BAR.rail, BAR.railD, 0);
			setBar(s.bars, i++, sd * (inner + w / 2), yt - BAR.rail / 2, 0, w, BAR.rail, BAR.railD, 0);
			s.bars.count = i;
			s.bars.instanceMatrix.needsUpdate = true;
			if (s.shadow) s.shadow.count = i;
		}
	}

	/** 状態の層の数（m）と扉の層の数が違っても、奥から手前の順に割り当てる */
	const layerValue = (values, i, n) => {
		const m = values.length;
		if (!m) return 0;
		if (m === n) return values[i];
		return values[Math.round((i * (m - 1)) / Math.max(1, n - 1))];
	};

	let wantAspect = camera.aspect || 16 / 10;
	build(wantAspect, wantLayers);
	let shown = false;
	let sealed = false;
	const covered = [];
	let rideDir = 1;
	let lastT = performance.now();

	return {
		/** 毎コマ、扉の段取りの状態を当てる。dtMs はそのコマの時間（省くと実時間。灯りの寄せと明かりの流れに使う） */
		apply(state, dtMs) {
			const now = performance.now();
			const dt = Math.min(0.1, Math.max(0, (Number.isFinite(dtMs) ? dtMs : now - lastT) / 1000));
			lastT = now;
			const L = state.layers ?? [];
			const anyLayer = L.some(v => v > 0.0005);
			const vis = anyLayer || state.lintel > 0.0005;
			// 見えていない間に、向き・画質の変化を組み直す
			if (!vis && (Math.abs(wantAspect - built.aspect) > 1e-3 || wantLayers !== built.layers)) build(wantAspect, wantLayers);
			shown = vis;
			sealed = false;
			root.visible = vis;
			if (!vis) {
				uRide.value = 0;
				return;
			}
			// 大きさ：カメラの画角と縦横比から、扉の幅が画面の幅いっぱいになるように
			const aspect = camera.aspect || 1;
			const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * aspect;
			const Wm = 2 * DIST * tanH;
			const Dd = DIST / Wm;
			root.scale.setScalar(Wm);
			root.position.set(0, 0, -DIST);
			// 閉じている間に向きが変わったら、組み直すまで縦に伸ばして画面を覆う
			stretch.scale.y = (1 / aspect) / built.viewH;
			// 着いたときの沈み（px を出入口の単位へ）
			const pxToDoor = (1 / aspect) / Math.max(1, innerHeight);
			body.position.y = -(state.settle ?? 0) * pxToDoor;
			// 扉
			const n = built.kinds.length;
			// 閉まった手前の扉に隠れる格子と半透明の層は描かない。
			sealed = layerValue(L, n - 1, n) >= 1 && state.lintel >= 1;
			built.leaves.forEach((leaf, i) => {
				const v = sealed && i < n - 1 ? 0 : layerValue(L, i, n);
				if (leaf.gate) {
					for (const side of leaf.gate.sides) side.grp.visible = v > 0.0005;
					if (v > 0.0005) layoutGate(leaf.gate, v);
					return;
				}
				const off = (1 - v) * OPEN;
				leaf.pair[0].position.x = -off;
				leaf.pair[1].position.x = off;
				leaf.pair[0].visible = leaf.pair[1].visible = v > 0.0005;
			});
			// 合わせ目の奥の明かりは、ブロンズが閉じきっているときだけ（細い隙間から見える）
			built.seam.visible = layerValue(L, n - 1, n) > 0.995;
			// まぐさ・壁は上から、敷居・床は下から
			const lt = clamp01(state.lintel);
			built.top.position.y = (1 - lt) * built.topLift;
			built.bottom.position.y = -(1 - lt) * built.bottomDrop;
			built.top.visible = built.bottom.visible = lt > 0.0005;
			// 針と数字
			const needle = Number.isFinite(state.needle) ? state.needle : 1;
			const deg = (needle - 2) * NEEDLE_DEG;
			built.needle.rotation.z = built.needleShadow.rotation.z = -THREE.MathUtils.degToRad(deg);
			const k = 1 - Math.exp(-dt / LAMP_TAU);
			for (let i = 0; i < uLit.length; i++) {
				uLit[i].value += ((state.lamp === i + 1 ? 1 : 0) - uLit[i].value) * k;
			}
			// 通り過ぎる階の明かり（上がるときは上から下へ流れる）
			const moving = (state.phase === 'riding' || state.phase === 'waiting') && state.from !== state.to;
			if (moving) rideDir = state.to > state.from ? 1 : -1;
			// 停止時の短い沈み込みで減衰させる。停止を飛ばした場合も、開く扉の端に明かりを残さない。
			if (state.phase === 'opening') uRide.value = 0;
			else uRide.value += ((moving ? 1 : 0) - uRide.value) * (1 - Math.exp(-dt / (moving ? 0.35 : 0.03)));
			uRidePhase.value = (uRidePhase.value + dt * 1.15 * rideDir) % 1000;
			// 灯り：天井の灯り 1 つ（カメラの後ろ上）と弱い回り込み。位置は root に合わせて毎コマ
			root.updateWorldMatrix(true, false);
			// 灯りは高く後ろに置き、鏡のように照り返す所がまぐさより上（見えない所）に来るようにする（扉の上に光の点を作らない）
			ceil.position.set(0, built.viewH / 2 + 1.25, Dd + 0.45);
			ceil.updateMatrix();
			ceil.matrixWorld.multiplyMatrices(root.matrixWorld, ceil.matrix);
			const dy = ceil.position.y - (built.yt + built.yb) / 2;
			const du2 = dy * dy + ceil.position.z ** 2;
			const cos = ceil.position.z / Math.sqrt(du2);
			ceil.intensity = (CEIL_E * du2 * Wm * Wm * lightK) / Math.max(0.2, cos);
			fill.intensity = FILL * lightK;
		},
		/** かごの天井の灯り（0〜1）。起動で「ふっと点く」ときに使う。金属は映り込みの絵で光るので、映り込みの強さも同じ割合にする */
		setLight(k) {
			lightK = uLight.value = clamp01(k);
			faceMat.emissiveIntensity = needleMat.emissiveIntensity = hubMat.emissiveIntensity = lightK;
			for (const m of envMats) {
				m.userData.envBase ??= m.envMapIntensity;
				m.envMapIntensity = m.userData.envBase * lightK;
			}
		},
		/** 画面の縦横比。扉が見えていない間に組み直す */
		setAspect(a) {
			if (Number.isFinite(a) && a > 0) wantAspect = a;
			if (!shown && Math.abs(wantAspect - built.aspect) > 1e-3) build(wantAspect, wantLayers);
		},
		setQuality(q) {
			wantLayers = layers ?? layersFor(q);
			if (!shown && wantLayers !== built.layers) build(wantAspect, wantLayers);
		},
		/** 画質から決まる扉の層の数（扉の段取り createElevator の layers に渡す） */
		get layers() { return wantLayers; },
		/** 後処理のぼけのピントを合わせる距離（扉が閉まっていく間・閉じている間） */
		get focusDistance() { return DIST; },
		/**
		 * 初めて扉を出すときにコマが止まらないよう、扉の素材を先にコンパイルする。
		 * compile は景色のコンパイル（同期の部分で描く物を集める）を呼ぶ関数。その間だけ全部を見える状態にする
		 */
		prewarm(compile, innerOnly = false) {
			const was = root.visible;
			const hidden = body.children.filter(child => !child.visible);
			const front = innerOnly ? body.children.filter(child => child.visible) : [];
			root.visible = true;
			for (const leaf of built.leaves) {
				if (leaf.gate) {
					layoutGate(leaf.gate, 1);
					for (const s of leaf.gate.sides) s.grp.visible = true;
				} else for (const g of leaf.pair) g.visible = true;
			}
			built.top.visible = built.bottom.visible = true;
			for (const child of front) child.visible = false;
			let out;
			try {
				out = compile();
			} finally {
				root.visible = was;
				for (const child of hidden) child.visible = false;
				for (const child of front) child.visible = true;
			}
			return out;
		},
		dispose() {
			root.removeFromParent();
			clearBody();
			unitBox.dispose();
			shadowPlane.dispose();
			for (const m of [...envMats, latticeShadowMat, needleShadowMat, seamMat, slitMat]) m.dispose();
			for (const map of [relief, faceMat.map, digits]) map.dispose();
			if (reflections) reflections.dispose();
			else envSrc.dispose();
		},
		get visible() { return shown; },
		// かごはカメラの子で、灯りも映り込みも専用。完全に閉じた間だけ
		// 背後の景色を描画対象から外す。別の階の準備や次の描画には持ち越さない。
		drawCabin(draw) {
			if (!sealed || !camera.parent) return draw();
			try {
				for (const obj of camera.parent.children) {
					if (obj === camera || !obj.visible || obj.isLight) continue;
					covered.push(obj);
					obj.visible = false;
				}
				return draw();
			} finally {
				for (const obj of covered) obj.visible = true;
				covered.length = 0;
			}
		},
		/** まぐさの下の縁の、画面の上からの位置（px）。閉じている間の「読み込んでいます…」をこの下に置く */
		get lintelScreenY() {
			const y = Math.min(built.yt, built.dial.position.y - built.dialR * 0.15);
			const ndc = (y * 2) / built.viewH;
			return ((1 - ndc) / 2) * innerHeight;
		},
		/**
		 * まぐさの階数計の、画面の上の中心と半径（px。半径は文字盤の半径。真鍮の縁はその 1.07 倍まで）。
		 * 起動画面の進みの線を、文字盤の外縁に合わせて重ねるのに使う。扉を一度 apply してから読む
		 */
		get dialScreen() {
			const d = built.dial;
			d.updateWorldMatrix(true, false);
			const c = dialC.setFromMatrixPosition(d.matrixWorld).project(camera);
			const e = dialE.set(built.dialR, 0, 0).applyMatrix4(d.matrixWorld).project(camera);
			return { x: ((c.x + 1) / 2) * innerWidth, y: ((1 - c.y) / 2) * innerHeight, r: (Math.abs(e.x - c.x) / 2) * innerWidth };
		},
		/** 確かめ用 */
		get debug() { return { built, root, uniforms: { uRide, uRidePhase, uLit } }; },
	};
}
