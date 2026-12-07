/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 顔を描くディレクティブ（chrome/face.ts）。描くのは景色と同じ drawAvatar で、人・絵・大きさのどれかが変わったときだけ描き直す。

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, shallowReactive, withDirectives } from 'vue';
import { vFace } from './face.js';
import type { App } from 'vue';
import type { VPerson } from '../world-types.js';

const mocks = vi.hoisted(() => ({ drawAvatar: vi.fn() }));
vi.mock('../scene/presence.js', () => ({ drawAvatar: mocks.drawAvatar }));

const person = (id: string): VPerson => ({ id, name: id, handle: `@${id}`, avatarUrl: null, muted: false, hue: 10, motif: 0 });
const A = person('a');
const B = person('b');

const state = shallowReactive({ person: A, image: null as HTMLImageElement | null, size: 44, other: 0 });
let app: App | undefined;
let host: HTMLElement;
let canvas: HTMLCanvasElement;

function mount() {
	host = window.document.createElement('div');
	window.document.body.append(host);
	app = createApp({
		// other は顔に関係のない値（変わると描き直しが走るが、顔は描き直さない）
		render: () => h('div', { 'data-other': state.other }, [
			withDirectives(h('canvas'), [[vFace, { person: state.person, image: state.image, size: state.size }]]),
		]),
	});
	app.mount(host);
	canvas = host.querySelector('canvas')!;
}

beforeEach(() => {
	mocks.drawAvatar.mockClear();
	Object.assign(state, { person: A, image: null, size: 44, other: 0 });
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	host.remove();
});

describe('顔を描くディレクティブ（vFace）', () => {
	test('付いたときに、その canvas へ人の顔を大きさどおりに描く', () => {
		mount();
		expect(mocks.drawAvatar).toHaveBeenCalledExactlyOnceWith(A, 44, canvas);
	});

	test('読めた絵があれば、人に image を付けて描く', () => {
		const image = new Image();
		state.image = image;
		mount();
		expect(mocks.drawAvatar).toHaveBeenCalledExactlyOnceWith({ ...A, image }, 44, canvas);
	});

	test('人・絵・大きさのどれも変わらなければ、描き直さない', async () => {
		mount();
		state.other++;
		await nextTick();
		expect(host.firstElementChild!.getAttribute('data-other')).toBe('1');
		expect(mocks.drawAvatar).toHaveBeenCalledTimes(1);
	});

	test('人が替わったら描き直す', async () => {
		mount();
		state.person = B;
		await nextTick();
		expect(mocks.drawAvatar).toHaveBeenCalledTimes(2);
		expect(mocks.drawAvatar).toHaveBeenLastCalledWith(B, 44, canvas);
	});

	test('絵が届いたら描き直す', async () => {
		mount();
		const image = new Image();
		state.image = image;
		await nextTick();
		expect(mocks.drawAvatar).toHaveBeenCalledTimes(2);
		expect(mocks.drawAvatar).toHaveBeenLastCalledWith({ ...A, image }, 44, canvas);
	});

	test('大きさが変わったら描き直す', async () => {
		mount();
		state.size = 64;
		await nextTick();
		expect(mocks.drawAvatar).toHaveBeenCalledTimes(2);
		expect(mocks.drawAvatar).toHaveBeenLastCalledWith(A, 64, canvas);
	});
});
