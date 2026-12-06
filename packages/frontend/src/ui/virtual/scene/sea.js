/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 海。とても遠くまで続く面なので、頂点は動かさず、光の当たり方（法線）だけを揺らす。
// 長いうねりは式で、細かいさざ波は「つなぎ目のない波の模様」（起動時にコードで作る）を2つの大きさで流して重ねる。
// 空の映り込みに、対岸の街の影と灯りを重ねる（街の並びから、見る向きごとの「街のシルエット」の絵を作って引く）。
// 波で映り込みが揺れるので、街の灯りは縦に長く、ちらちらと映る。

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, float, mix, smoothstep, normalize, dot, max, pow, positionWorld, cameraPosition, length, cos, time, reflect, step, clamp, texture, atan, floor, fract, sin, dFdx, dFdy, mx_noise_float } from 'three/tsl';
import { setColor } from './sky.js';
import { cityLayout, SEA_Y } from './city.js';
import { seaOutline, LAND_Y, ridgeHeight, ridgeZ, lampRow, archLights, hasWindows } from '../logic/city-plan.js';
import { createRng } from '../logic/rng.js';
import { rippleWaves } from '../logic/ripple-waves.js';

const SIZE = 6000;
const PANO_W = 2048;
const PANO_H = 96;
const PANO_EL = 0.13; // 映り込みの絵が受け持つ高さの角度（rad）
const VIEW = new THREE.Vector3(0, 1.55, 4); // 映り込みの絵を作るときの目の位置

// 長いうねり：向き・波長（m）・高さ・速さ
const SWELL = [
	[[1.0, 0.25], 44, 0.32, 0.8],
	[[-0.55, 1.0], 27, 0.22, 1.05],
	[[0.35, -1.0], 17, 0.14, 1.35],
];

/**
 * つなぎ目のない、さざ波の法線の模様。整数の周波数の波だけを足すので、端と端がつながる（波の並びは ripple-waves.js）。
 * 波が 130 本ほどあるので、cos(a+b) = cos a·cos b − sin a·sin b で、横と縦の表を先に作ってから掛け合わせる
 */
function rippleNormalTexture() {
	const N = 256;
	const waves = rippleWaves();
	const dxs = new Float32Array(N * N);
	const dys = new Float32Array(N * N);
	const cu = new Float32Array(N), su = new Float32Array(N), cv = new Float32Array(N), sv = new Float32Array(N);
	for (const w of waves) {
		const amp = w.a * Math.PI * 2;
		for (let i = 0; i < N; i++) {
			const au = Math.PI * 2 * w.kx * i / N + w.ph;
			const av = Math.PI * 2 * w.ky * i / N;
			cu[i] = Math.cos(au); su[i] = Math.sin(au);
			cv[i] = Math.cos(av); sv[i] = Math.sin(av);
		}
		const ax = amp * w.kx, ay = amp * w.ky;
		for (let y = 0; y < N; y++) {
			const cy = cv[y], sy = sv[y], row = y * N;
			for (let x = 0; x < N; x++) {
				const c = cu[x] * cy - su[x] * sy;
				dxs[row + x] += c * ax;
				dys[row + x] += c * ay;
			}
		}
	}
	const data = new Uint8Array(N * N * 4);
	for (let j = 0; j < N * N; j++) {
		const s = 0.055;
		let nx = -dxs[j] * s;
		let ny = -dys[j] * s;
		const len = Math.hypot(nx, ny, 1);
		nx /= len;
		ny /= len;
		const i = j * 4;
		data[i] = Math.round((nx * 0.5 + 0.5) * 255);
		data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
		data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
		data[i + 3] = 255;
	}
	const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.magFilter = THREE.LinearFilter;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	tex.anisotropy = 8;
	tex.colorSpace = THREE.NoColorSpace;
	tex.needsUpdate = true;
	return tex;
}

