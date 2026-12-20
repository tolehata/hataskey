/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HalfFloatType, NodeMaterial, NodeUpdateType, QuadMesh, RenderTarget, RendererUtils, TempNode, Vector2 } from 'three/webgpu';
import { clamp, luminance, nodeObject, passTexture, smoothstep, texture, uniform, uv, vec2, vec4 } from 'three/tsl';

// タイル式の GPU で、ぼかすたびに画面全体を読み書きしないようにする。
// 明部と、少し広い範囲を平均した像だけを持つ。中距離と遠いにじみは同じ像から取る。
// 明るい細線を低解像度で直接拾うと点滅するので、最初から 4 点で平均する。
function taps(image, step, filter = x => x) {
	const pixel = uv();
	const a = filter(image.sample(pixel.add(step)).rgb);
	const b = filter(image.sample(pixel.sub(step)).rgb);
	const opposite = vec2(step.x, step.y.negate());
	const c = filter(image.sample(pixel.add(opposite)).rgb);
	const d = filter(image.sample(pixel.sub(opposite)).rgb);
	return a.add(b).add(c.add(d)).mul(0.25);
}

export class MobileBloom extends TempNode {
	static get type() { return 'MobileBloom'; }

	constructor(input, garden) {
		super('vec4');
		this.input = input;
		this.garden = garden;
		this.strength = uniform(garden ? 0.327 : 0.6);
		this.radius = uniform(garden ? 0.06 : -0.25);
		this._size = new Vector2();
		this._quad = new QuadMesh();
		this._targets = Array.from({ length: 3 }, () => new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }));
		this._materials = this._targets.map(() => new NodeMaterial());
		this._output = passTexture(this, this._targets[2].texture);
		this._texel = uniform(new Vector2());
		this.updateBeforeType = NodeUpdateType.FRAME;
	}

	setup(builder) {
		const bright = color => {
			const rgb = this.garden ? clamp(color, 0, 2.4) : color;
			const weight = this.garden ? smoothstep(0.405, 0.975, luminance(rgb)) : smoothstep(0.92, 0.93, luminance(rgb));
			return rgb.mul(weight);
		};
		const [fine, mid] = this._targets.map(t => texture(t.texture));
		const dx = this._texel;
		const near = taps(fine, dx.mul(0.59)).add(fine.rgb).mul(0.5);
		// 斜めの四点だけでは細い街灯のにじみが四つに割れる。中央にも
		// 重みを残し、解像度の段差や急な明滅を和らげる。
		const far = taps(mid, dx.mul(4.85)).mul(0.8).add(mid.rgb.mul(0.2));
		const spread = this.radius.mul(0.86);
		const images = [
			taps(this.input, dx.mul(0.235), bright),
			taps(fine, dx.mul(1.05)),
			near.mul(spread.oneMinus().add(0.11)).add(taps(mid, dx.mul(2.05)).mul(0.93))
				.add(far.mul(spread.add(0.96))).mul(this.strength),
		];
		for (let i = 0; i < images.length; i++) {
			const material = this._materials[i];
			material.name = 'mobile glow ' + i;
			material.fragmentNode = vec4(images[i], 1).context(builder.getSharedContext());
			material.needsUpdate = true;
		}
		return this._output;
	}

	setSize(width, height) {
		const factor = Math.min(0.34, 470 / Math.max(1, width, height));
		const w = Math.max(2, Math.round(width * factor));
		const h = Math.max(2, Math.round(height * factor));
		if (w === this._targets[0].width && h === this._targets[0].height) return;
		this._texel.value.set(1 / w, 1 / h);
		this._targets[0].setSize(w, h);
		this._targets[1].setSize(Math.ceil(w / 4), Math.ceil(h / 4));
		this._targets[2].setSize(w, h);
	}

	updateBefore({ renderer }) {
		const size = renderer.getDrawingBufferSize(this._size);
		this.setSize(size.width, size.height);
		this._state = RendererUtils.resetRendererState(renderer, this._state);
		try {
			for (let i = 0; i < this._targets.length; i++) {
				this._quad.material = this._materials[i];
				renderer.setRenderTarget(this._targets[i]);
				this._quad.render(renderer);
			}
		} finally {
			RendererUtils.restoreRendererState(renderer, this._state);
		}
	}

	dispose() {
		for (const target of this._targets) target.dispose();
		for (const material of this._materials) material.dispose();
	}
}

export const mobileBloom = (input, garden = false) => nodeObject(new MobileBloom(input, garden));
