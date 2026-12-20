/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 2F 書斎（A：窓辺の閲覧室。フロアの設計 5.6・5.7）。バルコニーの真上の高さに置き、空・海・街は 1F と同じものを高い所から窓越しに見る。
// 窓（海の側、-z）は黒い鉄の枠の格子（縦 5 列・上下 2 段）。窓に向かう樫の長い机 2 本（各 4 席）、両側の本棚、木の梁、板張りの床、
// 麻の笠の机のランプ、自分の机（いちばん手前。開いたノート・マグ・小さな砂時計）。窓辺の台と本棚の上は猫のために空けておく（CAT_SPOTS）。
// 明かり：昼は景色の日の光（窓の格子の影が床と机に落ちる）と、窓から入る空の明るさ（窓から離れるほど暗い）。夜は机のランプ。
// ランプには three の光を足さない（景色の光の数が変わると、景色じゅうの素材が組み直されて固まる）。ランプの明かりは素材の中で、
// 距離・面の向き・笠の切れ目（真下とその周りだけ照らし、布を透ける光は弱く全体へ）から計算し、机の下には届かないようにする。
// 質感：木は年輪と導管で描き（部材ごとに繊維の向きを持たせる）、家具の角は丸めて光の線を拾わせる。艶のある面（ニス・真鍮・釉薬）には、
// 窓と灯った笠の映り込みを素材の中で計算して足す（景色の映り込みの絵は使わない）。机の上の物と椅子の下は、輪郭のまわりが陰る。
// 人：来たら椅子が少し引かれ、ランプが灯り、アイコンが薄く浮かぶ（手を振るはない）。帰ると逆の順。
// 部品を組みながら step(part) で素材を送る。呼び出し側が経過時間を見て、読み込み中も扉を描けるようにする。

import * as THREE from 'three/webgpu';
import { Fn, If, uniform, uv, vec2, vec3, vec4, float, mix, smoothstep, step, clamp, max, min, abs, atan, fwidth, floor, fract, sin, pow, normalize, hash, mx_noise_float, positionWorld, normalWorld, cameraPosition, positionGeometry, normalGeometry, instanceIndex, varying, color, time, length, frontFacing, select, instancedBufferAttribute, texture, uniformArray, Loop, lights, attribute, reflect, positionLocal, cross } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STUDY_SEATS, STUDY_ORIGIN, STUDY_ROOM as R } from '../logic/study-seats.js';
import { withIndex } from './geometry-index.js';
import { shelfVisibility } from './shelf-visibility.js';
import { deskShadows } from './desk-shadows.js';
import { surfaceField } from './surface-field.js';
import { avatarLight, drawAvatar } from './presence.js';
import { dialFaceTexture, dialNumbers, digitTexture } from './elevator-doors.js';

const O = new THREE.Vector3(STUDY_ORIGIN.x, STUDY_ORIGIN.y, STUDY_ORIGIN.z);
/** 机のランプの電球の色と強さ（素材の中の計算に使う） */
const LAMP_RGB = new THREE.Color(1.0, 0.66, 0.38);
const LAMP_I = 0.5;
/** ランプの光が机や床に落ちて、まわりの壁・本棚・天井に照り返す分（色は木に返されて少し赤い） */
const FILL_RGB = new THREE.Color(1.0, 0.6, 0.34);
const FILL_K = 0.7;
/** 部屋に回る昼の光の強さ（窓の空の光に対して・日の光に対して） */
const ROOM_SKY = 0.51;
const ROOM_SUN = 0.028;
/** 椅子を引く長さ（m）と、来る・帰るの長さ（ms） */
const PULL = 0.15;
const ARRIVE_MS = 1100;
/** アイコンの大きさと、座面からの高さ（手前の机の向こうの人も、机の上に頭が出る） */
const AVATAR = 0.26;
const AVATAR_LIFT = 0.36;
const SEAT_Y = 0.46;
/** 自分の机（いちばん手前、8 席の外）。横長の画面でも机の奥の側と上の物が下の端に見えるよう、目（z 1.0）から少し離す */
const MY_DESK = { x: 0, z0: -0.45, z1: 0.2, halfW: 0.62 };
/** 窓の壁の厚み（部屋の側へ出した分。窓の鉄の枠は奥にあり、内側の側面と額縁が見える） */
const REVEAL = 0.2;
/** 本の色の選ばれやすさ（本棚の本の色の並びと同じ順） */
const BOOK_WEIGHTS = [10, 10, 9, 6, 9, 6, 7, 6, 2.5, 4, 6];
/** 本棚：1 区画の幅・段の数・台輪の高さ・1 段の高さ */
const BAY = 0.9;
const SHELF_N = 8;
const PLINTH = 0.14;
const LEVEL_H = (R.shelfTop - PLINTH - 0.14) / SHELF_N;
/** 本棚の並び（窓の壁から奥の壁の手前まで、区画をそろえて真ん中に） */
const SHELF_Z0 = R.windowZ + REVEAL + 0.04, SHELF_Z1 = R.backZ - 0.12;
const SHELF_BAYS = Math.floor((SHELF_Z1 - SHELF_Z0) / BAY);
const SHELF_LEN = SHELF_BAYS * BAY;
const SHELF_SZ0 = SHELF_Z0 + ((SHELF_Z1 - SHELF_Z0) - SHELF_LEN) / 2;
/** いちばん上の棚板の上（その上は笠木）。本棚の灯り（区画ごとに 1 つ、笠木の下）はこの少し下 */
const SHELF_TOP0 = PLINTH + SHELF_N * LEVEL_H;
const SHELF_LAMP = { out: 0.17, y: SHELF_TOP0 - 0.03 };
/** 奥の壁のエレベーターの扉：出入口の半分の幅と高さ、額縁の幅、まぐさ（階数計を載せる）の高さ。
 * 振り返った向きは 4° 見下ろすので、壁の上は 2.2m ほどまでしか見えない。階数計がその中に収まる高さにする */
const BACK_DOOR = { hw: 0.6, h: 2.0, frame: 0.14, head: 0.2 };
/** 扉の両わきの壁の灯り（布の筒の笠。上と下へ光を出し、壁に光の扇を描く）：x・高さ・壁からの出 */
const SCONCE = { x: 0.6 + 0.14 + 0.45, y: 1.6, out: 0.13 };
const SCONCE_I = 0.32;
/** 扉の上の真鍮の笠の灯り（笠木の上から前へ出て、扉の面を上から洗う）：高さ・壁からの出・強さ */
const DOOR_LAMP = { y: 2.0 + 0.2 + 0.16, out: 0.34 };
const DOOR_LAMP_I = 1.1;
/** 本棚の灯りの色と強さ */
const SHELF_RGB = new THREE.Color(1.0, 0.7, 0.44);
const SHELF_I = 1.1;

const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** 書斎の中の位置（床の真ん中が原点） */
const local = () => positionWorld.sub(vec3(O.x, O.y, O.z));

/**
 * @param {THREE.Scene} scene
 * @param {object} quality
 * @param {{ step?: (part: THREE.Object3D) => Promise<void>, lights?: THREE.Light[], group?: THREE.Group }} [opts]
 *   lights：書斎の素材が受ける景色の光（日の平行光と空の半球の光）。1F の火やランプの光は書斎では消してあるので、素材に組み込まない
 *   （景色じゅうの光を組み込むと、素材 1 つの組み立てが 50〜130ms かかり、読み込みの間にコマが止まる）
 * @returns {Promise<StudyPart>}
 * @typedef {{ group: THREE.Group, update(dt: number, ctx: object): void, setQuality(q: object): void, setOccupied(seat: number, on: boolean): void,
 *   seatAnchor(seat: number): THREE.Vector3, people: object }} StudyPart
 */
