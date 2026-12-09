/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 扉の起動画面の順番（フロアの設計 5.5）。DOM も three も触らない純粋な状態だけ。
// 暗い間 → 描き手が立ち上がったら、かごの灯りを 600ms で点ける → 点き切ったら景色を組み始める（'startBuilding'）→
// 組み終わったら行き先の数字を 400ms 灯す → 扉を開ける（'openDoors'）。扉の下の字と進みの線は fade の間に薄くして外す（'done'）。
// 動きを減らす設定では扉を開けず、画面を静かに消す（fading）。失敗したら扉は閉じたまま、理由を出して以後は何もしない。
// 描き手が 1.5 秒立ち上がらなければ、暗いままでも細い線の階数計（DOM）を出す（fallbackDial）。

/** 起動の時間（ms）。fade は扉の下の字・進みの線を外す間（動きを減らす設定では、画面が消える間） */
export const BOOT_TIMING = Object.freeze({ light: 600, numeral: 400, fallbackAfter: 1500, fade: 400 });

/** @typedef {{ type: 'startBuilding' } | { type: 'openDoors' } | { type: 'done' }} BootEvent */
/** @typedef {'dark'|'lighting'|'building'|'numeral'|'opening'|'fading'|'done'|'failed'} BootPhase */

/**
 * @param {{ reduceMotion?: boolean, timing?: Partial<typeof BOOT_TIMING> }} [opts]
 * @returns {{ rendererReady(): void, built(): void, fail(message: string): void, update(dtMs: number): BootEvent[],
 *   readonly state: { phase: BootPhase, light: number, fallbackDial: boolean, numeralLit: boolean, fade: number, message: string|null } }}
 */
export function createBootSequence({ reduceMotion = false, timing = BOOT_TIMING } = {}) {
	const T = { ...BOOT_TIMING, ...timing };
	const state = { phase: /** @type {BootPhase} */ ('dark'), light: 0, fallbackDial: false, numeralLit: false, fade: 0, message: null };
	/** いまの段に入ってからの時間 */
	let t = 0;
	/** 灯りが点き切る前に組み終わった */
	let builtEarly = false;
	/** @type {BootEvent[]} */
	const queue = [];

	function enter(phase) {
		state.phase = phase;
		t = 0;
	}
	function lightNumeral() {
		state.numeralLit = true;
		enter('numeral');
	}

	function advance(dt) {
		t += dt;
		switch (state.phase) {
			case 'dark':
				if (t >= T.fallbackAfter) state.fallbackDial = true;
				break;
			case 'lighting':
				state.light = Math.min(1, t / T.light);
				if (state.light >= 1) {
					if (builtEarly) lightNumeral();
					else {
						queue.push({ type: 'startBuilding' });
						enter('building');
					}
				}
				break;
			case 'numeral':
				if (t >= T.numeral) {
					if (reduceMotion) enter('fading');
					else {
						queue.push({ type: 'openDoors' });
						enter('opening');
					}
				}
				break;
			case 'opening':
			case 'fading':
				state.fade = Math.min(1, t / T.fade);
				if (state.fade >= 1) {
					queue.push({ type: 'done' });
					enter('done');
				}
				break;
		}
	}

	return {
		state,
		/** 描き手が立ち上がり、扉とかごを描けるようになった */
		rendererReady() {
			if (state.phase !== 'dark') return;
			state.fallbackDial = false;
			enter('lighting');
		},
		/** 景色を組み終え、写しも読み込んだ */
		built() {
			if (state.phase === 'dark' || state.phase === 'lighting') builtEarly = true;
			else if (state.phase === 'building') lightNumeral();
		},
		/** 組めなかった：扉は閉じたまま、理由を出す */
		fail(message) {
			if (state.phase === 'done' || state.phase === 'failed') return;
			state.message = String(message);
			queue.length = 0;
			enter('failed');
		},
		update(dtMs) {
			if (state.phase === 'failed' || state.phase === 'done') return [];
			const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
			advance(dt);
			return queue.splice(0);
		},
	};
}
