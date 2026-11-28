/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
const animation = vi.hoisted(() => ({ value: false }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { animation } } }));
vi.mock('@/components/HataFeatureIcon.vue', () => ({ default: { props: ['feature'], render(this: { feature: string }) { return h('i', { 'data-feature': this.feature }); } } }));
import HatagoesAppsCarousel from './HatagoesAppsCarousel.vue';

let cleanup: (() => void) | undefined;
afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	animation.value = false;
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function mount(slides: unknown[], onOpen = vi.fn(), desktop = false) {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(HatagoesAppsCarousel, { slides, onOpen, desktop } as never) });
	app.mount(target);
	cleanup = () => { app.unmount(); target.remove(); };
	await nextTick();
	return target;
}

describe('Apps carousel (Hatask integration step 4)', () => {
	test('draws each slide in its colour and shape, with the kicker, the broken text and an open button', async () => {
		const onOpen = vi.fn();
		const root = await mount([
			{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん、みんなのレシピから。', color: 'green', shape: 'circle' },
			{ id: 'q', app: 'hatask.earthquake', text: '地震・津波の情報を、すぐ確かめる。', color: 'red', shape: 'triangle' },
		], onOpen);
		const slides = [...root.querySelectorAll<HTMLElement>('[aria-roledescription="スライド"]')];
		expect(slides.map(slide => [slide.getAttribute('aria-label'), slide.dataset.shape])).toEqual([['1 / 2', 'circle'], ['2 / 2', 'triangle']]);
		expect(slides[0].style.background.toLowerCase()).toMatch(/#3f6b5c|rgb\(63, 107, 92\)/);
		expect(slides[0].querySelectorAll('circle')).toHaveLength(2);
		expect(slides[1].querySelector('path')).not.toBeNull();
		expect(slides[0].textContent).toContain('RECIPE');
		expect([...slides[0].querySelectorAll('span > span > span')].map(el => el.textContent)).toEqual(['今夜のごはん、', 'みんなのレシピから。']);
		root.querySelector<HTMLButtonElement>('button[aria-label="2枚目"]')?.click();
		await nextTick();
		(slides[1].querySelector('button') as HTMLButtonElement).click();
		expect(onOpen).toHaveBeenCalledWith('hatask.earthquake');
		expect(root.querySelectorAll('[role="group"][aria-label="スライドを選ぶ"] button')).toHaveLength(2);
	});

	test.each([false, true])('desktop slide selection respects reduced motion (%s)', async reduced => {
		vi.useFakeTimers();
		animation.value = true;
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		vi.spyOn(media, 'matches', 'get').mockReturnValue(reduced);
		vi.spyOn(window, 'matchMedia').mockReturnValue(media);
		const root = await mount([
			{ id: 'a', app: 'hatask.recipe', text: 'ごはん', color: 'green', shape: 'circle' },
			{ id: 'b', app: 'hatask.todo', text: 'タスク', color: 'blue', shape: 'wave' },
		], vi.fn(), true);
		const track = root.querySelector('[aria-roledescription="スライド"]')?.parentElement;
		if (!track) throw new Error('Missing slide track');
		Object.defineProperty(track, 'clientWidth', { value: 640 });
		const scrollToSlide = vi.spyOn(track, 'scrollTo').mockImplementation(() => {});
		const dots = root.querySelectorAll<HTMLButtonElement>('[aria-label="スライドを選ぶ"] button');
		dots[1].click();
		await nextTick();
		expect(scrollToSlide).toHaveBeenLastCalledWith({ left: 640, behavior: reduced ? 'auto' : 'smooth' });
		expect(dots[1].getAttribute('aria-current')).toBe('true');
		expect(track.firstElementChild?.hasAttribute('inert')).toBe(true);
		const pause = root.querySelector<HTMLButtonElement>('[aria-label="自動送りを停止"]');
		if (reduced) {
			expect(pause).toBeNull();
			await vi.advanceTimersByTimeAsync(8000);
			expect(scrollToSlide).toHaveBeenCalledTimes(1);
		} else {
			if (!pause) throw new Error('Missing pause control');
			pause.click();
			await nextTick();
			await vi.advanceTimersByTimeAsync(8000);
			expect(scrollToSlide).toHaveBeenCalledTimes(1);
			expect(pause.getAttribute('aria-label')).toBe('自動送りを再開');
			pause.click();
			await nextTick();
			await vi.advanceTimersByTimeAsync(8000);
			expect(scrollToSlide).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' });
		}
	});

	test('shows nothing without slides', async () => {
		const root = await mount([]);
		expect(root.querySelector('section')).toBeNull();
	});
});
