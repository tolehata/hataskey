/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 確認用の時計。速さを変えられる（×1・×60・×600）。速さを変えても、それまで進んだ時刻は保つ。

export function createVirtualClock(realNow = () => Date.now()) {
	let speed = 1;
	let baseReal = realNow();
	let baseVirtual = baseReal;
	const current = () => baseVirtual + (realNow() - baseReal) * speed;
	return {
		now: () => new Date(current()),
		get speed() { return speed; },
		setSpeed(v) {
			baseVirtual = current();
			baseReal = realNow();
			speed = v;
		},
	};
}
