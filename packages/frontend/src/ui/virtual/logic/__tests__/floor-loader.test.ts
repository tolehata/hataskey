/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createFloorLoader } from '../floor-loader.js';

/** build の呼ばれ方を数え、終わらせ方（成功・失敗）を外から決められる */
function fakeBuild() {
	const calls = [];
	const pending = [];
	const build = floor => {
		calls.push(floor);
		return new Promise((resolve, reject) => pending.push({ floor, resolve, reject }));
	};
	return { build, calls, pending };
}

test('a floor is built once and kept', async () => {
	const f = fakeBuild();
	const loader = createFloorLoader({ build: f.build });
	const first = loader.load(2);
	f.pending[0].resolve();
	await first;
	assert.equal(loader.ready(2), true);
	await loader.load(2);
	assert.deepEqual(f.calls, [2]);
	assert.equal(loader.ready(1), false);
});

test('a load in progress is shared', async () => {
	const f = fakeBuild();
	const loader = createFloorLoader({ build: f.build });
	const a = loader.load(2);
	const b = loader.load(2);
	assert.equal(a, b);
	assert.equal(loader.ready(2), false);
	f.pending[0].resolve();
	await Promise.all([a, b]);
	assert.deepEqual(f.calls, [2]);
	assert.equal(loader.ready(2), true);
});

test('a failed load is not kept, so the next try builds again', async () => {
	const f = fakeBuild();
	const loader = createFloorLoader({ build: f.build });
	const first = loader.load(2);
	f.pending[0].reject(new Error('落ちた'));
	await assert.rejects(first, /落ちた/);
	assert.equal(loader.ready(2), false);
	const second = loader.load(2);
	assert.notEqual(second, first);
	assert.deepEqual(f.calls, [2, 2]);
	f.pending[1].resolve();
	await second;
	assert.equal(loader.ready(2), true);
});

test('forget lets a floor be released', async () => {
	const f = fakeBuild();
	const loader = createFloorLoader({ build: f.build });
	const first = loader.load(2);
	f.pending[0].resolve();
	await first;
	loader.forget(2);
	assert.equal(loader.ready(2), false);
	const again = loader.load(2);
	assert.deepEqual(f.calls, [2, 2]);
	f.pending[1].resolve();
	await again;
	assert.equal(loader.ready(2), true);
});

test('forgetting a floor while it loads drops that result', async () => {
	const f = fakeBuild();
	const loader = createFloorLoader({ build: f.build });
	const first = loader.load(2);
	loader.forget(2);
	f.pending[0].resolve();
	await first;
	assert.equal(loader.ready(2), false);
	const again = loader.load(2);
	assert.deepEqual(f.calls, [2, 2]);
	f.pending[1].resolve();
	await again;
	assert.equal(loader.ready(2), true);
});
