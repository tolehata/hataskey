/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import { createApp, h } from 'vue';
import HataSeasonScene from './HataSeasonScene.vue';
import type { HataSeason } from '@/utility/hata-look.js';

// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 今日の窓の季節の景色

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount(scenes: { season: HataSeason; animated?: boolean; mirrored?: boolean }[]): HTMLElement {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h('div', scenes.map(props => h(HataSeasonScene, { animated: false, mirrored: false, ...props }))) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	return target;
}

const REF_ATTRS = ['fill', 'stroke', 'clip-path', 'mask', 'filter'];

describe('HataSeasonScene', () => {
	test('two scenes never share an id', () => {
		const target = mount([{ season: 'holly' }, { season: 'holly' }, { season: 'shogatsu' }, { season: 'shogatsu' }]);
		const ids = [...target.querySelectorAll('[id]')].map(el => el.id);
		expect(ids.length).toBeGreaterThan(0);
		expect(new Set(ids).size).toBe(ids.length);
		for (const svg of target.querySelectorAll('svg[data-season-scene]')) {
			const own = new Set([...svg.querySelectorAll('[id]')].map(el => el.id));
			for (const el of svg.querySelectorAll('*')) {
				for (const name of REF_ATTRS) {
					const ref = el.getAttribute(name)?.match(/^url\(#(.+)\)$/)?.[1];
					if (ref != null) expect(own.has(ref), `${name}=${ref}`).toBe(true);
				}
			}
		}
	});

	test('one light per scene', () => {
		const target = mount([{ season: 'holly' }, { season: 'shogatsu' }]);
		const [holly, shogatsu] = target.querySelectorAll('svg[data-season-scene]');
		expect(holly.getAttribute('data-season-scene')).toBe('holly');
		expect(shogatsu.getAttribute('data-season-scene')).toBe('shogatsu');
		expect(holly.querySelectorAll('[data-light]').length).toBe(1);
		expect(shogatsu.querySelectorAll('[data-light]').length).toBe(1);
		// 雪は 22 粒だけ
		expect(holly.querySelectorAll('[data-flake]').length).toBe(22);
		expect(shogatsu.querySelectorAll('[data-flake]').length).toBe(0);
	});

	test('still when not animated', () => {
		const target = mount([{ season: 'holly', animated: false }, { season: 'shogatsu', animated: true }]);
		const [still, moving] = target.querySelectorAll('svg[data-season-scene]');
		expect(still.hasAttribute('data-animated')).toBe(false);
		expect(moving.hasAttribute('data-animated')).toBe(true);
	});

	test('mirrored', () => {
		const target = mount([{ season: 'holly', mirrored: true }, { season: 'shogatsu' }]);
		const [mirrored, plain] = target.querySelectorAll('svg[data-season-scene]');
		expect(mirrored.hasAttribute('data-mirrored')).toBe(true);
		expect(plain.hasAttribute('data-mirrored')).toBe(false);
	});

	test('hidden from assistive tech', () => {
		const target = mount([{ season: 'holly' }, { season: 'shogatsu' }]);
		for (const svg of target.querySelectorAll('svg[data-season-scene]')) {
			expect(svg.getAttribute('aria-hidden')).toBe('true');
			expect(svg.getAttribute('focusable')).toBe('false');
			expect(svg.getAttribute('viewBox')).toBe('0 0 640 420');
			expect(svg.querySelector('text')).toBeNull();
			expect(svg.textContent?.trim()).toBe('');
		}
	});
});
