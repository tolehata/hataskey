/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 描き込みを包む部品：投げても描き手の状態を戻し、呼んだ側へは投げ直さない
import { describe, test, expect, vi } from 'vitest';
import { createPostDraw, createRenderGuard, type GuardedRenderer } from '../render-guard';

function fakeRenderer() {
	const r: GuardedRenderer & { _target: unknown; _mrt: unknown } = {
		_target: 'canvas',
		_mrt: 'mrt0',
		toneMapping: 4,
		outputColorSpace: 'srgb',
		xr: { enabled: true },
		getRenderTarget() { return this._target; },
		getMRT() { return this._mrt; },
		setRenderTarget(t: unknown) { this._target = t; },
		setMRT(m: unknown) { this._mrt = m; },
	};
	return r;
}

describe('createRenderGuard', () => {
	test('投げても、描き先・MRT・toneMapping・outputColorSpace・xr.enabled が描く前に戻る', () => {
		const r = fakeRenderer();
		const guard = createRenderGuard(r, vi.fn());
		const ok = guard.run(() => {
			r.setRenderTarget('half');
			r.setMRT('mrt1');
			r.toneMapping = 0;
			r.outputColorSpace = 'linear';
			r.xr.enabled = false;
			throw new TypeError('setPipeline');
		});
		expect(ok).toBe(false);
		expect(r.getRenderTarget()).toBe('canvas');
		expect(r.getMRT()).toBe('mrt0');
		expect(r.toneMapping).toBe(4);
		expect(r.outputColorSpace).toBe('srgb');
		expect(r.xr.enabled).toBe(true);
	});

	test('投げても呼んだ側へは投げ直さない', () => {
		const guard = createRenderGuard(fakeRenderer(), vi.fn());
		expect(() => guard.run(() => { throw new Error('x'); })).not.toThrow();
	});

	test('うまく描けたら true', () => {
		const guard = createRenderGuard(fakeRenderer(), vi.fn());
		expect(guard.run(() => {})).toBe(true);
	});

	test('投げ続けても warn は 1 回。うまく描けたあとにまた投げたらもう 1 回', () => {
		const warn = vi.fn();
		const guard = createRenderGuard(fakeRenderer(), warn);
		const bad = () => { throw new Error('boom'); };
		guard.run(bad); guard.run(bad); guard.run(bad);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toBeInstanceOf(Error);
		guard.run(() => {});
		guard.run(bad); guard.run(bad);
		expect(warn).toHaveBeenCalledTimes(2);
	});

	test('投げないときは何も戻さない（描く関数が替えたままの値を上書きしない）', () => {
		const r = fakeRenderer();
		const guard = createRenderGuard(r, vi.fn());
		guard.run(() => {
			r.setRenderTarget('half');
			r.setMRT('mrt1');
			r.toneMapping = 0;
			r.outputColorSpace = 'linear';
			r.xr.enabled = false;
		});
		expect(r.getRenderTarget()).toBe('half');
		expect(r.getMRT()).toBe('mrt1');
		expect(r.toneMapping).toBe(0);
		expect(r.outputColorSpace).toBe('linear');
		expect(r.xr.enabled).toBe(false);
	});

	test('1 つのガードを使い回すと、別の所の成功で失敗が続いている印が戻り、warn が毎コマ出る', () => {
		const warn = vi.fn();
		const shared = createRenderGuard(fakeRenderer(), warn);
		for (let i = 0; i < 3; i++) {
			shared.run(() => { throw new Error('post'); });
			shared.run(() => {}); // probe・overlay の成功
		}
		expect(warn).toHaveBeenCalledTimes(3);
	});

	test('呼ぶ所ごとにガードを分ければ、1 か所が投げ続けても、ほかの所の成功で warn が繰り返されない', () => {
		const warn = vi.fn();
		const r = fakeRenderer();
		const post = createRenderGuard(r, warn);
		const probe = createRenderGuard(r, vi.fn());
		for (let i = 0; i < 3; i++) {
			post.run(() => { throw new Error('post'); });
			probe.run(() => {});
		}
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

describe('createPostDraw', () => {
	test('一時的な失敗なら、同じコマを元の描き先に出し、次から仕上げも戻る', () => {
		const r = fakeRenderer();
		const warn = vi.fn();
		const direct = vi.fn(() => expect(r.getRenderTarget()).toBe('canvas'));
		const fail = () => {
			r.setRenderTarget('blur');
			throw new Error('interrupted');
		};
		const composite = vi.fn().mockImplementationOnce(fail).mockImplementationOnce(() => {}).mockImplementationOnce(fail);
		const draw = createPostDraw(r, composite, direct, warn);
		for (let i = 0; i < 4; i++) draw();
		expect(composite).toHaveBeenCalledTimes(4);
		expect(direct).toHaveBeenCalledTimes(2);
		expect(warn).toHaveBeenCalledTimes(2);
	});

	test('効果に非対応なら再試行を止める。直接描画の異常は屋上などの呼び出し元に伝える', () => {
		const r = fakeRenderer();
		const warn = vi.fn();
		const composite = vi.fn(() => { throw new Error('unavailable'); });
		const direct = vi.fn();
		const draw = createPostDraw(r, composite, direct, warn);
		for (let i = 0; i < 12; i++) draw();
		expect(composite).toHaveBeenCalledTimes(2);
		expect(direct).toHaveBeenCalledTimes(12);
		expect(warn).toHaveBeenCalledTimes(1);
		direct.mockImplementationOnce(() => { throw new Error('lost'); });
		expect(draw).toThrow('lost');
	});
});
