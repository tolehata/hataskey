/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// いつも火のそばにいるハタキュ。火の手前・右に、錆色のケーブル編みのプフ（丸いクッションの腰掛け）を置き、
// ハタキュの本物の絵を座らせる。胸から上の絵なので、柔らかい天面に少し沈め、切り口は天面が隠す。
// 絵は時刻と天気で替わり（hatakyu.js）、押すと手を振る。メニューで外すと、プフごと沈んで消える。

import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, color, mix, sin, smoothstep, abs, fract, floor, length, positionLocal, mx_noise_float, float, uniform } from 'three/tsl';
import { createSeatedArt } from './seated-art.js';
import { HATAKYU_SEAT, HATAKYU_POSES, hatakyuPose } from '../logic/hatakyu.js';

const POUF_H = 0.31;
const APPEAR_MS = 900;
const WAVE_MS = 3000;
// ハタキュの絵（500×500）は同じ縮尺で描かれているので、板の高さを固める（傘の絵でも体が縮まない）
const FRAME_H = 0.46;

const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg = (t, a, b) => smooth((t - a) / (b - a));

/** プフの形：まん中がふくらんだ円筒。天面はわずかにへこむ（座っている重み） */
function poufGeometry() {
	const pts = [[0, 0.004], [0.19, 0], [0.238, 0.022], [0.258, 0.08], [0.264, 0.155], [0.259, 0.23], [0.24, 0.282], [0.2, 0.304], [0.12, 0.31], [0.04, 0.302], [0, 0.3]];
	const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 72);
	g.computeVertexNormals();
	return g;
}

/** 錆色のケーブル編み：縦に並ぶ縄目、そのあいだの細い畝、毛糸のむら。天面のまん中は座っている所で、少し陰る */
function makeCableKnit() {
	const m = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.95, sheen: 0.85, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffd2b8') });
	m.colorNode = Fn(() => {
		const u = uv();
		const cols = float(16);
		const cx = fract(u.x.mul(cols));
		const side = floor(u.x.mul(cols)).mod(2);
		// 縄目：列の中で左右に寄せ合う 2 本の撚り
		const twist = sin(u.y.mul(38).add(side.mul(3.14159)));
		const rope = smoothstep(0.24, 0.05, abs(cx.sub(0.5).sub(twist.mul(0.16))));
		const rib = smoothstep(0.08, 0.0, abs(cx.sub(0.04)));
		const fuzz = mx_noise_float(positionLocal.mul(70)).mul(0.5).add(0.5);
		const base = color('#a3553a').mul(fuzz.mul(0.08).add(0.92));
		const c = mix(base, color('#c06d4b'), rope.mul(0.55)).toVar();
		c.assign(mix(c, color('#7a3b27'), rib.mul(0.6)));
		const r = length(vec2(positionLocal.x, positionLocal.z));
		const top = smoothstep(0.27, 0.3, positionLocal.y);
		return c.mul(mix(float(1), smoothstep(0.02, 0.17, r).mul(0.35).add(0.65), top));
	})();
	return m;
}

/**
 * @param {THREE.Scene} scene
 * @param {{ fireLight: THREE.PointLight, loadImage: (src: string) => Promise<HTMLImageElement> }} opts
 */
export function createHatakyuSeat(scene, { fireLight, loadImage }) {
	const group = new THREE.Group();
	group.position.set(HATAKYU_SEAT.x, 0, HATAKYU_SEAT.z);
	const body = new THREE.Group();
	group.add(body);
	const pouf = new THREE.Mesh(poufGeometry(), makeCableKnit());
	pouf.castShadow = true;
	pouf.receiveShadow = true;
	body.add(pouf);
	// 足もとの、ぼんやりした接地の影
	const uContact = uniform(1);
	const contactMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
	contactMat.colorNode = color('#000000');
	contactMat.opacityNode = smoothstep(1.0, 0.35, length(uv().sub(0.5).mul(2))).mul(0.5).mul(uContact);
	const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78), contactMat);
	contact.rotation.x = -Math.PI / 2;
	contact.position.y = 0.024;
	contact.renderOrder = 1;
	group.add(contact);
	group.visible = false;
	scene.add(group);

	const seatWorld = new THREE.Vector3(HATAKYU_SEAT.x, POUF_H, HATAKYU_SEAT.z);
	const art = createSeatedArt(scene, { seatWorld, fireLight, height: 0.4, frameH: FRAME_H, sink: 0.03 });

	let shown = false;
	let t = 0;
	let waveLeft = 0;
	let loading = null;
	let checkIn = 0;

	function load() {
		loading ??= Promise.all(HATAKYU_POSES.map(p => loadImage(`/client-assets/hatakyu/${p}.png`))).then(imgs => art.setArt(imgs));
		return loading;
	}
	const poseIndex = name => HATAKYU_POSES.indexOf(name);

	return {
		get pickTargets() { return shown && art.ready ? [art.art] : []; },
		// 画像がまだない間（または取得に失敗したとき）には椅子は伸びない。
		get moving() { return shown && art.ready ? t < APPEAR_MS : t > 0; },
		get shown() { return shown; },
		/** 置く・外す。instant は動きなしで（開いたときにもう座っている）。置くときは絵を読んでから */
		async show(on, { instant = false, wave = !instant } = {}) {
			shown = on;
			if (!on) {
				if (instant) t = 0;
				return;
			}
			await load();
			if (!shown) return;
			if (instant) t = APPEAR_MS;
			if (wave) {
				waveLeft = WAVE_MS;
				art.pose(poseIndex('waving'), { hop: false });
			}
			checkIn = 0;
		},
		/** 手を振る */
		wave() {
			if (!shown || !art.ready) return;
			waveLeft = WAVE_MS;
			art.pose(poseIndex('waving'));
		},
		update(dtMs, ctx) {
			t = shown && art.ready ? Math.min(APPEAR_MS, t + dtMs) : Math.max(0, t - dtMs);
			const k = t / APPEAR_MS;
			const grow = seg(k, 0, 0.55);
			group.visible = grow > 0;
			body.scale.set(0.9 + 0.1 * grow, Math.max(0.0001, grow), 0.9 + 0.1 * grow);
			uContact.value = grow;
			if (art.ready) {
				if (waveLeft > 0) waveLeft -= dtMs;
				// 時刻と天気に合う絵へ（1 秒ごとに見る。手を振っている間は替えない）
				if ((checkIn -= dtMs) <= 0 && waveLeft <= 0) {
					checkIn = 1000;
					art.pose(poseIndex(hatakyuPose({ hour: ctx.hour ?? 12, weather: ctx.weather ?? { kind: 'clear', intensity: 0 } })), { hop: k >= 1 });
				}
			}
			art.update(dtMs, ctx, seg(k, 0.4, 1));
		},
		setQuality() {},
	};
}
