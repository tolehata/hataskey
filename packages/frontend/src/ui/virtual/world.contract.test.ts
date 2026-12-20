/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 景色（world.js）の窓口の形を確かめる。描き手（WebGPU）は使わない：world.js を読むだけでは GPU にも DOM にも触れない。
import { describe, expect, test, vi } from 'vitest';
import { PresenceRoom } from './logic/presence.js';
import { DEFAULT_PREFS } from './logic/prefs.js';
import type { VPrefs, VWorld } from './world-types.js';

// logic/prefs.js の既定の値は、窓口の VPrefs の形に合う（型の確かめ）
const defaultPrefs: VPrefs = DEFAULT_PREFS;

/** VWorld の関数（world-types.ts と同じ並び） */
const FUNCTIONS = [
	'start', 'dispose', 'setPrefs', 'setViewing', 'setReduceMotion', 'setSound', 'setQuality', 'resumeAfterLowSpec',
	'setPeople', 'wave', 'seatAnchor', 'emitCapsule', 'setCapsuleTimeline', 'setCapsuleOpen',
	'setRing', 'goToPage', 'openTemp', 'closeTemp', 'setTempMax', 'pageHost', 'setPageRoom', 'setTapGate',
	'goFloor', 'skipRide', 'setUpperAllowed',
	'announcementHost', 'setAnnouncementPose', 'dim', 'shatter', 'stoke', 'setMascot',
] as const satisfies readonly (keyof VWorld)[];
// 窓口に関数を足したら、上の並びにも足す（足し忘れは型の確かめで落ちる）
type FunctionKeys = { [K in keyof VWorld]: VWorld[K] extends (...args: never[]) => unknown ? K : never }[keyof VWorld];
type Missing = Exclude<FunctionKeys, typeof FUNCTIONS[number]>;
const noneMissing: [Missing] extends [never] ? true : Missing = true;

describe('createWorld', () => {
	test('importing world.js does not touch WebGPU or the DOM', async () => {
		const gpu = Object.getOwnPropertyDescriptor(navigator, 'gpu');
		let touched = false;
		Object.defineProperty(navigator, 'gpu', { configurable: true, get() { touched = true; return undefined; } });
		const before = window.document.body.innerHTML;
		try {
			const mod = await import('./world.js');
			expect(typeof mod.createWorld).toBe('function');
		} finally {
			if (gpu) Object.defineProperty(navigator, 'gpu', gpu);
			else delete (navigator as { gpu?: unknown }).gpu;
		}
		expect(touched).toBe(false);
		expect(window.document.body.innerHTML).toBe(before);
	});

	test('has every VWorld function, and dispose before start does not throw', async () => {
		const { createWorld } = await import('./world.js');
		const w: VWorld = createWorld();
		for (const k of FUNCTIONS) expect(typeof (w as unknown as Record<string, unknown>)[k], k).toBe('function');
		expect(typeof w.events.on).toBe('function');
		expect(typeof w.events.emit).toBe('function');
		expect(noneMissing).toBe(true);
		expect(w.internals).toBeNull();
		expect(() => w.dispose()).not.toThrow();
		expect(() => w.dispose()).not.toThrow();
	});

	test('before start, calls are quiet and the hosts are stable', async () => {
		const { createWorld } = await import('./world.js');
		const w: VWorld = createWorld();
		expect(w.pageHost('home')).toBeNull();
		const host = w.announcementHost();
		expect(host).toBeInstanceOf(HTMLElement);
		expect(w.announcementHost()).toBe(host);
		expect(w.goToPage('home')).toBe(false);
		expect(w.goFloor(2)).toEqual({ ok: false, reason: 'busy' });
		expect(w.seatAnchor('a')).toBeNull();
		expect(() => {
			w.setSound(true, 0.5);
			w.setViewing(true);
			w.setReduceMotion(true);
			w.setPeople(1, [{ id: 'a', name: 'A', handle: '@a', avatarUrl: null, muted: false, hue: 10, motif: 2 }]);
			w.wave('a');
			w.emitCapsule({ id: 'n1', text: 'おはよう', mine: false, greeting: 'morning' });
			w.setCapsuleTimeline('home');
			w.setCapsuleOpen(null);
			w.setRing(1, [{ uid: 'fire', kind: 'fire' }, { uid: 'home', kind: 'home' }]);
			w.closeTemp('tmp-1');
			w.setTempMax('tmp-1', true);
			w.setPageRoom({ top: 80, bottom: 700 });
			w.skipRide();
			w.setUpperAllowed(true);
			w.setAnnouncementPose(null);
			w.dim(true);
			w.dim(0.3);
			w.stoke();
			w.setMascot(null);
			w.resumeAfterLowSpec();
		}).not.toThrow();
		expect(w.openTemp({ kind: 'app', app: '/settings', name: '設定' })).toBeNull();
		await expect(w.shatter(window.document.createElement('div'))).resolves.toBeUndefined();
		w.dispose();
	});

	test('a rooftop room received before the renderer starts seats the people immediately', async () => {
		const { createWorld } = await import('./world.js');
		const world = createWorld();
		const sync = vi.spyOn(PresenceRoom.prototype, 'syncMembers');
		try {
			const person = { id: 'a', name: 'A', handle: '@a', avatarUrl: null, muted: false, hue: 10, motif: 2 };
			world.setPeople(3, [person]);
			expect(sync).toHaveBeenCalledExactlyOnceWith([person]);
			world.setPeople(1, []);
			expect(sync).toHaveBeenCalledTimes(1);
			world.setPeople(3, []);
			expect(sync).toHaveBeenLastCalledWith([]);
		} finally {
			sync.mockRestore();
			world.dispose();
		}
	});

	test('start after dispose does nothing', async () => {
		const { createWorld } = await import('./world.js');
		const w: VWorld = createWorld();
		w.dispose();
		const seen: string[] = [];
		w.events.on('rendererFailed', () => seen.push('failed'));
		w.events.on('bootFrame', () => seen.push('frame'));
		const canvas = window.document.createElement('canvas');
		await w.start({ canvas, css3d: window.document.createElement('div'), capsuleLayer: window.document.createElement('div'), prefs: defaultPrefs, floor: 1 });
		expect(seen).toEqual([]);
		expect(w.internals).toBeNull();
	});
});
