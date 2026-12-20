/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 短い音（はぜる音・カモメ・汽笛・カエル・虫）を鳴らす（設計書 6.4）。
// 鳴らせる形（AudioBuffer）に戻して持ち、鳴らすたびに AudioBufferSourceNode → GainNode → StereoPannerNode。

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} out
 */
export function createShotPlayer(ctx, out) {
	const buffers = new Map();
	const active = new Set();
	return {
		/** 落とした中身を鳴らせる形に戻して持つ。 */
		async load(id, blob) {
			buffers.set(id, await ctx.decodeAudioData(await blob.arrayBuffer()));
		},
		/** まだ戻していない id は黙って飛ばす。 */
		play(id, gain, pan) {
			const buffer = buffers.get(id);
			if (!buffer) return;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const level = ctx.createGain();
			level.gain.value = gain;
			const side = ctx.createStereoPanner();
			side.pan.value = Math.max(-1, Math.min(1, pan));
			source.connect(level).connect(side).connect(out);
			active.add(source);
			source.onended = () => {
				active.delete(source);
				side.disconnect();
			};
			source.start();
		},
		/** 庭園に移ったあと、前の景色の汽笛や火のはぜる音を残さない。 */
		stop() {
			for (const source of active) source.stop();
			active.clear();
		},
		has(id) {
			return buffers.has(id);
		},
	};
}
