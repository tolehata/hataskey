/* SPDX-License-Identifier: AGPL-3.0-only */
// 旗鯖fork: Hataskey 14.0 のリリースフィルム。WebGL2 が無い・文脈が無い・大きさ 0 でも落ちない。
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createQualityMeter, createReleaseFilm, orientationFor } from './film.js';

type Recorder = { calls: string[]; ctx: CanvasRenderingContext2D };

/** どのメソッドを呼んでも記録だけする 2D の文脈（jsdom には canvas が無い）。globalAlpha への代入も記録する。 */
function recorder(): Recorder {
	const calls: string[] = [];
	const store: Record<string | symbol, unknown> = {};
	const gradient = { addColorStop() {} };
	const ctx = new Proxy(store, {
		get(target, prop) {
			if (prop in target) return target[prop];
			return (...args: unknown[]) => {
				calls.push(String(prop));
				if (prop === 'fillText') calls.push(`text:${String(args[0])}`);
				return prop === 'measureText' ? { width: 10 * String(args[0] ?? '').length } : gradient;
			};
		},
		set(target, prop, value) { if (prop === 'globalAlpha') calls.push(`globalAlpha=${String(value)}`); target[prop] = value; return true; },
	}) as unknown as CanvasRenderingContext2D;
	return { calls, ctx };
}

/** canvas ごとに別の記録係を返す（[0] が映像の canvas、[1] が UI の層） */
function stubPerCanvas(): Recorder[] {
	const recs: Recorder[] = [];
	const owned = new WeakMap<HTMLCanvasElement, Recorder>();
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
		if (type !== '2d') return null;
		let rec = owned.get(this);
		if (!rec) { rec = recorder(); owned.set(this, rec); recs.push(rec); }
		return rec.ctx;
	} as typeof HTMLCanvasElement.prototype.getContext);
	return recs;
}

function stubContexts(kinds: { twoD: Recorder | null }) {
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
		if (type === '2d') return kinds.twoD?.ctx ?? null;
		return null;
	} as typeof HTMLCanvasElement.prototype.getContext);
}

const settle = () => new Promise(resolve => window.setTimeout(resolve, 0));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('release film', () => {
	test('falls back to the 2D poster when WebGL2 is unavailable', () => {
		const rec = recorder();
		stubContexts({ twoD: rec });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		expect(film.mode).toBe('2d');
		film.resize(400, 225, 1);
		film.renderPoster();
		expect(rec.calls).toContain('fillRect');
		expect(rec.calls).toContain('drawImage');
		film.dispose();
	});

	test('the poster shows the UI at full strength once fonts are ready', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(400, 225, 1);
		film.renderPoster();
		await settle();
		const ui = recs[1];
		const alphas = ui.calls.filter(c => c.startsWith('globalAlpha=')).map(c => Number(c.split('=')[1]));
		expect(alphas.length).toBeGreaterThan(0);
		expect(alphas[0]).toBe(1);
		film.dispose();
	});

	test('the poster spells the name Hataskey with a capital H', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(400, 225, 1);
		film.renderPoster();
		await settle();
		const texts = recs[1].calls.filter(c => c.startsWith('text:')).map(c => c.slice(5));
		expect(texts).toContain('Hataskey');
		expect(texts.filter(s => /hataskey/.test(s))).toEqual([]);
		film.dispose();
	});

	test('asks for WebGL2 without software rendering', () => {
		const asked: unknown[] = [];
		vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string, options?: unknown) {
			if (type === 'webgl2') asked.push(options);
			return null;
		} as typeof HTMLCanvasElement.prototype.getContext);
		createReleaseFilm(window.document.createElement('canvas')).dispose();
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject({ failIfMajorPerformanceCaveat: true });
	});

	test('draws nothing when no context is available', () => {
		stubContexts({ twoD: null });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		expect(film.mode).toBe('none');
		film.resize(400, 225, 1);
		expect(() => film.renderFrame(3)).not.toThrow();
		film.dispose();
	});

	test('ignores zero-size resizes', () => {
		const rec = recorder();
		stubContexts({ twoD: rec });
		const film = createReleaseFilm(window.document.createElement('canvas'));
		film.resize(0, 0, 2);
		expect(() => film.renderFrame(1)).not.toThrow();
		expect(rec.calls).not.toContain('drawImage');
		film.dispose();
	});

	test('orientation follows the aspect ratio', () => {
		expect(orientationFor(900, 506)).toBe('landscape');
		expect(orientationFor(338, 600)).toBe('portrait');
		expect(orientationFor(90, 100)).toBe('landscape');
		expect(orientationFor(0, 0)).toBe('landscape');
	});

	test('caps the backing store at device pixel ratio 2', () => {
		stubContexts({ twoD: recorder() });
		const canvas = window.document.createElement('canvas');
		const film = createReleaseFilm(canvas);
		film.resize(400, 225, 3);
		expect(canvas.width).toBe(800);
		expect(canvas.height).toBe(450);
		expect(film.orientation).toBe('landscape');
		film.resize(338, 600, 1);
		expect(film.orientation).toBe('portrait');
		film.dispose();
	});

	test('a quality step redraws at once instead of presenting a cleared canvas', async () => {
		vi.stubGlobal('FontFace', undefined);
		const recs = stubPerCanvas();
		const canvas = window.document.createElement('canvas');
		const film = createReleaseFilm(canvas);
		film.resize(400, 225, 1);
		await settle();
		let ms = 0;
		vi.spyOn(performance, 'now').mockImplementation(() => (ms += 20));
		let checked = false;
		for (let i = 0; i < 400 && !checked; i++) {
			const width = canvas.width, before = recs[0].calls.filter(c => c === 'drawImage').length;
			film.renderFrame(i / 30);
			if (canvas.width !== width) {
				expect(recs[0].calls.filter(c => c === 'drawImage').length - before).toBe(2);
				checked = true;
			}
		}
		expect(checked).toBe(true);
		film.dispose();
	});
});

describe('quality meter', () => {
	const run = (meter: ReturnType<typeof createQualityMeter>, seconds: number, cpu: number, interval: number, from = 0) => {
		let drop = false, now = from;
		for (let t = 0; t < seconds * 1000; t += interval) { now += interval; drop = meter.sample(cpu, interval, now) || drop; }
		return { drop, now };
	};

	test('a display capped at 30 fps with light frames never lowers the resolution', () => {
		expect(run(createQualityMeter(), 8, 2, 33.3).drop).toBe(false);
	});

	test('frames that fall from 60 fps to 30 fps for two windows in a row lower it', () => {
		const meter = createQualityMeter();
		const first = run(meter, 2.5, 2, 16.7);
		expect(first.drop).toBe(false);
		expect(run(meter, 4.5, 2, 33.3, first.now).drop).toBe(true);
	});

	test('one slow window alone does not lower it', () => {
		const meter = createQualityMeter();
		const a = run(meter, 2.5, 2, 16.7);
		const b = run(meter, 2.1, 2, 40, a.now);
		expect(run(meter, 4, 2, 16.7, b.now).drop).toBe(false);
	});

	test('heavy CPU frames for two windows lower it', () => {
		expect(run(createQualityMeter(), 4.5, 25, 33.3).drop).toBe(true);
	});
});
