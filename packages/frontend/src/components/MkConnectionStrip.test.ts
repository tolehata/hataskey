/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp, h, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'vue';
import MkConnectionStrip from './MkConnectionStrip.vue';
import MkConnectionStatusBody from './MkConnectionStatusBody.vue';
import { connectionStatus } from '@/utility/connection-status.js';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: true, serverDisconnectedBehavior: 'quiet' }, r: { animation: ref(true), serverDisconnectedBehavior: ref('quiet') } } };
});
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));
vi.mock('@/i18n.js', () => ({
	i18n: { ts: {
		disconnectedFromServer: 'サーバーから切断されました',
		reload: 'リロード',
		close: '閉じる',
		_hata: { connectionStatus: { reconnecting: '自動で再接続しています…', reconnected: '再接続しました' } },
	} },
}));

let app: App | undefined;
let frames: FrameRequestCallback[] = [];

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	frames = [];
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
	vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
	app?.unmount();
	app = undefined;
	connectionStatus.reset();
	window.document.body.innerHTML = '';
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

function runFrames() {
	const pending = frames.splice(0);
	for (const cb of pending) cb(0);
}

async function goDown() {
	connectionStatus.disconnected();
	vi.advanceTimersByTime(10_000);
	await nextTick();
}

async function mountStrip(place: 'navbar' | 'navbarMobile' | 'case' = 'navbar') {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	app = createApp({ render: () => h('div', { class: 'host' }, [h('button', { id: 'before', type: 'button' }, 'before'), h(MkConnectionStrip, { place })]) });
	app.mount(root);
	await nextTick();
	return root.querySelector<HTMLElement>('[data-connection-strip]')!;
}