export async function buildStudy(scene, quality, { step: yieldStep = async () => {}, lights: skyLights = null, group = new THREE.Group(), visibility = null } = {}) {
	// 渡された step は yieldStep と呼ぶ（TSL の step と名前がぶつかるため）
	const lightsN = skyLights ? lights(skyLights) : null;
	const sunLight = skyLights?.find(l => l.isDirectionalLight) ?? null;
	const sunWarm = new THREE.Color();
	/** 光を受ける素材に、受ける光を決める */
	const withSkyLights = m => {
		if (lightsN) m.lightsNode = lightsN;
		return m;
	};
	group.name = 'study';
	group.position.copy(O);
	group.visible = false;
	scene.add(group);

	// ── 素材が共有する値 ──
	/** 窓から入る空の明るさ（空の色 × 明るさ）と、窓に映る空の色 */
	const uWin = uniform(new THREE.Color(0.2, 0.22, 0.26));
	const uSky = uniform(new THREE.Color(0.3, 0.36, 0.45));
	/** ランプの照り返しが部屋じゅうに回る分（灯っているランプの数に比例） */
	const uBounce = uniform(0);
	/** 昼の光が床・机・天井に照り返して部屋じゅうに回る分（窓から遠い本棚や奥の壁も真っ黒にしない） */
	const uRoom = uniform(new THREE.Color(0, 0, 0));
	/** 雨の強さ（窓の雨粒） */
	const uRain = uniform(0);
	/** 夜の度合い（本の背の金の字の沈み方などに使う） */
	const uNight = uniform(1);
	/** 本棚の灯り（笠木の下の真鍮の灯り。夜に点く）の強さ */
	const uShelfLamp = uniform(0);

	// 机のランプ：8 席と自分の机。xyz は電球の世界の位置、w は灯り具合（0〜1）。素材の中では 1 つの配列を繰り返しで読む
	// （ランプごとに式を並べると、素材 1 つの組み立てが 60ms ほどかかり、読み込みの間にコマが止まる）
	const lampSpots = [];
	const lampV = [];
	const addLamp = (x, z) => {
		lampV.push(new THREE.Vector4(O.x + x, O.y + R.deskY + 0.37, O.z + z, 0));
		lampSpots.push({ x, z });
		return lampV.length - 1;
	};
	const seatLamp = STUDY_SEATS.map(s => addLamp(s.x + 0.34, R.tableNear[s.table] - 0.52));
	const myLamp = addLamp(MY_DESK.x - 0.44, MY_DESK.z0 + 0.12);
	const LAMP_N = lampV.length;
	// 光が残っているランプだけを先頭から詰める。空席の多い時は直射・反射とも 0〜1 灯。
	// 笠の色と座席の番号は並べ替えず、ちらつきの出ない明るさまで消灯の余韻を残す。
	const activeLights = lampV.map(() => new THREE.Vector4());
	const lampArr = uniformArray(activeLights, 'vec4');
	const lampCount = uniform(0, 'int');
	const guestCount = uniform(0, 'int');
	const reading = uniform(0);
	const lit = lampV.map(() => 0);
	const want = lampV.map(() => 0);

	// 机の上に置いた本の重ね（並びは毎回同じ）。置く前に決めて、机の天板の素材が重ねの下の陰りに使う
	const deskStacks = planDeskBooks();
	// 開いた本を置く席は窓側と手前でずらす。机上の既存の積み本、ランプ、名札とは離す。
	const spreads = [
		{ x: 0, z: MY_DESK.z0 + 0.3, yaw: 0.06, scale: 1 },
		{ x: -0.68, z: R.tableNear[0] - 0.246, yaw: -0.155, scale: 1.13 },
		{ x: 2.06, z: R.tableNear[0] - 0.285, yaw: 0.09, scale: 0.89 },
		{ x: 0.72, z: R.tableNear[1] - 0.26, yaw: 0.19, scale: 1.04 },
		{ x: -2.06, z: R.tableNear[1] - 0.266, yaw: -0.173, scale: 0.94 },
	];
	const deskMasks = deskShadows(lampSpots, deskStacks, MY_DESK, R, spreads.slice(1));
	// 椅子の位置（座の真ん中。引くと z が動く）。床の素材が椅子の下の陰りに使う
	const chairV = STUDY_SEATS.map(st => new THREE.Vector4(st.x, st.z, 0, 0));
	// 影が隣の席に届かない間隔なので、床から見て手前→奥、左→右の順に参照できればよい。
	const byPosition = [...chairV].sort((a, b) => b.y - a.y || a.x - b.x);
	const chairArr = uniformArray(byPosition, 'vec4');
	const seatPitch = byPosition[1].x - byPosition[0].x;
	const splitRow = (byPosition[0].y + byPosition[4].y + PULL) * 0.5;

	/** 机の下（天板の下）か。ランプの光は届かない */
	const underTable = Fn(([p]) => {
		const inX = step(abs(p.x), R.tableHalfL);
		const below = step(p.y, R.deskY - 0.035);
		const t0 = step(p.z, R.tableNear[0]).mul(step(R.tableFar[0], p.z));
		const t1 = step(p.z, R.tableNear[1]).mul(step(R.tableFar[1], p.z));
		const myD = step(abs(p.x.sub(MY_DESK.x)), MY_DESK.halfW).mul(step(p.z, MY_DESK.z1)).mul(step(MY_DESK.z0, p.z));
		return below.mul(clamp(inX.mul(t0.add(t1)).add(myD), 0, 1));
	});

	/** ランプの明かり（面に届く光の量。色は掛ける前）。gloss を渡すと、艶の照り返しも足す */
	const lampLight = (p, n, gloss = null) => {
		const acc = Fn(() => {
			const pw = positionWorld;
			const V = normalize(cameraPosition.sub(pw));
			// 手元の読書灯は固定。座席の明かりと分け、笠の下から机・本・手前の器へ広く届かせる。
			// 明るい紙と木の照り返しが、本の背やマグの陰になった面も照らす。
			const coneCenter = vec3(lampSpots[myLamp].x, R.deskY + 0.37, lampSpots[myLamp].z);
			const ray = coneCenter.sub(p);
			const dist2 = ray.dot(ray).add(0.0001);
			const dir = ray.mul(dist2.inverseSqrt());
			const paper = smoothstep(0.65, 0.755, p.y).mul(float(1).sub(smoothstep(0.85, 1.19, p.y)));
			const area = float(1).sub(smoothstep(0.5, 0.86, abs(p.x.sub(MY_DESK.x))))
				.mul(smoothstep(MY_DESK.z0 - 0.14, MY_DESK.z0, p.z))
				.mul(float(1).sub(smoothstep(MY_DESK.z1, MY_DESK.z1 + 0.31, p.z))).mul(paper);
			const spill = smoothstep(0.065, 0.55, dir.y).mul(0.96).add(0.04);
			const energy = reading.mul(spill).div(dist2.add(0.14));
			const incidence = clamp(n.dot(dir).mul(0.84).add(0.16), 0, 1);
			const sum = energy.mul(incidence).mul(area.mul(0.46).add(0.63)).toVar();
			const shine = float(0).toVar();
			if (gloss) {
				const H = normalize(dir.add(V));
				shine.addAssign(pow(clamp(n.dot(H), 0, 1), gloss.power).mul(energy).mul(incidence).mul(0.61));
			}
			const bounce = n.y.mul(-0.39).add(0.82).mul(area);
			const fill = reading.mul(bounce.mul(1.28).add(float(0.36).div(dist2.add(0.82)))).toVar();
			Loop(guestCount, ({ i }) => {
				const u = lampArr.element(i);
				const L = u.xyz.sub(pw);
				const d2 = L.dot(L);
				const Ln = L.mul(d2.inverseSqrt());
				const nl = n.dot(Ln);
				const ndl = max(nl, 0);
				// 笠：電球から下へ、笠の下の縁（鉛直から 66° ほど）までを強く照らす。縁で光がはっきり切れ、布を透ける光は弱く横と上へ
				const cone = smoothstep(0.34, 0.47, Ln.y).mul(0.93).add(0.07);
				const e = u.w.mul(cone).div(d2.add(0.03));
				sum.addAssign(e.mul(ndl));
				// 照り返し：机に落ちた光が、まわりの壁・本棚・天井をぼんやり照らす（向きをあまり問わず、遠くまで届く）
				fill.addAssign(u.w.div(d2.add(1.2)).mul(nl.mul(0.35).add(0.65)));
				if (gloss) {
					const H = normalize(Ln.add(V));
					shine.addAssign(pow(max(n.dot(H), 0), gloss.power).mul(ndl).mul(e));
				}
			});
			return vec3(sum, shine, fill);
		})();
		const under = underTable(p);
		const occ = float(1).sub(under.mul(0.88));
		const light = vec3(LAMP_RGB.r, LAMP_RGB.g, LAMP_RGB.b).mul(acc.x.mul(LAMP_I)).mul(occ);
		const spec = gloss ? vec3(LAMP_RGB.r, LAMP_RGB.g, LAMP_RGB.b).mul(acc.y.mul(LAMP_I * gloss.k)).mul(occ) : null;
		const fillLight = vec3(FILL_RGB.r, FILL_RGB.g, FILL_RGB.b).mul(acc.z.mul(LAMP_I * FILL_K)).mul(float(1).sub(under.mul(0.5)));
		return { light, spec, fillLight };
	};

	/** 机の下の床の陰り（机の輪郭から 0.2m ほどでぼける） */
	const underTableSoft = Fn(([p]) => {
		const box = (x0, x1, z0, z1, b) => smoothstep(x0 - b, x0 + b, p.x).mul(smoothstep(x1 + b, x1 - b, p.x)).mul(smoothstep(z0 - b, z0 + b, p.z)).mul(smoothstep(z1 + b, z1 - b, p.z));
		const L = R.tableHalfL;
		const t = box(-L, L, R.tableFar[0], R.tableNear[0], 0.18).add(box(-L, L, R.tableFar[1], R.tableNear[1], 0.18))
			.add(box(MY_DESK.x - MY_DESK.halfW, MY_DESK.x + MY_DESK.halfW, MY_DESK.z0, MY_DESK.z1, 0.14));
		return clamp(t, 0, 1).mul(step(p.y, R.deskY - 0.06));
	});
	/**
	 * 部屋の隅の陰り：床と壁・壁と天井・壁と壁の入隅、窓の壁の際、机の下の床。面が乗っている面そのものは数えない（面の向きで外す）。
	 * 本棚の前の面を横の壁とみなす（本棚の上は壁）
	 */
	const roomAO = Fn(([p, n]) => {
		const nx = abs(n.x), ny = abs(n.y), nz = abs(n.z);
		const near = (d, r) => float(1).sub(smoothstep(0.0, r, d));
		const sideX = select(p.y.lessThan(R.shelfTop), float(R.shelfX), float(R.wallX));
		const toSide = sideX.sub(abs(p.x));
		const sideIn = step(-0.01, toSide);
		const t = near(p.y, 0.5).mul(float(1).sub(ny)).mul(0.9)
			.add(near(float(R.ceiling).sub(p.y), 0.7).mul(float(1).sub(ny)))
			.add(near(toSide, 0.55).mul(float(1).sub(nx)).mul(sideIn))
			.add(near(p.z.sub(R.windowZ + REVEAL), 0.5).mul(float(1).sub(nz)).mul(0.7))
			.add(near(float(R.backZ).sub(p.z), 0.5).mul(float(1).sub(nz)))
			.add(underTableSoft(p).mul(step(0.5, n.y)).mul(1.4));
		return clamp(float(1).sub(t.mul(0.42)), 0.3, 1);
	});
	/** 本棚の中の陰り：上の棚板の下ほど、奥（背板の側）ほど暗い */
	const shelfAO = Fn(([p]) => {
		const depth = abs(p.x).sub(R.shelfX);
		const inShelf = step(-0.004, depth).mul(step(p.y, R.shelfTop - 0.1)).mul(step(PLINTH, p.y));
		const lv = fract(p.y.sub(PLINTH).div(LEVEL_H));
		const top = smoothstep(0.5, 1.0, lv).mul(0.5);
		const back = smoothstep(0.03, 0.3, depth).mul(0.55);
		return float(1).sub(clamp(top.add(back), 0, 0.78).mul(inShelf));
	});
	/**
	 * 本棚の灯り：区画ごとに笠木の下の真鍮の灯りが、本の背を上から洗う（灯りの真下ほど明るく、下へいくほど広がって弱まる）。
	 * 上の棚板の前の縁が、その下の段の奥に影を落とす。three の光は足さず、近い 2 つの灯りから計算する。返すのは面に届く光（色は掛ける前）
	 */
	const shelfLight = Fn(([p, n]) => {
		const side = select(p.x.lessThan(0), float(-1), float(1));
		const bayF = p.z.sub(SHELF_SZ0).div(BAY).sub(0.5);
		const b0 = clamp(floor(bayF), 0, SHELF_BAYS - 1);
		const b1 = clamp(b0.add(1), 0, SHELF_BAYS - 1);
		const lx = side.mul(R.shelfX - SHELF_LAMP.out);
		const dy = max(float(SHELF_LAMP.y).sub(p.y), 0);
		// 区画の横の広がり：灯りの下は狭く、下ほど広い（区画の間は少し暗い）
		const sig = dy.mul(0.16).add(0.2);
		const across = b => {
			const dz = p.z.sub(b.add(0.5).mul(BAY).add(SHELF_SZ0));
			return dz.mul(dz).div(sig.mul(sig).mul(-2)).exp();
		};
		const hz = min(across(b0).add(across(b1)), 1.15);
		// 上ほど明るい
		const v = float(1).div(dy.mul(0.9).add(dy.mul(dy).mul(0.25)).add(1));
		// 灯りの向き（面がこちらを向くほど）。下向きの面（棚板の裏）には届かない
		const L = normalize(vec3(lx, float(SHELF_LAMP.y), p.z).sub(p));
		const w = clamp(n.dot(L).mul(0.6).add(0.4), 0, 1);
		// 上の棚板の前の縁の影：灯りへの線が本棚の前の面を通る高さが、その段の天井より上なら影。
		// 灯りは点ではなく笠の幅があり、向かいの灯りや部屋からも回るので、前へ 0.45m 出た所から来るとみなす（段の上の方だけが陰る）
		const depth = max(abs(p.x).sub(R.shelfX), 0);
		const lvTop = floor(p.y.sub(PLINTH).div(LEVEL_H)).add(1).mul(LEVEL_H).add(PLINTH);
		const cross = p.y.add(dy.mul(depth).div(depth.add(0.45)));
		const lit = float(1).sub(smoothstep(lvTop.sub(0.01), lvTop.add(0.04), cross).mul(step(p.y, SHELF_TOP0)).mul(0.7));
		// 本棚の前（灯りの近く）だけ。部屋の真ん中や反対の壁には届かない
		const near = smoothstep(1.2, 0.2, float(R.shelfX).sub(abs(p.x)));
		return hz.mul(v).mul(w).mul(lit).mul(near).mul(step(p.y, SHELF_LAMP.y + 0.02));
	});

	/**
	 * 扉の両わきの壁の灯り：笠の上と下から出る光が、奥の壁に上下の光の扇を描く（横へは笠が止める）。
	 * 奥の壁のそば（扉・腰板・床・天井の隅）だけ。返すのは面に届く光（色は掛ける前）
	 */
	const sconceLight = Fn(([p, n]) => {
		const one = sx => {
			const L = vec3(sx, float(SCONCE.y), float(R.backZ - SCONCE.out)).sub(p);
			const d2 = L.dot(L);
			const Ln = L.mul(d2.inverseSqrt());
			const cone = smoothstep(0.5, 0.86, abs(Ln.y)).mul(0.78).add(0.22);
			return cone.mul(max(n.dot(Ln), 0)).div(d2.add(0.04));
		};
		const near = smoothstep(2.6, 0.4, float(R.backZ).sub(p.z));
		// 扉の上の灯り：扉の幅に広がって下へ洗う（下ほど広く弱く。面がこちらを向くほど明るい）
		const dy = max(float(DOOR_LAMP.y).sub(p.y), 0);
		const sig = dy.mul(0.15).add(0.5);
		const across = p.x.mul(p.x).div(sig.mul(sig).mul(-2)).exp();
		const v = float(1).div(dy.mul(0.6).add(dy.mul(dy).mul(0.12)).add(1));
		const Ld = normalize(vec3(p.x.negate(), dy, float(R.backZ - DOOR_LAMP.out).sub(p.z)));
		const w = clamp(n.dot(Ld).mul(0.6).add(0.4), 0, 1);
		const wash = across.mul(v).mul(w).mul(step(p.y, DOOR_LAMP.y)).mul(smoothstep(1.2, 0.1, float(R.backZ).sub(p.z))).mul(DOOR_LAMP_I / SCONCE_I);
		return one(float(SCONCE.x)).add(one(float(-SCONCE.x))).mul(near).add(wash);
	});

	/** 窓から見える空の割合の近似（窓から離れるほど・低いほど小さい）。窓のすぐそばで 0.5 */
	const openness = Fn(([p]) => {
		const dz = max(p.z.sub(R.windowZ), 0.0);
		const H = float(R.windowTop - R.sill);
		const o = float(0.5).mul(float(1).sub(dz.div(dz.mul(dz).add(H.mul(H)).sqrt())));
		// 窓より低い所（窓辺の台の下）は、窓が見えにくい
		return o.mul(smoothstep(-0.3, R.sill + 0.2, p.y).mul(0.6).add(0.4));
	});

	/**
	 * 艶のある面に映る部屋：窓（桟も）・灯った机のランプの笠・ほの暗い部屋。どの向きの面にも使う。
	 * rough が大きいほど、また映る物が遠いほどぼける。返すのは映る光（フレネルを掛ける前）
	 */
	const roomReflect = (p, n, rough) => Fn(() => {
		const pw = positionWorld;
		const V = normalize(cameraPosition.sub(pw));
		const Rv = reflect(V.negate(), n);
		// 窓：反射した向きが窓の面に届く所が窓の中なら、空の色
		const t = float(R.windowZ).sub(p.z).div(min(Rv.z, -0.001));
		const hy = p.y.add(Rv.y.mul(t)), hx = p.x.add(Rv.x.mul(t));
		const b = rough.mul(t).mul(0.35).add(0.02);
		const sill = float(R.sill), top = float(R.windowTop), half = float(R.windowHalfW);
		const inWin = step(Rv.z, -0.02)
			.mul(smoothstep(sill.sub(b), sill.add(b), hy)).mul(smoothstep(top.add(b), top.sub(b), hy))
			.mul(smoothstep(half.add(b), half.sub(b), abs(hx)));
		// 桟（縦の 4 本と欄間の横の 1 本）。ぼけると消える
		const colW = R.windowHalfW * 2 / 5;
		const dV = abs(fract(hx.add(half).div(colW).add(0.5)).sub(0.5)).mul(colW);
		const dT = abs(hy.sub(R.sill + (R.windowTop - R.sill) * 0.72));
		const bar = d => float(1).sub(smoothstep(0.02, b.add(0.02), d));
		const bars = max(bar(dV), bar(dT)).mul(smoothstep(0.25, 0.05, b));
		const win = inWin.mul(float(1).sub(bars.mul(0.85)));
		// 灯った机のランプの笠：反射した線が笠の軸（縦の線）にいちばん近づく所で、高さが笠の上下の間、軸からの距離が
		// その高さの笠の半径（下 12.5cm・上 8.5cm）の内なら笠が映る（台形に映る）。下ほど明るい（電球に近い）
		const shade = float(0).toVar();
		Loop(lampCount, ({ i }) => {
			const u = lampArr.element(i);
			const d = u.xyz.add(vec3(0, 0.02, 0)).sub(pw);
			const Rh = Rv.xz;
			const tt = d.xz.dot(Rh).div(max(Rh.dot(Rh), 1e-4));
			const missH = length(d.xz.sub(Rh.mul(tt)));
			const hy = pw.y.add(Rv.y.mul(tt)).sub(u.y.add(0.02));
			const v = clamp(hy.add(0.075).div(0.15), 0, 1);
			const rad = mix(float(0.125), float(0.085), v);
			const bl = rough.mul(tt).mul(0.4).add(0.006);
			const inS = smoothstep(rad.add(bl), rad.sub(bl), missH)
				.mul(smoothstep(float(-0.075).sub(bl), float(-0.075).add(bl), hy)).mul(smoothstep(float(0.075).add(bl), float(0.075).sub(bl), hy));
			shade.addAssign(inS.mul(mix(float(1.25), float(0.7), v)).mul(u.w).mul(step(0.05, tt)));
		});
		// 机の半艶面では、空に続いて暗い海岸線と窓ぎわの暖色が映る。
		const horizon = smoothstep(1.04, 1.43, hy);
		const winC = vec3(uSky).mul(horizon.mul(0.66).add(0.28))
			.add(vec3(0.025, 0.032, 0.045).mul(uNight).mul(horizon));
		const shadeC = vec3(1.0, 0.76, 0.52).mul(0.5);
		const roomC = vec3(uRoom).mul(0.28).add(vec3(1.0, 0.72, 0.46).mul(uBounce.mul(1.2)));
		return winC.mul(win).add(shadeC.mul(shade)).add(roomC);
	})();

	/** 灯りが消えても残る天板の接地影。カメラの移動に関わらず実寸で読む。 */
	const deskAO = Fn(([p]) => texture(deskMasks, vec2(
		p.x.div(2 * R.tableHalfL).add(0.5),
		p.z.sub(R.tableFar[1]).div(MY_DESK.z1 - R.tableFar[1]),
	)).r);
	/** 椅子の下の床の陰り：座の下はぼんやり、脚の足もとは小さく濃く */
	const floorAO = Fn(([pl]) => {
		const column = clamp(floor(pl.x.sub(byPosition[0].x).div(seatPitch).add(0.5)), 0, 3);
		const c = chairArr.element(column.add(step(pl.z, splitRow).mul(4)));
		const rel = abs(pl.xz.sub(c.xy));
		const q = rel.sub(vec2(0.2, 0.19));
		const d = length(max(q, 0)).add(min(max(q.x, q.y), 0));
		return mix(float(0.6), float(1), smoothstep(-0.06, 0.16, d))
			.mul(mix(float(0.45), float(1), smoothstep(0.014, 0.06, length(rel.sub(vec2(0.175, 0.156))))));
	});

	// 梁の間接照明を机の高さに投影。奥の列は窓の明かりを残して控えめにする。
	// 消灯席には笠と木部への反射だけが残る。机ごとの読書灯は在席中だけ点く。
	const beamWash = Fn(([p, n]) => {
		const across = abs(p.x).sub(1.37);
		const front = p.z.add(1.5);
		const far = p.z.add(3.7);
		const distance = min(front.mul(front), far.mul(far).add(0.27)).mul(1.64).add(across.mul(across));
		const falloff = float(1).div(distance.mul(1.45).add(1));
		const tilt = n.y.mul(0.32).add(0.67);
		const power = falloff.mul(0.56).add(0.086).mul(tilt).mul(uShelfLamp);
		return vec3(1, 0.625, 0.357).mul(power);
	});
	const wallWash = Fn(([p, n]) => {
		const power = float(0).toVar();
		// 書架や後壁から離れた面では、灯りの円錐や棚板の影を計算しない。
		If(abs(p.x).greaterThan(R.shelfX - 1.2), () => {
			power.addAssign(shelfLight(p, n).mul(SHELF_I));
		});
		If(p.z.greaterThan(R.backZ - 2.6), () => {
			power.addAssign(sconceLight(p, n).mul(SCONCE_I));
		});
		return vec3(SHELF_RGB.r, SHELF_RGB.g, SHELF_RGB.b).mul(uShelfLamp).mul(power);
	});

	/**
	 * 書斎の素材：色（albedo）に、空の明るさの回り込み（窓から離れるほど暗い）・窓からの光・ランプの明かり・照り返しを足す。
	 * gloss：{ power, k } でランプの艶、env で部屋の映り込み（窓・灯った笠）の強さ、tint で金属の映りの色（省くと透明な塗りの 4%）、
	 * rough で映りのぼけ。contact：'desk' なら机の上の物の下、'floor' なら椅子の下が陰る
	 */
	function studyMat(albedo, { roughness = 0.7, metalness = 0, gloss = null, side = THREE.FrontSide, physical = null, contact = null } = {}) {
		const m = physical
			? new THREE.MeshPhysicalNodeMaterial({ roughness, metalness, side, ...physical })
			: new THREE.MeshStandardNodeMaterial({ roughness, metalness, side });
		withSkyLights(m);
		const p = local();
		const n = normalWorld;
		m.colorNode = albedo;
		// 隅の陰りと本棚の中の陰り（空の光・照り返しに掛ける。ランプの直の光には弱く）
		const up = step(0.7, n.y);
		const touch = contact === 'desk' ? mix(float(1), deskAO(p), up) : contact === 'floor' ? mix(float(1), floorAO(p), up) : float(1);
		const ao = roomAO(p, n).mul(shelfAO(p)).mul(touch);
		// 昼の直射光でも小物の足元が浮かないよう、接触部だけは拡散光も抑える。
		if (contact) m.colorNode = albedo.mul(mix(float(1), touch, 0.79));
		// 半球の光（景色の空）は、窓から見える分だけ届く
		m.aoNode = mix(float(0.1), float(1), clamp(openness(p).mul(2.2), 0, 1)).mul(ao);
		const { light, spec, fillLight } = lampLight(p, n, gloss);
		// 窓から入る空の光：窓に向いた面ほど多い
		const facing = clamp(n.z.negate(), 0, 1).mul(0.7).add(clamp(n.y.mul(0.5).add(0.5), 0, 1).mul(0.3));
		const openSky = clamp(openness(p).mul(2.0), 0, 1);
		const winFill = vec3(uWin).mul(openSky).mul(facing)
			.add(vec3(0.015, 0.023, 0.038).mul(uNight).mul(openSky).mul(n.y.mul(0.33).add(0.67)));
		// 照り返し：どの向きの面にも届き、窓から離れるほどゆるやかに弱まる（いちばん奥で窓ぎわの半分ほど）
		const fromWin = max(p.z.sub(R.windowZ), 0.0);
		const roomFill = vec3(uRoom).mul(float(1).div(fromWin.mul(0.3).add(1)).mul(0.6).add(0.4));
		// 本棚の灯りの照り返し：本棚の前の床と天井の隅をあたたかく
		const shelfSpill = vec3(SHELF_RGB.r, SHELF_RGB.g, SHELF_RGB.b).mul(uShelfLamp.mul(0.084)).mul(smoothstep(1.6, 0.0, float(R.shelfX).sub(abs(p.x))));
		const ambient = winFill.add(beamWash(p, n)).add(roomFill).add(fillLight).add(shelfSpill).add(vec3(1.0, 0.72, 0.46).mul(uBounce)).mul(ao);
		const shelfLit = wallWash(p, n);
		let emissive = albedo.mul(light.mul(mix(float(1), touch, 0.6)).add(ambient).add(shelfLit));
		const tint = gloss?.tint ? color(gloss.tint) : null;
		if (spec) emissive = emissive.add(tint ? spec.mul(tint) : spec);
		if (gloss?.env) {
			const nn = normalize(n);
			const V = normalize(cameraPosition.sub(positionWorld));
			const fr = pow(float(1).sub(clamp(nn.dot(V), 0, 1)), 5);
			const F0 = tint ?? vec3(0.04, 0.04, 0.04);
			const F = F0.add(vec3(1, 1, 1).sub(F0).mul(fr));
			emissive = emissive.add(roomReflect(p, nn, float(gloss.rough ?? roughness)).mul(F).mul(mix(float(0.55), float(1), ao)).mul(gloss.env));
		}
		m.emissiveNode = contact === 'desk' ? emissive.mul(mix(float(1), touch, 0.49)) : emissive;
		return m;
	}

	// ── 木と布と金属の色 ──
	/** 画素 1 つの大きさ（m）。これより細かい模様は、遠くでちらつかないよう薄める */
	const pxSize = () => length(fwidth(positionWorld));
	/**
	 * 年輪と導管（樫・机の天板・床で共有）。q は木の座標（x が繊維の向き、y・z が横切る向き。m）。
	 * pith は年輪の芯の位置（y・z）と、繊維に沿った芯の傾き（板の面を斜めに切るので、板目の山形の筋になる）。
	 * 返すのは晩材の濃さ（0〜1）と導管の黒い点の筋（0〜1）
	 */
	const woodRings = (q, pith, seed, ringsPerM = 110) => {
		const section = q.y.add(q.z.mul(0.817));
		const pores = texture(surfaceField(), vec2(q.x.mul(0.41), section.mul(6.51)).add(seed.mul(0.3721)));
		const drift = texture(surfaceField(), vec2(q.x.mul(0.132), section.mul(0.61)).add(seed.mul(0.811)));
		const warp = drift.r.sub(0.5).mul(0.011).add(drift.g.sub(0.5).mul(0.0029));
		const r = length(vec2(q.y.sub(pith.x.add(q.x.mul(pith.z))), q.z.sub(pith.y.add(q.x.mul(pith.w))))).add(warp);
		const k = r.mul(ringsPerM);
		const rr = fract(k);
		// 早材から晩材へゆっくり濃くなり、年輪の境で明るく戻る。遠くで縞が画素より細かくなったら平らにならす
		const aa = clamp(float(1).sub(fwidth(k).mul(1.4)), 0, 1);
		const late = mix(float(0.4), smoothstep(0.3, 0.9, rr).mul(smoothstep(1.0, 0.93, rr)), aa);
		const fine = smoothstep(0.004, 0.0012, pxSize());
		const pore = smoothstep(0.564, 0.767, pores.g.mul(0.67).add(pores.b.mul(0.33)))
			.mul(fine).mul(float(1).sub(late.mul(0.5)));
		return { late, pore };
	};
	/** 樫の部材の木の座標：形の頂点に持たせた繊維の向き（grain）に沿う。椅子は引いても木目が付いてくる（形の中の座標） */
	const oakQ = Fn(() => {
		const a = normalize(attribute('grain', 'vec3'));
		const ref = select(abs(a.y).greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0));
		const s1 = normalize(cross(a, ref));
		const s2 = cross(a, s1);
		const p = positionLocal;
		return vec3(p.dot(a), p.dot(s1), p.dot(s2));
	});
	/**
	 * 樫（椅子・脚・幕板・腰板・窓辺の台・梯子）：蜂蜜色を抑えた、油とニスの仕上げ。部材は細いので、年輪の芯は遠くに置き、
	 * 柾目のまっすぐな筋（ゆるく波打つ）に、樫の斑（光る短い斑点）と導管の点の筋。部材ごとに少し色が違う。腰板の鏡板は少し濃い
	 */
	const oakTone = Fn(() => {
		const q = oakQ();
		const { late, pore } = woodRings(q, vec4(1.7, -2.3, 0.02, -0.015), float(3.3), 80);
		const burl = texture(surfaceField(), vec2(q.x.mul(0.28), q.y.add(q.z.mul(0.78)).mul(0.96)));
		const part = burl.r;
		const fleck = smoothstep(0.692, 0.89, burl.g).mul(burl.a).mul(smoothstep(0.004, 0.0015, pxSize()));
		return vec4(late, pore, part, fleck);
	});
	const oak = oakTone();
	const oakAlbedo = Fn(() => {
		const t = oak;
		const lz = local().z;
		const panel = max(step(abs(lz.sub(R.windowZ + REVEAL)), 0.003), step(abs(lz.sub(R.backZ - 0.02)), 0.003)).mul(step(0.8, abs(normalWorld.z)));
		const base = mix(color('#936f4a'), color('#492814'), t.x.mul(0.52).add(t.z.mul(0.44)));
		return base.mul(float(1).sub(t.y.mul(0.28))).mul(float(1).add(t.w.mul(0.1))).mul(t.z.mul(0.24).add(0.85)).mul(float(1).sub(panel.mul(0.16)));
	})();
	/**
	 * 机の天板：板目の樫の板を接いだ天板（板の幅 21.5cm、木目は机の長さ x に沿う）。板ごとに年輪の芯の位置と傾き・色が違い、
	 * 山形の筋（板目）が出る。接ぎ目は髪の毛ほどの線
	 */
	const TABLE_BOARD = 0.215;
	const tableTone = Fn(() => {
		const p = positionLocal;
		const board = floor(p.z.div(TABLE_BOARD));
		const h1 = hash(board.add(311)), h2 = hash(board.add(17.3)), h3 = hash(board.add(5.7)), h4 = hash(board.add(91.1));
		const burl = texture(surfaceField(), p.xz.mul(vec2(0.198, 0.86)).add(h1));
		const flow = burl.r.sub(0.5).mul(0.032).add(burl.g.sub(0.5).mul(0.006));
		const q = vec3(p.x, p.z.add(flow), p.y.negate());
		const pith = vec4(board.add(0.5).mul(TABLE_BOARD).add(h1.sub(0.5).mul(0.34)), float(-R.deskY).add(0.05).add(h2.mul(0.13)), h3.sub(0.5).mul(0.05), h4.sub(0.5).mul(0.03));
		const { late, pore } = woodRings(q, pith, board.mul(7.1), 120);
		const across = fract(p.z.div(TABLE_BOARD));
		const dEdge = min(across, float(1).sub(across)).mul(TABLE_BOARD);
		const seam = float(1).sub(smoothstep(0.0005, pxSize().add(0.0005), dEdge)).mul(step(0.7, normalWorld.y));
		return vec4(late, pore, h1.mul(0.6).add(h4.mul(0.4)), seam);
	});
	const boards = tableTone();
	const tableAlbedo = Fn(() => {
		const t = boards;
		const grain = texture(surfaceField(), positionLocal.xz.mul(vec2(0.19, 2.25)).add(t.z));
		// 放射組織の短い照りと、導管の濃い縁。板をまたいで同じ筋を繰り返さない。
		const ray = smoothstep(0.68, 0.91, grain.g).mul(grain.a).mul(float(1).sub(smoothstep(0.002, 0.009, pxSize())));
		const honey = t.z.mul(0.32).add(grain.r.mul(0.34)).add(grain.g.mul(0.34)).add(ray.mul(0.19));
		const base = mix(color('#58311d'), color('#b28255'), honey).mul(float(1).sub(t.x.mul(0.302)));
		const wood = base.mul(float(1).sub(t.y.mul(0.35))).mul(float(1).sub(t.w.mul(0.45)));
		// 天板の端に二本の象嵌。手前の角だけに手ずれで明るくなった木肌が出る。
		const p = positionLocal;
		const own = step((R.tableNear[0] + MY_DESK.z0) / 2, p.z);
		const center = t => float((R.tableNear[t] + R.tableFar[t]) / 2);
		const z = select(p.z.lessThan((R.tableNear[1] + R.tableFar[0]) / 2), center(1), center(0));
		const depth = mix(R.tableNear[0] - R.tableFar[0], MY_DESK.z1 - MY_DESK.z0, own);
		const edge = min(mix(R.tableHalfL, MY_DESK.halfW, own).sub(abs(p.x)),
			depth.mul(0.5).sub(abs(p.z.sub(mix(z, (MY_DESK.z0 + MY_DESK.z1) / 2, own)))));
		const px = max(pxSize(), 0.00034);
		const border = float(1).sub(smoothstep(0.00064, px.add(0.00064), abs(abs(edge.sub(0.026)).sub(0.0037))));
		const inlay = border.mul(step(0.87, normalWorld.y)).mul(float(1).sub(smoothstep(0.003, 0.009, px)));
		const wear = float(1).sub(smoothstep(0, 0.019, edge)).mul(grain.r).mul(0.27);
		return mix(wood.mul(wear.add(1)), color('#c09858'), inlay.mul(0.76));
	})();
	/** 床：少し濃い樫の板張り（幅 16cm の板が奥行きの向きに。板の継ぎ目はずれる）。板ごとに年輪・色が違い、継ぎ目にすき間の影 */
	const FLOOR_W = 0.16, FLOOR_RUN = 1.9;
	const floorTone = Fn(() => {
		const p = positionLocal;
		const idx = floor(p.x.div(FLOOR_W));
		const r = hash(idx.add(733));
		const runPos = p.z.add(r.mul(FLOOR_RUN)).div(FLOOR_RUN);
		const plank = idx.mul(13.7).add(floor(runPos).mul(3.1));
		const h1 = hash(plank.add(1.3)), h2 = hash(plank.add(8.8)), h3 = hash(plank.add(4.4));
		const q = vec3(p.z, p.x, p.y.negate());
		const pith = vec4(idx.add(0.5).mul(FLOOR_W).add(h1.sub(0.5).mul(0.3)), float(0.04).add(h2.mul(0.1)), h3.sub(0.5).mul(0.04), float(0.01));
		const { late, pore } = woodRings(q, pith, plank, 105);
		const px = pxSize();
		const across = fract(p.x.div(FLOOR_W));
		const gapX = float(1).sub(smoothstep(0.0012, px.add(0.0012), min(across, float(1).sub(across)).mul(FLOOR_W)));
		const along = fract(runPos);
		const gapZ = float(1).sub(smoothstep(0.0012, px.add(0.0012), min(along, float(1).sub(along)).mul(FLOOR_RUN)));
		return vec4(late, pore, h1.mul(0.5).add(h2.mul(0.5)), max(gapX, gapZ));
	});
	const parquet = floorTone();
	const floorAlbedo = Fn(() => {
		const t = parquet;
		const base = mix(color('#6f5236'), color('#3b2717'), t.x.mul(0.75)).mul(t.z.mul(0.3).add(0.85));
		return base.mul(float(1).sub(t.y.mul(0.3))).mul(float(1).sub(t.w.mul(0.7)));
	})();
	/** 本棚・梁：濃い色に染めた古い木 */
	const darkWoodAlbedo = Fn(() => {
		const p = positionWorld;
		const grain = texture(surfaceField(), vec2(p.x.add(p.z.mul(0.883)).mul(2.73), p.y.mul(0.36)));
		const age = grain.r.mul(0.628).add(grain.g.mul(0.372));
		return mix(color('#211514'), color('#66412a'), age).mul(grain.b.mul(0.23).add(0.887));
	})();
	/** 漆喰：温かい白に、こてのむら */
	const plasterAlbedo = Fn(() => {
		const p = positionWorld;
		const plaster = texture(surfaceField(), vec2(p.x.sub(p.y.mul(0.77)), p.z.add(p.y.mul(0.61))).mul(0.341));
		const n1 = plaster.r, n2 = plaster.g;
		// 上ほど少し暖かく濃い（長い年月の煤とランプの色）
		const age = smoothstep(1.2, R.ceiling, p.y.sub(O.y)).mul(0.08);
		return color('#bcab8f').mul(n1.mul(0.1).add(0.92)).mul(n2.mul(0.06).add(0.96)).mul(float(1).sub(age));
	})();
	/** 真鍮：使い込んだ真鍮。細かい磨き傷の筋（縦の材は縦、横の材は横）と、触らない所のくすみ */
	const brassAlbedo = Fn(() => {
		const p = positionWorld;
		const vert = step(0.7, abs(normalWorld.x).add(abs(normalWorld.z)));
		const across = p.x.add(p.z.mul(0.821));
		const brushed = texture(surfaceField(), mix(vec2(across, p.y), vec2(p.y, across), vert).mul(vec2(0.7, 15)));
		const brush = brushed.g.mul(smoothstep(0.003, 0.001, pxSize()));
		const dull = smoothstep(0.35, 0.8, brushed.r);
		return mix(color('#bd9253'), color('#725432'), dull.mul(0.61)).mul(brush.mul(0.139).add(0.922));
	})();
	/** 麻の笠：粗い織り目 */
	const linen = texture(surfaceField(), uv().mul(vec2(3.0, 0.897)));
	const linenAlbedo = color('#d9c7a1').mul(linen.g.mul(0.171).add(0.888)).mul(linen.b.mul(0.221).add(0.881));

	const mats = {
		oak: (() => {
			const m = studyMat(oakAlbedo, { roughness: 0.42, gloss: { power: 40, k: 0.25, env: 0.35, rough: 0.35 } });
			// 導管の筋は艶がなく、晩材の面はニスがよく乗る
			const t = oak;
			m.roughnessNode = mix(float(0.32), float(0.6), t.y.add(t.x.mul(0.15)));
			return m;
		})(),
		table: (() => {
			// 使い込んだ半艶のニス：窓と灯った笠がぼんやり映る（映りすぎると樹脂の板に見える）
			const m = studyMat(tableAlbedo, { roughness: 0.36, gloss: { power: 52, k: 0.19, env: 0.17, rough: 0.43 }, contact: 'desk' });
			// 長机には書架の間接照明と夜空が帯状に映り込む。着席時の点灯は別に保つ。
			const p = local();
			const s = abs(p.x);
			const along = float(1).sub(smoothstep(0.04, 0.63, abs(p.z.add(1.82))));
			const pool = smoothstep(0.54, 1.86, s).mul(along).mul(uShelfLamp);
			const moon = float(1).sub(smoothstep(0.09, 0.83, abs(p.x.add(p.z.mul(0.17)).sub(1.14))));
			const rim = smoothstep(0.52, 0.97, normalWorld.y).mul(deskAO(p));
			const wash = vec3(0.31, 0.151, 0.074).mul(pool).add(vec3(0.09, 0.128, 0.183).mul(moon).mul(uNight));
			m.emissiveNode = m.emissiveNode.add(tableAlbedo.mul(wash).mul(rim));
			const t = boards;
			m.roughnessNode = mix(float(0.46), float(0.63), t.y).add(t.x.mul(0.06));
			return m;
		})(),
		floor: (() => {
			const m = studyMat(floorAlbedo, { roughness: 0.42, gloss: { power: 42, k: 0.14, env: 0.125, rough: 0.47 }, contact: 'floor' });
			const t = parquet;
			m.roughnessNode = mix(float(0.53), float(0.73), t.y).add(t.x.mul(0.05));
			return m;
		})(),
		darkWood: studyMat(darkWoodAlbedo, { roughness: 0.6 }),
		plaster: studyMat(plasterAlbedo, { roughness: 0.95 }),
		// 黒い鉄の窓枠：わずかな艶
		steel: studyMat(color('#1c1d1f'), { roughness: 0.42, metalness: 0.55, gloss: { power: 30, k: 0.2, env: 0.5, tint: '#3a3b3e', rough: 0.4 } }),
		// 真鍮（ランプの台と軸・手すり・扉まわり）。景色の映り込みの絵がないので、部屋の映り込み（窓・灯った笠）を真鍮の色で足す
		brass: studyMat(brassAlbedo, { roughness: 0.34, metalness: 0.45, gloss: { power: 90, k: 0.8, env: 0.75, tint: '#9c7b47', rough: 0.24 } }),
	};

	/** 箱を作る（左右・下上・奥手前の端で指定） */
	const boxGeo = (x0, x1, y0, y1, z0, z1) => {
		const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		return g;
	};
	/** 同じ素材の箱をまとめて 1 つの形にする */
	const merged = (geos, mat, { cast = true, receive = true } = {}) => {
		const m = new THREE.Mesh(mergeAll(geos), mat);
		if (!mat.positionNode) visibility?.add(m);
		m.castShadow = cast;
		m.receiveShadow = receive;
		for (const g of geos) g.dispose();
		return m;
	};
	mats.table.addEventListener('dispose', () => deskMasks.dispose());
	const part = name => {
		const g = new THREE.Group();
		g.name = name;
		group.add(g);
		return g;
	};

	// ── 1. 床・天井・壁・窓（厚い壁の奥に鉄の枠。内側の側面・樫の額縁・窓辺の台・框の腰板・漆喰の回り縁） ──
	{
		const shell = part('shell');
		const W = R.wallX;
		const T = 0.2; // 壁と床の厚み
		const zIn = R.windowZ + REVEAL; // 窓の壁の部屋の側の面
		const x0 = -R.windowHalfW, x1 = R.windowHalfW, y0 = R.sill, y1 = R.windowTop;
		const BACK_WAIN = 1.1; // 奥の壁の腰板の高さ
		// 床（バルコニーの天井の上の厚い床）
		shell.add(merged([boxGeo(-W - T, W + T, -0.3, 0, R.windowZ - T, R.backZ + T)], mats.floor, { cast: false }));
		// 新しい素材を 1 つ足すごとに区切り、壁と床の計算が同じコマに集中するのを防ぐ。
		await yieldStep(shell);
		// 天井の板と屋根の厚み（真上からの日を止める）・両側と奥の壁・窓の壁（窓の上と両わき。厚みは部屋の側へ）・回り縁
		const cornice = (axis, a0, a1, face, dir) => {
			// 天井との入隅に 2 段の漆喰の段（face は壁の面、dir は部屋の向き）
			const g = [];
			for (const [dep, h] of [[0.045, 0.1], [0.085, 0.04]]) {
				const f0 = face, f1 = face + dir * dep;
				g.push(axis === 'x'
					? boxGeo(a0, a1, R.ceiling - h, R.ceiling, Math.min(f0, f1), Math.max(f0, f1))
					: boxGeo(Math.min(f0, f1), Math.max(f0, f1), R.ceiling - h, R.ceiling, a0, a1));
			}
			return g;
		};
		shell.add(merged([
			boxGeo(-W - T, W + T, R.ceiling, R.ceiling + 0.35, R.windowZ - T, R.backZ + T),
			boxGeo(-W - T, -W, 0, R.ceiling, R.windowZ - T, R.backZ + T),
			boxGeo(W, W + T, 0, R.ceiling, R.windowZ - T, R.backZ + T),
			boxGeo(-W, W, BACK_WAIN, R.ceiling, R.backZ, R.backZ + T),
			boxGeo(-W, W, y1, R.ceiling, R.windowZ - T, zIn),
			boxGeo(-W, x0, y0 - 0.06, y1, R.windowZ - T, zIn),
			boxGeo(x1, W, y0 - 0.06, y1, R.windowZ - T, zIn),
			...cornice('x', -W, W, zIn, 1),
			...cornice('x', -W, W, R.backZ, -1),
		], mats.plaster));
		await yieldStep(shell);
		// 樫：窓の壁の腰板（框と鏡板）・窓辺の台（丸い鼻）・窓の額縁・奥の壁の腰板と見切り・幅木
		const oak = [];
		oak.push(boxGeo(-W, W, 0, y0 - 0.06, R.windowZ - T, zIn));
		// 框：下の幅木・上の横框・縦框（鏡板が奥に見える）
		const PR = 0.014;
		oak.push(boxGeo(-W, W, 0, 0.13, zIn, zIn + PR + 0.006));
		oak.push(boxGeo(-W, W, y0 - 0.13, y0 - 0.06, zIn, zIn + PR));
		const stileN = 9;
		for (let i = 0; i <= stileN; i++) {
			const x = -W + 0.04 + (2 * W - 0.08) * i / stileN;
			oak.push(boxGeo(x - 0.035, x + 0.035, 0.13, y0 - 0.13, zIn, zIn + PR));
		}
		// 窓辺の台（猫の場所。何も置かない）：厚い板と、手前の丸い鼻
		const ledgeZ1 = R.windowZ + R.ledgeDepth;
		oak.push(boxGeo(x0 - 0.12, x1 + 0.12, y0 - 0.055, y0, R.windowZ - 0.02, ledgeZ1 - 0.025));
		const nose = new THREE.CylinderGeometry(0.0275, 0.0275, x1 - x0 + 0.24, 20);
		nose.rotateZ(Math.PI / 2);
		nose.translate(0, y0 - 0.0275, ledgeZ1 - 0.025);
		oak.push(withGrain(nose, [1, 0, 0]));
		// 奥の壁の腰板・見切り・幅木
		oak.push(boxGeo(-W, W, 0, BACK_WAIN, R.backZ - 0.02, R.backZ + T));
		oak.push(boxGeo(-W, W, BACK_WAIN - 0.02, BACK_WAIN + 0.03, R.backZ - 0.045, R.backZ));
		oak.push(boxGeo(-W, W, 0, 0.13, R.backZ - 0.035, R.backZ));
		// 奥の壁の腰板の框：見切りの下の横框と、扉の額縁の外から本棚の端までの縦框（鏡板が奥に見える）
		oak.push(boxGeo(-W, W, BACK_WAIN - 0.1, BACK_WAIN - 0.02, R.backZ - 0.02 - PR, R.backZ - 0.02));
		for (const sd of [-1, 1]) {
			const a = BACK_DOOR.hw + 0.19, b = R.shelfX - 0.03;
			const n = Math.max(1, Math.round((b - a) / 0.5));
			for (let i = 0; i <= n; i++) {
				const x = sd * (a + (b - a) * i / n);
				oak.push(boxGeo(x - 0.035, x + 0.035, 0.13, BACK_WAIN - 0.1, R.backZ - 0.02 - PR, R.backZ - 0.02));
			}
		}
		shell.add(merged(oak.map(g => g.attributes.grain ? g : withGrain(g)), mats.oak));
		await yieldStep(shell);
		// 額縁：両わきと上（壁の面から少し出る）。本棚と梁と同じ濃い木
		const CW = 0.11, CP = 0.024;
		shell.add(merged([
			boxGeo(x0 - CW, x0, y0, y1 + CW, zIn, zIn + CP), boxGeo(x1, x1 + CW, y0, y1 + CW, zIn, zIn + CP),
			boxGeo(x0 - CW - 0.02, x1 + CW + 0.02, y1 + CW, y1 + CW + 0.03, zIn, zIn + CP + 0.012),
		], mats.darkWood));
		await yieldStep(shell);
		// 窓の鉄の枠：縦 5 列・上下 2 段（上の段は低い欄間に細い縦の桟）。桟は T の形（部屋の側の平たい面と、奥へ伸びる腹）
		const fr = [];
		const zf = R.windowZ;
		const tBar = (xa, xb, ya, yb, face, web, depth = 0.055) => {
			const vertical = (yb - ya) > (xb - xa);
			const c = vertical ? (xa + xb) / 2 : (ya + yb) / 2;
			if (vertical) {
				fr.push(boxGeo(c - face / 2, c + face / 2, ya, yb, zf - 0.004, zf + 0.012));
				fr.push(boxGeo(c - web / 2, c + web / 2, ya, yb, zf - depth, zf - 0.004));
			} else {
				fr.push(boxGeo(xa, xb, c - face / 2, c + face / 2, zf - 0.004, zf + 0.012));
				fr.push(boxGeo(xa, xb, c - web / 2, c + web / 2, zf - depth, zf - 0.004));
			}
		};
		const outer = 0.06;
		tBar(x0, x1, y0, y0 + outer, outer, 0.02);
		tBar(x0, x1, y1 - outer, y1, outer, 0.02);
		tBar(x0, x0 + outer, y0, y1, outer, 0.02);
		tBar(x1 - outer, x1, y0, y1, outer, 0.02);
		const transom = y0 + (y1 - y0) * 0.72;
		tBar(x0, x1, transom - 0.024, transom + 0.024, 0.048, 0.016);
		for (let i = 1; i < 5; i++) {
			const x = x0 + (x1 - x0) * i / 5;
			tBar(x - 0.019, x + 0.019, y0, y1, 0.038, 0.013);
		}
		for (let i = 0; i < 10; i++) {
			const x = x0 + (x1 - x0) * (i + 0.5) / 10;
			tBar(x - 0.009, x + 0.009, transom, y1, 0.018, 0.008, 0.035);
		}
		shell.add(merged(fr, mats.steel));
		await yieldStep(shell);
		// 開き窓の真鍮の取っ手（2 列目と 4 列目の窓の、下の段の真ん中の高さ）
		const handles = [];
		// 欄間の古い真鍮飾り。扇形の細い桟を鉄枠の前に重ね、海の見通しを残す。
		for (let i = 0; i < 5; i++) {
			const x = x0 + (x1 - x0) * (i + 0.5) / 5;
			const arc = new THREE.TorusGeometry(0.425, 0.008, 4, 18, Math.PI);
			arc.translate(x, transom + 0.019, zf + 0.018);
			handles.push(arc);
			for (const dir of [-1, 1]) {
				const bar = new THREE.BoxGeometry(0.013, 0.425, 0.014);
				bar.rotateZ(dir * 0.7854);
				bar.translate(x - dir * 0.15, transom + 0.169, zf + 0.018);
				handles.push(bar);
			}
		}
		for (const i of [1, 3]) {
			const x = x0 + (x1 - x0) * (i + 0.5) / 5 + (x1 - x0) / 5 * 0.4;
			const y = y0 + (transom - y0) * 0.48;
			handles.push(boxGeo(x - 0.012, x + 0.012, y - 0.03, y + 0.03, zf + 0.012, zf + 0.022));
			handles.push(boxGeo(x - 0.006, x + 0.006, y - 0.075, y + 0.01, zf + 0.022, zf + 0.034));
		}
		shell.add(merged(handles, mats.brass));
		await yieldStep(shell);
	}

	// ── 2. 窓のガラス（雨の日は雨粒が付いて流れる） ──
	const glassPart = part('glass');
	{
		// 明かりと雨はガラスに映った分だけ合成し、透明な窓には室内の照明を重ねない。
		const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
		const q = local().xy;
		// 止まっている粒：大小のまるい粒。降りが強いほど多い
		const g = q.mul(55);
		const id = floor(g);
		const f = fract(g).sub(0.5);
		const h1 = hash(id.x.add(id.y.mul(157)).add(17));
		const h2 = hash(id.x.mul(3).add(id.y.mul(71)).add(9));
		const off = vec2(h2.sub(0.5), hash(id.x.add(id.y.mul(13)).add(5)).sub(0.5)).mul(0.45);
		const r = mix(0.1, 0.34, h2);
		const dd = length(f.sub(off));
		const still = smoothstep(r, r.mul(0.55), dd).mul(step(float(1).sub(uRain.mul(0.5)), h1));
		// 流れる粒：列ごとに速さの違う粒が、細い筋を引いて落ちる
		const colW = 0.03;
		const col = floor(q.x.div(colW));
		const hc = hash(col.add(41));
		const speed = mix(0.05, 0.22, hc);
		const ph = fract(q.y.mul(0.55).add(time.mul(speed)).add(hc.mul(13)));
		const fx = fract(q.x.div(colW)).sub(0.5);
		const run = step(float(1).sub(uRain.mul(0.35)), hash(col.add(97)));
		const head = smoothstep(0.2, 0.06, length(vec2(fx, ph.sub(0.5).mul(5.5)))).mul(run);
		const trail = smoothstep(0.09, 0.0, abs(fx)).mul(smoothstep(0.5, 0.95, ph)).mul(0.35).mul(run);
		const rain = Fn(() => {
			const drops = vec2(0).toVar();
			If(uRain.greaterThan(0.001), () => {
				const film = clamp(still.add(head).add(trail), 0, 1).mul(smoothstep(0.0, 0.12, uRain));
				drops.assign(vec2(film, f.y.add(0.5)));
			});
			return drops;
		})();
		// 室内の灯りを窓の向こうへ鏡映し、机ごとの距離で位置と大きさを変える。
		const reflected = Fn(() => {
			const eye = cameraPosition.sub(vec3(O.x, O.y, O.z));
			const distance = eye.z.sub(R.windowZ);
			const glow = float(0).toVar();
			Loop(lampCount, ({ i }) => {
				const bulb = lampArr.element(i);
				const scale = distance.div(distance.add(bulb.z.sub(O.z + R.windowZ)));
				const offset = q.sub(eye.xy).div(max(scale, 0.1)).sub(bulb.xy.sub(vec2(O.x, O.y - 0.02)).sub(eye.xy));
				const edge = max(abs(offset.y).mul(11), abs(offset.x).mul(8.37).add(offset.y.mul(2)));
				const core = float(1).sub(smoothstep(0.62, 1.32, edge));
				const haze = float(1).div(offset.dot(offset).mul(46).add(1));
				glow.addAssign(core.mul(0.53).add(haze.mul(0.47)).mul(bulb.w));
			});
			return glow;
		})();
		const border = max(smoothstep(2.72, 3, abs(q.x)), float(1).sub(smoothstep(R.sill, R.sill + 0.24, q.y)));
		const low = vec3(0.069, 0.119, 0.163);
		const tint = mix(vec3(uSky).mul(0.37), low, uNight);
		const wet = vec3(uSky).mul(rain.y.mul(1.39).add(0.45)).add(vec3(0.039, 0.058, 0.074));
		m.colorNode = mix(tint, wet, rain.x).add(vec3(1, 0.514, 0.201).mul(reflected));
		m.opacityNode = float(0.026).add(border.mul(0.092)).add(rain.x.mul(0.57)).add(reflected.mul(0.112));
		const glass = new THREE.Mesh(new THREE.PlaneGeometry(R.windowHalfW * 2, R.windowTop - R.sill), m);
		glass.position.set(0, (R.sill + R.windowTop) / 2, R.windowZ - 0.03);
		glass.renderOrder = 3;
		glassPart.add(glass);
	}

	// 窓際にのみ、ごく小さい塵が斜光を受けて浮かび上がる。CPU で粒を動かさない。
	const dustMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
	const dust = new THREE.Sprite(dustMat);
	dust.name = 'study / window dust';
	dust.frustumCulled = false;
	dust.renderOrder = 4;
	const setDust = q => {
		dust.count = Math.round(116 * (q.particles ?? 1));
		dust.visible = dust.count > 0 && q.plantSway !== false;
	};
	{
		const a = hash(instanceIndex.add(433)), b = hash(instanceIndex.add(271)), c = hash(instanceIndex.add(778));
		const phase = time.mul(0.124).add(a.mul(21.53));
		const x = a.sub(0.5).mul(5.54).add(sin(phase).mul(0.136));
		const y = b.mul(1.788).add(1.018).add(sin(phase.mul(0.713)).mul(0.112));
		const z = c.mul(2.29).add(R.windowZ + 0.296);
		// 同じ描画の先頭 14 粒だけは、読書机の紅茶から細く立つ湯気に使う。
		const steam = instanceIndex.lessThan(14);
		const rise = fract(time.mul(b.mul(0.166).add(0.324)).add(a));
		const curl = sin(time.mul(1.8).sub(rise.mul(6.94)).add(c.mul(1.65)));
		const mug = vec3(
			c.sub(0.5).mul(0.036).add(curl.mul(rise).mul(0.028)).add(MY_DESK.x + 0.4),
			rise.mul(0.162).add(R.deskY + 0.084),
			b.mul(0.034).add(MY_DESK.z0 + 0.153),
		);
		dustMat.positionNode = select(steam, mug, vec3(x, y, z));
		const size = rise.mul(0.049).add(0.017);
		dustMat.scaleNode = select(steam, vec2(size, size.mul(1.68)), vec2(a.mul(0.0063).add(0.005)));
		const sparkle = sin(phase.mul(4.21).add(c.mul(63))).mul(0.5).add(0.5);
		const fleck = vec3(uWin).mul(0.86).add(vec3(0.32, 0.176, 0.072).mul(uNight));
		const vapor = smoothstep(0.0, 0.21, rise).mul(float(1).sub(smoothstep(0.12, 1.0, rise))).mul(0.053);
		const soft = float(1).sub(smoothstep(0.0, 0.5, length(uv().sub(0.5))));
		dustMat.colorNode = select(steam, vec3(0.82, 0.74, 0.6), fleck);
		dustMat.opacityNode = soft.mul(select(steam, vapor, sparkle.mul(sparkle).mul(0.51)));
		glassPart.add(dust);
		setDust(quality);
		await yieldStep(glassPart);
	}

	// ── 3. 天井の梁 ──
	{
		const beams = part('beams');
		const geos = [];
		const bh = 0.22, bw = 0.16;
		for (let z = R.windowZ + 0.55; z < R.backZ - 0.2; z += 1.1) geos.push(boxGeo(-R.wallX, R.wallX, R.ceiling - bh, R.ceiling, z - bw / 2, z + bw / 2));
		// 両側の壁ぎわの桁
		geos.push(boxGeo(-R.wallX, -R.wallX + 0.2, R.ceiling - 0.26, R.ceiling, R.windowZ, R.backZ));
		geos.push(boxGeo(R.wallX - 0.2, R.wallX, R.ceiling - 0.26, R.ceiling, R.windowZ, R.backZ));
		beams.add(merged(geos, mats.darkWood));
		const louvers = [];
		for (const z of [-3.7, -1.5]) {
			for (const x of [-1.37, 1.37]) {
				const y = R.ceiling - bh;
				louvers.push(boxGeo(x - 0.395, x + 0.395, y - 0.009, y, z - 0.039, z + 0.039));
			}
		}
		const diffuser = new THREE.MeshBasicNodeMaterial();
		diffuser.colorNode = vec3(1.91, 1.12, 0.57).mul(uShelfLamp);
		beams.add(merged(louvers, diffuser, { cast: false, receive: false }));
		await yieldStep(beams);
	}

	// ── 4・5. 両側の本棚（框の柱・棚板の小口・笠木と台輪。本は高さ・厚み・色がばらつき、揃いの全集、引っ込んだ本、傾いた本、横に積んだ本） ──
	const bayCount = SHELF_BAYS;
	const shelfLen = SHELF_LEN;
	const sz0 = SHELF_SZ0;
	const levelH = LEVEL_H;
	// 本の色：布張りと革の深い色（赤茶・紺・深緑・黄土・焦げ茶・黒・錆・オリーブ・古い生成り）。彩度は抑え、生成りは少なく暗め
	const BOOK_PAL = ['#5a1f1a', '#1e2c44', '#22382a', '#73551f', '#3a2416', '#161514', '#6a3a28', '#474c37', '#a8956f', '#2f2438', '#4f1d22'];
	const BOOK_W = BOOK_WEIGHTS;
	/** 本 1 冊ずつの値（色の番号・明るさ・背の飾りの種類・揃いの番号） */
	const bookInfo = [];
	const sections = [];
	let bookDyes, updateBooks;
	/** 本の素材（本 1 冊ずつの値は、置き終えてから作る bookInfoBuf から読む） */
	const makeBookMat = () => {
		const info = varying(instancedBufferAttribute(bookInfoBuf));
		// 布の色は本を置いた時に一度だけ決まる。画素ごとの色見本の検索を省く。
		const dyes = new Float32Array(bookMats.length * 3);
		const tint = new THREE.Color();
		for (let i = 0; i < bookMats.length; i++) {
			tint.set(BOOK_PAL[bookInfo[4 * i]]).multiplyScalar(bookInfo[4 * i + 1]).toArray(dyes, 3 * i);
		}
		bookDyes = new THREE.InstancedBufferAttribute(dyes, 3);
		const dye = varying(instancedBufferAttribute(bookDyes));
		const m = studyMat(Fn(() => {
			const c = dye;
			const pg = positionGeometry;
			const ng = normalGeometry;
			const style = info.z;
			// 背（部屋の側の面）：丸背の陰り（両端の溝が暗い）、上下の金の線、題の札、細い字の行
			const spine = step(0.5, ng.x);
			const round = float(1).sub(pow(abs(pg.z.mul(2)), 2.5).mul(0.42));
			const hinge = smoothstep(0.43, 0.48, abs(pg.z)).mul(0.25);
			const gilt = color('#d9ad65').mul(hash(info.w.add(6.33)).mul(0.407).add(0.615));
			const bandY = select(style.greaterThan(1.5), float(0.36), float(0.4));
			const bands = smoothstep(0.011, 0.0, abs(abs(pg.y).sub(bandY))).add(smoothstep(0.008, 0.0, abs(abs(pg.y).sub(bandY.sub(0.035))))).mul(step(0.5, style));
			const label = step(abs(pg.y.sub(0.2)), 0.07).mul(step(abs(pg.z), 0.3)).mul(step(2.5, style));
			// 題の字：金の細い行（揃いの本は同じ高さ）
			const titleRow = step(abs(pg.y.sub(0.24)), 0.02).mul(step(abs(pg.z), 0.22)).mul(step(0.5, style)).mul(float(1).sub(step(2.5, style)));
			const glyph = step(0.45, hash(floor(pg.z.mul(18)).add(floor(pg.y.mul(60)).mul(7)).add(info.w.mul(13))));
			// 表紙の布：細かい織り目（遠くでは平らに）。革の本（飾り 2 以上）は織り目の代わりに細かいしぼ
			const fineK = smoothstep(0.003, 0.001, pxSize());
			const cover = texture(surfaceField(), pg.zy.mul(vec2(0.24, 1.19)).add(info.w.mul(0.0842)));
			const cloth = cover.b;
			const grainL = cover.g;
			const tex = mix(cloth.mul(0.12).add(0.94), grainL.mul(0.16).add(0.92), step(1.5, style));
			const cc = c.mul(mix(float(1), tex, fineK));
			// 背の角は擦れて色が抜ける（背の両端の稜と、天地の縁）
			const rub = max(smoothstep(0.43, 0.5, abs(pg.z)), smoothstep(0.46, 0.5, abs(pg.y))).mul(spine).mul(hash(info.w.add(3.3)).mul(0.6).add(0.4));
			let sc = cc.mul(round).mul(float(1).sub(hinge));
			// 背の盛り上がった革の帯と箔押しの菱形。遠くの本では細線を消す。
			const raised = abs(pg.y).sub(bandY).add(0.017);
			const tooling = float(1).sub(smoothstep(0.012, 0.036, abs(raised))).mul(step(1.5, style));
			sc = sc.mul(float(1).add(tooling.mul(raised).mul(16)));
			sc = mix(sc, gilt, bands.mul(0.8));
			const stamp = abs(abs(pg.y.add(0.213)).add(abs(pg.z).mul(0.294)).sub(0.055));
			const foil = float(1).sub(smoothstep(0.004, 0.013, stamp)).mul(step(1.5, style)).mul(fineK);
			sc = mix(sc, color('#955532'), label.mul(0.54));
			sc = mix(sc, gilt, titleRow.add(label.mul(0.54)).mul(glyph).mul(0.75).add(foil.mul(0.64)));
			sc = mix(sc, mix(sc, vec3(sc.dot(vec3(0.3, 0.59, 0.11))), 0.6).mul(1.5), rub.mul(0.45));
			// 小口（背でない 3 つの面：前小口・天・地）は、表紙の板（両面の薄い縁）の内側に紙の重なり。
			// 紙は少し引っ込み、ページの細い筋（遠くでは平らに）と、天ほど濃い埃の色
			const edge = step(0.5, abs(ng.y)).mul(step(pg.x, 0.46)).add(step(ng.x, -0.5)).min(1).mul(step(abs(pg.z), 0.42));
			const leaves = texture(surfaceField(), vec2(pg.z.add(info.w), pg.x.add(pg.y).mul(0.031))).g;
			const paperC = color('#cbbd9c').mul(mix(float(1), leaves.mul(0.2).add(0.88), fineK)).mul(float(1).sub(step(0.5, ng.y).mul(0.12)))
				.mul(float(0.88).add(hash(info.w.add(1.7)).mul(0.14)));
			// 小口と表紙の境は、紙が引っ込んだ影
			const lip = smoothstep(0.36, 0.42, abs(pg.z)).mul(edge);
			return mix(mix(cc, sc, spine), paperC.mul(float(1).sub(lip.mul(0.35))), edge);
		})(), { roughness: 0.78 });
		// 布と革で艶が違う（革の本と全集は少し艶）
		m.roughnessNode = mix(float(0.86), float(0.5), step(1.5, info.z));
		return m;
	};
	/** 色を重みで選ぶ */
	const pickColor = r => {
		const sum = BOOK_W.reduce((a, b) => a + b, 0);
		let t = r * sum;
		for (let i = 0; i < BOOK_W.length; i++) { t -= BOOK_W[i]; if (t <= 0) return i; }
		return BOOK_W.length - 1;
	};
	/**
	 * 片側の本棚の枠を組み、本の置き方（行列）を bookMats に足す。side は -1（左）か 1（右）。本の背は部屋の側を向く
	 * （本は両側を 1 つにまとめて描く。物を分けると、物ごとに素材の組み立てが要る）
	 */
	const bookMats = [];
	const fittings = [];
	const dummy = new THREE.Object3D();
	/** 本を 1 冊置く（dep：奥行き、h：高さ、t：厚み。info は [色, 明るさ, 飾り, 揃い]） */
	const putBook = (m, info) => {
		bookMats.push(m.clone());
		bookInfo.push(...info);
	};
	function buildShelves(side, sp) {
		const xFront = side * R.shelfX, xBack = side * R.wallX;
		const xa = Math.min(xFront, xBack), xb = Math.max(xFront, xBack);
		const toRoom = -side; // 部屋の向き（x）
		const geos = [];
		// 台輪（少し引っ込めて足もとに影）・背板（壁の側）
		geos.push(boxGeo(Math.min(xFront + side * 0.03, xBack), Math.max(xFront + side * 0.03, xBack), 0, PLINTH, sz0, sz0 + shelfLen));
		geos.push(boxGeo(side < 0 ? xa : xb - 0.025, side < 0 ? xa + 0.025 : xb, PLINTH, R.shelfTop, sz0, sz0 + shelfLen));
		// 縦の仕切りと、前に出た框の柱
		for (let b = 0; b <= bayCount; b++) {
			const z = sz0 + b * BAY;
			geos.push(boxGeo(xa, xb, PLINTH, SHELF_TOP0, z - 0.016, z + 0.016));
			const f0 = xFront, f1 = xFront + toRoom * 0.02;
			geos.push(boxGeo(Math.min(f0, f1), Math.max(f0, f1), 0, SHELF_TOP0 + 0.02, z - 0.03, z + 0.03));
			// 柱の両端に造り出した台座と柱頭。縦の凹溝と見切りの金具が光を拾う。
			const jamb = (out, bottom, top, half, list) => {
				const edge = f0 + toRoom * out;
				list.push(boxGeo(Math.min(f0, edge), Math.max(f0, edge), bottom, top, z - half, z + half));
			};
			jamb(0.048, 0, 0.19, 0.051, geos);
			jamb(0.04, SHELF_TOP0 - 0.125, SHELF_TOP0, 0.046, geos);
			jamb(0.052, SHELF_TOP0 - 0.129, SHELF_TOP0 - 0.112, 0.048, fittings);
			jamb(0.053, 0.177, 0.193, 0.054, fittings);
			for (const s of [-1, 1]) {
				const edge = f0 + toRoom * 0.031;
				geos.push(boxGeo(Math.min(f1, edge), Math.max(f1, edge), 0.19, SHELF_TOP0 - 0.12, z + s * 0.019 - 0.004, z + s * 0.019 + 0.004));
			}
		}
		// 棚板と、前の小口（少し厚く見せる）
		for (let l = 0; l <= SHELF_N; l++) {
			const y = PLINTH + l * levelH;
			geos.push(boxGeo(xa, xb, y, y + 0.022, sz0, sz0 + shelfLen));
			const f0 = xFront, f1 = xFront + toRoom * 0.012;
			geos.push(boxGeo(Math.min(f0, f1), Math.max(f0, f1), y - 0.012, y + 0.03, sz0, sz0 + shelfLen));
		}
		// 笠木：幕板と 2 段の出（上の面は平ら。猫の場所）
		const crown = (y0, y1, out) => {
			const f0 = xBack, f1 = xFront + toRoom * out;
			return boxGeo(Math.min(f0, f1), Math.max(f0, f1), y0, y1, sz0 - out, sz0 + shelfLen + out);
		};
		geos.push(crown(SHELF_TOP0, R.shelfTop - 0.05, 0.02), crown(R.shelfTop - 0.05, R.shelfTop - 0.02, 0.045), crown(R.shelfTop - 0.02, R.shelfTop, 0.07));
		sp.add(merged(geos, mats.darkWood));
		// 本
		const rnd = mulberry(side < 0 ? 0x5eed1 : 0x5eed2);
		for (let b = 0; b < bayCount; b++) {
			const start = bookMats.length;
			for (let l = 0; l < SHELF_N; l++) {
				const y0 = PLINTH + l * levelH + 0.022;
				const maxH = levelH - 0.04;
				let z = sz0 + b * BAY + 0.02;
				const zEnd = sz0 + (b + 1) * BAY - 0.02;
				// 段によっては、端に横に積んだ本
				const stack = rnd() < 0.16;
				const stackAt = stack ? (rnd() < 0.5 ? 'start' : 'end') : null;
				const stackW = stack ? 0.22 + rnd() * 0.06 : 0;
				if (stackAt === 'start') z += stackW + 0.02;
				const limit = stackAt === 'end' ? zEnd - stackW - 0.02 : zEnd;
				let gap = 0;
				// 揃いの本（全集）：色・高さ・厚み・飾りが同じ本が続く
				let run = 0, runInfo = null, runH = 0, runT = 0, runDep = 0;
				let setId = rnd() * 100;
				while (z < limit - 0.015) {
					if (run <= 0 && rnd() < 0.22) {
						run = 4 + Math.floor(rnd() * 6);
						setId += 1;
						runInfo = [pickColor(rnd()), 0.8 + rnd() * 0.25, 1 + Math.floor(rnd() * 2), setId];
						runH = Math.min(maxH, 0.22 + rnd() * 0.1);
						runT = 0.026 + rnd() * 0.016;
						runDep = 0.17 + rnd() * 0.05;
					}
					const inRun = run > 0;
					const t = inRun ? runT : 0.016 + rnd() * 0.036;
					const h = inRun ? runH : Math.min(maxH, 0.16 + rnd() * 0.16);
					const dep = inRun ? runDep : 0.14 + rnd() * 0.09;
					if (z + t > limit) break;
					// ときどき隙間を空け、次の本の上をその隙間へ倒す（下の角は隙間の右の端、上の角が前の本にもたれる）
					if (!inRun && !gap && rnd() < 0.035 && limit - z > 0.12) {
						gap = 0.03 + rnd() * 0.04;
						z += gap;
						continue;
					}
					const lean = gap ? Math.asin(Math.min(0.5, gap / h)) : 0;
					gap = 0;
					// 引っ込んだ本（揃いは揃って、ばらの本はまちまち）
					const recess = inRun ? 0.006 : rnd() * rnd() * 0.035;
					const c = Math.cos(lean), sn = Math.sin(lean);
					dummy.rotation.set(-lean, side > 0 ? Math.PI : 0, 0);
					dummy.scale.set(dep, h, t);
					dummy.position.set(xFront + side * (dep / 2 + 0.014 + recess), y0 + h / 2 * c + t / 2 * sn, z - h / 2 * sn + t / 2 * c);
					dummy.updateMatrix();
					const info = inRun ? runInfo : [pickColor(rnd()), 0.72 + rnd() * 0.36, rnd() < 0.45 ? 0 : rnd() < 0.6 ? 1 : 3, rnd() * 100];
					putBook(dummy.matrix, info);
					z += t * c + 0.0012;
					run -= 1;
				}
				if (stack) {
					const n = 3 + Math.floor(rnd() * 3);
					let yy = y0;
					const zc = stackAt === 'start' ? sz0 + b * BAY + 0.02 + stackW / 2 : zEnd - stackW / 2;
					for (let k = 0; k < n && yy < y0 + maxH - 0.05; k++) {
						const t = 0.025 + rnd() * 0.03;
						const w = stackW - rnd() * 0.05;
						const dep = 0.16 + rnd() * 0.06;
						dummy.rotation.set(Math.PI / 2, side > 0 ? Math.PI : 0, (rnd() - 0.5) * 0.12);
						dummy.scale.set(dep, w, t);
						dummy.position.set(xFront + side * (dep / 2 + 0.014), yy + t / 2, zc);
						dummy.updateMatrix();
						putBook(dummy.matrix, [pickColor(rnd()), 0.75 + rnd() * 0.3, rnd() < 0.5 ? 0 : 1, rnd() * 100]);
						yy += t;
					}
				}
			}
			const z = sz0 + b * BAY;
			// 傾いた本、平積みの端、画面端の色ずれと影も入るだけ余裕を取る。
			const bounds = new THREE.Box3(new THREE.Vector3(xa, PLINTH, z), new THREE.Vector3(xb, R.shelfTop, z + BAY));
			sections.push({ start, end: bookMats.length, bounds: bounds.expandByScalar(0.17) });
		}
	}
	/** 机の上に置いた本（閉じて横に置いた本・2〜3 冊の重ね。並びは planDeskBooks で決めてある）。本棚の本と同じ素材で一緒に描く */
	function deskBooks() {
		for (const st of deskStacks) {
			for (const b of st.books) {
				dummy.rotation.set(Math.PI / 2, b.yaw, 0, 'YXZ');
				dummy.scale.set(b.dep, b.w, b.t);
				dummy.position.set(b.x, b.y, b.z);
				dummy.updateMatrix();
				putBook(dummy.matrix, b.info);
			}
		}
	}
	let bookInfoBuf = null;
	{
		const sp = part('shelves');
		deskBooks();
		buildShelves(-1, sp);
		buildShelves(1, sp);
		await yieldStep(sp);
		bookInfoBuf = new THREE.InstancedBufferAttribute(new Float32Array(bookInfo), 4);
		const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), makeBookMat(), bookMats.length);
		bookMats.forEach((m, i) => books.setMatrixAt(i, m));
		books.instanceMatrix.needsUpdate = true;
		books.castShadow = true;
		books.receiveShadow = true;
		books.name = 'study / books';
		sp.add(books);
		updateBooks = shelfVisibility(books, [bookInfoBuf, bookDyes], sections);
		bookInfo.length = bookMats.length = 0;
		await yieldStep(sp);
		// 本棚の梯子（右の棚）：真鍮の手すりと、もたせかけた樫の梯子
		const lad = [];
		const xr = R.shelfX - 0.075;
		const zc = -0.62;
		const rail = new THREE.CylinderGeometry(0.011, 0.011, shelfLen - 0.6, 14);
		rail.rotateX(Math.PI / 2);
		rail.translate(xr, 2.36, sz0 + shelfLen / 2);
		const brassLad = [...fittings, rail];
		for (let b = 1; b < bayCount; b += 2) {
			const z = sz0 + b * BAY;
			brassLad.push(boxGeo(xr, R.shelfX - 0.02, 2.35, 2.37, z - 0.008, z + 0.008));
		}
		const footX = R.shelfX - 0.66, topX = xr - 0.03, topY = 2.33;
		const len = Math.hypot(topX - footX, topY);
		const ang = Math.atan2(topX - footX, topY);
		for (const dz of [-0.2, 0.2]) {
			const g = new THREE.BoxGeometry(0.026, len, 0.05);
			g.rotateZ(-ang);
			g.translate((footX + topX) / 2, topY / 2, zc + dz);
			lad.push(withGrain(g, [Math.sin(ang), Math.cos(ang), 0]));
		}
		for (let k = 1; k <= 8; k++) {
			const t = k / 9;
			const g = new THREE.CylinderGeometry(0.013, 0.013, 0.4, 10);
			g.rotateX(Math.PI / 2);
			g.translate(footX + (topX - footX) * t, topY * t, zc);
			lad.push(withGrain(g, [0, 0, 1]));
		}
		// 上のかぎ（手すりに掛ける）
		for (const dz of [-0.2, 0.2]) brassLad.push(boxGeo(topX - 0.01, xr + 0.015, topY - 0.01, 2.39, zc + dz - 0.01, zc + dz + 0.01));
		sp.add(merged(lad, mats.oak));
		// 本棚の灯り：区画ごとに、笠木から出た腕の先の半筒の笠（中の電球は見せない）
		for (const side of [-1, 1]) {
			for (let b = 0; b < bayCount; b++) {
				const z = sz0 + (b + 0.5) * BAY;
				const x = side * (R.shelfX - SHELF_LAMP.out);
				const hood = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 16, 1, true, 0, Math.PI);
				hood.rotateX(Math.PI / 2);
				// 開いた側を下と棚へ向ける
				hood.rotateZ(side > 0 ? Math.PI * 0.8 : -Math.PI * 0.8);
				hood.translate(x, SHELF_LAMP.y + 0.02, z);
				brassLad.push(hood);
				for (const dz of [-0.1, 0.1]) {
					const xa = side * (R.shelfX - 0.03), xb = x;
					brassLad.push(boxGeo(Math.min(xa, xb), Math.max(xa, xb), SHELF_LAMP.y + 0.04, SHELF_LAMP.y + 0.05, z + dz - 0.005, z + dz + 0.005));
				}
				brassLad.push(boxGeo(side > 0 ? R.shelfX - 0.03 : -R.shelfX - 0.006, side > 0 ? R.shelfX + 0.006 : -R.shelfX + 0.03, SHELF_LAMP.y + 0.02, SHELF_LAMP.y + 0.07, z - 0.04, z + 0.04));
			}
		}
		sp.add(merged(brassLad, mats.brass));
		await yieldStep(sp);
	}

	// ── 6. 長い机 2 本と椅子 8 脚 ──
	const chairGeo = makeChairGeometry();
	const chairs = new THREE.InstancedMesh(chairGeo, mats.oak, STUDY_SEATS.length);
	const pulls = [];
	const seatMatrix = new THREE.Matrix4();
	chairs.name = 'study / reading chairs';
	function pullChair(index, z) {
		if (chairV[index].y === z) return;
		chairV[index].y = z;
		chairs.setMatrixAt(index, seatMatrix.makeTranslation(STUDY_SEATS[index].x, 0, z));
		chairs.instanceMatrix.needsUpdate = true;
	}
	{
		const tables = part('tables');
		const tops = [], frames = [];
		/** 挽いた脚：上は四角い塊（幕板が付く所。角は丸い）、下はろくろで挽いた形（足・玉・くびれ・長い胴・輪） */
		const turnedLeg = (x, z, h, s = 1) => {
			const block = 0.15 * s;
			const pts = [[0.0, 0], [0.028, 0], [0.03, 0.015], [0.026, 0.03], [0.036, 0.08], [0.037, 0.11], [0.024, 0.16], [0.021, 0.19],
				[0.026, 0.22], [0.029, 0.4], [0.026, h - block - 0.05], [0.033, h - block - 0.03], [0.034, h - block - 0.012], [0.03, h - block], [0.0, h - block]];
			const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * s, y)), 12);
			g.translate(x, 0, z);
			const b = rbox(x - 0.036 * s, x + 0.036 * s, h - block, h, z - 0.036 * s, z + 0.036 * s, 0.005);
			return [withGrain(g, [0, 1, 0]), withGrain(b, [0, 1, 0])];
		};
		for (const t of [0, 1]) {
			const zN = R.tableNear[t], zF = R.tableFar[t];
			const L = R.tableHalfL;
			// 天板：縁は丸く面を取る（縁が光の細い線を拾う）
			tops.push(rbox(-L, L, R.deskY - 0.045, R.deskY, zF, zN, 0.009, 2));
			// 天板の下の一段引っ込んだ板（縁に影の筋ができる）
			tops.push(boxGeo(-L + 0.025, L - 0.025, R.deskY - 0.058, R.deskY - 0.045, zF + 0.025, zN - 0.025));
			// 幕板と脚（両端と真ん中）。脚の間の下の貫
			frames.push(withGrain(rbox(-L + 0.08, L - 0.08, R.deskY - 0.15, R.deskY - 0.058, zF + 0.07, zF + 0.095, 0.004), [1, 0, 0]));
			frames.push(withGrain(rbox(-L + 0.08, L - 0.08, R.deskY - 0.15, R.deskY - 0.058, zN - 0.095, zN - 0.07, 0.004), [1, 0, 0]));
			for (const x of [-L + 0.11, 0, L - 0.11]) {
				for (const z of [zF + 0.11, zN - 0.11]) frames.push(...turnedLeg(x, z, R.deskY - 0.058));
				frames.push(withGrain(rbox(x - 0.022, x + 0.022, 0.13, 0.17, zF + 0.11, zN - 0.11, 0.006), [0, 0, 1]));
			}
			frames.push(withGrain(rbox(-L + 0.11, L - 0.11, 0.135, 0.165, (zF + zN) / 2 - 0.02, (zF + zN) / 2 + 0.02, 0.006), [1, 0, 0]));
		}
		// 長机の幕板に浅い筆記具用の引き出し。取っ手は机上灯と一緒に描く。
		for (const { x, table } of STUDY_SEATS) {
			const z = R.tableNear[table] - 0.057, y = R.deskY - 0.104;
			frames.push(withGrain(boxGeo(x - 0.235, x + 0.235, y - 0.035, y + 0.035, z - 0.015, z), [1, 0, 0]));
			const bow = new THREE.TorusGeometry(0.039, 0.004, 4, 8, Math.PI);
			bow.scale(1, 0.7, 1).rotateX(Math.PI / 2).translate(x, y, z);
			pulls.push(bow);
			for (const u of [x - 0.039, x + 0.039]) pulls.push(boxGeo(u - 0.009, u + 0.009, y - 0.009, y + 0.009, z, z + 0.004));
		}
		// 自分の机
		tops.push(rbox(MY_DESK.x - MY_DESK.halfW, MY_DESK.x + MY_DESK.halfW, R.deskY - 0.045, R.deskY, MY_DESK.z0, MY_DESK.z1, 0.009, 3));
		tops.push(boxGeo(MY_DESK.x - MY_DESK.halfW + 0.02, MY_DESK.x + MY_DESK.halfW - 0.02, R.deskY - 0.056, R.deskY - 0.045, MY_DESK.z0 + 0.02, MY_DESK.z1 - 0.02));
		frames.push(withGrain(rbox(MY_DESK.x - MY_DESK.halfW + 0.04, MY_DESK.x + MY_DESK.halfW - 0.04, R.deskY - 0.17, R.deskY - 0.056, MY_DESK.z0 + 0.03, MY_DESK.z1 - 0.03, 0.005), [1, 0, 0]));
		for (const x of [MY_DESK.x - MY_DESK.halfW + 0.07, MY_DESK.x + MY_DESK.halfW - 0.07]) {
			for (const z of [MY_DESK.z0 + 0.07, MY_DESK.z1 - 0.07]) frames.push(...turnedLeg(x, z, R.deskY - 0.056, 0.85));
		}
		tables.add(merged(tops, mats.table));
		// 天板と樫はそれぞれ別の素材として組む。
		await yieldStep(tables);
		tables.add(merged(frames, mats.oak));
		await yieldStep(tables);
		STUDY_SEATS.forEach((s, i) => chairs.setMatrixAt(i, seatMatrix.makeTranslation(s.x, 0, s.z)));
		chairs.computeBoundingSphere();
		chairs.boundingSphere.radius += PULL;
		chairs.castShadow = true;
		chairs.receiveShadow = true;
		tables.add(chairs);
		visibility?.addRow(chairs, PULL);
		await yieldStep(tables);
	}

	// ── 7. 机のランプ（真鍮の台と軸、麻の笠。笠は灯るとあたたかく透ける） ──
	// 笠と蓋は 9 つで 1 つの素材（灯り具合は 1 つずつの値で渡す。素材を分けると、その数だけ組み立てが要る）
	const shadeGlow = new THREE.InstancedBufferAttribute(new Float32Array(LAMP_N), 1);
	{
		const lamps = part('lamps');
		const brassGeos = pulls;
		// 台：ろくろで挽いた真鍮（縁の段・なだらかな肩・首）。軸の途中に挽いた輪、笠の下に電球の受け
		const basePts = [[0, 0], [0.074, 0], [0.0765, 0.0025], [0.0765, 0.006], [0.0735, 0.0085], [0.068, 0.01], [0.064, 0.0125], [0.056, 0.016],
			[0.044, 0.019], [0.03, 0.0215], [0.021, 0.025], [0.0165, 0.03], [0.0155, 0.038], [0.0175, 0.042], [0.0175, 0.046], [0.012, 0.05], [0.0095, 0.052], [0, 0.052]]
			.map(([r, y]) => new THREE.Vector2(r, y));
		const distantBase = basePts.filter((_, i) => [1, 2, 3, 5, 8, 10, 12, 14, 16].includes(i));
		lampSpots.forEach((s, i) => {
			const near = i === myLamp;
			const base = new THREE.LatheGeometry(near ? basePts : distantBase, near ? 28 : 14);
			base.translate(s.x, R.deskY, s.z);
			// 軸・カラー・口金を連続した 1 本の断面で挽く。
			const stem = new THREE.LatheGeometry([
				[0.0095, 0.049], [0.0085, 0.19], [0.013, 0.195], [0.013, 0.201], [0.0085, 0.206],
				[0.0085, 0.324], [0.016, 0.328], [0.015, 0.363],
			].map(([r, h]) => new THREE.Vector2(r, h)), near ? 14 : 8);
			stem.translate(s.x, R.deskY, s.z);
			brassGeos.push(base, stem);
			if (!near) return;
			// 手元だけ笠の内側が見えるので、支えと上下の真鍮の縁を立体にする。
			const harp = new THREE.TorusGeometry(0.05, 0.004, 5, 16, Math.PI);
			harp.translate(s.x, R.deskY + 0.38, s.z);
			const rimLo = new THREE.TorusGeometry(0.1255, 0.0028, 5, 32);
			rimLo.rotateX(Math.PI / 2);
			rimLo.translate(s.x, R.deskY + 0.39 - 0.075, s.z);
			const rimHi = new THREE.TorusGeometry(0.0855, 0.0024, 5, 32);
			rimHi.rotateX(Math.PI / 2);
			rimHi.translate(s.x, R.deskY + 0.39 + 0.075, s.z);
			brassGeos.push(harp, rimLo, rimHi);
		});
		lamps.add(merged(brassGeos, mats.brass));
		await yieldStep(lamps);
		const glowAmt = instancedBufferAttribute(shadeGlow);
		const glow = vec3(1.0, 0.66, 0.37).mul(glowAmt);
		// 笠：灯ると布が中から透ける。電球の高さ（笠の真ん中より少し下）がいちばん明るく、上と下の縁へ向かって沈む。
		// 上下の縁の縁取りのテープ（布が二重）と、後ろの縫い目は暗く透ける。織り目と麻の節で透け方がむらになる。
		// 内側は電球に照らされて明るい。上の蓋は布越しに、真ん中ほど明るい（電球は見せない）
		// 笠の筒と上の蓋を 1 つの形にし、9 つを 1 度に描く（1 つずつ描く物は、物ごとに素材の組み立てが要る）
		const sm = studyMat(linenAlbedo, { roughness: 0.95, side: THREE.DoubleSide });
		const gp = positionGeometry;
		const gy = gp.y;
		const isCap = step(0.9, abs(normalGeometry.y));
		const hot = gy.add(0.02).mul(gy.add(0.02)).div(-2 * 0.048 * 0.048).exp();
		const vv = gy.add(0.075).div(0.15);
		const tape = max(smoothstep(0.012, 0.005, vv.mul(0.15)), smoothstep(0.012, 0.005, float(1).sub(vv).mul(0.15))).mul(float(1).sub(isCap));
		const seam = smoothstep(0.004, 0.0, abs(atan(gp.z, gp.x).sub(2.2)).mul(0.1)).mul(float(1).sub(isCap));
		// 灯りが透けた麻に、細い折り目と縫い合わせた骨の影を残す。
		const fold = sin(uv().x.mul(Math.PI * 36)).mul(0.047);
		const ribs = pow(abs(sin(uv().x.mul(Math.PI * 8))), 32).mul(0.122);
		const fabric = linen.b.mul(0.242).add(linen.g.mul(0.23)).add(0.804).add(fold).sub(ribs);
		const capGlow = float(1).sub(length(gp.xz).div(0.085)).mul(0.5).add(0.25);
		const outside = glow.mul(mix(hot.mul(0.72).add(0.16).mul(float(1).sub(tape.mul(0.6))).mul(float(1).sub(seam.mul(0.45))), capGlow, isCap)).mul(fabric);
		const inside = glow.mul(hot.mul(1.1).add(0.9));
		// 灯っている間は、布の表に返る光（部屋の明かり）より透ける光が勝つ。布の色は表の明るさを少し抑える
		const tint = hash(instanceIndex.add(91));
		const warm = mix(vec3(0.98, 0.75, 0.49), vec3(0.75, 0.59, 0.42), tint);
		const rim = smoothstep(0.0705, 0.074, abs(gy)).mul(float(1).sub(isCap));
		const backLight = normalGeometry.z.mul(-0.19).add(0.85).add(gy.mul(1.18));
		const linenShade = fabric.mul(float(1).sub(tape.mul(0.32))).mul(float(1).sub(rim.mul(0.68)))
			.mul(mix(backLight, float(1), isCap)).mul(tint.mul(0.121).add(0.93));
		sm.colorNode = linenAlbedo.mul(float(1).sub(glowAmt.mul(0.5))).mul(linenShade);
		const indirect = warm.mul(linenShade).mul(vv.mul(0.051).add(0.031)).mul(uShelfLamp);
		const hem = vec3(0.072, 0.042, 0.014).mul(rim).mul(uShelfLamp);
		sm.emissiveNode = sm.emissiveNode.mul(linenShade).mul(float(1).sub(glowAmt.mul(0.5)))
			.add(indirect).add(hem).add(select(frontFacing, outside.mul(1.41), inside));
		const tube = new THREE.CylinderGeometry(0.085, 0.125, 0.15, 30, 1, true);
		const cap = new THREE.CircleGeometry(0.085, 30);
		cap.rotateX(-Math.PI / 2);
		cap.translate(0, 0.075, 0);
		const shadeGeo = mergeGeometries([tube, cap]);
		const shades = new THREE.InstancedMesh(shadeGeo, sm, LAMP_N);
		const m4 = new THREE.Matrix4();
		lampSpots.forEach((s, i) => shades.setMatrixAt(i, m4.makeTranslation(s.x, R.deskY + 0.39, s.z)));
		shades.castShadow = true;
		lamps.add(shades);
		await yieldStep(lamps);
	}

	// ── 8. 自分の机の上：開いたノート・ペン・マグ・小さな砂時計 ──
	{
		const desk = part('my-desk');
		const top = R.deskY;
		// ノート：見開きの紙の束 2 つ（背へ向かって沈み、外の縁はわずかに反る）と、革の表紙。
		// 紙は生成りで、細かい繊維のむら・薄い罫線・背のそばの陰り。束の側面はページの重なりの筋
		// 左半分は手元の観測ノート、右半分は長机の海図。見開きの曲面に同じ座標で印刷する。
		const engraving = readingPlates();
		const paper = studyMat(Fn(() => {
			const gp = positionGeometry;
			const page = uv();
			const print = texture(engraving, page);
			const fiber = texture(surfaceField(), gp.xz.mul(vec2(2.4, 4.8))).b;
			const edge = abs(fract(page.x.mul(2)).sub(0.5)).mul(0.4);
			const dz = page.y.sub(0.5).mul(0.27);
			const ruleD = abs(fract(dz.div(0.0075)).sub(0.5)).mul(0.0075);
			const pixel = max(fwidth(dz), 0.00025);
			const ink = float(1).sub(smoothstep(0.00012, pixel.add(0.00012), ruleD)).mul(float(0.00024).div(pixel));
			const ruled = ink.mul(smoothstep(0.014, 0.022, edge)).mul(step(abs(dz), 0.115)).mul(step(edge, 0.19));
			const gutter = float(1).sub(smoothstep(0.001, 0.028, edge)).mul(0.56);
			const sideF = float(1).sub(step(0.6, abs(normalGeometry.y)));
			const sheetY = gp.y.sub(top);
			const leaves = sin(sheetY.mul(3700).add(gp.x.mul(19))).mul(0.105).add(0.87);
			const face = color('#efe4cd').mul(print.rgb).mul(float(1).sub(ruled.mul(0.36).mul(step(page.x, 0.5)))).mul(fiber.mul(0.089).add(0.953));
			const cut = mix(color('#ae885f'), color('#efdfbc'), smoothstep(0.0067, 0.018, sheetY)).mul(leaves);
			return mix(face, cut, sideF).mul(float(1).sub(gutter));
		})(), { roughness: 0.88 });
		paper.addEventListener('dispose', () => engraving.dispose());
		const PAD = 0.0035;
		const placeVolume = (g, index) => {
			const { x, z, yaw, scale } = spreads[index];
			g.scale(scale, index ? 1.62 : 1, scale);
			g.rotateY(yaw);
			g.translate(x, top + (index ? 0 : PAD), z);
			return g;
		};
		const pageGeo = (index, tilt) => {
			const g = new THREE.BoxGeometry(0.1992, 1, 0.27, index ? 7 : 16, 1, index ? 2 : 4);
			const pos = g.attributes.position;
			for (let i = 0; i < pos.count; i++) {
				// 紙束の底は表紙に沿わせ、綴じ目から膨らんだ紙の手前の角だけを少し浮かせる。
				const u = 0.5 + tilt * pos.getX(i) / 0.1992, v = pos.getZ(i) / 0.135;
				const curl = 0.0028 * u ** 7 * (0.5 + v * 0.5) ** 3;
				const wave = 0.0011 * Math.sin(v * 3 + tilt + u * 3) * u;
				const arc = 0.0094 + 0.01 * (1 - Math.exp(-9 * u)) - 0.004 * u;
				pos.setY(i, pos.getY(i) > 0 ? arc + wave + curl : 0.0066);
				g.attributes.uv.setXY(i, (index ? 0.75 : 0.25) + tilt * u * 0.249, 0.5 - v * 0.498);
			}
			g.computeVertexNormals();
			g.translate(tilt * 0.1, 0, 0);
			return placeVolume(g, index);
		};
		const leather = studyMat(Fn(() => {
			const p = local();
			const grainL = mx_noise_float(p.mul(vec3(140, 140, 140))).mul(0.5).add(0.5);
			const mott = mx_noise_float(p.mul(vec3(9, 9, 9))).mul(0.5).add(0.5);
			const dx = float(0.31).sub(abs(p.x.sub(MY_DESK.x)));
			const dz = float(0.21).sub(abs(p.z.sub(MY_DESK.z0 + 0.31)));
			const edge = smoothstep(0.0, 0.012, dx.min(dz));
			const stitch = step(abs(dx.min(dz).sub(0.016)), 0.0012).mul(step(0.5, fract(p.x.add(p.z).mul(110))));
			const base = mix(color('#1c2a22'), color('#2c4134'), mott.mul(0.6).add(grainL.mul(0.25)));
			// 手の触れる手前の縁は擦れて少し明るく艶がない
			const rubbed = smoothstep(0.06, 0.0, float(0.21).sub(p.z.sub(MY_DESK.z0 + 0.31))).mul(0.12);
			return mix(base.mul(mix(0.7, 1, edge)).mul(float(1).add(rubbed)), color('#8b7a58'), stitch.mul(0.6));
		})(), { roughness: 0.5, gloss: { power: 30, k: 0.2, env: 0.35, rough: 0.3 }, contact: 'desk' });
		desk.add(new THREE.Mesh(rbox(MY_DESK.x - 0.31, MY_DESK.x + 0.31, top, top + PAD, MY_DESK.z0 + 0.1, MY_DESK.z0 + 0.52, 0.0015, 2), leather));
		await yieldStep(desk);
		const pages = spreads.flatMap((_, i) => [pageGeo(i, -1), pageGeo(i, 1)]);
		desk.add(merged(pages, paper, { cast: false }));
		// 机の上の物は素材がそれぞれ違うので、1 つ置くたびに区切る。
		await yieldStep(desk);
		// 表紙：焦げ茶の革（しぼと、角の擦れ）。紙より 5mm ほど大きい
		const cover = studyMat(Fn(() => {
			const gp = positionGeometry;
			const grainC = mx_noise_float(gp.mul(vec3(320, 320, 320))).mul(0.5).add(0.5);
			const mott = mx_noise_float(gp.mul(vec3(12, 12, 12))).mul(0.5).add(0.5);
			const corner = smoothstep(0.03, 0.0, float(0.345).sub(abs(uv().x)).sub(abs(uv().y))).mul(0.25);
			return mix(color('#2e2019'), color('#4a3426'), mott.mul(0.55).add(grainC.mul(0.2))).mul(float(1).add(corner));
		})(), { roughness: 0.5, gloss: { power: 40, k: 0.2, env: 0.35, rough: 0.28 } });
		const covers = spreads.map((_, i) => {
			const g = i ? boxGeo(-0.205, 0.205, 0, 0.0065, -0.14, 0.14)
				: rbox(-0.205, 0.205, 0, 0.0065, -0.14, 0.14, 0.002, 2);
			const pos = g.attributes.position;
			for (let j = 0; j < pos.count; j++) g.attributes.uv.setXY(j, pos.getX(j), pos.getZ(j));
			return placeVolume(g, i);
		});
		desk.add(merged(covers, cover, { cast: false }));
		await yieldStep(desk);
		// ペン（黒い軸と金の留め具）
		// ペン：黒い樹脂の軸（両端は丸い）と、真鍮の留め具と輪
		const penPts = [[0, 0], [0.0025, 0.0006], [0.0038, 0.003], [0.0044, 0.008], [0.0045, 0.06], [0.0047, 0.062], [0.0047, 0.066], [0.0045, 0.068],
			[0.0043, 0.13], [0.0035, 0.137], [0.002, 0.1395], [0, 0.14]].map(([r, y]) => new THREE.Vector2(r, y));
		const penBody = new THREE.LatheGeometry(penPts, 16);
		penBody.translate(0, -0.07, 0);
		const pen = new THREE.Mesh(penBody, studyMat(color('#121212'), { roughness: 0.18, gloss: { power: 120, k: 0.5, env: 0.9, rough: 0.08 } }));
		pen.rotation.set(Math.PI / 2, 0, 0.5);
		pen.position.set(MY_DESK.x + 0.25, top + PAD + 0.0045, MY_DESK.z0 + 0.34);
		desk.add(pen);
		await yieldStep(desk);
		const clip = new THREE.Mesh(mergeAll([
			// 留め具（軸に沿った細い板）と、軸の継ぎ目の輪
			rbox(0.0042, 0.0058, -0.004, 0.046, -0.0012, 0.0012, 0.0006, 1),
			new THREE.TorusGeometry(0.00468, 0.0007, 6, 20).rotateX(Math.PI / 2).translate(0, -0.006, 0),
		]), mats.brass);
		clip.rotation.copy(pen.rotation);
		clip.position.copy(pen.position);
		desk.add(clip);
		await yieldStep(desk);
		// マグ：ろくろで挽いた厚みのある器（口は丸く、底に高台）。深い緑の釉薬は縦に流れてむらになり、口の縁では薄くなって
		// 土の色が透け、高台は釉薬のない素焼き。内側は暗い。艶が強く、窓と灯った笠が映る
		const MUG_H = 0.095;
		const glaze = studyMat(Fn(() => {
			const gp = positionGeometry;
			const ang = atan(gp.z, gp.x);
			const ceramic = texture(surfaceField(), vec2(ang.mul(1 / Math.PI), gp.y.mul(2.77)));
			const drip = ceramic.r;
			const ridge = sin(gp.y.mul(844).add(ceramic.g.mul(1.39))).mul(0.055).add(0.94);
			const fleck = smoothstep(0.76, 0.94, ceramic.b).mul(0.18);
			const pool = smoothstep(0.02, 0.0, gp.y.sub(0.012)).mul(0.25);
			const inner = step(gp.xz.dot(normalGeometry.xz), 0).mul(step(0.004, gp.y));
			const thin = smoothstep(MUG_H - 0.008, MUG_H - 0.001, gp.y);
			const foot = smoothstep(0.0065, 0.0045, gp.y);
			const g = mix(color('#1f453f'), color('#619a84'), drip.mul(0.8).add(pool)).mul(ridge);
			const rim = mix(g, color('#cfa668'), thin.mul(0.77).add(fleck));
			const lip = mix(rim, color('#f4e2c2'), smoothstep(MUG_H - 0.0012, MUG_H, gp.y));
			return mix(lip.mul(float(1).sub(inner.mul(0.45))), color('#a48b6a'), foot);
		})(), { roughness: 0.12, gloss: { power: 220, k: 0.9, env: 1.0, rough: 0.05 } });
		// 外の壁を上へ・口の丸み・内の壁を下へ（面の向きが外を向く順）
		const mugPts = [[0, 0.002], [0.025, 0.002], [0.026, 0.0], [0.031, 0.0], [0.0335, 0.004], [0.0365, 0.008], [0.0385, 0.016], [0.0398, 0.04],
			[0.0402, 0.08], [0.0401, 0.09], [0.0396, 0.0935], [0.0385, 0.095], [0.0372, 0.0947], [0.0362, 0.0932], [0.0358, 0.09],
			[0.0352, 0.03], [0.0335, 0.012], [0.03, 0.0085], [0, 0.0085]].map(([r, y]) => new THREE.Vector2(r, y));
		const mugBody = new THREE.LatheGeometry(mugPts, 48);
		// 取っ手：縦長の輪で、断面は平たい楕円
		const handle = new THREE.TorusGeometry(0.025, 0.0062, 12, 28, Math.PI * 1.25);
		handle.scale(1, 1.18, 0.62);
		handle.rotateZ(-Math.PI * 0.625);
		handle.translate(0.0405, 0.05, 0);
		const mug = new THREE.Mesh(mergeAll([mugBody, handle]), glaze);
		mug.position.set(MY_DESK.x + 0.4, top, MY_DESK.z0 + 0.17);
		mug.rotation.y = -0.6;
		mug.castShadow = true;
		desk.add(mug);
		await yieldStep(desk);
		// 中の飲み物（濃い紅茶。面は鏡のように窓と笠を映し、縁は器の内の影で暗い）
		const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0356, 32), studyMat(Fn(() => {
			const d = length(positionGeometry.xy).div(0.0356);
			const meniscus = smoothstep(0.88, 0.94, d).mul(float(1).sub(smoothstep(0.96, 1, d)));
			return mix(color('#341907'), color('#120804'), smoothstep(0.6, 1.0, d)).add(color('#804616').mul(meniscus));
		})(), { roughness: 0.06, gloss: { power: 300, k: 0.8, env: 0.6, rough: 0.04 } }));
		tea.rotation.x = -Math.PI / 2;
		tea.position.set(MY_DESK.x + 0.4, top + 0.078, MY_DESK.z0 + 0.17);
		desk.add(tea);
		await yieldStep(desk);
		// 小さな砂時計（Focus の目印）：木の枠と柱、ガラスの球、下にたまった砂
		const hg = new THREE.Group();
		const plate = new THREE.CylinderGeometry(0.03, 0.03, 0.008, 20);
		const plateTop = plate.clone().translate(0, 0.104, 0);
		const posts = [0, 1, 2].map(k => {
			const a = k * Math.PI * 2 / 3;
			return new THREE.CylinderGeometry(0.0028, 0.0028, 0.1, 6).translate(Math.cos(a) * 0.024, 0.052, Math.sin(a) * 0.024);
		});
		hg.add(new THREE.Mesh(mergeGeometries([plate, plateTop, ...posts]), mats.darkWood));
		const bulbPts = [];
		for (let i = 0; i <= 24; i++) {
			const t = i / 24;
			const y = 0.006 + t * 0.092;
			const r = 0.0035 + 0.017 * Math.sin(Math.PI * Math.abs(t - 0.5) * 2) ** 0.8;
			bulbPts.push(new THREE.Vector2(r, y));
		}
		const bulbMat = withSkyLights(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.05 }));
		// ガラスは正面ほど透け、縁ほど光を返す（縁の明るい輪郭）。夜は灯りの色を帯びる
		{
			const Vg = normalize(cameraPosition.sub(positionWorld));
			const fr = pow(float(1).sub(abs(normalize(normalWorld).dot(Vg))), 3);
			bulbMat.colorNode = vec3(0.9, 0.92, 0.95);
			bulbMat.opacityNode = float(0.05).add(fr.mul(0.55));
			bulbMat.emissiveNode = vec3(1.0, 0.8, 0.58).mul(fr.mul(uBounce.mul(9).add(0.02)));
		}
		hg.add(new THREE.Mesh(new THREE.LatheGeometry(bulbPts, 24), bulbMat));
		hg.position.set(MY_DESK.x - 0.27, top + PAD, MY_DESK.z0 + 0.36);
		desk.add(hg);
		await yieldStep(desk);
		// 砂：下の球にたまった山、上の球に残った砂（すり鉢）、くびれから落ちる細い筋
		const heap = new THREE.ConeGeometry(0.0145, 0.018, 24, 1, true).translate(0, 0.016, 0);
		const rest = new THREE.ConeGeometry(0.0115, 0.013, 24, 1, true).rotateX(Math.PI).translate(0, 0.0705, 0);
		const thread = new THREE.CylinderGeometry(0.0006, 0.0006, 0.026, 6, 1, true).translate(0, 0.039, 0);
		const sand = new THREE.Mesh(mergeAll([heap, rest, thread]), studyMat(Fn(() => {
			const g = mx_noise_float(positionGeometry.mul(2400)).mul(0.5).add(0.5);
			return color('#b8955a').mul(g.mul(0.18).add(0.9));
		})(), { roughness: 0.9, side: THREE.DoubleSide }));
		hg.add(sand);
		await yieldStep(desk);
	}

	// ── 9. 奥の壁：乗ってきたエレベーターの扉。かごの中から見た扉（scene/elevator-doors.js）と同じ意匠を、廊下の側から見る：
	//    ブロンズの縦の細い筋・合わせ目の真鍮の帯・合わせ目の下から扇に広がる彫り。まわりはブロンズの額縁と台座と笠木、
	//    上に針の階数計（針は 2・灯るのは 2 の数字だけ）、脇に呼びボタン。
	//    部屋から見ると +x が左になるので、見た目の右（2 の側・呼びボタン）は -x に置く ──
	{
		const back = part('back');
		const DW = BACK_DOOR.hw, DH = BACK_DOOR.h, AW = BACK_DOOR.frame, HB = BACK_DOOR.head;
		const zA = R.backZ - 0.07; // 額縁の表
		const zL = R.backZ - 0.035; // 扉の表（額縁より奥。額縁の内側の側面が見える）
		/** 幅 w の線（画素の細かさでにじませる） */
		const line = (d, w) => {
			const fw = fwidth(d);
			return float(1).sub(smoothstep(float(w).sub(fw), float(w).add(fw), d));
		};
		const leaf = studyMat(Fn(() => {
			const p = local();
			const x = abs(p.x); // 合わせ目からの距離
			const y = p.y; // 扉の下端からの高さ
			const streak = mx_noise_float(vec3(x.mul(240), y.mul(0.7), 0)).mul(0.6).add(mx_noise_float(vec3(x.mul(860), y.mul(2.2), 3)).mul(0.4));
			const BAND = 0.008;
			const band = line(x, BAND);
			const groove = line(abs(x.sub(BAND)), 0.0011);
			// 日輪：合わせ目の下から扇に広がる線と、内と外の弧。内側の半円は磨いた面
			const FAN = 0.52, RAYS = 9;
			const r = length(vec2(x, max(y, 0)));
			const theta = atan(max(y, 0), max(x, 1e-4));
			const stp = Math.PI / 2 / RAYS;
			const dRay = abs(fract(theta.div(stp)).sub(0.5)).mul(stp).mul(r);
			const r0 = FAN * 0.17;
			const reach = smoothstep(r0, r0 + 0.012, r).mul(float(1).sub(smoothstep(FAN - 0.03, FAN, r)));
			const rays = line(dRay, 0.0011).mul(reach);
			const arcs = max(line(abs(r.sub(r0)), 0.0012), line(abs(r.sub(FAN)), 0.0012));
			const engrave = max(rays, arcs).mul(float(1).sub(band));
			const sun = float(1).sub(smoothstep(r0 - 0.002, r0, r)).mul(float(1).sub(band));
			const base = color('#6e4828').mul(streak.mul(0.14).add(0.93)).mul(sun.mul(0.2).add(1));
			const brass = color('#9c7639').mul(streak.mul(0.05).add(0.95));
			return mix(mix(base, brass, band), base.mul(0.34), max(engrave, groove));
		})(), { roughness: 0.36, metalness: 0.5, gloss: { power: 45, k: 0.75 } });
		back.add(merged([boxGeo(-DW, -0.0015, 0, DH, zL - 0.02, zL), boxGeo(0.0015, DW, 0, DH, zL - 0.02, zL)], leaf));
		await yieldStep(back);
		// 額縁・台座・まぐさ・笠木・階数計の台：ブロンズ（筋は長い向き。縦の材は縦、横の材は横）
		const bronze = studyMat(Fn(() => {
			const p = local();
			const vert = step(p.y, DH).mul(step(abs(p.x), DW + 0.2));
			const sV = mx_noise_float(vec3(p.x.mul(260), p.y.mul(0.7), p.z.mul(260)));
			const sH = mx_noise_float(vec3(p.x.mul(0.7), p.y.mul(260), p.z.mul(260)));
			return color('#5b3b20').mul(mix(sH, sV, vert).mul(0.07).add(0.97));
		})(), { roughness: 0.42, metalness: 0.5, gloss: { power: 30, k: 0.5 } });
		const PH = 0.17; // 台座の高さ
		const bz = [];
		for (const sd of [-1, 1]) {
			const xa = sd * DW, xb = sd * (DW + AW);
			bz.push(boxGeo(Math.min(xa, xb), Math.max(xa, xb), PH, DH, zA, R.backZ));
			const xc = sd * (DW + AW + 0.012);
			bz.push(boxGeo(Math.min(xa, xc), Math.max(xa, xc), 0, PH, zA - 0.01, R.backZ));
		}
		bz.push(boxGeo(-DW - AW, DW + AW, DH, DH + HB, zA, R.backZ));
		bz.push(boxGeo(-DW - AW - 0.05, DW + AW + 0.05, DH + HB, DH + HB + 0.035, zA - 0.03, R.backZ));
		back.add(merged(bz, bronze));
		await yieldStep(back);
		// 真鍮：額縁の内の玉縁・笠木の上の細い縁・敷居・呼びボタンの板とボタン・階数計の縁と台と針
		const br = [];
		for (const sd of [-1, 1]) {
			const xa = sd * DW, xb = sd * (DW + 0.012);
			br.push(boxGeo(Math.min(xa, xb), Math.max(xa, xb), PH, DH + 0.012, zA - 0.006, zA + 0.012));
		}
		br.push(boxGeo(-DW - 0.012, DW + 0.012, DH, DH + 0.012, zA - 0.006, zA + 0.012));
		br.push(boxGeo(-DW - AW - 0.05, DW + AW + 0.05, DH + HB + 0.035, DH + HB + 0.043, zA - 0.03, R.backZ));
		br.push(boxGeo(-DW - 0.02, DW + 0.02, 0, 0.008, zL - 0.07, zA + 0.02));
		br.push(boxGeo(-DW - AW - 0.2, -DW - AW - 0.12, 1.22, 1.4, R.backZ - 0.008, R.backZ));
		const button = new THREE.CylinderGeometry(0.017, 0.019, 0.012, 24);
		button.rotateX(Math.PI / 2);
		button.translate(-DW - AW - 0.16, 1.33, R.backZ - 0.014);
		br.push(button);
		// 階数計（かごの中のものと同じ形。文字盤の上半分・真鍮の縁と台）。まぐさの表に載せる
		const Rd = 0.115;
		const pivY = DH + 0.026, pivZ = zA - 0.004;
		const ring = new THREE.TorusGeometry(Rd, Rd * 0.07, 10, 48, Math.PI);
		ring.translate(0, pivY, pivZ - 0.002);
		br.push(ring);
		br.push(boxGeo(-Rd * 1.07, Rd * 1.07, pivY - Rd * 0.1, pivY + Rd * 0.02, pivZ - 0.005, pivZ));
		const needle = new THREE.BoxGeometry(Rd * 0.045, Rd * 0.8, 0.0015);
		needle.translate(0, Rd * 0.4 - Rd * 0.06, 0);
		needle.translate(0, pivY, pivZ - 0.0035);
		br.push(needle);
		const hub = new THREE.CylinderGeometry(Rd * 0.075, Rd * 0.075, 0.005, 20);
		hub.rotateX(Math.PI / 2);
		hub.translate(0, pivY, pivZ - 0.0045);
		br.push(hub);
		back.add(merged(br, mats.brass));
		await yieldStep(back);
		// 文字盤（暗い琺瑯に真鍮の弧と目盛り）
		const faceTex = dialFaceTexture();
		const face = new THREE.Mesh(new THREE.CircleGeometry(Rd, 48, 0, Math.PI), studyMat(texture(faceTex).rgb, { roughness: 0.62 }));
		// 部屋の側（-z）へ向ける（y で半回転。部屋から見て絵は裏返らない）
		face.material.addEventListener('dispose', () => faceTex.dispose());
		face.position.set(0, pivY, pivZ - 0.0008);
		face.rotation.y = Math.PI;
		back.add(face);
		await yieldStep(back);
		// 数字 1・2・3（真鍮色の字。いまの階の 2 だけ琥珀色に灯る）
		const digits = digitTexture('123');
		const lit = step(1 / 3, uv().x).sub(step(2 / 3, uv().x));
		const digitMat = studyMat(mix(color('#4a3416'), color('#5a2a08'), lit), { roughness: 0.5 });
		digitMat.transparent = true;
		digitMat.depthWrite = false;
		digitMat.opacityNode = texture(digits).a;
		digitMat.emissiveNode = digitMat.emissiveNode.add(vec3(0.584, 0.195, 0.006).mul(1.6).mul(lit));
		digitMat.addEventListener('dispose', () => digits.dispose());
		const d = new THREE.Mesh(dialNumbers(Rd * 0.3, Rd * 0.375, Rd * 0.6, Rd * 0.02), digitMat);
		d.position.set(0, pivY, pivZ - 0.0012);
		d.rotation.y = Math.PI;
		d.renderOrder = 3;
		back.add(d);
		await yieldStep(back);
		// 壁の灯り：真鍮の台と腕、布の筒の笠（上と下が開いていて、内側が明るい）。本棚の灯りと同じに灯る
		const sc = [];
		for (const sd of [-1, 1]) {
			const x = sd * SCONCE.x;
			sc.push(boxGeo(x - 0.035, x + 0.035, SCONCE.y - 0.1, SCONCE.y + 0.06, R.backZ - 0.012, R.backZ));
			sc.push(boxGeo(x - 0.008, x + 0.008, SCONCE.y - 0.045, SCONCE.y - 0.03, R.backZ - SCONCE.out, R.backZ - 0.012));
			const cup = new THREE.CylinderGeometry(0.012, 0.02, 0.03, 16);
			cup.translate(x, SCONCE.y - 0.03, R.backZ - SCONCE.out);
			sc.push(cup);
			for (const [r, dy] of [[0.0705, 0.07], [0.0855, -0.07]]) {
				const rim = new THREE.TorusGeometry(r, 0.0022, 6, 32);
				rim.rotateX(Math.PI / 2);
				rim.translate(x, SCONCE.y + dy, R.backZ - SCONCE.out);
				sc.push(rim);
			}
		}
		// 扉の上の灯り：壁の台・2 本の腕・半円の筒の笠（下が開く）
		{
			const yL = DOOR_LAMP.y, zL0 = R.backZ - DOOR_LAMP.out;
			sc.push(boxGeo(-0.09, 0.09, yL - 0.03, yL + 0.05, R.backZ - 0.012, R.backZ));
			for (const ax of [-0.06, 0.06]) sc.push(boxGeo(ax - 0.006, ax + 0.006, yL + 0.012, yL + 0.024, zL0, R.backZ - 0.012));
			const hood = new THREE.CylinderGeometry(0.045, 0.045, 0.62, 24, 1, true, -Math.PI / 2, Math.PI);
			hood.rotateZ(Math.PI / 2);
			hood.translate(0, yL + 0.01, zL0);
			sc.push(hood);
		}
		back.add(merged(sc, mats.brass));
		await yieldStep(back);
		const shadeM = studyMat(linenAlbedo, { roughness: 0.95, side: THREE.DoubleSide });
		{
			const glow = vec3(1.0, 0.7, 0.42).mul(uShelfLamp.mul(0.75));
			const weave = mx_noise_float(positionWorld.mul(vec3(380, 70, 380))).mul(0.5).add(0.5);
			shadeM.emissiveNode = shadeM.emissiveNode.add(select(frontFacing, glow.mul(weave.mul(0.35).add(0.8)), glow.mul(1.7)));
		}
		const shadeG = [];
		for (const sd of [-1, 1]) {
			const g = new THREE.CylinderGeometry(0.07, 0.085, 0.14, 32, 1, true);
			g.translate(sd * SCONCE.x, SCONCE.y, R.backZ - SCONCE.out);
			shadeG.push(g);
		}
		back.add(merged(shadeG, shadeM));
		await yieldStep(back);
	}

	// ── 10. 人のアイコン（座面の上に薄く浮かぶ） ──
	const uDim = uniform(1);
	const slots = STUDY_SEATS.map((s, i) => {
		const uAlpha = uniform(0);
		const uMuted = uniform(0);
		const cv = document.createElement('canvas');
		cv.width = cv.height = 256;
		// 描く前でも絵の板として渡せるよう、先に描き手を持たせる（持たない canvas は GPU へ写せない）
		cv.getContext('2d');
		const tex = new THREE.CanvasTexture(cv);
		tex.colorSpace = THREE.SRGBColorSpace;
		const t = texture(tex);
		const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
		const lamp = uniform(0);
		m.colorNode = avatarLight(t, uDim, lamp, uMuted, 1);
		m.opacityNode = t.a.mul(uAlpha).mul(mix(float(0.92), float(0.4), uMuted));
		const sprite = new THREE.Sprite(m);
		sprite.scale.setScalar(AVATAR);
		sprite.renderOrder = 10;
		sprite.visible = false;
		sprite.userData.seatIndex = i;
		sprite.position.set(s.x, SEAT_Y + AVATAR_LIFT, s.z);
		group.add(sprite);
		return { seat: s, sprite, cv, tex, uAlpha, uMuted, lamp, state: 'empty', t: 0, person: null, phase: Math.random() * 6 };
	});
	{
		const people = part('people');
		for (const sl of slots) {
			// コンパイルのために、いったん見せて部品へ（終わったら戻す）
			sl.sprite.visible = true;
			people.add(sl.sprite);
		}
		await yieldStep(people);
		for (const sl of slots) sl.sprite.visible = false;
	}

	const anchorV = new THREE.Vector3();
	const tmpV = new THREE.Vector3();

	function setOccupied(seat, on) {
		const i = seatLamp[seat];
		if (i != null) want[i] = on ? 1 : 0;
	}
	/** 席の頭の上（ふきだし・カードを出す位置、世界の座標） */
	function seatAnchor(seat) {
		const sl = slots[seat];
		return anchorV.copy(sl.sprite.position).add(tmpV.set(0, AVATAR * 0.62, 0)).add(O);
	}

	/** 2F の人（1F の presence と同じ形。手を振るはない） */
	const people = {
		get moving() { return slots.some(s => s.state === 'arriving' || s.state === 'leaving'); },
		get pickTargets() { return slots.filter(s => s.state === 'here' || s.state === 'arriving').map(s => s.sprite); },
		/** instant：着いたときにもう座っている人（椅子は引いたまま、灯りも点いたまま） */
		join(person, index, { instant = false } = {}) {
			const s = slots[index];
			if (!s) return;
			s.person = person;
			drawAvatar(person, 256, s.cv);
			s.tex.needsUpdate = true;
			s.state = instant ? 'here' : 'arriving';
			s.t = instant ? ARRIVE_MS : 0;
			s.uMuted.value = 0;
			setOccupied(index, true);
			if (instant) lit[seatLamp[index]] = 1;
		},
		/** 誰もいない部屋に戻す（2F を離れたとき。すぐに） */
		clear() {
			slots.forEach((s, i) => {
				s.state = 'empty';
				s.t = 0;
				s.person = null;
				s.uAlpha.value = 0;
				s.sprite.visible = false;
				pullChair(i, s.seat.z);
				want[seatLamp[i]] = 0;
				lit[seatLamp[i]] = 0;
			});
		},
		leave(index) {
			const s = slots[index];
			if (!s || s.state === 'empty') return;
			s.state = 'leaving';
			s.t = ARRIVE_MS;
			setOccupied(index, false);
		},
		wave() {},
		/** 座っている人の顔を描き直す（あとから本物のアバターの絵が届いたとき。来る動きは繰り返さない） */
		refresh(index, person) {
			const s = slots[index];
			if (!s || s.state === 'empty' || s.state === 'leaving') return;
			s.person = person;
			drawAvatar(person, 256, s.cv);
			s.tex.needsUpdate = true;
		},
		setMuted(index, muted) { if (slots[index]) slots[index].uMuted.value = muted ? 1 : 0; },
		personAt(index) { return slots[index]?.person ?? null; },
		anchor(index, out) { return out.copy(seatAnchor(index)); },
		isVisible(index) { const s = slots[index]; return !!s && (s.state === 'here' || s.state === 'arriving'); },
	};

	let timeSec = 0;
	return {
		group,
		people,
		setOccupied,
		seatAnchor,
		/** 見える・見えない（2F にいる間だけ見せる） */
		setVisible(on) { group.visible = on; },
		update(dtMs, ctx) {
			const dt = Math.min(100, Math.max(0, dtMs));
			timeSec += dt / 1000;
			updateBooks(ctx.camera);
			const s = ctx.sky;
			const day = s.capsuleDay ?? 0;
			uNight.value = 1 - day;
			// 窓から入る空の光（空の色 × 明るさ）と、映り込む空の色
			const amb = s.ambient ?? [0.3, 0.32, 0.38];
			const ai = s.ambientIntensity ?? 0.2;
			uWin.value.setRGB(amb[0], amb[1], amb[2], THREE.SRGBColorSpace).multiplyScalar(0.08 + ai * 0.75);
			// 夜も窓から街の明かりと月の光がわずかに入る（青い）
			const night = 1 - day;
			uWin.value.r += 0.012 * night;
			uWin.value.g += 0.017 * night;
			uWin.value.b += 0.03 * night;
			// 部屋に回る昼の光：窓の空の光と、差し込んだ日の光の照り返し（日の色を少し帯びる）
			uRoom.value.copy(uWin.value).multiplyScalar(ROOM_SKY);
			if (sunLight) uRoom.value.add(sunWarm.copy(sunLight.color).multiplyScalar(sunLight.intensity * ROOM_SUN * day));
			const hz = s.skyHorizon ?? [0.4, 0.45, 0.55];
			uSky.value.setRGB(hz[0], hz[1], hz[2], THREE.SRGBColorSpace).multiplyScalar(0.6 + 0.6 * day);
			const w = ctx.weather;
			const rainNow = w && (w.kind === 'rainLight' || w.kind === 'rainHeavy') ? w.intensity * (w.kind === 'rainHeavy' ? 1 : 0.6) : 0;
			uRain.value += (rainNow - uRain.value) * (1 - Math.exp(-dt / 4000));
			// 自分の机のランプは夜はいつも灯る
			want[myLamp] = day < 0.55 ? 1 : 0;
			let litSum = 0, active = 0;
			for (let i = 0; i < LAMP_N; i++) {
				const tau = want[i] > lit[i] ? 350 : 600;
				lit[i] += (want[i] - lit[i]) * (1 - Math.exp(-dt / tau));
				// 昼は窓の光に負けて、灯りは控えめに見える
				const radiance = lit[i] * (1 - 0.55 * day);
				if (radiance > 0.00012) activeLights[active++].copy(lampV[i]).setW(radiance);
				if (i === myLamp) reading.value = radiance;
				const g = lit[i] * (0.78 - 0.4 * day);
				if (Math.abs(shadeGlow.array[i] - g) > 1e-4) {
					shadeGlow.array[i] = g;
					shadeGlow.needsUpdate = true;
				}
				litSum += lit[i];
			}
			lampCount.value = active;
			// 自分の机は最後に登録される。ガラスへの映り込みは全席、直接光はほかの席だけループする。
			guestCount.value = active - (reading.value > 0.00012 ? 1 : 0);
			uBounce.value = litSum / LAMP_N * 0.05 * (1 - 0.7 * day);
			// 本棚の灯りは日が落ちると点く（昼も消さずに、窓の光に負けて控えめ）
			uShelfLamp.value = 0.2 + 0.8 * smooth((0.75 - day) / 0.5);
			uDim.value = 0.6 + 0.4 * day;
			// 人：来たら椅子が引かれ、アイコンが薄く浮かぶ。帰ると逆
			for (let idx = 0; idx < slots.length; idx++) {
				const sl = slots[idx];
				if (sl.state === 'empty') continue;
				if (sl.state === 'arriving') {
					sl.t += dt;
					if (sl.t >= ARRIVE_MS) { sl.t = ARRIVE_MS; sl.state = 'here'; }
				} else if (sl.state === 'leaving') {
					sl.t -= dt;
					if (sl.t <= 0) { sl.t = 0; sl.state = 'empty'; sl.person = null; }
				}
				const k = sl.t / ARRIVE_MS;
				const pull = smooth(k / 0.6);
				const fade = smooth((k - 0.35) / 0.65);
				// 座面と接地影を同じ位置に保ち、止まっているときは行列を送らない。
				pullChair(idx, sl.seat.z + PULL * pull);
				sl.uAlpha.value = fade;
				sl.lamp.value = lit[seatLamp[idx]] * (1 - 0.61 * day);
				sl.sprite.visible = fade > 0.001;
				const bob = Math.sin(timeSec * 0.9 + sl.phase) * 0.006;
				sl.sprite.position.set(sl.seat.x, SEAT_Y + AVATAR_LIFT - (1 - fade) * 0.04 + bob, sl.seat.z + PULL * pull * 0.6);
			}
		},
		setQuality: setDust,
		/** 椅子が動いている（影を描き直す） */
		get moving() { return people.moving; },
	};
}

