/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';
import HatagoesRecordDetail from './HatagoesRecordDetail.vue';

vi.mock('@/components/MkWindow.vue', () => ({ default: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }) }));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'en-US' }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => ({ i18n: { ts: { close: 'Close' } } }))().i18n));

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function mount(kind: 'flower' | 'event', item: Record<string, unknown>) {
	const host = window.document.createElement('div');
	window.document.body.append(host);
	const app = createApp({ render: () => h(HatagoesRecordDetail, { kind, item }) });
	app.mount(host);
	cleanups.push(() => { app.unmount(); host.remove(); });
	return host;
}

describe('HataGoes flower detail image', () => {
	test('shows the original species image beside the public nickname of a migrated flower', () => {
		const item = Object.freeze({ name: '記念の花', speciesId: 'legacy', speciesName: 'きらめくバラ', emoji: '🌹' });
		const host = mount('flower', item);
		expect(host.querySelector('h2 img')?.getAttribute('src')).toBe('/client-assets/hatask/flowers/s/legacy-rose.webp');
		expect(host.querySelector('h2')?.textContent).toContain(item.name);
		expect(item.speciesId).toBe('legacy');
	});

	test('does not turn an unsupported explicit species into the name-matched flower', () => {
		const host = mount('flower', { name: 'バラ', speciesId: 'unsupported', speciesName: 'バラ', emoji: '🌹' });
		expect(host.querySelector('h2 img')).toBeNull();
		expect(host.querySelector('h2 .ti-photo-off')).not.toBeNull();
	});

	test('retains the ordinary emoji heading for non-flower records', () => {
		const host = mount('event', { title: '散歩', emoji: '🚶' });
		expect(host.querySelector('h2')?.textContent).toContain('🚶');
		expect(host.querySelector('h2 img')).toBeNull();
	});
});
