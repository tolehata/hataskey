/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色（world.js）の配線の決まり（source contract）。world.js は GPU を要るので、ここでは配線の形を文で確かめる。
// 実際の動き（装置を失う・音・キー）は本物の画面で確かめる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../world.js'), 'utf8');

describe('装置を失ったとき（G1）', () => {
	test('描き手を作ったら、init の前に onDeviceLost を差し込む（起動の途中の損失も受ける）', () => {
		const make = src.indexOf('new THREE.WebGPURenderer');
		const hook = src.indexOf('renderer.onDeviceLost =');
		const init = src.indexOf('await renderer.init()');
		expect(make).toBeGreaterThan(-1);
		expect(hook).toBeGreaterThan(make);
		expect(init).toBeGreaterThan(hook);
	});

	test('three の既定の受け手も呼び、判定は createDeviceLostGate に任せる', () => {
		expect(src).toMatch(/defaultOnLost\?\.call\(renderer, info\)/);
		expect(src).toMatch(/createDeviceLostGate\(\{/);
		expect(src).toMatch(/events\.emit\('deviceLost'/);
	});

	test('知らせるときは、コマを止め、音を消し、二度と回し始めない', () => {
		const m = /notify: lost => \{([\s\S]*?)\n\t\t\t\},/.exec(src);
		expect(m).not.toBeNull();
		expect(m![1]).toMatch(/deviceLostFlag = true/);
		expect(m![1]).toMatch(/setRunning\(false\)/);
		expect(m![1]).toMatch(/muteSound\?\.\(\)/);
		expect(src).toMatch(/if \(on && !disposed && !deviceLostFlag\)/);
	});
});

describe('音（S2）', () => {
	test('表に戻っても、低スペックの警告が出ている間・装置を失ったあとは音を消したまま', () => {
		expect(src).toMatch(/soundEngine\.setHidden\(document\.hidden \|\| lowSpecOpen \|\| deviceLostFlag\)/);
	});
});

describe('扉の段取りのキー（S3）', () => {
	test('受け手は外せる形で付け、起動の失敗を知らせるときに外す', () => {
		expect(src).toMatch(/dropDoorKeys = \(\) => doorKeysAc\.abort\(\)/);
		expect(src).toMatch(/signal: AbortSignal\.any\(\[ac\.signal, doorKeysAc\.signal\]\)/);
		const catchAt = src.indexOf('if (disposed || err === ABORT) return;');
		const drop = src.indexOf('dropDoorKeys?.()', catchAt);
		const emit = src.indexOf("events.emit('rendererFailed'", catchAt);
		expect(catchAt).toBeGreaterThan(-1);
		expect(drop).toBeGreaterThan(catchAt);
		expect(drop).toBeLessThan(emit);
	});

	test('装置を失ったと知らせるときも外す（扉の間に失っても、Tab などのキーを止めたままにしない。台帳 808 行）', () => {
		const m = /notify: lost => \{([\s\S]*?)\n\t\t\t\},/.exec(src);
		expect(m).not.toBeNull();
		const body = m![1];
		expect(body).toMatch(/dropDoorKeys\?\.\(\)/);
		// 外してから Vue に知らせる（知らせを受けた窓のキーが、扉の受け手に止められないように）
		expect(body.indexOf('dropDoorKeys?.()')).toBeLessThan(body.indexOf("events.emit('deviceLost'"));
	});
});

describe('画面の端のゴム引き（S4）', () => {
	test('UI V の間だけ、html と body に overscroll-behavior: none を当てる', () => {
		const vue = readFileSync(resolve(__dirname, '../../../virtual.vue'), 'utf8');
		const style = vue.slice(vue.lastIndexOf('<style lang="scss">'));
		expect(style).toMatch(/html\[data-v-ui\] \{[^}]*overscroll-behavior:\s*none/);
		expect(style).toMatch(/html\[data-v-ui\] body \{\s*overscroll-behavior:\s*none/);
	});
});