// 紙の線画は初期化時に一枚にまとめる。天体のスケッチと測量図は同じ海を眺める書斎の蔵書。
function readingPlates() {
	const canvas = document.createElement('canvas');
	canvas.width = 1024;
	canvas.height = 352;
	const ctx = canvas.getContext('2d');
	const rng = mulberry(1723);
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, 1024, 352);
	const tau = Math.PI * 2;
	const line = (x0, y0, x1, y1) => {
		ctx.beginPath();
		ctx.moveTo(x0, y0);
		ctx.lineTo(x1, y1);
		ctx.stroke();
	};
	const circle = (x, y, r, solid = false) => {
		ctx.beginPath();
		ctx.arc(x, y, r, 0, tau);
		if (solid) ctx.fill();
		else ctx.stroke();
	};
	const compass = (x, y, r) => {
		ctx.strokeStyle = '#625945';
		ctx.lineWidth = 1.1;
		for (const scale of [0.28, 0.73, 0.934, 1]) circle(x, y, r * scale);
		for (let i = 0; i < 72; i++) {
			const a = i / 72 * tau;
			const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
			const k = i % 9 === 0 ? 0 : i % 3 === 0 ? 0.84 : 0.93;
			line(x + dx * k, y + dy * k, x + dx, y + dy);
		}
	};
	// 濃淡を分けた月、傾けた軌道と星の位置。右ページには余白を残す。
	compass(132, 142, 93);
	ctx.strokeStyle = '#597283';
	for (let i = 0; i < 3; i++) {
		ctx.beginPath();
		ctx.ellipse(132, 142, 105, 34 + i * 12, -0.45 + i * 0.18, 0, tau);
		ctx.stroke();
	}
	ctx.fillStyle = '#435867';
	circle(132, 142, 24, true);
	ctx.fillStyle = '#faf7ed';
	circle(141, 138, 20, true);
	for (let i = 0; i < 76; i++) {
		const a = rng() * tau, r = 29 + rng() * 61;
		ctx.fillStyle = i % 5 ? '#425366' : '#a44d34';
		circle(132 + r * Math.cos(a), 142 + r * Math.sin(a), 0.6 + 1.65 * rng(), true);
	}
	ctx.fillStyle = '#52493f';
	ctx.font = 'italic 16px serif';
	ctx.fillText('Luna', 110, 37);
	for (let i = 0; i < 7; i++) {
		const x = 45 + i * 29;
		ctx.fillStyle = '#4e5353';
		circle(x, 267, 10, true);
		ctx.fillStyle = '#fef8ea';
		circle(x + 7 - i * 2.3, 267, 9.63, true);
		circle(x, 267, 10);
	}
	// 右の見開きは浅瀬と島の海図。紙の汚れを細かな点で入れ、縮小時はミップへ任せる。
	ctx.save();
	ctx.translate(512, 0);
	ctx.fillStyle = '#b4d1d2';
	ctx.fillRect(21, 24, 470, 304);
	ctx.strokeStyle = '#827154';
	for (let i = 0; i < 15; i++) {
		const x = 59 + rng() * 392, y = 62 + rng() * 228;
		const r = i % 4 ? 8 + rng() * 13 : 23 + rng() * 16;
		ctx.fillStyle = i % 3 ? '#c4c295' : '#e2d198';
		ctx.beginPath();
		for (let j = 0; j < 38; j++) {
			const a = j * tau / 38;
			const d = r * (0.49 + 0.45 * Math.sin(3 * a + i) ** 2 + rng() * 0.22);
			ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.82);
		}
		ctx.closePath();
		ctx.fill();
		ctx.stroke();
	}
	ctx.strokeStyle = 'rgba(64,84,101,0.45)';
	for (let i = 1; i < 15; i++) line(21 + 31.33 * i, 24, 21 + 31.33 * i, 328);
	for (let i = 1; i < 10; i++) line(21, 24 + 30.4 * i, 491, 24 + 30.4 * i);
	compass(424, 95, 41);
	ctx.strokeRect(16, 19, 480, 314);
	ctx.restore();
	const map = new THREE.CanvasTexture(canvas);
	map.colorSpace = THREE.SRGBColorSpace;
	return map;
}

