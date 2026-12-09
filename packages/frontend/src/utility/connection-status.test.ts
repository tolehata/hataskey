/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, effectScope, h, nextTick, ref, vShow, watch, withDirectives } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindConnectionStatus, createConnectionHosts, createConnectionStatus, firstFocusableIn, useConnectionClosing, useConnectionHost, useConnectionInset } from './connection-status.js';
import { prefer } from '@/preferences.js';
import type { ConnectionPhase, ConnectionStream } from './connection-status.js';

vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: true, serverDisconnectedBehavior: 'quiet' }, r: { animation: ref(true), serverDisconnectedBehavior: ref('quiet') } } };
});
vi.mock('@/store.js', () => ({ store: { s: { realtimeMode: true } } }));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createConnectionStatus', () => {
	it('waits 10 seconds before showing', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		vi.advanceTimersByTime(9_999);
		expect(s.phase.value).toBe('idle');
		vi.advanceTimersByTime(1);
		expect(s.phase.value).toBe('down');
		expect(s.stripOpen.value).toBe(true);
	});

	it('never shows while flapping within 10 seconds', () => {
		const s = createConnectionStatus(() => true);
		const seen: ConnectionPhase[] = [];
		watch(s.phase, p => seen.push(p), { flush: 'sync' });
		for (let i = 0; i < 5; i++) {
			s.disconnected();
			vi.advanceTimersByTime(6_000);
			s.connected();
			vi.advanceTimersByTime(6_000);
		}
		vi.advanceTimersByTime(20_000);
		expect(seen).toEqual([]);
	});

	it('closes the strip but stays dismissed on ×', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		vi.advanceTimersByTime(10_000);
		s.dismiss();
		expect(s.phase.value).toBe('dismissed');
		expect(s.stripOpen.value).toBe(false);
	});

	it('shows reconnected for 1.7 seconds, then leaves for 0.8 seconds', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		vi.advanceTimersByTime(10_000);
		s.connected();
		expect(s.phase.value).toBe('back');
		expect(s.stripOpen.value).toBe(true);
		vi.advanceTimersByTime(1_699);
		expect(s.phase.value).toBe('back');
		vi.advanceTimersByTime(1);
		expect(s.phase.value).toBe('leaving');
		expect(s.stripOpen.value).toBe(false);
		vi.advanceTimersByTime(799);
		expect(s.phase.value).toBe('leaving');
		vi.advanceTimersByTime(1);
		expect(s.phase.value).toBe('idle');
	});

	it('does not reopen the strip when reconnected after dismissal', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		vi.advanceTimersByTime(10_000);
		s.dismiss();
		s.connected();
		expect(s.phase.value).toBe('back');
		expect(s.stripOpen.value).toBe(false);
	});

	it('waits 10 seconds again when disconnected during the reconnected message', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		vi.advanceTimersByTime(10_000);
		s.connected();
		vi.advanceTimersByTime(500);
		s.disconnected();
		vi.advanceTimersByTime(9_999);
		expect(s.phase.value).toBe('idle');
		vi.advanceTimersByTime(1);
		expect(s.phase.value).toBe('down');
	});

	it('stays idle while disabled', () => {
		const s = createConnectionStatus(() => false);
		s.disconnected();
		vi.advanceTimersByTime(20_000);
		expect(s.phase.value).toBe('idle');
	});

	it('reset clears pending timers', () => {
		const s = createConnectionStatus(() => true);
		s.disconnected();
		s.reset();
		vi.advanceTimersByTime(20_000);
		expect(s.phase.value).toBe('idle');
	});
});

