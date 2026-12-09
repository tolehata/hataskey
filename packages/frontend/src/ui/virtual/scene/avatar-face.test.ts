/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { drawAvatar } from './presence.js';

/** 呼ばれた絵の関数の名前だけを控える偽の 2D コンテキスト */
function fakeCanvas() {
	const calls: string[] = [];
	const g = new Proxy({}, {
		get: (_t, k: string) => {
			if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
			return (..._a: unknown[]) => { calls.push(k); };
		},
		set: () => true,
	});
	return { calls, canvas: { width: 0, height: 0, getContext: () => g } as unknown as HTMLCanvasElement };
}

const face = { hue: 10, motif: 0 };

describe('drawAvatar', () => {
	test('image があれば同じ丸の中に本物の絵を描く（作った顔の上から）', () => {
		const { calls, canvas } = fakeCanvas();
		const image = { naturalWidth: 100, naturalHeight: 50 } as HTMLImageElement;
		drawAvatar({ ...face, image }, 256, canvas as never);
		expect(calls).toContain('drawImage');
		expect(calls.indexOf('clip')).toBeLessThan(calls.indexOf('drawImage'));
	});

	test('image が無ければ作った顔のまま（絵は描かない）', () => {
		const { calls, canvas } = fakeCanvas();
		drawAvatar(face, 256, canvas as never);
		expect(calls).not.toContain('drawImage');
		expect(calls).toContain('fill');
	});
});

describe('2F の書斎の人（scene/study.js）', () => {
	test('refresh を持ち、座っている人の顔を drawAvatar で描き直す（描き手が要るのでソースで確かめる）', () => {
		const src = readFileSync(resolve(__dirname, 'study.js'), 'utf8');
		const m = /refresh\(index, person\) \{[\s\S]*?\n\t\t\},/.exec(src);
		expect(m).not.toBeNull();
		expect(m![0]).toContain('drawAvatar(person, 256, s.cv)');
		expect(m![0]).toContain('s.tex.needsUpdate = true');
	});
});
