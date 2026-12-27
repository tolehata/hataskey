/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HataskFlowerImage from './HataskFlowerImage.vue';

vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

describe('HataskFlowerImage', () => {
	test('shows the small version unless the full size is asked for', () => {
		const container = window.document.createElement('div');
		const app = createApp({ render: () => [h(HataskFlowerImage, { flower: { speciesId: 'sp1' }, loading: 'lazy' }), h(HataskFlowerImage, { flower: { speciesId: 'sp1' }, size: 'full' })] });
		app.mount(container); cleanups.push(() => app.unmount());
		const images = [...container.querySelectorAll('img')];
		expect(images.map(image => image.getAttribute('src'))).toEqual(['/client-assets/hatask/flowers/s/sp1.webp', '/client-assets/hatask/flowers/sp1.webp']);
		expect(images.map(image => image.getAttribute('loading'))).toEqual(['lazy', null]);
	});

	test('loads the identified flower and recovers for a new species after failure', async () => {
		const flower = ref({ speciesId: 'sp1', name: 'きょうの花' });
		const container = window.document.createElement('div');
		const app = createApp({ render: () => h(HataskFlowerImage, { flower: flower.value }) });
		app.mount(container); cleanups.push(() => app.unmount());
		const oldImage = container.querySelector('img')!;
		expect(oldImage.getAttribute('src')).toBe('/client-assets/hatask/flowers/s/sp1.webp');
		oldImage.dispatchEvent(new Event('error')); await nextTick();
		expect(container.querySelector('img')).toBeNull();
		flower.value.speciesId = 'sp2'; await nextTick();
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/client-assets/hatask/flowers/s/sp2.webp');
		oldImage.dispatchEvent(new Event('error')); await nextTick();
		expect(container.querySelector('img')?.getAttribute('src')).toBe('/client-assets/hatask/flowers/s/sp2.webp');
		flower.value.speciesId = 'unavailable'; await nextTick();
		expect(container.querySelector('img')).toBeNull();
		expect(container.querySelector('.ti-photo-off')).not.toBeNull();
	});
});