describe('MkConnectionStrip', () => {
	it('stays closed and inert while idle', async () => {
		const strip = await mountStrip();
		expect(strip.dataset.open).toBe('false');
		expect(strip.hasAttribute('inert')).toBe(true);
	});

	it('opens with title, sub and two icon buttons when down', async () => {
		const strip = await mountStrip();
		await goDown();
		expect(strip.dataset.open).toBe('true');
		expect(strip.hasAttribute('inert')).toBe(false);
		expect(strip.getAttribute('role')).toBe('status');
		expect(strip.getAttribute('aria-live')).toBe('polite');
		expect(strip.textContent).toContain('サーバーから切断されました');
		expect(strip.textContent).toContain('自動で再接続しています…');
		const buttons = [...strip.querySelectorAll('button')];
		expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['リロード', '閉じる']);
		expect(buttons.map(b => b.getAttribute('title'))).toEqual(['リロード', '閉じる']);
		expect(strip.querySelector('.ti-plug-connected-x')).not.toBeNull();
		expect(buttons[0].querySelector('.ti-refresh')).not.toBeNull();
		expect(buttons[1].querySelector('.ti-x')).not.toBeNull();
	});

	it('shows the reconnected copy with a check and disables the capsule when back', async () => {
		const strip = await mountStrip();
		await goDown();
		connectionStatus.connected();
		await nextTick();
		expect(strip.querySelector('[data-copy="back"]')?.getAttribute('aria-hidden')).toBeNull();
		expect(strip.querySelector('[data-copy="down"]')?.getAttribute('aria-hidden')).toBe('true');
		expect(strip.querySelector('.ti-check')).not.toBeNull();
		for (const button of strip.querySelectorAll('button')) {
			expect(button.getAttribute('tabindex')).toBe('-1');
			expect(button.disabled).toBe(true);
		}
	});

	it('emits reload and close from the body', async () => {
		const onReload = vi.fn();
		const onClose = vi.fn();
		const root = window.document.createElement('div');
		window.document.body.append(root);
		app = createApp({ render: () => h(MkConnectionStatusBody, { layout: 'strip', back: false, onReload, onClose }) });
		app.mount(root);
		await nextTick();
		const [reload, close] = root.querySelectorAll('button');
		reload.click();
		close.click();
		expect(onReload).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(root.querySelector('[data-connection-body]')?.getAttribute('data-layout')).toBe('strip');
	});

	it('closes on × and keeps focus inside the host', async () => {
		const strip = await mountStrip();
		await goDown();
		const close = strip.querySelectorAll('button')[1];
		close.focus();
		close.click();
		await nextTick();
		expect(connectionStatus.phase.value).toBe('dismissed');
		expect(window.document.activeElement?.id).toBe('before');
	});

	// スマホのタイムライン以外の画面では、ピルに帯しか入っていない。置き場の外から渡された移し先へ移し、body に落とさない
	it('moves focus to the given fallback when the host has nothing else to focus', async () => {
		const outside = window.document.createElement('button');
		outside.type = 'button';
		outside.id = 'outside';
		window.document.body.append(outside);
		const root = window.document.createElement('div');
		window.document.body.append(root);
		app = createApp({ render: () => h('div', { class: 'host' }, [h(MkConnectionStrip, { place: 'navbarMobile', focusFallback: () => outside })]) });
		app.mount(root);
		await nextTick();
		await goDown();
		const close = root.querySelectorAll<HTMLButtonElement>('[data-connection-strip] button')[1];
		close.focus();
		close.click();
		await nextTick();
		expect(window.document.activeElement?.id).toBe('outside');
	});

	it('marks the place', async () => {
		const strip = await mountStrip('navbarMobile');
		expect(strip.dataset.place).toBe('navbarMobile');
	});

	it('appears without motion when already down at mount', async () => {
		await goDown();
		const strip = await mountStrip();
		expect(strip.dataset.instant).toBe('true');
		runFrames();
		runFrames();
		await nextTick();
		expect(strip.dataset.instant).toBeUndefined();
	});

	// スマホのタイムライン以外の画面では、帯が出ている間だけ中身を下げる。閉じている間（高さ 0 の間）でも、開ききったときの高さを返す
	it('reports the height it takes when fully open, even while closed', async () => {
		const holder: { strip: InstanceType<typeof MkConnectionStrip> | null } = { strip: null };
		const root = window.document.createElement('div');
		window.document.body.append(root);
		app = createApp({ render: () => h(MkConnectionStrip, { place: 'navbarMobile', ref: (value: unknown) => { holder.strip = value as InstanceType<typeof MkConnectionStrip> | null; } }) });
		app.mount(root);
		await nextTick();
		const viewport = root.querySelector<HTMLElement>('[data-connection-strip]');
		const clip = viewport?.firstElementChild;
		if (viewport == null || clip == null) throw new Error('Missing strip');
		Object.defineProperty(clip, 'scrollHeight', { configurable: true, value: 52 });
		expect(viewport.dataset.open).toBe('false');
		expect(holder.strip?.openHeight()).toBe(52);
	});

	// 帯の中身の幅（約 380px）が、幅を中身に合わせるピルやカプセルを、閉じている間も広げてしまわないように。
	// 開いている間と閉じる動き（0.35 秒）の間は、中身の幅で置き場を広げる（モックと同じ）
	it('gives up its width only after it has closed', async () => {
		const strip = await mountStrip();
		expect(strip.dataset.collapsed).toBe('true');
		await goDown();
		expect(strip.dataset.collapsed).toBeUndefined();
		connectionStatus.dismiss();
		await nextTick();
		vi.advanceTimersByTime(349);
		await nextTick();
		expect(strip.dataset.collapsed).toBeUndefined();
		vi.advanceTimersByTime(1);
		await nextTick();
		expect(strip.dataset.collapsed).toBe('true');
		const sfc = readFileSync(resolve(process.cwd(), 'src/components/MkConnectionStrip.vue'), 'utf8');
		const rule = sfc.match(/\.viewport\[data-collapsed='true'\] \{([^}]*)\}/)?.[1] ?? '';
		expect(rule.replace(/\s+/g, '')).toContain('contain:inline-size;');
	});
});
