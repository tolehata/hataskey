/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 一緒に火を囲む人の姿。座面に丸いアイコンが座り、ゆっくり呼吸するように上下する。
// 来たとき：床に光の輪が広がり、椅子が下から伸び、アイコンがふわっと座る（約 1.2 秒）。帰るときは逆の順。
// 手を振ると、アイコンが左右に揺れ、手の絵が浮かぶ。

import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, length, smoothstep, float, vec3, color, texture, mix, clamp, abs } from 'three/tsl';
import { flicker } from '../logic/flicker.js';
import { SEATS, seatYaw } from '../logic/seats.js';
import { makeChair } from './chair.js';

const ARRIVE_MS = 1200;
const AVATAR_SIZE = 0.3;
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg = (t, a, b) => smooth((t - a) / (b - a));

/** アバターの絵（本物では本人のアバターを丸く切り抜く。モックでは色と模様から作る） */
export function drawAvatar(person, size = 256, canvas = null) {
	const c = canvas ?? document.createElement('canvas');
	c.width = c.height = size;
	const g = c.getContext('2d');
	g.clearRect(0, 0, size, size);
	const r = size / 2;
	g.save();
	g.beginPath();
	g.arc(r, r, r - 6, 0, Math.PI * 2);
	g.clip();
	const bg = g.createLinearGradient(0, 0, size, size);
	bg.addColorStop(0, `hsl(${person.hue} 70% 68%)`);
	bg.addColorStop(1, `hsl(${(person.hue + 40) % 360} 55% 38%)`);
	g.fillStyle = bg;
	g.fillRect(0, 0, size, size);
	g.fillStyle = 'rgba(255,255,255,.9)';
	g.strokeStyle = 'rgba(255,255,255,.9)';
	g.lineCap = 'round';
	g.lineWidth = size * 0.035;
	switch (person.motif) {
		case 0: // やわらかい顔
			g.beginPath(); g.arc(r - size * 0.12, r - size * 0.04, size * 0.035, 0, Math.PI * 2); g.fill();
			g.beginPath(); g.arc(r + size * 0.12, r - size * 0.04, size * 0.035, 0, Math.PI * 2); g.fill();
			g.beginPath(); g.arc(r, r + size * 0.06, size * 0.12, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
			break;
		case 1: // 夕日と波
			g.beginPath(); g.arc(r, r + size * 0.04, size * 0.18, Math.PI, 0); g.fill();
			for (let i = 0; i < 3; i++) {
				g.beginPath();
				g.moveTo(r - size * 0.3, r + size * (0.12 + i * 0.09));
				g.bezierCurveTo(r - size * 0.1, r + size * (0.07 + i * 0.09), r + size * 0.1, r + size * (0.17 + i * 0.09), r + size * 0.3, r + size * (0.12 + i * 0.09));
				g.stroke();
			}
			break;
		case 2: // 葉
			g.beginPath();
			g.moveTo(r - size * 0.2, r + size * 0.2);
			g.quadraticCurveTo(r - size * 0.2, r - size * 0.22, r + size * 0.22, r - size * 0.22);
			g.quadraticCurveTo(r + size * 0.22, r + size * 0.2, r - size * 0.2, r + size * 0.2);
			g.fill();
			g.strokeStyle = `hsl(${person.hue} 55% 40%)`;
			g.beginPath(); g.moveTo(r - size * 0.16, r + size * 0.16); g.lineTo(r + size * 0.14, r - size * 0.14); g.stroke();
			break;
		default: // ねこ
			g.beginPath();
			g.moveTo(r - size * 0.22, r - size * 0.02);
			g.lineTo(r - size * 0.17, r - size * 0.26);
			g.lineTo(r - size * 0.04, r - size * 0.12);
			g.lineTo(r + size * 0.04, r - size * 0.12);
			g.lineTo(r + size * 0.17, r - size * 0.26);
			g.lineTo(r + size * 0.22, r - size * 0.02);
			g.arc(r, r + size * 0.02, size * 0.22, 0, Math.PI);
			g.closePath();
			g.fill();
			g.fillStyle = `hsl(${person.hue} 50% 30%)`;
			g.beginPath(); g.arc(r - size * 0.08, r, size * 0.025, 0, Math.PI * 2); g.fill();
			g.beginPath(); g.arc(r + size * 0.08, r, size * 0.025, 0, Math.PI * 2); g.fill();
	}
	// 本物のアバターの絵があれば、同じ丸の中に、短い辺に合わせて真ん中を切り抜いて描く（無ければ上の作った顔のまま）
	if (person.image) {
		const im = person.image;
		const k = size / Math.min(im.naturalWidth || size, im.naturalHeight || size);
		const w = (im.naturalWidth || size) * k;
		const h = (im.naturalHeight || size) * k;
		g.clearRect(0, 0, size, size);
		g.drawImage(im, (size - w) / 2, (size - h) / 2, w, h);
	}
	// 絵の中央の色はそのまま残し、曲面が光を拾う外周を描き込んでおく。
	const shade = g.createRadialGradient(r, r * 0.91, r * 0.58, r, r, r);
	shade.addColorStop(0, 'rgba(12,13,18,0)');
	shade.addColorStop(0.76, 'rgba(14,16,24,.11)');
	shade.addColorStop(1, 'rgba(20,17,16,.34)');
	g.fillStyle = shade;
	g.fillRect(0, 0, size, size);
	const glint = g.createLinearGradient(0, r * 0.04, 0, r * 0.67);
	glint.addColorStop(0, 'rgba(253,245,230,.36)');
	glint.addColorStop(1, 'rgba(240,246,255,0)');
	g.fillStyle = glint;
	g.beginPath();
	g.ellipse(r * 0.94, r * 0.467, r * 0.693, r * 0.36, -0.14, 0, Math.PI * 2);
	g.fill();
	g.restore();
	const rim = g.createLinearGradient(0, 0, r, size);
	rim.addColorStop(0, '#edeff6');
	rim.addColorStop(0.37, '#96816c');
	rim.addColorStop(0.68, '#ffdfae');
	rim.addColorStop(1, '#755337');
	g.beginPath();
	g.arc(r, r, r - 6, 0, Math.PI * 2);
	g.lineWidth = size * 0.024;
	g.strokeStyle = rim;
	g.stroke();
	return c;
}

/** 本人の絵を保ちながら、1F は焚き火、2F は読書灯の側に暖かな縁取りを出す。 */
export function avatarLight(tex, dim, warmth, muted, side) {
	const p = uv().sub(0.5).mul(2);
	const radius2 = p.dot(p);
	const facing = p.x.mul(side).add(p.y.mul(0.31));
	const falloff = smoothstep(-0.39, 0.93, facing);
	const rim = smoothstep(0.71, 0.969, radius2);
	const amber = vec3(1.0, 0.453, 0.131);
	const light = vec3(0.173, 0.086, 0.023).mul(falloff).sub(vec3(0.039, 0.052, 0.095));
	const body = tex.rgb.mul(dim).mul(light.mul(warmth).add(1));
	const highlight = amber.mul(falloff).mul(warmth).add(vec3(0.086, 0.127, 0.191).mul(dim));
	const c = body.add(highlight.mul(rim).mul(0.67));
	return mix(c, vec3(c.dot(vec3(0.3, 0.59, 0.11))), muted.mul(0.7));
}

function emojiTexture(ch) {
	const c = document.createElement('canvas');
	c.width = c.height = 128;
	const g = c.getContext('2d');
	g.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.fillText(ch, 64, 70);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}

export function createPresence(scene, { fixedChairs }) {
	const uDim = uniform(1);
	const uWarm = uniform(0);
	const handTex = emojiTexture('👋');

	const slots = SEATS.map((seat, i) => {
		const fixed = fixedChairs.find(f => f.seat.id === seat.id);
		let chair;
		if (fixed) chair = fixed.chair;
		else {
			chair = makeChair({ lowBack: seat.lowBack, pillow: i });
			chair.group.position.set(seat.x, 0, seat.z);
			chair.group.rotation.y = seatYaw(seat);
			chair.setGrow(0);
			scene.add(chair.group);
		}
		// 床に広がる光の輪
		const uRing = uniform(0);
		const uRingR = uniform(0.2);
		const ringMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
		ringMat.colorNode = mix(color('#9fe8ff'), color('#ffcf8a'), float(0.45)).mul(2.2);
		ringMat.opacityNode = Fn(() => {
			const d = length(uv().sub(0.5)).mul(2);
			const band = smoothstep(0.1, 0.0, abs(d.sub(uRingR))).mul(0.9).add(smoothstep(uRingR, 0.0, d).mul(0.18));
			return clamp(band, 0, 1).mul(uRing);
		})();
		const ring = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), ringMat);
		ring.rotation.x = -Math.PI / 2;
		ring.position.set(seat.x, 0.03, seat.z);
		ring.renderOrder = 2;
		ring.visible = false;
		scene.add(ring);

		// アイコン
		const uAlpha = uniform(0);
		const uMuted = uniform(0);
		const avMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
		const avCanvas = document.createElement('canvas');
		avCanvas.width = avCanvas.height = 256;
		const avTex = new THREE.CanvasTexture(avCanvas);
		avTex.colorSpace = THREE.SRGBColorSpace;
		const tex = texture(avTex);
		avMat.colorNode = avatarLight(tex, uDim, uWarm, uMuted, seat.x < 0 ? 1 : -1);
		avMat.opacityNode = tex.a.mul(uAlpha).mul(mix(float(1), float(0.4), uMuted));
		const avatar = new THREE.Sprite(avMat);
		avatar.scale.setScalar(AVATAR_SIZE);
		avatar.renderOrder = 10;
		avatar.visible = false;
		avatar.userData.seatIndex = i;
		scene.add(avatar);

		// 手の絵
		const handMat = new THREE.SpriteNodeMaterial({ map: handTex, transparent: true, depthWrite: false });
		const uHand = uniform(0);
		handMat.opacityNode = texture(handTex).a.mul(uHand);
		const hand = new THREE.Sprite(handMat);
		hand.scale.setScalar(0.18);
		hand.renderOrder = 11;
		hand.visible = false;
		scene.add(hand);

		const seatWorld = chair.seatTop.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(seatYaw(seat))).add(new THREE.Vector3(seat.x, 0, seat.z));
		return {
			seat, chair, fixed: !!fixed, ring, uRing, uRingR, avatar, avMat, avTex, avCanvas, uAlpha, uMuted, hand, uHand,
			seatWorld, state: 'empty', t: 0, waveT: -1, phase: Math.random() * 6, person: null,
		};
	});

	const tmp = new THREE.Vector3();

	return {
		/** 来る・帰る途中の席がある（椅子が伸び縮みして、影の形が変わっている） */
		get moving() { return slots.some(s => s.state === 'arriving' || s.state === 'leaving'); },
		/** 押せるアイコン */
		get pickTargets() {
			return slots.filter(s => s.state === 'here' || s.state === 'arriving').map(s => s.avatar);
		},
		join(person, index) {
			const s = slots[index];
			s.person = person;
			drawAvatar(person, 256, s.avCanvas);
			s.avTex.needsUpdate = true;
			s.state = 'arriving';
			s.t = 0;
			s.uMuted.value = 0;
		},
		/** 座っている人の顔を描き直す（あとから本物のアバターの絵が届いたとき。来る動きは繰り返さない） */
		refresh(index, person) {
			const s = slots[index];
			if (s.state === 'empty' || s.state === 'leaving') return;
			s.person = person;
			drawAvatar(person, 256, s.avCanvas);
			s.avTex.needsUpdate = true;
		},
		leave(index) {
			const s = slots[index];
			if (s.state === 'empty') return;
			s.state = 'leaving';
			s.t = ARRIVE_MS;
		},
		wave(index) {
			const s = slots[index];
			if (s.state === 'here') s.waveT = 0;
		},
		setMuted(index, muted) {
			slots[index].uMuted.value = muted ? 1 : 0;
		},
		personAt(index) {
			return slots[index].person;
		},
		/** ふきだしを出す位置（アイコンの頭の上、世界の座標） */
		anchor(index, out) {
			const s = slots[index];
			return out.copy(s.avatar.position).add(tmp.set(0, AVATAR_SIZE * 0.62, 0));
		},
		isVisible(index) {
			const s = slots[index];
			return s.state === 'here' || s.state === 'arriving';
		},
		update(dtMs, ctx) {
			const night = 1 - ctx.sky.capsuleDay;
			uDim.value = 0.62 + 0.38 * ctx.sky.capsuleDay + 0.12 * night * (ctx.sky.fireGlow ?? 0);
			uWarm.value = night * (ctx.sky.fireGlow ?? 1) * flicker(ctx.timeSec);
			for (const s of slots) {
				if (s.state === 'empty') continue;
				if (s.state === 'arriving') {
					s.t += dtMs;
					if (s.t >= ARRIVE_MS) {
						s.t = ARRIVE_MS;
						s.state = 'here';
					}
				} else if (s.state === 'leaving') {
					s.t -= dtMs;
					if (s.t <= 0) {
						s.t = 0;
						s.state = 'empty';
						s.person = null;
						s.waveT = -1;
						s.hand.visible = false;
						s.avMat.rotation = 0;
					}
				}
				const t = s.t / ARRIVE_MS;
				// 光の輪 → 椅子 → アイコンの順に
				const ringP = seg(t, 0, 0.45);
				s.uRingR.value = 0.15 + 0.75 * ringP;
				s.uRing.value = Math.sin(Math.min(1, t / 0.75) * Math.PI) * 0.9;
				s.ring.visible = s.uRing.value > 0.01;
				if (!s.fixed) s.chair.setGrow(seg(t, 0.12, 0.7));
				const av = seg(t, 0.5, 1);
				s.chair.setSeated(av * av);
				s.uAlpha.value = av;
				s.avatar.visible = av > 0.001;
				const bob = Math.sin(ctx.timeSec * 1.05 + s.phase) * 0.008;
				s.avatar.position.copy(s.seatWorld).add(tmp.set(0, AVATAR_SIZE * 0.5 + 0.01 + (1 - av) * 0.22 + bob, 0));
				s.avatar.scale.setScalar(AVATAR_SIZE * (0.7 + 0.3 * av));
				// 手を振る
				if (s.waveT >= 0) {
					s.waveT += dtMs;
					const w = s.waveT / 1600;
					s.avMat.rotation = Math.sin(w * Math.PI * 2 * 2.5) * 0.22 * (1 - w);
					s.hand.visible = true;
					s.uHand.value = Math.sin(Math.min(1, w) * Math.PI);
					s.hand.position.copy(s.avatar.position).add(tmp.set(0.16, 0.16 + w * 0.22, 0));
					s.hand.material.rotation = Math.sin(w * Math.PI * 2 * 3) * 0.35;
					if (w >= 1) {
						s.waveT = -1;
						s.avMat.rotation = 0;
						s.hand.visible = false;
					}
				}
			}
		},
		setQuality() {},
	};
}
