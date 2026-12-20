/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compileQuietly, compilePassQuietly, createCompileQueue } from '../quiet-compile.js';

// three の Nodes と同じく、updateBefore は原型（prototype）の上の関数
class FakeNodes {
	passes = 0;
	updateBefore(_object: unknown) { this.passes++; }
}
const fakeRenderer = () => ({ _nodes: new FakeNodes() });

test('nested passes do not run while the compile call is being made', () => {
	const r = fakeRenderer();
	compileQuietly(r, () => { r._nodes.updateBefore({}); r._nodes.updateBefore({}); });
	assert.equal(r._nodes.passes, 0);
});

test('passes run again as soon as the call returns, before its promise settles', () => {
	const r = fakeRenderer();
	const pending = new Promise(() => {});
	compileQuietly(r, () => pending);
	r._nodes.updateBefore({});
	assert.equal(r._nodes.passes, 1);
	assert.equal(Object.hasOwn(r._nodes, 'updateBefore'), false);
});

test('passes come back even when the call throws', () => {
	const r = fakeRenderer();
	assert.throws(() => compileQuietly(r, () => { throw new Error('boom'); }), /boom/);
	r._nodes.updateBefore({});
	assert.equal(r._nodes.passes, 1);
});

test('the call\'s own result is handed back', () => {
	const r = fakeRenderer();
	const p = Promise.resolve(7);
	assert.equal(compileQuietly(r, () => p), p);
});

test('a renderer without the node manager just makes the call', () => {
	let called = 0;
	assert.equal(compileQuietly({}, () => { called++; return 'ok'; }), 'ok');
	assert.equal(called, 1);
});

// 描き先を持つ偽の描き手。compileAsync は呼ばれたときの描き先を覚えて、終わらない Promise を返す
function targetRenderer() {
	const r = {
		_nodes: new FakeNodes(),
		rt: 'screen' as unknown, mrt: null as unknown, seen: null as { rt: unknown; mrt: unknown; scene: unknown; camera: unknown } | null,
		getRenderTarget() { return this.rt; }, setRenderTarget(v: unknown) { this.rt = v; },
		getMRT() { return this.mrt; }, setMRT(v: unknown) { this.mrt = v; },
		compileAsync(scene: unknown, camera: unknown) {
			this.seen = { rt: this.rt, mrt: this.mrt, scene, camera };
			this._nodes.updateBefore({});
			return new Promise<void>(() => {});
		},
	};
	return r;
}
const fakePass = { renderTarget: 'pass-rt', scene: 'scene', camera: 'camera', getMRT: () => 'pass-mrt' };

test('a scene pass compiles into its own target, and the screen target is back before the compile settles', () => {
	const r = targetRenderer();
	compilePassQuietly(r, fakePass);
	assert.deepEqual(r.seen, { rt: 'pass-rt', mrt: 'pass-mrt', scene: 'scene', camera: 'camera' });
	assert.equal(r.rt, 'screen');
	assert.equal(r.mrt, null);
});

test('nested passes stay quiet while a scene pass compiles', () => {
	const r = targetRenderer();
	compilePassQuietly(r, fakePass);
	assert.equal(r._nodes.passes, 0);
});

test('the screen target comes back even when the pass compile throws', () => {
	const r = targetRenderer();
	r.compileAsync = () => { throw new Error('lost'); };
	assert.throws(() => compilePassQuietly(r, fakePass), /lost/);
	assert.equal(r.rt, 'screen');
	assert.equal(r.mrt, null);
});

test('分割準備は途中のエラーを受け取り、残りの処理も完了してから失敗を伝える', async () => {
	const queue = createCompileQueue();
	const error = new Error('pipeline failed');
	let resolve = () => {};
	queue.add(Promise.reject(error));
	await Promise.resolve();
	queue.add(new Promise<void>(done => { resolve = done; }));
	let finished = false;
	const checked = assert.rejects(queue.finish(), error).then(() => { finished = true; });
	await Promise.resolve();
	assert.equal(finished, false);
	resolve();
	await checked;
	assert.ok(finished);
});