/** 見る向き（横）× 高さの角度ごとの、街のシルエット（α）と窓の灯り（色）の絵 */
function skylinePanorama() {
	const cv = document.createElement('canvas');
	cv.width = PANO_W;
	cv.height = PANO_H;
	const g = cv.getContext('2d');
	g.clearRect(0, 0, PANO_W, PANO_H);
	const rng = createRng(4242);
	const azToX = az => (az / Math.PI + 0.5) * PANO_W;
	const elToY = el => PANO_H - (el / PANO_EL) * PANO_H;
	// 山の稜線 3 本を、建物より先に奥から描く（映り込みの暗さは奥ほど薄く。山の形は大きな形 ridgeHeight で十分）
	for (let i = 2; i >= 0; i--) {
		g.fillStyle = `rgba(0,0,0,${[0.75, 0.6, 0.45][i]})`;
		g.beginPath();
		let started = false;
		let lastX = 0;
		for (let x = -3400; x <= 2600; x += 20) {
			const dz = ridgeZ(i, x) - VIEW.z;
			const px = azToX(Math.atan2(x - VIEW.x, -dz));
			const py = elToY(Math.atan2(ridgeHeight(i, x), Math.hypot(x - VIEW.x, dz)));
			if (!started) { g.moveTo(px, PANO_H); started = true; }
			g.lineTo(px, py);
			lastX = px;
		}
		g.lineTo(lastX, PANO_H);
		g.closePath();
		g.fill();
	}
	// 遠い順に描く（手前のビルが奥を隠す）。クレーンは細すぎて映らないので描かない
	const list = cityLayout().filter(b => b.kind !== 'crane').sort((a, b) => a.z - b.z);
	for (const b of list) {
		const dz = b.z - VIEW.z;
		const dist = Math.hypot(b.x - VIEW.x, dz);
		const half = (b.kind === 'round' || b.kind === 'spire' ? Math.min(b.w, b.d) * 0.55 : b.w / 2);
		const a0 = Math.atan2(b.x - half - VIEW.x, -dz);
		const a1 = Math.atan2(b.x + half - VIEW.x, -dz);
		const top = Math.atan2(b.h + (b.kind === 'spire' ? 30 : 0), dist);
		const x0 = azToX(a0);
		const x1 = Math.max(x0 + 1, azToX(a1));
		const y0 = elToY(top);
		g.fillStyle = 'rgba(0,0,0,1)';
		g.fillRect(x0, y0, x1 - x0, PANO_H - y0);
		// 窓の灯り：小さな点を散らす（反射で縦に伸びるので、点で十分）。倉庫とコンテナには窓がない
		if (!hasWindows(b)) continue;
		const lit = 0.12 + b.seed * 0.3;
		const cols = Math.max(1, Math.round(x1 - x0));
		const rows = Math.max(1, Math.round((PANO_H - y0) / 2));
		for (let c = 0; c < cols; c++) {
			for (let r = 0; r < rows; r++) {
				if (rng() > lit * 0.5) continue;
				const warm = rng() < 0.72;
				g.fillStyle = warm ? 'rgba(255,196,120,1)' : 'rgba(210,228,255,1)';
				g.fillRect(x0 + c, y0 + 1 + r * 2, 1, 1);
			}
		}
		if (b.kind === 'spire') {
			g.fillStyle = 'rgba(255,220,160,1)';
			g.fillRect(x0, y0 + 1, x1 - x0, 2);
		}
	}
	// 岸の灯り：遊歩道の街灯（柱の頂、暖色）とアーチ橋のリブの灯り（白）
	const dot = (x, h, z, color) => {
		const dz = z - VIEW.z;
		g.fillStyle = color;
		g.fillRect(azToX(Math.atan2(x - VIEW.x, -dz)), elToY(Math.atan2(h, Math.hypot(x - VIEW.x, dz))), 1, 1);
	};
	for (const l of lampRow()) dot(l.x, 6.3, l.z, 'rgba(255,190,120,1)');
	for (const l of archLights()) dot(l.x, l.y - LAND_Y, l.z, 'rgba(220,234,255,1)');
	// 1画素の点のままだと、さざ波で引く場所が画素ごとに飛んで、砂嵐のようにちらつく。
	// 横に少し、縦に多めにぼかして、灯りを「にじんだ縦の帯」にしておく
	const soft = document.createElement('canvas');
	soft.width = PANO_W;
	soft.height = PANO_H;
	const sg = soft.getContext('2d');
	sg.filter = 'blur(1.4px)';
	sg.drawImage(cv, 0, 0);
	sg.filter = 'none';
	sg.globalAlpha = 0.5;
	sg.drawImage(cv, 0, -1);
	sg.drawImage(cv, 0, 1);
	const tex = new THREE.CanvasTexture(soft);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = THREE.ClampToEdgeWrapping;
	tex.wrapT = THREE.ClampToEdgeWrapping;
	tex.minFilter = THREE.LinearMipmapLinearFilter;
	tex.generateMipmaps = true;
	return tex;
}

