/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { matchRequestEdits } from './resend.js';
const req = (title, kind = 'task', raw = kind + title) => ({ raw, intent: { kind, title } });
test('順番を変えた一括依頼は元の文、対象、種類の順で照合する', () => {
	const before = [req('整理'), req('読書'), req('歯医者', 'event')];
	const after = [req('歯医者', 'event', '明日16時に歯医者'), req('読書'), req('掃除')];
	const { pairs, left } = matchRequestEdits(before, after);
	assert.equal(left.size, 0);
	assert.equal(pairs.get(after[0]), before[2]);
	assert.equal(pairs.get(after[1]), before[1]);
	assert.equal(pairs.get(after[2]), before[0]);
	const next = [req('読書', 'task', '急ぎで読書'), req('掃除')];
	const check = matchRequestEdits(before, next);
	assert.equal(check.pairs.get(next[0]), before[1]);
	assert.equal(check.pairs.get(next[1]), before[0]);
	assert.deepEqual([...check.left], [before[2]]);
});
test('未確定の組み合わせを行番号で結び付けず、同じ操作を複数の依頼に使わない', () => {
	for (const [before, after] of [
		[
			[req('整理'), req('読書')],
			[req('買い物'), req('洗濯')],
		],
		[[req('整理'), req('読書')], [req('洗濯')]],
		[[req('読書')], [req('読書'), req('読書')]],
		[[req('掃除'), req('掃除')], [req('掃除')]],
		[[req('散歩', 'task')], [req('散歩', 'event')]],
	]) {
		const { pairs, left } = matchRequestEdits(before, after);
		assert.equal(pairs.size, 0);
		assert.equal(left.size, before.length);
	}
});
test('変更前のタスクを並べ替え、追加、名称変更しても一つの操作に二つの修正は対応しない', () => {
	const before = Array.from({ length: 5 }, (_, i) => req(String(i)));
	for (let i = 0; i < before.length; i++) for (let offset = 0; offset < before.length; offset++) {
			const after = before.map((a, j) => req(j === i ? '新しい名前' : a.intent.title));
			after.push(...after.splice(0, offset), req('昼食', 'meal'));
			const { pairs, left } = matchRequestEdits(before, after);
			assert.equal(left.size, 0);
			assert.equal(new Set(pairs.values()).size, 5);
			assert.equal(pairs.get(after.find((p) => p.intent.title === '新しい名前')), before[i]);
			assert(!pairs.has(after.at(-1)));
		}
});
