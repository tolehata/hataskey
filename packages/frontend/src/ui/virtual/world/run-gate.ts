/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * コマを回すかの決め方。
 * 起動の間（景色のコンパイル中）にコマが回り始めると、作りかけの設定に当たって描き込みが失敗する。
 * なので、表に戻っても、起動の最後（booted）を過ぎるまでは回し始めない。裏に回ったときに止めるのは起動の間も効かせる。
 */
export interface RunGate {
	/** visibilitychange の受け手から呼ぶ */
	visibilityChanged(hidden: boolean): void;
	/** 起動の最後に 1 度呼ぶ。裏なら回さず、表に戻ったときに回す */
	booted(hidden: boolean): void;
}

export function createRunGate(setRunning: (on: boolean) => void): RunGate {
	let isBooted = false;
	return {
		visibilityChanged(hidden) {
			if (hidden) setRunning(false);
			else if (isBooted) setRunning(true);
		},
		booted(hidden) {
			isBooted = true;
			setRunning(!hidden);
		},
	};
}
