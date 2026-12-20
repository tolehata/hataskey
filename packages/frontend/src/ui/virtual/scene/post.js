/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画面全体の仕上げ。明るい所のにじみ（ブルーム）、レンズフレアと横に伸びる光の筋、
// ピントの合わない所のぼけ（被写界深度）、火の上の陽炎、周辺の色ずれ・減光・粒子感。
// 色は HDR のまま重ねて、最後にトーンマッピングで画面の色に直す。画質の段階で使う効果を選ぶ。

import * as THREE from 'three/webgpu';
import { pass, uniform, vec2, vec3, vec4, float, mix, smoothstep, length, uv, time, sin, cos, rand, fract, max, clamp, screenSize, renderOutput } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { lensflare } from 'three/addons/tsl/display/LensflareNode.js';
import { anamorphic } from 'three/addons/tsl/display/AnamorphicNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { compileQuietly, compilePassQuietly } from '../logic/quiet-compile.js';
import { createPostDraw } from '../world/render-guard.js';
import { mobileBloom } from './mobile-bloom.js';

/**
 * にじみ（bloom）の届く遠さ。three の BloomNode の radius で、5 段のぼかし（画面の 1/2〜1/32）の重みを
 * mix(f, 1.2 - f, radius)（f は 1・0.8・0.6・0.4・0.2）で決める。以前の 0.55 は 5 段をほぼ同じ重みにしていたので、
 * いちばん粗い段（画面の 1/32）のぼけが灯りから海の向こうの街までかかり、対岸がもやっていた（2026-12-09 利用者の指摘）。
 * -0.25 は重みを 1.2・0.9・0.6・0.3・0 にする：いちばん粗い段を使わず、その次も半分にして、灯りのまわりにだけにじませる
 * （重みの合計は 3 のままなので、灯りのすぐまわりの明るさはほぼ保つ）
 */
export const BLOOM_REACH = -0.25;

