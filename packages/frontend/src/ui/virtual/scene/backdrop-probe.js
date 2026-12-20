/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 画面の明るさを測る（小さなUI 仕様 5.5）。後処理の最後の色を 192×108 の小さな描き先に描き、
// GPU を待たずに読んで、48×27 の明るさの地図にする。0.4 秒ごと。読み終わるまでは前の地図を使う。
// 測る描き込みは post.render() のすぐあとに呼ぶ。景色やにじみの描き込み（コマごとに 1 回）は同じコマの結果を使い回す。
// 描くたびに描き直す途中の絵（RTTNode）は、測る間だけ自動の描き直しを止めて、同じコマの結果を使う。

import * as THREE from 'three/webgpu';
import { createProbeSchedule } from '../logic/probe-schedule.js';
import { downsampleLuma } from '../logic/luminance-map.js';
import { compileQuietly } from '../logic/quiet-compile.js';

/**
 * @param {THREE.WebGPURenderer} renderer
 * @param {{ measureNode: object | null }} post
 * @returns {{ update(dtMs: number, canRead?: boolean): void, dispose(): void, readonly map: { w: number, h: number, lum: Float32Array, at: number } | null }}
 */
export function createBackdropProbe(renderer, post, { w = 192, h = 108, factor = 4 } = {}) {
	const schedule = createProbeSchedule();
	// 1 行 192 × 4 = 768 バイトは 256 の倍数なので、WebGPU の読み取りに行の詰め物が入らない
	const target = new THREE.RenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
	target.texture.colorSpace = THREE.NoColorSpace;
	const webgl = !!renderer.backend?.isWebGLBackend;
	let node = null; // いま描き先の素材を作ってある測る枝
	let quad = null;
	let rtts = []; // 測る枝の中の、描くたびに描き直す途中の絵
	let ready = false;
	let built = 0;
	let map = null;
	let disposed = false;
	const compiling = new Set();

	async function rebuild(next) {
		const my = ++built;
		// 古い枝は組み直しで片づけられるので、すぐ使うのをやめ、読みかけの結果も捨てる
		ready = false;
		schedule.invalidate();
		const old = quad;
		quad = null;
		old?.material.dispose();
		if (!next) { map = null; return; }
		const material = new THREE.NodeMaterial();
		material.fragmentNode = next;
		material.toneMapped = false;
		const q = new THREE.QuadMesh(material);
		const found = findRtts(next);
		compiling.add(material);
		try {
			// 裏でコンパイルする。そのとき途中の絵（にじみ・ぼけ・フレアの途中の描き込み）を描かせない。
			// 描かせると、裏で作りかけの設定を後処理の本体の描き込みが出来上がる前に使ってしまう（quiet-compile.js）
			await compileQuietly(renderer, () => renderer.compileAsync(q, q.camera));
		} catch (e) {
			if (!disposed) {
				console.warn('Failed to compile the brightness probe', e);
				material.dispose();
			}
			return;
		} finally {
			compiling.delete(material);
		}
		if (disposed) return;
		if (my !== built) { material.dispose(); return; }
		schedule.invalidate();
		rtts = found;
		quad = q;
		ready = true;
	}

	/** 枝をたどって RTTNode を集める */
	function findRtts(root) {
		const seen = new Set();
		const out = [];
		const walk = n => {
			if (!n?.isNode || seen.has(n)) return;
			seen.add(n);
			if (n.isRTTNode) out.push(n);
			for (const c of n.getChildren()) walk(c);
		};
		walk(root);
		return out;
	}
	/** fn を呼ぶ間だけ、途中の絵の自動の描き直しを止める */
	function frozen(list, fn) {
		const was = list.map(n => n.autoUpdate);
		for (const n of list) { n.autoUpdate = false; n.textureNeedsUpdate = false; }
		try { return fn(); } finally { list.forEach((n, i) => { n.autoUpdate = was[i]; }); }
	}

	/** WebGL は下の行から読めるので、上の行からに並べ直す */
	function flipRows(px) {
		const row = w * 4;
		const out = new Uint8Array(px.length);
		for (let y = 0; y < h; y++) out.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
		return out;
	}

	/** 測る枝を小さな描き先に 1 回描く */
	function draw() {
		const prev = renderer.getRenderTarget();
		renderer.setRenderTarget(target);
		try {
			frozen(rtts, () => quad.render(renderer));
		} finally {
			renderer.setRenderTarget(prev);
		}
	}

	return {
		update(dtMs, canRead = true) {
			if (disposed) return;
			const next = post.measureNode;
			if (next !== node) { node = next; rebuild(next); }
			if (!ready || !schedule.update(dtMs, canRead)) return;
			const token = schedule.begin();
			draw();
			renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h).then(px => {
				if (!schedule.finish(token)) return;
				const m = downsampleLuma(webgl ? flipRows(px) : px, w, h, factor);
				map = { ...m, at: performance.now() };
			}, e => {
				if (schedule.finish(token)) console.warn('Failed to read the brightness', e);
			});
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			ready = false;
			// 読み込み中に画面を閉じたら、遅れて届く GPU の応答は使わない。
			schedule.invalidate();
			for (const material of compiling) material.dispose();
			compiling.clear();
			quad?.material.dispose();
			target.dispose();
			node = quad = map = null;
			rtts = [];
		},
		get map() { return map; },
		/** 確認用：重さを測るために、読み取らずに 1 回だけ描く */
		drawOnce() { if (ready) draw(); return ready; },
		/** 確認用：素材ができているか・読み取りの途中か */
		get state() { return { ready, busy: schedule.busy, hasNode: !!node }; },
	};
}
