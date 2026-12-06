/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 対岸の街の素材と、夜の光のドーム（遠景の設計 5.2・5.3）。形は city-shapes.js、並びは logic/city-plan.js。
// 素材は 1 つで、頂点の aKind で建物・陸・護岸・木・橋・クレーン・コンテナ・倉庫・街灯を描き分ける。
// 日向は日の色、陰は空の色。根元は陰る。窓は 3 通りの並びで、1 画素より細かいときは平均の明るさにならす。ガラスの壁は空の勾配と日の照り返し。
// 遠いほど・低いほど空の色にかすむ。夜は窓が階ごとに点き、陸の道がぼんやり暖色になる。灯りはすべて cityLights に掛けるだけ（段で切らない）。
// 街は動かないので、形は 1 つにまとめて描く（WebGL2 の上限対策）。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, step, floor, abs, hash, positionWorld, normalWorld, attribute, time, sin, smoothstep, cameraPosition, fwidth, fract, max, clamp, dot, pow, positionLocal, color, normalize, reflect, exp } from 'three/tsl';
import { buildCityGeometry, KIND } from './city-shapes.js';
import { setColor } from './sky.js';
import { HAZE_SHADE } from './cloud-field.js';
import { coastZNode, airHaze, roadCoverageNode } from './city-nodes.js';
import { HAZE_K, hazeK } from '../logic/air-haze.js';
import { ROAD_GRID, SHORE_PAINT_END } from '../logic/land-paint.js';

export { SEA_Y, cityLayout } from '../logic/city-plan.js';
import { SEA_Y, LAND_Y, SHORE } from '../logic/city-plan.js';
const BAY = 3.2; // 窓の列の幅（m）
const FLOOR = 3.6; // 1階の高さ（m）

