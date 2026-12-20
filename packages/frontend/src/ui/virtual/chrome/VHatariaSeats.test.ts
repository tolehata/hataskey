/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, shallowRef } from 'vue';
import { V_WORLD } from '../inject.js';
import * as labels from '../logic/hataria-labels.js';
import { personLook } from '../person-look.js';
import { createEmitter } from '../world-events.js';
import VHatariaSeats from './VHatariaSeats.vue';
import type { VFrame, VPerson, VWorld, VWorldEvents } from '../world-types.js';

vi.mock('../scene/presence.js', () => ({ drawAvatar: vi.fn() }));
// 名前の Mfm は実物を使う。リンクから開くウィンドウと画面遷移はここで扱わない。
vi.mock('@/os.js', () => ({}));
vi.mock('@/router.js', () => ({}));
vi.mock('@/components/global/MkCustomEmoji.vue', async () => {
	const { defineComponent, h: el } = await import('vue');
	return { default: defineComponent({
		props: { name: String, host: String },
		setup: p => () => el('img', { src: `/emoji/${p.name}@${p.host}.webp` }),
	}) };
});

const alice: VPerson = { id: 'a', name: 'Alice :wave:', handle: '@alice@example.test', muted: false, avatarUrl: null, ...personLook('a') };
const host = window.document.createElement('div');
let unmount: () => void;

function mount() {
	const events = createEmitter<VWorldEvents>();
	const seatAnchor = vi.fn((_id: string) => ({ x: 90, y: 250, visible: true }));
	const people = shallowRef([alice]);
	const info = vi.fn();
	const app = createApp({ render: () => h(VHatariaSeats, { people: people.value, calm: true, onInfo: info }) });
	app.provide(V_WORLD, { events, seatAnchor } as unknown as VWorld);
	window.document.body.append(host);
	app.mount(host);
	unmount = () => app.unmount();
	const frame = (floor = 3) => events.emit('frame', { floor, onFire: 1, ride: { busy: false } } as VFrame);
	frame();
	return { info, people, frame, seatAnchor, events };
}

afterEach(() => {
	unmount();
	host.remove();
});

describe('HATARIA の座席HUD', () => {
	test('名前・顔・余白では何もしない。ⓘのみユーザーカードを開く', () => {
		const { info } = mount();
		const button = host.querySelector('button')!;
		expect(button.getAttribute('aria-label')).toBe('Alice :wave: のカード');
		expect(host.querySelector('img')?.getAttribute('src')).toBe('/emoji/wave@example.test.webp');
		host.querySelector('canvas')!.click();
		host.querySelector('img')!.click();
		button.parentElement!.click();
		expect(info).not.toHaveBeenCalled();
		button.focus();
		expect(window.document.activeElement).toBe(button);
		button.click();
		expect(info).toHaveBeenCalledExactlyOnceWith({ userId: 'a', x: expect.any(Number), y: expect.any(Number) });
	});

	test('同じ投影の間は配置を再計算せず、席が動いたときや同じ人が入り直したときは新しい札に反映する', async () => {
		const layout = vi.spyOn(labels, 'layoutHatariaLabels');
		try {
			const { frame, seatAnchor, people } = mount();
			for (let i = 0; i < 120; i++) frame();
			expect(layout).toHaveBeenCalledTimes(1);
			const before = host.querySelector('button')?.parentElement?.style.transform;
			seatAnchor.mockReturnValue({ x: 90, y: 300, visible: true });
			frame();
			expect(layout).toHaveBeenCalledTimes(2);
			expect(host.querySelector('button')?.parentElement?.style.transform).not.toBe(before);
			people.value = [];
			await nextTick();
			people.value = [alice];
			await nextTick();
			frame();
			expect(layout).toHaveBeenCalledTimes(3);
			expect(host.querySelector('button')?.closest('[inert]')).toBeNull();
		} finally {
			layout.mockRestore();
		}
	});

	test('投影の外や扉の奥にいる人と、退席中の人は押せない', async () => {
		const { info, people, frame, seatAnchor } = mount();
		const button = host.querySelector('button')!;
		frame(1);
		button.click();
		expect(button.closest('[inert]')).not.toBeNull();
		seatAnchor.mockReturnValue({ x: 90, y: 250, visible: false });
		frame();
		button.click();
		expect(button.closest('[inert]')).not.toBeNull();
		seatAnchor.mockReturnValue({ x: 90, y: 250, visible: true });
		frame();
		expect(button.closest('[inert]')).toBeNull();
		people.value = [];
		await nextTick();
		button.click();
		expect(info).not.toHaveBeenCalled();
	});

	test('手を振った人だけが光る。見えない席では再生しない', () => {
		const { events, frame } = mount();
		const face = host.querySelector('canvas')!;
		const animate = vi.fn();
		Object.defineProperties(face, { animate: { value: animate }, getAnimations: { value: () => [] } });
		events.emit('seatWave', { userId: 'b' });
		expect(animate).not.toHaveBeenCalled();
		events.emit('seatWave', { userId: 'a' });
		expect(animate).toHaveBeenCalledOnce();
		frame(2);
		events.emit('seatWave', { userId: 'a' });
		expect(animate).toHaveBeenCalledOnce();
	});

	test('空白名はユーザー名に戻し、同じ表示名でも押した人を区別する', async () => {
		const { info, people, frame, seatAnchor } = mount();
		people.value = [{ ...alice, name: 'alice' }, { ...alice, id: 'b', name: '　' }];
		seatAnchor.mockImplementation(id => ({ x: id === 'b' ? 670 : 90, y: 250, visible: true }));
		await nextTick();
		frame();
		const buttons = host.querySelectorAll('button');
		expect([...buttons].map(x => x.getAttribute('aria-label'))).toEqual(['alice のカード', 'alice のカード']);
		buttons[1].click();
		expect(info).toHaveBeenCalledWith(expect.objectContaining({ userId: 'b' }));
	});
});
