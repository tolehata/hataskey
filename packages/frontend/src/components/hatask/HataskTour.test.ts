/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/hatagoes-home.js', () => ({ loadHatagoesPlanner: vi.fn(), loadHatagoesFlower: vi.fn(), loadHatagoesReading: vi.fn(), loadHatagoesIssues: vi.fn() }));
vi.mock('@/utility/hatagoes-home-v3.js', () => ({ loadHatagoesDaily: vi.fn(), loadHatagoesJournalV3: vi.fn() }));
vi.mock('@/utility/hata-home-notices.js', () => ({ loadHataHomeNotices: vi.fn(), loadHataHomeUnread: vi.fn() }));
vi.mock('@/utility/hata-carousel.js', () => ({ loadHataCarousel: vi.fn() }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature', 'mode'], render(this: { feature: string; mode: string }) { return h('i', { 'data-feature': this.feature, 'data-mode': this.mode }); } } }));
import HataskTour from './HataskTour.vue';
import { htnTourMode } from '@/utility/hatask-new-home.js';

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

async function flush() { for (let i = 0; i < 4; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(migrating: boolean) {
	const done = vi.fn();
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HataskTour, { theme: 'koke', migrating, onDone: done }) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await flush();
	return { target, done };
}

const next = (root: Element) => [...root.querySelectorAll<HTMLButtonElement>('button')].find(b => ['Next', 'Start'].includes(b.textContent?.trim() ?? ''))!;
const title = (root: Element) => root.querySelector<HTMLElement>('[role="dialog"]')!.querySelector(`#${CSS.escape(root.querySelector('[role="dialog"]')!.getAttribute('aria-labelledby')!)}`)?.textContent?.replace(/\s+/g, '');

describe('HataskTour', () => {
	test('new people walk through six steps without a theme step, and Start finishes', async () => {
		const { target, done } = await mount(false);
		const seen: string[] = [];
		for (let i = 0; i < 6; i++) {
			seen.push(`${target.querySelector('header')?.textContent?.replace(/\s+/g, '')}:${title(target)}`);
			if (i < 5) { next(target).click(); await flush(); }
		}
		expect(seen).toEqual([
			'Hatask1/6:WelcometoHatask',
			'Hatask2/6:HataskToDo',
			'Hatask3/6:NowFeeling',
			'Hatask4/6:Flowers',
			'Hatask5/6:HataskApp',
			'Hatask6/6:You\'reAllSet',
		]);
		expect(target.textContent).not.toContain('Choose Your Theme');
		expect(next(target).textContent?.trim()).toBe('Start');
		expect(done).not.toHaveBeenCalled();
		next(target).click();
		expect(done).toHaveBeenCalledOnce();
	});

	test('people from the previous version see NEW LOOK and then finish', async () => {
		const { target, done } = await mount(true);
		expect(target.querySelector('header')?.textContent?.replace(/\s+/g, '')).toBe('Hatask1/2');
		expect(target.textContent).toContain('NEW LOOK');
		expect(target.textContent).toContain('ToDoや記録は、そのまま引き継がれています。');
		next(target).click();
		await flush();
		expect(title(target)).toBe('You\'reAllSet');
		next(target).click();
		expect(done).toHaveBeenCalledOnce();
	});

	test('back returns a step; the dots follow; the screen uses the chosen theme; the demo apps are painted with it', async () => {
		const { target } = await mount(false);
		const root = target.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(root.getAttribute('aria-modal')).toBe('true');
		expect(root.getAttribute('style')).toContain('--hl-bg: #0F1612');
		expect(target.querySelector('[aria-label="もどる"]')).toBeNull();
		for (let i = 0; i < 4; i++) { next(target).click(); await flush(); }
		expect([...target.querySelectorAll('[data-feature]')].map(icon => icon.getAttribute('data-feature'))).toEqual(['cal', 'todo', 'mood', 'meal', 'recipe', 'garden', 'ranking', 'settings']);
		expect(target.querySelector('[data-feature]')?.getAttribute('data-mode')).toBe('theme');
		expect(target.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('5 / 6');
		target.querySelector<HTMLButtonElement>('[aria-label="もどる"]')!.click();
		await flush();
		expect(title(target)).toBe('Flowers');
		expect(target.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('4 / 6');
	});

	test('focus starts on Next', async () => {
		const { target } = await mount(false);
		expect(window.document.activeElement).toBe(next(target));
	});
});

describe('when to show the tour', () => {
	test('new people get the whole tour; old-tutorial people get NEW LOOK once; then nothing', () => {
		expect(htnTourMode({})).toBe('fresh');
		expect(htnTourMode({ tutorialDone: false, newLookTourDone: true })).toBe('fresh');
		expect(htnTourMode({ tutorialDone: true })).toBe('migrating');
		expect(htnTourMode({ tutorialDone: true, newLookTourDone: 'yes' })).toBe('migrating');
		expect(htnTourMode({ tutorialDone: true, newLookTourDone: true })).toBeNull();
	});
});