export function createPost(renderer, scene, camera, quality, mobile = false) {
	// ピント：いつもは火に合わせる。ページを回したときなどに、なめらかに合わせ直す
	const uFocus = uniform(4.7);
	const uFocal = uniform(7.2);
	// ぼけ・光の筋・フレアのぼかし・にじみの広がりは、three では「描き先の画素いくつ分」で決まる。
	// 3D を粗く描くと画面の上で広がってしまうので、描く解像度が元（端末の細かさ）より下がった分だけ縮める
	let pixelScale = 1;
	const BOKEH = 0.62, STREAK = 1.82;
	const uBokeh = uniform(BOKEH);
	const uStreakScale = uniform(STREAK);
	// 陽炎：火の上の画面の位置（0〜1）と大きさ
	const uHaze = uniform(new THREE.Vector2(0.5, 0.45));
	const uHazeSize = uniform(new THREE.Vector2(0.06, 0.12));
	const uHazeOn = uniform(1);
	const uAspect = uniform(1);
	const uBloom = uniform(0.6);
	const uFlare = uniform(0.5);
	// 輪郭を立てる強さ（3D は画面より粗く描いて引き伸ばすので、最後に軽く立てる）
	const uSharpen = uniform(0.15);
	// フレアのぼかしの広がり（UV で同じ広さになるよう、ぼかす解像度に合わせて変える）
	const uFlareDir = uniform(1.25);
	// 後処理の細かさ（0 がふだん、1 は自動調整が苦しいときの一段下）
	let detail = 0;
	// 効果ごとの内部解像度（細かさ 0 / 1）。光の筋は画面に対して、フレアのぼかしはフレア本体（1/4）に対して、
	// にじみは three の作り（画面の 1/2）に対して
	// dofBlur: ぼけの 64 点・16 点のぼかしを描く解像度（three の標準は 1/2）
	const DETAIL = [
		{ streak: 0.25, flareBlur: 0.75, bloom: 0.875, dofBlur: 0.375 },
		{ streak: 0.125, flareBlur: 0.5, bloom: 0.5, dofBlur: 0.25 },
	];

	let focusTarget = 4.7;
	// 今描いている組み立て。{ key, enabled, pp, scenePass, bloomNode, measure, owned }
	let cur = null;
	// 組み直しの番号（裏で組んでいる間に次の変更が来たら、古い方は捨てる）
	let gen = 0;
	let wantKey = null;
	// 裏で組んでいる途中の入れ替え（同じ組み合わせがまた来たら、これを返す）
	let inflight = null;
	const keyOf = q => `${!!q.bloom}|${!!q.lensFlare}|${!!q.dof}`;
	const disposeSet = set => {
		if (!set) return;
		for (const n of set.owned) n.dispose?.();
		set.pp?.dispose?.();
	};

	const direct = () => renderer.render(scene, camera);

	/** 効果の組み合わせ q で、新しい組み立てを作る（まだ描かない） */
	function assemble(q) {
		const owned = [];
		const own = node => { owned.push(node); return node; };
		const set = { key: keyOf(q), enabled: !!q.bloom, draw: direct, pp: null, scenePass: null, bloomNode: null, streak: null, flareBlur: null, measure: null, owned };
		if (!set.enabled) return set;
		const pp = new THREE.PostProcessing(renderer);
		set.pp = pp;
		set.draw = createPostDraw(renderer, () => pp.render(), direct,
			error => console.warn('Post-processing failed, drawing directly', error));
		const scenePass = own(pass(scene, camera));
		set.scenePass = scenePass;
		const tex = scenePass.getTextureNode('output');
		// 輪郭を立てる：明るさだけで、上下左右の 4 点との差を見て、色に掛ける倍率にする（色合いは変えない）。
		// HDR の明るい点（電球など）の周りで差をそのまま足すと値が負になって色が抜けるので、倍率にして幅も抑える
		const texel = vec2(1).div(vec2(screenSize));
		const LUMA = vec3(0.2126, 0.7152, 0.0722);
		const sharpenGain = (p, c) => {
			const l = c.dot(LUMA);
			const n = tex.sample(p.add(vec2(0, texel.y))).rgb.dot(LUMA);
			const s = tex.sample(p.sub(vec2(0, texel.y))).rgb.dot(LUMA);
			const e = tex.sample(p.add(vec2(texel.x, 0))).rgb.dot(LUMA);
			const w = tex.sample(p.sub(vec2(texel.x, 0))).rgb.dot(LUMA);
			const d = l.mul(4).sub(n).sub(s).sub(e).sub(w);
			return clamp(d.mul(uSharpen).div(l.add(0.05)), -0.25, 0.25).add(1);
		};
		const full = q.lensFlare || q.dof;

		let color;
		if (full) {
			// 陽炎（火の上だけ、ゆらゆら）と、画面の端ほど強い色ずれ
			const p = uv();
			const d = p.sub(uHaze).div(uHazeSize);
			const mask = smoothstep(1.0, 0.0, length(d)).mul(uHazeOn);
			const wob = vec2(sin(p.y.mul(90).sub(time.mul(5.5)).add(sin(p.x.mul(40)))), cos(p.y.mul(70).sub(time.mul(4.3))));
			const hp = p.add(wob.mul(0.0022).mul(mask));
			const fromC = hp.sub(0.5);
			const ca = length(fromC).mul(length(fromC)).mul(0.003);
			const r = tex.sample(hp.add(fromC.mul(ca))).r;
			const center = tex.sample(hp);
			const b = tex.sample(hp.sub(fromC.mul(ca))).b;
			color = vec4(vec3(r, center.g, b).mul(sharpenGain(hp, center.rgb)), 1);
			if (q.dof) {
				const dofNode = own(dof(color, scenePass.getViewZNode(), uFocus, uFocal, uBokeh));
				// ぼかしの段だけ、細かさに合わせた解像度にする（ピントの合った所を混ぜる最後の段は元の解像度のまま）。
				// 1 歩の長さ（_invSize）は元の解像度のまま置くので、ぼけの広さは変わらない
				dofNode.setSize = (w, h) => {
					dofNode._invSize.value.set(1 / w, 1 / h);
					dofNode._CoCRT.setSize(w, h);
					dofNode._compositeRT.setSize(w, h);
					const f = DETAIL[detail].dofBlur;
					const bw = Math.max(1, Math.round(w * f)), bh = Math.max(1, Math.round(h * f));
					for (const rt of [dofNode._CoCBlurredRT, dofNode._blur64RT, dofNode._blur16NearRT, dofNode._blur16FarRT]) rt.setSize(bw, bh);
				};
				color = dofNode;
			}
		} else {
			const center = tex.sample(uv());
			color = vec4(center.rgb.mul(sharpenGain(uv(), center.rgb)), 1);
		}

		const compact = mobile && !full;
		const bloomPass = own(compact ? mobileBloom(tex) : bloom(color, 0.6, BLOOM_REACH, 0.92));
		set.bloomNode = bloomPass;
		// にじみの内部解像度：three は画面の 1/2 で描く。細かさ 1 ではその半分（1/4）にする
		const bloomSetSize = bloomPass.setSize.bind(bloomPass);
		// 広がりは各段のぼかしの 1 テクセルで決まるので、解像度を下げた分（pixelScale と細かさ）だけ 1 歩を縮めて同じ広さにする
		bloomPass.setSize = (w, h) => {
			const f = DETAIL[detail].bloom;
			bloomSetSize(Math.max(2, Math.round(w * f)), Math.max(2, Math.round(h * f)));
			if (!compact) for (const m of bloomPass._separableBlurMaterials) m.invSize.value.multiplyScalar(pixelScale * f);
		};
		let out = color.rgb.add(bloomPass.rgb);

		if (q.lensFlare) {
			const flare = own(lensflare(bloomPass, {
				ghostTint: vec3(1.0, 0.78, 0.55),
				threshold: float(0.8),
				ghostSamples: float(4),
				ghostSpacing: float(0.18),
				ghostAttenuationFactor: float(34),
			}));
			// フレア本体（画面の 1/4）の描き先をそのままぼかす（全解像度に写してからぼかさない）。
			// 広がりは以前（全解像度で 5 テクセル）と同じ UV の広さになるよう uFlareDir で合わせる
			const flareBlur = own(gaussianBlur(flare.getTextureNode(), uFlareDir, 4));
			set.flareBlur = flareBlur;
			out = out.add(flareBlur.rgb.mul(uFlare));
			// 横に伸びる光の筋（シネマ用レンズのような）。筋の長さは入力のテクセルで決まるので、低い解像度で描いても同じ
			const streak = own(anamorphic(color, 2.1, uStreakScale, 16));
			// three の筋は既定で青（0.1, 0, 1）に染まり、すぐ下の暖色と合わさって紫の筋になっていた。色は暖色だけにし、
			// 強さは紫だったころのいちばん強い成分（0.36 × 0.35）にそろえる（仕様：強い光だけに、控えめに）
			streak.colorNode = vec3(0.36);
			set.streak = streak;
			out = out.add(streak.rgb.mul(vec3(1.0, 0.62, 0.36)).mul(0.35));
		}

		// 周辺減光・暖かい色味・ほんのわずかな粒子感
		const fromCenter = uv().sub(0.5).mul(vec2(uAspect, 1));
		const vig = mix(float(1), float(0.62), smoothstep(0.32, 0.95, length(fromCenter)));
		let graded = out.mul(vig).mul(vec3(1.03, 1.0, 0.95));
		if (full) {
			const grain = rand(fract(uv().mul(vec2(1.0, 1.7)).add(fract(time.mul(0.37))))).sub(0.5).mul(0.05);
			graded = graded.mul(grain.add(1));
		}
		pp.outputNode = vec4(max(graded, vec3(0)), 1);
		pp.needsUpdate = true;
		// 明るさを測る枝（小さなUI 仕様 5.5）：画面と同じ最後の色に、PostProcessing と同じ変換（トーンマップと色空間）をかけたもの。
		// 小さな描き先に描いて読むので、画面の出力（pp.outputNode）はそのまま
		set.measure = renderOutput(pp.outputNode, renderer.toneMapping, renderer.outputColorSpace);
		applyDetail(set);
		return set;
	}

	/** 細かさに合わせて、効果ごとの内部解像度を変える（組み直さない） */
	function applyDetail(set) {
		const d = DETAIL[detail];
		if (set.streak) set.streak.resolutionScale = d.streak;
		if (set.flareBlur) set.flareBlur.resolutionScale = d.flareBlur;
		// フレア本体は画面の 1/4。以前は全解像度で 5 テクセルずつずらしていたので、UV で同じ広さにするには 5/4。
		// ぼかす解像度を下げると 1 テクセルが広くなるので、その分ずらしを小さくする
		uFlareDir.value = 1.25 * pixelScale * d.flareBlur;
		uBokeh.value = BOKEH * pixelScale;
		uStreakScale.value = STREAK * pixelScale;
	}

	/**
	 * 組み立てを入れ替える。新しい方は裏でコンパイルし終えてから入れ替え、それまでは今の方で描く
	 * （画質を切り替えても固まらないように）
	 */
	async function rebuild(q, my) {
		wantKey = keyOf(q);
		const next = assemble(q);
		try {
			// 影や途中の描き込みはコンパイルの間に描かせず、描き先の差し替えもすぐ戻す
			// （裏で作りかけの設定を、今の方の描き込みが使ってしまうため。quiet-compile.js）
			if (next.scenePass) await compilePassQuietly(renderer, next.scenePass);
			else await compileQuietly(renderer, () => renderer.compileAsync(scene, camera));
		} catch (e) {
			console.warn('Failed to compile the post-processing', e);
		}
		if (my !== gen) { disposeSet(next); return; }
		const old = cur;
		cur = next;
		wantKey = null;
		inflight = null;
		disposeSet(old);
	}

	cur = assemble(quality);

	return {
		get enabled() { return cur.enabled; },
		/** 明るさを測る枝（後処理を使わない段では null）。組み直すと新しいものに替わる */
		get measureNode() { return cur.measure; },
		/** ピントを合わせる距離（m）。急に変えず、なめらかに合わせ直す */
		focusOn(meters) { focusTarget = meters; },
		setHaze(screenX, screenY, w, h, on = true) {
			uHaze.value.set(screenX, screenY);
			uHazeSize.value.set(w, h);
			uHazeOn.value = on ? 1 : 0;
		},
		update(dtMs, aspect, night) {
			uAspect.value = aspect;
			uFocus.value += (focusTarget - uFocus.value) * Math.min(1, dtMs / 450);
			// 夜ほどにじみとフレアを強く、昼は控えめに
			uBloom.value = 0.29 + 0.19 * night;
			if (cur.bloomNode) cur.bloomNode.strength.value = uBloom.value;
			uFlare.value = 0.05 + 0.12 * night;
		},
		render() {
			cur.draw();
		},
		/**
		 * 使う効果（にじみ・フレア・ぼけ）が変わったときだけ組み直す（裏でコンパイルしてから入れ替える）。
		 * 解像度や粒の量などでは組み直さない
		 * @returns {Promise<void>} 入れ替えが済んだら解決する
		 */
		/**
		 * 3D を描く解像度の、元（端末の細かさ × 段階の割合）に対する比。上限や自動調整で粗く描いても、
		 * ぼけ・光の筋・フレア・にじみが画面の上で同じ広さになるよう、広がりの数値を縮める
		 */
		setPixelScale(f) {
			pixelScale = f;
			applyDetail(cur);
		},
		/** 後処理の細かさ（0 がふだん、1 は一段下）。組み直さずに、効果の内部解像度だけ変える */
		setDetail(level) {
			detail = level ? 1 : 0;
			applyDetail(cur);
		},
		get detail() { return detail; },
		/** 景色を、いま使っている描き先の形でコンパイルする（後から足した物を、初めて描くときに止まらないように） */
		compileScene() {
			if (cur.scenePass) return compilePassQuietly(renderer, cur.scenePass);
			return compileQuietly(renderer, () => renderer.compileAsync(scene, camera));
		},
		/** 輪郭を立てる強さ（確認用に外から変えられる） */
		get sharpen() { return uSharpen.value; },
		set sharpen(v) { uSharpen.value = v; },
		setQuality(q) {
			if (keyOf(q) === (wantKey ?? cur.key)) return inflight ?? Promise.resolve();
			const my = ++gen;
			inflight = rebuild(q, my);
			return inflight;
		},
	};
}
