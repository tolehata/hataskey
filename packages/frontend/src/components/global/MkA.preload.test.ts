/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import MkA from './MkA.vue';

const mocks = vi.hoisted(() => ({ preload: vi.fn(), push: vi.fn() }));
vi.mock('@@/js/config.js', () => ({ url: 'https://example.test' }));
vi.mock('@/os.js', () => ({ contextMenu: vi.fn(), pageWindow: vi.fn() }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {} } }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: mocks.push, resolve: () => null, currentRoute: { value: {} } }) }));
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/page-preload.js', () => ({ preloadPage: mocks.preload }));

const cleanups: (() => void)[] = [];
beforeEach(() => { mocks.preload.mockReset(); mocks.push.mockReset(); });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(props: Record<string, unknown> = {}, provided: Record<string, unknown> = {}): HTMLAnchorElement {
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(MkA, { to: '/notes/a', ...props }, () => 'link') });
	for (const [key, value] of Object.entries(provided)) app.provide(key, value);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	return target.querySelector('a')!;
}

function press(link: HTMLElement, init: Record<string, unknown> = {}): Event {
	const event = new Event('pointerdown', { bubbles: true, cancelable: true });
	for (const [key, value] of Object.entries({ button: 0, isPrimary: true, pointerType: 'mouse', metaKey: false, altKey: false, ctrlKey: false, shiftKey: false, ...init })) {
		Object.defineProperty(event, key, { value });
	}
	link.dispatchEvent(event);
	return event;
}

describe('リンクを押した時点の先読み', () => {
	test.each(['mouse', 'touch'])('%s で押したら、行き先を先読みする。まだ移らず、既定の動きも止めない', pointerType => {
		for (const noteClick of [false, true]) {
			mocks.preload.mockReset();
			const link = mount({ noteClick });
			const reached = vi.fn();
			link.parentElement!.addEventListener('pointerdown', reached);
			const event = press(link, { pointerType });
			expect(mocks.preload).toHaveBeenCalledExactlyOnceWith('/notes/a');
			expect(event.defaultPrevented).toBe(false);
			expect(reached).toHaveBeenCalledOnce();
			expect(mocks.push).not.toHaveBeenCalled();
		}
	});

	test('設定の中のリンクは、読み替えた行き先を先読みする', () => {
		press(mount({ to: '/settings/x' }, { settingsLinkDestination: (path: string) => `/old${path}` }));
		expect(mocks.preload).toHaveBeenCalledExactlyOnceWith('/old/settings/x');
	});

	test.each([
		['主ボタン以外', { button: 1 }, {}],
		['2 本目の指', { isPrimary: false, pointerType: 'touch' }, {}],
		['ペン', { pointerType: 'pen' }, {}],
		['修飾キー（新しいタブ）', { metaKey: true }, {}],
		['修飾キー（小窓）', { shiftKey: true }, {}],
		['小窓で開くリンク', {}, { behavior: 'window' }],
		['ブラウザーで開くリンク', {}, { behavior: 'browser' }],
		['新しい窓', {}, { target: '_blank' }],
		['ダウンロード', {}, { download: '' }],
		['押せないリンク', {}, { disabled: '' }],
		['押せないリンク（aria）', {}, { 'aria-disabled': 'true' }],
		['外のサイト', {}, { to: 'https://other.test/' }],
		['外のサイト（// 始まり）', {}, { to: '//other.test/' }],
	] as const)('%s では先読みしない', (_name, init, props) => {
		press(mount(props), init);
		expect(mocks.preload).not.toHaveBeenCalled();
	});

	test('押したあとの click は、今までどおり 1 回だけ移る', () => {
		const link = mount();
		press(link);
		link.click();
		expect(mocks.push).toHaveBeenCalledExactlyOnceWith('/notes/a', null);
	});
});
