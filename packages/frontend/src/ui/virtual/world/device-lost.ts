/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 描き手の装置を失ったとき（眠りからの戻り・GPU の切り替え・GPU プロセスの落ち）の受け方。
 * three r180 は onDeviceLost を呼ぶだけで（既定の受け手は console.error と _isDeviceLost の印だけ）、景色は止まるか黒いままになる。
 * ここは「知らせるか」だけを決める小さな部品で、three は import しない（world.js が onDeviceLost に差し込む）。
 * - 自分で片付けたとき（dispose が装置を壊す。reason が 'destroyed'）は知らせない。
 * - 片付けのあとに届いたものも知らせない。
 * - 知らせは 1 度だけ（装置は戻らないので、窓も 1 つでよい）。
 */

/** three が onDeviceLost に渡す info のうち、使う所 */
export interface DeviceLostInfo {
	message?: string;
	reason?: string | null;
}

export interface DeviceLostGateOptions {
	isDisposed: () => boolean;
	notify: (lost: { message: string }) => void;
}

export function createDeviceLostGate(o: DeviceLostGateOptions): (info: DeviceLostInfo) => void {
	let notified = false;
	return info => {
		if (notified || o.isDisposed() || info.reason === 'destroyed') return;
		notified = true;
		o.notify({ message: info.message ?? '' });
	};
}