describe('bindConnectionStatus', () => {
	it('follows stream events and unbinds', () => {
		const handlers = new Map<string, () => void>();
		const stream: ConnectionStream = {
			on: vi.fn((type, fn) => { handlers.set(type, fn); }),
			off: vi.fn((type) => { handlers.delete(type); }),
		};
		const s = createConnectionStatus(() => true);
		const unbind = bindConnectionStatus(s, stream);
		handlers.get('_disconnected_')?.();
		vi.advanceTimersByTime(10_000);
		expect(s.phase.value).toBe('down');
		handlers.get('_connected_')?.();
		expect(s.phase.value).toBe('back');
		unbind();
		expect(stream.off).toHaveBeenCalledTimes(2);
		expect(handlers.size).toBe(0);
	});
});

describe('createConnectionHosts', () => {
	it('prefers page over navbar over card regardless of registration order', () => {
		for (const order of [['page', 'navbar', 'card'], ['card', 'navbar', 'page']] as const) {
			const hosts = createConnectionHosts();
			const made = Object.fromEntries(order.map(kind => [kind, { kind, active: ref(true) }]));
			for (const kind of order) hosts.register(made[kind]);
			expect(hosts.current.value).toBe(made.page);
		}
	});

	it('uses the latest active host of the same kind', () => {
		const hosts = createConnectionHosts();
		const first = { kind: 'page' as const, active: ref(true) };
		const second = { kind: 'page' as const, active: ref(true) };
		hosts.register(first);
		hosts.register(second);
		expect(hosts.current.value).toBe(second);
		second.active.value = false;
		expect(hosts.current.value).toBe(first);
	});

	it('switches the owner when active changes', () => {
		const hosts = createConnectionHosts();
		const page = { kind: 'page' as const, active: ref(true) };
		const navbar = { kind: 'navbar' as const, active: ref(true) };
		const card = { kind: 'card' as const, active: ref(true) };
		hosts.register(card);
		hosts.register(navbar);
		hosts.register(page);
		expect(hosts.current.value).toBe(page);
		page.active.value = false;
		expect(hosts.current.value).toBe(navbar);
		navbar.active.value = false;
		expect(hosts.current.value).toBe(card);
		page.active.value = true;
		expect(hosts.current.value).toBe(page);
	});

	it('drops a released host', () => {
		const hosts = createConnectionHosts();
		const page = { kind: 'page' as const, active: ref(true) };
		const release = hosts.register(page);
		release();
		expect(hosts.current.value).toBeUndefined();
	});
});

describe('useConnectionHost', () => {
	it('registers in the scope and releases on dispose', () => {
		const hosts = createConnectionHosts();
		const scope = effectScope();
		const owned = scope.run(() => useConnectionHost('navbar', ref(true), hosts));
		expect(owned?.value).toBe(true);
		expect(hosts.current.value?.kind).toBe('navbar');
		scope.stop();
		expect(hosts.current.value).toBeUndefined();
	});
});

describe('useConnectionClosing', () => {
	// 帯が閉じる動き（0.35 秒）の間は、置き場を出したままにする（スマホの通知だけのピルが、閉じる途中で消えないように）
	it('stays true for the 0.35-second close after the strip closes', async () => {
		const open = ref(true);
		const scope = effectScope();
		const lingering = scope.run(() => useConnectionClosing(open))!;
		expect(lingering.value).toBe(true);
		open.value = false;
		await nextTick();
		vi.advanceTimersByTime(349);
		expect(lingering.value).toBe(true);
		vi.advanceTimersByTime(1);
		expect(lingering.value).toBe(false);
		scope.stop();
	});

	it('stays true when the strip reopens during the close', async () => {
		const open = ref(true);
		const scope = effectScope();
		const lingering = scope.run(() => useConnectionClosing(open))!;
		open.value = false;
		await nextTick();
		vi.advanceTimersByTime(200);
		open.value = true;
		await nextTick();
		vi.advanceTimersByTime(500);
		expect(lingering.value).toBe(true);
		scope.stop();
	});

	it('drops at once without motion', async () => {
		prefer.r.animation.value = false;
		try {
			const open = ref(true);
			const scope = effectScope();
			const lingering = scope.run(() => useConnectionClosing(open))!;
			open.value = false;
			await nextTick();
			expect(lingering.value).toBe(false);
			scope.stop();
		} finally {
			prefer.r.animation.value = true;
		}
	});
});

