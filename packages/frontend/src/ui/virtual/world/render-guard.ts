/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 描き込みを包む部品。
 * three の PassNode / PostProcessing は、描き先・MRT・toneMapping などを替えて描き、終わってから戻すが、
 * try/finally がない。中で 1 度でも投げると描き手の描き先が途中のまま残り、仕上げの絵が二度と画面に届かず黒いままになる。
 * そこで描く前の値を控え、投げたときだけ全部戻す（投げないときは three が自分で戻すので触らない）。
 * three は import せず、描き手の形だけを受け取る。warn（失敗が続く間は最初の 1 回だけ呼ぶ）は呼ぶ側が決める。
 */
export interface GuardedRenderer {
	getRenderTarget(): unknown;
	getMRT(): unknown;
	setRenderTarget(target: unknown): void;
	setMRT(mrt: unknown): void;
	toneMapping: number;
	outputColorSpace: string;
	xr: { enabled: boolean };
}

export interface RenderGuard {
	/** fn を呼ぶ。うまくいけば true。投げたら状態を戻して捨て、false を返す（投げ直さない） */
	run(fn: () => void): boolean;
}

export function createRenderGuard(
	renderer: GuardedRenderer,
	warn: (err: unknown) => void,
): RenderGuard {
	// 失敗が続いている間は、2 回目からは黙る（毎コマ投げ続けてもコンソールを埋めない）
	let failing = false;
	return {
		run(fn) {
			const target = renderer.getRenderTarget();
			const mrt = renderer.getMRT();
			const toneMapping = renderer.toneMapping;
			const outputColorSpace = renderer.outputColorSpace;
			const xrEnabled = renderer.xr.enabled;
			try {
				fn();
				failing = false;
				return true;
			} catch (err) {
				renderer.setRenderTarget(target);
				renderer.setMRT(mrt);
				renderer.toneMapping = toneMapping;
				renderer.outputColorSpace = outputColorSpace;
				renderer.xr.enabled = xrEnabled;
				if (!failing) warn(err);
				failing = true;
				return false;
			}
		},
	};
}