/** 角を丸めた箱（左右・下上・奥手前の端で指定。r は角の半径）。角が光を拾い、切りっぱなしの箱に見えないようにする */
function rbox(x0, x1, y0, y1, z0, z1, r = 0.005, seg = 1) {
	const g = mergeVertices(new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, seg, r), 1e-6);
	g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
	return g;
}

/** 木の繊維の向き（grain）を形の頂点に持たせる（樫の素材が木目の向きに使う）。axis を省くと、形のいちばん長い向き */
function withGrain(g, axis = null) {
	if (!axis) {
		g.computeBoundingBox();
		const s = g.boundingBox.getSize(new THREE.Vector3());
		axis = s.x >= s.y && s.x >= s.z ? [1, 0, 0] : s.y >= s.z ? [0, 1, 0] : [0, 0, 1];
	}
	const n = g.attributes.position.count;
	const a = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) a.set(axis, i * 3);
	g.setAttribute('grain', new THREE.BufferAttribute(a, 3));
	return g;
}

/** 断面の輪：角の丸い長方形（w は横、h は縦、r は角の半径）。反時計回り */
function roundRect(w, h, r, n = 3) {
	const out = [];
	const cx = w / 2 - r, cy = h / 2 - r;
	for (const [sx, sy, a0] of [[cx, cy, 0], [-cx, cy, Math.PI / 2], [-cx, -cy, Math.PI], [cx, -cy, Math.PI * 1.5]]) {
		for (let k = 0; k <= n; k++) {
			const a = a0 + (Math.PI / 2) * k / n;
			out.push([sx + Math.cos(a) * r, sy + Math.sin(a) * r]);
		}
	}
	return out;
}

