/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 影の描き直しの予定（作り置き）。
// 火の点光源の影（立方体の 6 面）と日・月の影を毎コマは描き直さず、次のときだけ描く。
// - 開いたとき・markDirty()（人の出入り、木の装い、画質の変更など）
// - 日・月の向きが sunAngleDeg を超えて変わったとき
// - 揺れ（植物の揺れ・人の動き）がある間は、火を fireHz、日を sunHz の間隔で
// 2 つの影は同じコマでは描かない。両方待っているときは、前に描かなかった方が先（初めは火）。

export class ShadowSchedule {
	constructor({ fireHz = 6, sunHz = 2, sunAngleDeg = 0.5 } = {}) {
		this.fireHz = fireHz;
		this.sunHz = sunHz;
		this.cosLimit = Math.cos(sunAngleDeg * Math.PI / 180);
		this.sway = false;
		this.fireWait = 0;
		this.sunWait = 0;
		this.pendingFire = true;
		this.pendingSun = true;
		this.lastSun = null;
		this.lastDrawn = 'sun';
	}

	setSway(on) {
		if (on && !this.sway) { this.fireWait = 0; this.sunWait = 0; }
		this.sway = !!on;
	}

	setFireHz(hz) { this.fireHz = hz; }

	/** 影を落とす物が動いた・増えた・減った。両方の影をその場で描き直す。 */
	markDirty() {
		this.pendingFire = true;
		this.pendingSun = true;
	}

	/**
	 * 1コマ分すすめて、このコマで描き直す影を返す
	 * @param {number} dtMs
	 * @param {{x:number,y:number,z:number}} sunDir 日（夜は月）の光の向き（長さは問わない）
	 * @returns {{ fire: boolean, sun: boolean }}
	 */
	next(dtMs, sunDir) {
		const len = Math.hypot(sunDir.x, sunDir.y, sunDir.z);
		const dir = len > 0 ? { x: sunDir.x / len, y: sunDir.y / len, z: sunDir.z / len } : null;
		if (dir && this.lastSun) {
			const cos = dir.x * this.lastSun.x + dir.y * this.lastSun.y + dir.z * this.lastSun.z;
			if (cos < this.cosLimit) this.pendingSun = true;
		}
		if (this.sway) {
			const firePeriod = 1000 / this.fireHz, sunPeriod = 1000 / this.sunHz;
			this.fireWait += dtMs;
			this.sunWait += dtMs;
			if (this.fireWait >= firePeriod) { this.pendingFire = true; this.fireWait %= firePeriod; }
			if (this.sunWait >= sunPeriod) { this.pendingSun = true; this.sunWait %= sunPeriod; }
		}
		const fireFirst = this.pendingFire && (!this.pendingSun || this.lastDrawn === 'sun');
		if (fireFirst) {
			this.pendingFire = false;
			this.lastDrawn = 'fire';
			return { fire: true, sun: false };
		}
		if (this.pendingSun) {
			this.pendingSun = false;
			this.lastDrawn = 'sun';
			if (dir) this.lastSun = dir;
			return { fire: false, sun: true };
		}
		return { fire: false, sun: false };
	}
}