export function createCity(scene, quality, opts = {}) {
	const uHorizon = uniform(new THREE.Color());
	const uTop = uniform(new THREE.Color());
	const uAmbient = uniform(new THREE.Color());
	const uAmbientI = uniform(0.3);
	const uLights = uniform(1);
	const uSunDir = uniform(new THREE.Vector3(0, 1, 0));
	// 日が稜線の上に出ている割合（稜線に隠れたら直射を止める。sky.js が毎コマ求める）
	const uSunClear = uniform(1);
	// かすみの濃さ（雨や雪の日は濃く）
	const uHazeK = uniform(HAZE_K);

	const { geometry, ms: buildMs } = buildCityGeometry();

	const mat = new THREE.MeshBasicNodeMaterial();
	// 雲の影を掛ける場所（雲の層を組むまでは 1）
	const cloudShade = opts.cloudShade ?? (() => float(1));
	mat.colorNode = Fn(() => {
		const fac = attribute('aFacade', 'vec3');
		const meta = attribute('aMeta', 'vec4');
		const edgeU = attribute('aEdgeU', 'float');
		const kind = attribute('aKind', 'float');
		const style = attribute('aStyle', 'float');
		const seed = meta.x;
		const isGlass = meta.y;
		const hasEdge = meta.z;
		const crown = meta.w;
		const roof = fac.z;
		const N = normalWorld;
		const P = positionWorld;
		const V = normalize(cameraPosition.sub(P));
		const day = smoothstep(0.3, 1.0, uAmbientI);
		const is = k => float(1).sub(step(0.5, abs(kind.sub(k))));
		const isBld = is(KIND.building), isLand = is(KIND.land), isWall = is(KIND.wall), isTree = is(KIND.tree);
		const isBridge = is(KIND.bridge), isCrane = is(KIND.crane), isStack = is(KIND.stack), isShed = is(KIND.shed);
		const hl = P.y.sub(LAND_Y);

		// ── 日の光：日向は日の色、陰は空の色を受ける。日が低いほど茜 ──
		const sunUp = smoothstep(-0.04, 0.12, uSunDir.y).mul(uSunClear);
		const sunCol = mix(vec3(1.0, 0.93, 0.84), vec3(1.0, 0.6, 0.34), smoothstep(0.35, 0.03, uSunDir.y));
		const shade = cloudShade(P.xz, uSunDir, day);
		const sunTerm = clamp(dot(N, uSunDir), 0, 1).mul(sunUp).mul(shade);
		const skyTint = mix(vec3(1), uTop.div(max(dot(uTop, vec3(0.333)), 0.04)), 0.3);
		const light = uAmbient.mul(float(0.4).add(sunTerm.mul(0.95))).mul(mix(skyTint, sunCol, sunTerm));
		// 根元は陰り、上ほどわずかに明るい（建物・倉庫・クレーン）
		const tall = isBld.add(isShed).add(isCrane).add(isStack);
		const baseAO = mix(float(1), mix(0.6, 1, smoothstep(0, 14, hl)).mul(mix(1, 1.08, smoothstep(20, 200, hl))), tall);

		// ── 窓：何列目・何階目のます目。並びは 3 通り（ます目・横の帯・全面ガラス） ──
		const cu = fac.x.div(BAY);
		const cv = fac.y.div(FLOOR);
		const cx = floor(cu);
		const cy = floor(cv);
		const fu = fwidth(cu);
		const fv = fwidth(cv);
		const ux = fract(cu);
		const vy = fract(cv);
		const band = (a, b, t, f) => smoothstep(a, float(a).add(f), t).mul(smoothstep(b, float(b).sub(f), t));
		const w2 = step(1.5, style);
		const w1 = step(0.5, style).mul(float(1).sub(w2));
		const w0 = float(1).sub(step(0.5, style));
		const shapeU = band(0.15, 0.85, ux, fu).mul(w0).add(band(0.03, 0.97, ux, fu).mul(w1)).add(band(0.02, 0.98, ux, fu).mul(w2));
		const shapeV = band(0.25, 0.78, vy, fv).mul(w0).add(band(0.3, 0.75, vy, fv).mul(w1)).add(band(0.08, 0.92, vy, fv).mul(w2));
		const shape = shapeU.mul(shapeV);
		// 遠くて窓が画素より小さいときは平均に。列だけ潰れたら階の筋は残す
		const meanU = w0.mul(0.7).add(w1.mul(0.94)).add(w2.mul(0.96));
		const meanV = w0.mul(0.53).add(w1.mul(0.45)).add(w2.mul(0.84));
		const tinyU = smoothstep(0.35, 1.1, fu);
		const tinyV = smoothstep(0.35, 1.1, fv);
		const sU = mix(shapeU, meanU, tinyU);
		const sV = mix(shapeV, meanV, tinyV);
		const winMask = sU.mul(sV).mul(float(1).sub(roof)).mul(isBld);

		// ── 地の色 ──
		// 建物の地：灰〜白の明るさに、色味を建物ごとに（無彩・ベージュ・青み・茶のタイル・濃い灰）
		const hTone = hash(seed.mul(91.3).add(5));
		const hTint = hash(seed.mul(47.9).add(11));
		let tint = mix(vec3(1), vec3(1.12, 1.0, 0.82), step(0.4, hTint));
		tint = mix(tint, vec3(0.86, 0.95, 1.1), step(0.65, hTint));
		tint = mix(tint, vec3(0.78, 0.58, 0.44), step(0.85, hTint));
		tint = mix(tint, vec3(0.5, 0.51, 0.54), step(0.9, hTint));
		// 明るさの幅を広く（被写界深度でぼけても、建物ごとの明暗の差が残るように）
		const concrete = mix(vec3(0.3, 0.3, 0.29), vec3(0.78, 0.76, 0.72), hTone).mul(tint);
		// 陸：灰緑に道の筋。遊歩道は明るい敷石、海沿いの道はアスファルト
		const back = coastZNode(P.x).sub(P.z);
		// 道の筋は画素の足もとを覆う割合で塗る（遠くで太らずに筋の割合へ寄り、夜の道の明かりも一面に広がらない）。縦横の筋は重なりを引いて足す
		const roadX = roadCoverageNode(P.x, fwidth(P.x), ROAD_GRID.x, ROAD_GRID.half);
		const roadZ = roadCoverageNode(P.z, fwidth(P.z), ROAD_GRID.z, ROAD_GRID.half);
		const roads = roadX.add(roadZ).sub(roadX.mul(roadZ)).mul(step(SHORE.road[1] + 6, back));
		const ground = mix(vec3(0.3, 0.33, 0.27), vec3(0.4, 0.39, 0.35), hash(floor(P.x.div(40)).add(floor(P.z.div(40)).mul(57)).add(20000)));
		const paving = vec3(0.52, 0.5, 0.46);
		const asphalt = vec3(0.2, 0.2, 0.21);
		// 遊歩道と海沿いの道は岬の丸みの手前で終える（海岸線から測る帯が、岬では護岸へはみ出すため）
		const shoreOn = clamp(float(SHORE_PAINT_END).sub(abs(P.x)).div(20), 0, 1);
		const inProm = step(back, SHORE.promenade).mul(shoreOn);
		const inRoad = step(SHORE.road[0], back).mul(step(back, SHORE.road[1])).mul(shoreOn);
		const landCol = mix(mix(mix(ground, asphalt, roads.mul(0.8)), paving, inProm), asphalt, inRoad);
		const craneCol = mix(vec3(0.62, 0.13, 0.08), vec3(0.86, 0.86, 0.84), step(0.5, fract(fac.y.div(8))));
		const stackCol = mix(vec3(0.45), vec3(hash(seed.mul(13.1).add(3)), hash(seed.mul(7.7).add(9)), hash(seed.mul(3.3).add(1))), 0.65).mul(0.8);
		const albedo = concrete.mul(isBld)
			.add(landCol.mul(isLand))
			.add(vec3(0.55, 0.53, 0.5).mul(mix(0.75, 1, smoothstep(0, 3, P.y.sub(SEA_Y)))).mul(isWall))
			.add(mix(vec3(0.11, 0.18, 0.09), vec3(0.17, 0.24, 0.12), seed).mul(isTree))
			.add(vec3(0.78, 0.79, 0.8).mul(isBridge))
			.add(craneCol.mul(isCrane))
			.add(stackCol.mul(isStack))
			.add(vec3(0.6, 0.6, 0.58).mul(isShed))
			.add(vec3(0.28).mul(is(KIND.lamp)));

		// ── 昼の色：地の色に光。窓は沈んで空をうっすら映し、ガラスの壁は空の勾配と日の照り返し ──
		const R = reflect(V.negate(), N);
		const env = mix(uHorizon, uTop, clamp(R.y.mul(2.5).add(0.1), 0, 1));
		// ガラスの壁：反射の強いガラス。正面でも半分ほど空を映し（昼は空色の鏡に見える）、斜めほど強く映す。奥の暗さが少し透ける
		const refl = pow(float(1).sub(clamp(dot(N, V), 0, 1)), 4).mul(0.4).add(0.42);
		const glassTint = mix(vec3(0.15, 0.2, 0.25), vec3(0.2, 0.24, 0.22), hash(seed.mul(5.1).add(2)));
		const glint = pow(max(dot(R, uSunDir), 0), 400).mul(sunUp).mul(2.2);
		const roofLift = mix(float(1), float(1.12), roof);
		const wall = albedo.mul(light).mul(baseAO).mul(roofLift).mul(mix(0.84, 1.05, seed.mul(isBld).add(float(0.5).mul(float(1).sub(isBld)))));
		// 昼の窓：壁の色を沈め、空をわずかに映す（窓が壁の大半を占めても、建物ごとの色味が残る）
		const winDay = wall.mul(0.6).add(env.mul(0.1));
		const glassWall = mix(glassTint.mul(light.mul(0.5).add(0.5)), env.mul(mix(0.75, 0.95, seed)), refl).mul(mix(0.82, 1, shape)).add(sunCol.mul(glint)).mul(baseAO);
		const facadeDay = mix(mix(wall, winDay, winMask), glassWall, isGlass.mul(float(1).sub(roof)).mul(isBld));

		// ── 夜の地：ほぼ黒。ガラスは少しだけ空を映す ──
		const nightBody = mix(vec3(0.02, 0.024, 0.036), env.mul(0.35), isGlass.mul(float(1).sub(roof)).mul(isBld).mul(0.5));
		const body = mix(nightBody, facadeDay, day);

		// ── 空気遠近法：遠いほど・低いほど空の色にかすむ ──
		// 900 m より先から掛け始め（窓ガラスと後処理でも少し白むので、手前は弱く）、手前の低い街・中心の高層・奥の列で、かすみの差がはっきり出るように
		const haze = airHaze(P, uHazeK);
		// 雲の影の下の空気は暗い（逆光の昼は、こちらを向いた壁より白むかすみが明るいので、影はかすみの暗さとして見える）
		const hazeCol = uHorizon.mul(mix(float(1), shade, HAZE_SHADE)).add(vec3(1.0, 0.6, 0.35).mul(uLights).mul(0.06).mul(exp(P.y.sub(SEA_Y).negate().div(120))));
		const shaded = mix(body, hazeCol, haze);

		// ── 夜の光 ──
		// 窓：階ごとに点く・消える（点いた階は 7 割、消えた階は 4%）。建物ごとに 12〜38% の階が点く。ゆっくり入れ替わる
		const litRate = mix(0.12, 0.38, seed);
		const floorOn = step(float(1).sub(litRate), hash(cy.mul(17.17).add(seed.mul(311.0)).add(20000)));
		const cell = hash(cx.mul(12.9898).add(cy.mul(78.233)).add(seed.mul(437.0)).add(20000));
		const slow = step(0.985, hash(cx.add(cy.mul(31)).add(floor(time.div(240).add(seed.mul(9)))).add(20000)));
		const on = mix(step(0.96, cell), step(0.3, cell), floorOn).mul(float(1).sub(slow.mul(0.8)));
		const bright = hash(cell.mul(37.1)).mul(0.65).add(0.35);
		// 遠くでは：列が潰れたら階ごとの平均、階も潰れたら建物の平均
		const rowOn = mix(0.04, 0.7, floorOn).mul(0.675);
		const meanOn = litRate.mul(0.7).add(float(1).sub(litRate).mul(0.04)).mul(0.675);
		const lit = mix(mix(on.mul(bright), rowOn, tinyU), meanOn, tinyV);
		const winLight = lit.mul(sU).mul(sV).mul(float(1).sub(roof)).mul(isBld);
		const warmth = hash(cell.mul(91.7));
		const office = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.86, 0.66), step(0.75, warmth));
		const home = mix(vec3(1.0, 0.72, 0.42), vec3(0.86, 0.92, 1.0), step(0.78, warmth));
		const lampColor = mix(home, office, isGlass);
		// 陸の道：街灯に照らされたアスファルトがぼんやり暖色に（遠くでは平均の明るさ）
		const roadGlow = roads.mul(isLand).mul(0.07);
		// 角に光の線をもつビル・高い塔の頂の光の輪・屋上の赤い灯り（130 m を超える建物だけ。アンテナは先端だけ）・クレーンの頂の赤い灯り
		const square = step(edgeU, 1.5);
		const edgeLine = smoothstep(0.035, 0.0, abs(edgeU.sub(0.5)).sub(0.465).abs()).mul(hasEdge).mul(square).mul(float(1).sub(roof)).mul(isBld);
		const crownGlow = step(0.9, crown).mul(sin(fract(edgeU).mul(Math.PI * 2 * 3).sub(time.mul(0.6))).mul(0.25).add(0.75));
		const beacon = roof.mul(isBld).mul(step(LAND_Y + 130, P.y)).mul(sin(time.mul(2.4).add(seed.mul(20))).mul(0.5).add(0.5)).mul(smoothstep(0.995, 1.0, fract(fac.x.mul(0.07).add(seed.mul(9)))));
		const mastTip = step(0.2, crown).mul(step(crown, 0.3)).mul(smoothstep(0.93, 1.0, fac.y.div(34))).mul(step(LAND_Y + 130, P.y)).mul(sin(time.mul(1.8).add(seed.mul(30))).mul(0.5).add(0.5));
		const craneTop = isCrane.mul(step(56.5, fac.y)).mul(sin(time.mul(2.0).add(seed.mul(17))).mul(0.5).add(0.5));
		const glow = lampColor.mul(winLight).mul(0.75)
			.add(vec3(1.0, 0.72, 0.42).mul(roadGlow))
			.add(vec3(0.75, 0.9, 1.0).mul(edgeLine).mul(0.4))
			.add(vec3(1.0, 0.86, 0.62).mul(crownGlow).mul(1.6))
			.add(vec3(1, 0.15, 0.1).mul(beacon.mul(0.5).add(mastTip.mul(1.4)).add(craneTop.mul(1.5))).mul(1.2));
		return shaded.add(glow.mul(uLights).mul(float(1).sub(haze.mul(0.6))));
	})();
	const mesh = new THREE.Mesh(geometry, mat);
	mesh.frustumCulled = false;
	scene.add(mesh);

	// 光のドーム：夜、街の灯りが低い空を温かく照らす
	const domeGeo = new THREE.CylinderGeometry(2100, 2100, 420, 64, 1, true, Math.PI * 0.62, Math.PI * 0.76);
	domeGeo.translate(0, SEA_Y + 210, 0);
	const domeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending });
	domeMat.colorNode = color('#ff9a55').mul(0.32);
	domeMat.opacityNode = Fn(() => {
		const h = clamp(positionLocal.y.sub(SEA_Y).div(420), 0, 1);
		const across = abs(positionLocal.x).div(2100);
		return pow(float(1).sub(h), 3).mul(smoothstep(0.95, 0.35, across)).mul(uLights).mul(0.55);
	})();
	const dome = new THREE.Mesh(domeGeo, domeMat);
	dome.renderOrder = -4;
	dome.frustumCulled = false;
	scene.add(dome);

	return {
		buildMs,
		update(dtMs, ctx) {
			const s = ctx.sky;
			setColor(uHorizon, s.skyHorizon);
			setColor(uTop, s.skyTop);
			setColor(uAmbient, s.ambient);
			uAmbientI.value = s.ambientIntensity;
			uLights.value = s.cityLights;
			if (ctx.celestial) {
				uSunDir.value.copy(ctx.celestial.sunDir);
				uSunClear.value = ctx.celestial.sunClear ?? 1;
			}
			uHazeK.value = hazeK(s.overcast ?? 0);
		},
		setQuality() {},
	};
}