describe('useConnectionInset', () => {
	// 描き直し（v-show などの後始末を含む）が終わり、そのあとの測り直しまで済むのを待つ
	const afterRender = async () => {
		await nextTick();
		await nextTick();
	};

	// スマホのタイムライン以外の画面では、帯の入ったピルがページの見出しの上に浮く。帯が出ている間だけ、その高さぶん中身を下げる
	it('measures once the bar is drawn after the strip opens, and drops to 0 when it closes', async () => {
		const active = ref(false);
		const measure = vi.fn(() => 70);
		const scope = effectScope();
		const inset = scope.run(() => useConnectionInset(active, measure))!;
		await afterRender();
		expect(inset.value).toBe(0);
		expect(measure).not.toHaveBeenCalled();
		active.value = true;
		expect(inset.value).toBe(0);
		await afterRender();
		expect(inset.value).toBe(70);
		active.value = false;
		await nextTick();
		expect(inset.value).toBe(0);
		expect(measure).toHaveBeenCalledTimes(1);
		scope.stop();
	});

	it('measures again when the window is resized while open, and not while closed', async () => {
		const active = ref(true);
		const measure = vi.fn(() => 70);
		const scope = effectScope();
		const inset = scope.run(() => useConnectionInset(active, measure))!;
		await afterRender();
		expect(inset.value).toBe(70);
		measure.mockReturnValue(94);
		window.dispatchEvent(new Event('resize'));
		expect(inset.value).toBe(94);
		active.value = false;
		await nextTick();
		measure.mockClear();
		window.dispatchEvent(new Event('resize'));
		expect(measure).not.toHaveBeenCalled();
		expect(inset.value).toBe(0);
		scope.stop();
	});

	// バーは v-show で出る。v-show が描き終えたあと（隠れていない状態）で測る。隠れたままだと帯の高さが 0 になり、上下の余白しか空かない
	it('measures after v-show has shown the bar', async () => {
		const active = ref(false);
		const holder: { inset: Readonly<{ value: number }> | null } = { inset: null };
		const root = window.document.createElement('div');
		window.document.body.append(root);
		const app = createApp(defineComponent({
			setup() {
				const bar = ref<HTMLElement | null>(null);
				holder.inset = useConnectionInset(active, () => (bar.value == null || bar.value.style.display === 'none' ? 0 : 70));
				return () => withDirectives(h('div', { ref: bar }), [[vShow, active.value]]);
			},
		}));
		app.mount(root);
		active.value = true;
		await afterRender();
		expect(holder.inset?.value).toBe(70);
		app.unmount();
		root.remove();
	});

	it('stops listening when the scope closes', async () => {
		const active = ref(true);
		const measure = vi.fn(() => 70);
		const scope = effectScope();
		scope.run(() => useConnectionInset(active, measure));
		await afterRender();
		scope.stop();
		measure.mockClear();
		window.dispatchEvent(new Event('resize'));
		expect(measure).not.toHaveBeenCalled();
	});
});

describe('firstFocusableIn', () => {
	it('returns the first control that can take focus, skipping disabled, inert and hidden ones', () => {
		const root = window.document.createElement('div');
		root.innerHTML = '<button type="button" disabled>a</button><div inert><button type="button">b</button></div><button type="button" data-hidden>c</button><a href="#d">d</a><button type="button">e</button>';
		window.document.body.append(root);
		// 試験の DOM は描かないので、箱の有無を決めておく（隠れているものは箱を持たない）
		for (const element of root.querySelectorAll<HTMLElement>('button, a')) {
			element.getClientRects = () => (element.hasAttribute('data-hidden') ? [] : [{}]) as unknown as DOMRectList;
		}
		expect(firstFocusableIn(root)?.textContent).toBe('d');
		expect(firstFocusableIn(null)).toBeNull();
		root.remove();
	});
});