export function createSea(scene, quality) {
	const uSea = uniform(new THREE.Color());
	const uHorizon = uniform(new THREE.Color());
	const uTop = uniform(new THREE.Color());
	const uSunDir = uniform(new THREE.Vector3(0, -1, 0));
	const uMoonDir = uniform(new THREE.Vector3(0, 0.3, -1));
	const uSunVis = uniform(0);
	const uMoonVis = uniform(0);
	const uCity = uniform(1);
	const uAmbientI = uniform(0.3);
	const uSeaQ = uniform(quality.sea);
	const uWind = uniform(0.3);
	const ripple = rippleNormalTexture();
	const pano = skylinePanorama();

	const mat = new THREE.MeshBasicNodeMaterial();
	mat.colorNode = Fn(() => {
		const p = positionWorld;
		const toCam = cameraPosition.sub(p);
		const dist = length(toCam.xz);
		const V = normalize(toCam);
		const t = time;
		const windK = uWind.mul(0.8).add(0.6);

		// 長いうねりの傾き
		const dx = float(0).toVar();
		const dz = float(0).toVar();
		for (const [[ax, az], len, amp, speed] of SWELL) {
			const L = Math.hypot(ax, az);
			const k = (Math.PI * 2) / len;
			const d = vec2(ax / L, az / L);
			const fade = float(1).sub(smoothstep(len * 8, len * 50, dist));
			const phase = dot(d, p.xz).mul(k).add(t.mul(speed));
			const slope = cos(phase).mul(amp * k).mul(fade).mul(windK);
			dx.addAssign(slope.mul(d.x));
			dz.addAssign(slope.mul(d.y));
		}
		// さざ波：大きさの違う3枚の模様を、別の向きへ流して重ねる（遠くはミップマップで自然に平らに）
		// 同じ模様のくり返しが格子に見えないよう、3枚とも向きと大きさを半端にずらす
		const rot = (a, s) => vec2(p.x.mul(Math.cos(a)).sub(p.z.mul(Math.sin(a))), p.x.mul(Math.sin(a)).add(p.z.mul(Math.cos(a)))).div(s);
		// 遠くでは、細かい模様がミップマップで消えて、模様の 1 枚ぶんのくり返しだけが格子のように残る。
		// そこで場所ごとに模様をずらす：ゆるやかなノイズで帯に分け、帯ごとに違うずれで引いた 2 枚を混ぜる
		// （ずれの境目でミップマップが乱れないよう、引き方の細かさはずらす前の座標から決める）
		const band = mx_noise_float(p.xz.mul(0.0075)).mul(0.5).add(0.5);
		const untiled = (uv, bands) => {
			const l = band.mul(bands);
			const ia = floor(l);
			const gx = dFdx(uv), gy = dFdy(uv);
			const a = texture(ripple, uv.add(sin(vec2(3, 7).mul(ia)))).grad(gx, gy).xy;
			const b = texture(ripple, uv.add(sin(vec2(3, 7).mul(ia.add(1))))).grad(gx, gy).xy;
			// 2 枚を混ぜると波が少し平らになるので、そのぶん戻す
			return mix(a, b, smoothstep(0.2, 0.8, fract(l))).mul(2).sub(1).mul(1.25);
		};
		const n0 = untiled(rot(1.13, 61.7).add(vec2(0.006, -0.004).mul(t)), 3);
		const n1 = untiled(rot(-0.37, 17.3).add(vec2(0.021, 0.008).mul(t)), 9);
		const n2 = texture(ripple, rot(0.61, 5.7).add(vec2(-0.034, 0.026).mul(t))).xy.mul(2).sub(1);
		const near = float(1).sub(smoothstep(250, 1600, dist));
		// 傾きは小さめ（本物の海面の傾きは 0.1〜0.2 ほど）。大きすぎると映り込みが砂嵐になる
		// 遠く（600〜1300 m）はさざ波の傾きを 3 割まで弱める。画素より細かい傾きが映り込みを砂嵐のようにざらつかせるため。
		// 2F の窓から見える海は窓の下の縁で約 640 m、対岸の護岸で約 1325 m なので、この幅で効かせる（600 m より手前は変えない）
		const calm = float(1).sub(smoothstep(600, 1300, dist).mul(0.7));
		const rx = n0.x.mul(0.1).add(n1.x.mul(0.16)).add(n2.x.mul(0.12).mul(near)).mul(windK).mul(calm);
		const rz = n0.y.mul(0.1).add(n1.y.mul(0.16)).add(n2.y.mul(0.12).mul(near)).mul(windK).mul(calm);
		const N = normalize(vec3(dx.negate().add(rx), 1, dz.negate().add(rz)));

		const ndv = clamp(dot(N, V), 0, 1);
		const fresnel = float(0.02).add(pow(float(1).sub(ndv), 5).mul(0.98));
		const R = reflect(V.negate(), N);
		const skyRefl = mix(uHorizon, uTop, smoothstep(0.0, 0.8, R.y)).toVar();

		// 対岸の街の映り込み：反射した向きで、街のシルエットの絵を引く。
		// 水面の灯りは縦に伸びる。横の位置は、さざ波を弱めた面で決め（揺れは小さく）、高さだけ波で大きく揺らす
		const Ns = normalize(vec3(dx.negate().add(rx.mul(0.3)), 1, dz.negate().add(rz.mul(0.3))));
		const Rs = reflect(V.negate(), Ns);
		const az = atan(Rs.x, Rs.z.negate());
		const pu = az.div(Math.PI).add(0.5);
		const pv = R.y.div(PANO_EL);
		const inPano = step(0, pv).mul(step(pv, 1)).mul(step(0.001, pu)).mul(step(pu, 0.999));
		const city = texture(pano, vec2(pu, float(1).sub(pv)));
		const cityA = city.a.mul(inPano).mul(float(1).sub(smoothstep(900, 2400, dist)));
		const day = smoothstep(0.3, 1.0, uAmbientI);
		const cityBody = mix(vec3(0.015, 0.018, 0.03), uHorizon.mul(0.62), day);
		skyRefl.assign(mix(skyRefl, cityBody, cityA.mul(0.85)));
		const cityLamps = city.rgb.mul(cityA).mul(uCity).mul(1.25).mul(step(0.5, uSeaQ));

		const deep = uSea.mul(mix(0.85, 1.1, uAmbientI));
		const reflK = fresnel.mul(0.9).add(0.08);
		const col = mix(deep, skyRefl, reflK).add(cityLamps.mul(reflK.mul(1.2).add(0.1))).toVar();

		// 月と太陽の光の道（画質 1 以上）。さざ波の細かい傾きで、きらきらと砕ける
		const q1 = step(0.5, uSeaQ);
		const sunSpec = pow(max(dot(R, uSunDir), 0), 260).mul(uSunVis).mul(6.0);
		const sunWide = pow(max(dot(R, uSunDir), 0), 24).mul(uSunVis).mul(0.1);
		// 日が低いほど、光の道は茜色に
		const sunCol = mix(vec3(1.0, 0.9, 0.75), vec3(1.0, 0.62, 0.36), smoothstep(0.35, 0.05, uSunDir.y));
		const moonSpec = pow(max(dot(R, uMoonDir), 0), 380).mul(uMoonVis).mul(3.4);
		const moonWide = pow(max(dot(R, uMoonDir), 0), 30).mul(uMoonVis).mul(0.1);
		col.addAssign(sunCol.mul(sunSpec.add(sunWide)).mul(q1));
		col.addAssign(vec3(0.85, 0.9, 1.0).mul(moonSpec.add(moonWide)).mul(q1));

		// 遠くは空の地平線の色にとかす
		const far = smoothstep(1500, SIZE / 2, dist);
		return mix(col, uHorizon.mul(0.95), far);
	})();

	// 海の板は海岸線と川に沿って切る（陸の下に海を敷くと、遠くで深さの精度が足りず陸を突き抜けてちらつく）
	const seaShape = new THREE.Shape(seaOutline().map(([x, z]) => new THREE.Vector2(x, -z)));
	const mesh = new THREE.Mesh(new THREE.ShapeGeometry(seaShape), mat);
	mesh.rotation.x = -Math.PI / 2;
	mesh.position.y = SEA_Y;
	mesh.renderOrder = -5;
	mesh.frustumCulled = false;
	scene.add(mesh);

	return {
		update(dtMs, ctx) {
			const s = ctx.sky;
			setColor(uSea, s.sea);
			setColor(uHorizon, s.skyHorizon);
			setColor(uTop, s.skyTop);
			uAmbientI.value = s.ambientIntensity;
			uCity.value = s.cityLights;
			const c = ctx.celestial;
			if (c) {
				uSunDir.value.copy(c.sunDir);
				uMoonDir.value.copy(c.moonDir);
				// 日や月が稜線に隠れたら、海の光の道も消す
				uSunVis.value = c.sunVis * (c.sunClear ?? 1);
				uMoonVis.value = c.moonVis * (c.moonClear ?? 1);
			}
			if (ctx.weather) uWind.value = ctx.weather.wind.strength;
		},
		setQuality(q) {
			uSeaQ.value = q.sea;
		},
	};
}