/**
 * 曲げた桟：中心の線（pts、水平に曲がる Vector3 の並び）に沿って、断面（profile：[横, 上] の輪）を押し出す。端は開いたまま（柱に埋める）。
 * 繊維は線に沿う
 */
function sweep(pts, profile) {
	const pos = [], uvs = [], idx = [], grain = [];
	const t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
	const P = profile.length;
	pts.forEach((p, i) => {
		t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
		side.crossVectors(up, t).normalize();
		profile.forEach(([s, u], j) => {
			pos.push(p.x + side.x * s, p.y + u, p.z + side.z * s);
			uvs.push(i / (pts.length - 1), j / P);
			grain.push(t.x, t.y, t.z);
		});
	});
	for (let i = 0; i < pts.length - 1; i++) {
		for (let j = 0; j < P; j++) {
			const a = i * P + j, b = i * P + (j + 1) % P, c = (i + 1) * P + j, d = (i + 1) * P + (j + 1) % P;
			idx.push(a, b, c, b, d, c);
		}
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
	g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	g.setIndex(idx);
	g.computeVertexNormals();
	g.setAttribute('grain', new THREE.Float32BufferAttribute(grain, 3));
	return g;
}

/** a から b への挽いた丸棒（半径 r。太さの変化は profile：[[0〜1 の位置, 半径の倍率]…]）。端は開いたまま（ほかの材に埋める） */
function rod(a, b, r, profile = [[0, 1], [1, 1]], seg = 8) {
	const len = a.distanceTo(b);
	const g = new THREE.LatheGeometry(profile.map(([t, k]) => new THREE.Vector2(r * k, t * len)), seg);
	const dir = new THREE.Vector3().subVectors(b, a).normalize();
	g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
	g.translate(a.x, a.y, a.z);
	return withGrain(g, [dir.x, dir.y, dir.z]);
}

/**
 * 書斎の椅子（閲覧室の椅子）：角の丸い樫の座、挽いた前脚、後ろ脚はそのまま少し後ろへ倒れて背の柱になり、
 * 上に曲げた笠木（座る人の背に沿って奥へ反る）、座から笠木へ細い挽き物の桟 5 本、脚の間に挽いた貫
 */
function makeChairGeometry() {
	const geos = [];
	const v = (x, y, z) => new THREE.Vector3(x, y, z);
	const W = 0.205, D0 = -0.19, D1 = 0.19, ST = 0.03;
	const sy = SEAT_Y;
	const legX = W - 0.03, frontZ = D0 + 0.035, backZ = D1 - 0.033;
	const RAKE = 0.13; // 背の柱の倒れ（高さ 1m あたりの後ろへの出）
	const postZ = y => backZ + Math.max(0, y - (sy - 0.02)) * RAKE;
	// 座（繊維は前後）
	geos.push(withGrain(rbox(-W, W, sy - ST, sy, D0 - 0.01, D1 + 0.01, 0.011, 2), [0, 0, 1]));
	// 前脚：足・玉・くびれ・長い胴・座の下の輪
	const legPts = [[0, 0.8], [0.03, 0.86], [0.07, 1.0], [0.11, 1.02], [0.16, 0.78], [0.2, 0.74], [0.25, 0.9], [0.55, 1.0], [0.84, 0.86], [0.88, 1.1], [0.94, 1.1], [1, 1.0]];
	for (const x of [-legX, legX]) geos.push(rod(v(x, 0, frontZ), v(x, sy - ST + 0.004, frontZ), 0.0165, legPts, 10));
	// 後ろ脚と背の柱：床から座までまっすぐ、座の少し下から上は後ろへ倒れる（角の丸い角材を斜めに寄せる）
	for (const x of [-legX, legX]) {
		geos.push(withGrain(rbox(x - 0.017, x + 0.017, 0, sy - 0.01, backZ - 0.017, backZ + 0.017, 0.006), [0, 1, 0]));
		const post = rbox(x - 0.016, x + 0.016, sy - 0.03, 0.9, -0.016, 0.016, 0.007);
		const pa = post.attributes.position;
		for (let i = 0; i < pa.count; i++) pa.setZ(i, pa.getZ(i) + postZ(pa.getY(i)));
		const d = new THREE.Vector3(0, 1, RAKE).normalize();
		geos.push(withGrain(post, [d.x, d.y, d.z]));
	}
	// 笠木：両端は柱の中、真ん中ほど奥へ反る
	const crestY = 0.835, CREST_H = 0.068;
	const bow = (x, y) => postZ(y) + 0.032 * (1 - (x / legX) ** 2);
	const crestPts = [];
	for (let i = 0; i <= 10; i++) {
		const x = -legX + (2 * legX) * i / 10;
		crestPts.push(v(x, crestY, bow(x, crestY)));
	}
	geos.push(sweep(crestPts, roundRect(0.021, CREST_H, 0.009, 2)));
	// 桟 5 本：座の上から笠木の下へ（後ろへ倒れ、笠木の反りに沿う）。真ん中が少し太い
	for (const x of [-0.1, -0.05, 0, 0.05, 0.1]) {
		const yTop = crestY - CREST_H / 2 + 0.006;
		geos.push(rod(v(x, sy - 0.004, backZ - 0.004), v(x, yTop, bow(x, yTop)), 0.0078, [[0, 0.85], [0.12, 1.0], [0.55, 1.08], [1, 0.8]], 8));
	}
	// 貫：両わきの前後と、前の左右、後ろの左右（挽いた丸棒、真ん中がふくらむ）
	const swell = [[0, 0.85], [0.18, 1.0], [0.5, 1.15], [0.82, 1.0], [1, 0.85]];
	for (const x of [-legX, legX]) geos.push(rod(v(x, 0.165, frontZ), v(x, 0.165, backZ), 0.0095, swell));
	geos.push(rod(v(-legX, 0.2, frontZ), v(legX, 0.2, frontZ), 0.0095, swell));
	geos.push(rod(v(-legX, 0.14, backZ), v(legX, 0.14, backZ), 0.0085, swell));
	const g = mergeAll(geos);
	for (const x of geos) x.dispose();
	return g;
}

/** 挽き物や丸めた角の頂点を共有したまま家具をまとめる。 */
function mergeAll(geos) {
	return mergeGeometries(geos.map(withIndex));
}

/**
 * 机の上に置く本の重ねを決める（毎回同じ）。長い机は席と席の間（ランプの反対側）にところどころ、自分の机はランプの手前に 2 冊。
 * 本 1 冊ずつの位置・向き・寸法と、重ねの足もとの広さ（x・z の半分。陰りに使う）を返す
 */
function planDeskBooks() {
	const rnd = mulberry(0xdeb0c5);
	const BOOK_W_SUM = BOOK_WEIGHTS.reduce((a, b) => a + b, 0);
	const pickColor = r => {
		let t = r * BOOK_W_SUM;
		for (let i = 0; i < BOOK_WEIGHTS.length; i++) { t -= BOOK_WEIGHTS[i]; if (t <= 0) return i; }
		return BOOK_WEIGHTS.length - 1;
	};
	const stacks = [];
	const place = (x, z, yaw, count) => {
		const books = [];
		let yy = R.deskY;
		for (let k = 0; k < count; k++) {
			const t = 0.022 + rnd() * 0.02;
			const w = 0.2 + rnd() * 0.06;
			const dep = 0.15 + rnd() * 0.04;
			const by = yaw + (rnd() - 0.5) * 0.25;
			const bx = x + (rnd() - 0.5) * 0.02, bz = z + (rnd() - 0.5) * 0.02;
			books.push({ x: bx, y: yy + t / 2, z: bz, yaw: by, dep, w, t, info: [pickColor(rnd()), 0.78 + rnd() * 0.3, rnd() < 0.5 ? 1 : 0, rnd() * 100] });
			yy += t;
		}
		stacks.push({ books });
	};
	for (const s of STUDY_SEATS) {
		if (rnd() < 0.45) continue;
		place(s.x - 0.32, R.tableNear[s.table] - 0.45 - rnd() * 0.1, rnd() * 0.6 - 0.3, 1 + Math.floor(rnd() * 3));
	}
	place(MY_DESK.x - 0.47, MY_DESK.z0 + 0.39, 0.3, 2);
	return stacks;
}

/** 決まった並びの乱数（本の並びを毎回同じにする） */
function mulberry(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
