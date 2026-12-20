/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { compilePassQuietly, compileQuietly } from '../../logic/quiet-compile.js';
import { createPostDraw } from '../../world/render-guard.js';
import { createLens } from './lens.js';
import { mobileBloom } from '../mobile-bloom.js';
import * as THREE from 'three/webgpu';
import { pass, clamp, vec2, vec3, vec4, float, mix, smoothstep, length, uv, rand, max, dot, screenSize, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

// 画質は同じオブジェクトに上書きされるので、使用中・準備中の効果だけを値で控える。
// 新しい描き先は一つずつ準備し、その間も現在の描き先を使う。低画質への復帰は待たせない。
export function createOptics(renderer, scene, camera, quality, closeup, mobile = false) {
	const supported = renderer.backend?.isWebGPUBackend || renderer.backend?.isWebGLBackend;
	const keyOf = q => supported ? (q.bloom ? 1 : 0) | (q.lensFlare ? 2 : 0) | (q.dof ? 4 : 0) : 0;
	const direct = {
		compile: () => compileQuietly(renderer, () => renderer.compileAsync(scene, camera)),
		render: () => renderer.render(scene, camera),
		dispose() {},
	};
	function build(options) {
		// 準備の途中で例外が出ても、そこまでに確保した描き先を手放す。
		const resources = [];
		const own = resource => {
			if (resource) resources.push(resource);
			return resource;
		};
		const dispose = () => {
			for (const resource of resources.splice(0).reverse()) resource.dispose();
		};
		try {
			return { ...buildOptics(renderer, scene, camera, options, closeup, mobile, own), dispose };
		} catch (error) {
			dispose();
			throw error;
		}
	}
	let key = keyOf(quality);
	let current = key ? build({ ...quality }) : direct;
	let wanted = null;
	let pending = null;
	let disposed = false;

	function replace(next, nextKey) {
		const old = current;
		current = next;
		key = nextKey;
		old.dispose();
	}

	async function prepare() {
		try {
			while (wanted) {
				const options = wanted;
				const nextKey = keyOf(options);
				let candidate;
				try {
					candidate = build(options);
					// WebGPU の compileAsync は使用中のシーンにも未完成のパイプラインを
					// 公開する。WebGL 2 でも影の切替と重なると鏡像で準備中のプログラムを
					// 使ってしまう。光源が同じで並列リンクできるときだけ先に組む。
					if (!options.shadowsChanged && renderer.backend?.isWebGLBackend && renderer.backend.parallel) await candidate.compile();
				} catch (error) {
					candidate?.dispose();
					if (wanted === options) wanted = null;
					if (!disposed) console.warn('HATARIA could not prepare post-processing', error);
					continue;
				}
				if (wanted !== options) {
					candidate.dispose();
					continue;
				}
				wanted = null;
				replace(candidate, nextKey);
			}
		} finally {
			pending = null;
		}
	}
	return {
		update: (ctx, frame) => current.update?.(ctx, frame),
		compile: () => current.compile(),
		render: () => current.render(),
		setQuality(q, { shadowsChanged = false, view = camera } = {}) {
			if (disposed) return;
			if (view !== camera) {
				// 光源の組が替わった後は、前の視点を使って描かない。
				camera = view;
				wanted = null;
				if (key) replace(direct, 0);
			}
			const nextKey = keyOf(q);
			if (nextKey === 0 || nextKey === key) {
				wanted = null;
				if (key !== nextKey) replace(direct, 0);
				return;
			}
			if (wanted && keyOf(wanted) === nextKey) return pending;
			wanted = { ...q, shadowsChanged };
			pending ??= Promise.resolve().then(prepare);
			return pending;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			wanted = null;
			current.dispose();
		},
	};
}

// 強い点光源だけを縮小バッファでぼかす。暗部を潰さず、遠景と近景の間の空気を残す。
function buildOptics(renderer, scene, camera, quality, closeup, mobile, own) {
	const exposure = own(new THREE.PostProcessing(renderer));
	// r180 の WebGPU では GTAO とレンズが単一サンプルの深度を読む。
	// MSAA の深度を渡すと WGSL が無効になる。縁は下の色の近傍サンプルでならす。
	const scenePass = own(pass(scene, camera, renderer.backend?.isWebGPUBackend ? { samples: 0 } : {}));
	const image = scenePass.getTextureNode('output');
	// 小さな鏡面反射が1画素だけ飽和しても、縮小・拡散で画面全体へ広げない。
	// BloomNodeの明部抽出パス内で制限する。本体の色はそのまま保ち、描画先も増やさない。
	const highlights = vec4(clamp(image.rgb, 0, 2.4), 1);
	const fringe = !quality.bloom ? null : own(mobile ? mobileBloom(image, true) : bloom(highlights, closeup ? 0.23 : 0.327, 0.39, 0.405));
	if (fringe && !mobile) {
		fringe.smoothWidth.value = 0.57;
		const resize = fringe.setSize.bind(fringe);
		fringe.setSize = (width, height) => {
			const fraction = Math.min(0.67, 830 / Math.max(width, height));
			resize(Math.max(2, Math.ceil(width * fraction)), Math.max(2, Math.ceil(height * fraction)));
		};
	}
	const ellipse = length(uv().sub(0.5).mul(vec2(1.05, 0.94)));
	const vignette = mix(float(1), float(0.77), smoothstep(0.267, 0.76, ellipse));
	// 被写界深度と窓のにじみはシーンの深度を使う。
	const depth = scenePass.getViewZNode().negate();
	// 深度から法線を復元して遮蔽を半解像度で得る。別の法線バッファや追加のシーン描画を使わない。
	const ambient = own(ao(scenePass.getTextureNode('depth'), null, camera));
	// r180 の GTAONode.dispose は生成した 5×5 のノイズを解放しない。
	own(ambient._noiseNode?.value);
	ambient.radius.value = 0.315;
	ambient.thickness.value = 0.34;
	ambient.distanceExponent.value = 1.52;
	ambient.scale.value = 1.43;
	ambient.samples.value = mobile ? 6 : quality.dof ? 16 : 8;
	const resizeShadows = ambient.setSize.bind(ambient);
	ambient.setSize = (width, height) => {
		ambient.resolutionScale = mobile ? Math.min(0.4, 460 / Math.max(width, height)) :
			Math.min(quality.dof ? 0.62 : 0.49, (quality.dof ? 1136 : 800) / Math.max(width, height));
		resizeShadows(width, height);
	};
	const occult = ambient.getTextureNode();
	const flight = uniform(0);
	const lens = quality.lensFlare ? createLens(camera, scenePass.getTextureNode('depth'), mobile) : null;
	const local = float(1).sub(smoothstep(flight.mul(46).add(14),flight.mul(157).add(35),depth));
	const contact = mix(1,occult.r,local.mul(flight.mul(0.21).add(0.43)));
	// 絞りを開いた一眼のように、視点にごく近い葉の縁をなだらかにする。
	const focus = quality.dof ? float(1).sub(smoothstep(1, 3.58, depth)) : float(0);
	const city = smoothstep(28, 174, depth).mul(float(1).sub(smoothstep(480, 1550, depth)));
	const day = uniform(0);
	const glow = fringe ? fringe.rgb.mul(mix(vec3(1.11,0.98,0.86), vec3(0.95),day)) : vec3(0);
	// 窓枠のちらつきを抑え、遠くの光にレンズのにじみを残す。
	const px = vec2(0.63,0.32).div(screenSize).mul(focus.mul(2.65).add(1));
	const aa = image.sample(uv().add(px)).rgb.add(image.sample(uv().sub(px)).rgb)
		.add(image.sample(uv().add(vec2(px.y,px.x.negate()))).rgb)
		.add(image.sample(uv().add(vec2(px.y.negate(),px.x))).rgb);
	const plane = uniform(3.61);
	let source = mix(image.rgb, aa.mul(0.25), city.mul(0.12).add(0.16).add(focus.mul(0.53)));
	if (closeup) {
		// 絞りの円盤内から都市の放射輝度を拾う。人物や犬のシルエットには背景色を入れない。
		// 半解像度で先に周波数を落とす。元の窓を直接サンプリングすると遠い光源が何重にも見える。
		const diffusion = own(gaussianBlur(image,0.825,2));
		diffusion.resolutionScale=0.5;
		const softLight=diffusion.getTextureNode();
		const far = smoothstep(plane.add(0.85),plane.add(6.5),depth);
		const front = float(1).sub(smoothstep(plane.mul(0.46),plane.mul(0.86),depth));
		const blur = max(front,far);
		const radius = blur.mul(screenSize.y).mul(0.0102).div(screenSize);
		let disk = softLight.rgb;
		for(let i=0;i<16;i++) {
			const a = i*2.39996, r = Math.sqrt((i+0.78)/16);
			disk = disk.add(softLight.sample(uv().add(radius.mul(vec2(r*Math.cos(a),r*Math.sin(a))))).rgb);
		}
		source = mix(source,disk.div(17).mul(float(1).sub(far.mul(0.26))),blur);
	}
	const soft = source.mul(contact)
		.mul(local.mul(float(1).sub(day)).mul(0.35).add(1));
	const rgb = soft.add(lens?.color ?? vec3(0)).add(glow.mul(city.mul(0.72).add(1))).mul(vignette);
	// 明るい縁だけを連続的に圧縮する。直接光と水面の反射が重なる
	// 画素でも色相を保ち、画面全体の露出は動かさない。
	const peak = max(rgb.r, max(rgb.g, rgb.b));
	const rolled = mobile ? rgb.div(max(peak.sub(1.24), 0).mul(0.38).add(1)) : rgb;
	const luma = dot(rolled, vec3(0.213, 0.715, 0.072));
	const balance = mix(vec3(0.927, 1.039, 1.093), vec3(1.127, 1.002, 0.865), smoothstep(0.021, 0.62, luma));
	const grain = rand(uv()).sub(0.5).mul(0.043);
	const print = mix(rolled, vec3(luma), 0.029).mul(balance).mul(grain.add(1)).add(vec3(0.00145, 0.0021, 0.0026));
	exposure.outputNode = vec4(max(print, vec3(0)), 1);
	return {
		update(ctx,frame) {
			flight.value=frame.touring;
			// 縦長では同じ半径でも光が横幅の大半を占める。遠景に移るときだけ徐々に広げる。
			if (fringe) {
				const narrow = 1 - THREE.MathUtils.smoothstep(camera.aspect, 0.65, 1.31);
				fringe.radius.value = (0.06 + 0.33 * frame.touring) * (1 - 0.68 * narrow);
				fringe.strength.value = (closeup ? 0.23 : 0.327) * (1 - 0.38 * narrow);
			}
			ambient.radius.value=0.315+flight.value*2.87;
			ambient.thickness.value=0.34+flight.value*2.3;
			lens?.update(ctx,frame);
			plane.value = ctx.focusDistance ?? 3.61;
			const night = THREE.MathUtils.smoothstep(camera.position.y, 245, 800);
			day.value = ctx.sky.capsuleDay * (1 - night);
		},
		compile: () => compilePassQuietly(renderer, scenePass),
		render: createPostDraw(renderer, () => exposure.render(), () => renderer.render(scene, camera),
			error => console.warn('HATARIA post-processing failed, drawing directly', error)),
	};
}
