/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 「サーバーから切断されました」の状態と置き場。
// 状態はアプリに 1 つ。帯・カード・点線はここを読むだけにして、どの画面に出すかは置き場の登録で決める。
import { computed, nextTick, onScopeDispose, readonly, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';

/** 切れてから帯を出すまで。一瞬の切断で帯や点線がちらつかないようにする */
export const CONNECTION_DOWN_DELAY = 10_000;
/** 「再接続しました」を見せる時間 */
export const CONNECTION_BACK_HOLD = 1_700;
/** そのあと帯をしまい、線を薄くする時間 */
export const CONNECTION_LEAVE = 800;
/** 帯が閉じる動きの長さ（MkConnectionStrip の .viewport の grid-template-rows と同じ） */
export const CONNECTION_COLLAPSE = 350;

export type ConnectionPhase = 'idle' | 'down' | 'dismissed' | 'back' | 'leaving';

export type ConnectionStatus = {
	phase: Readonly<Ref<ConnectionPhase>>;
	/** 帯（カード）を開いておくか。down と、down から戻った back のとき true */
	stripOpen: Readonly<Ref<boolean>>;
	disconnected(): void;
	connected(): void;
	dismiss(): void;
	reset(): void;
};

export function createConnectionStatus(enabled: () => boolean): ConnectionStatus {
	const phase = shallowRef<ConnectionPhase>('idle');
	// 閉じたあとにつながり直したときは、帯をもう一度は出さない（設計 6.1）
	const backShowsStrip = shallowRef(false);
	let downTimer: number | null = null;
	let backTimers: number[] = [];

	function clearDown() {
		if (downTimer != null) window.clearTimeout(downTimer);
		downTimer = null;
	}

	function clearBack() {
		for (const timer of backTimers) window.clearTimeout(timer);
		backTimers = [];
	}

	function disconnected() {
		if (!enabled()) return;
		if (phase.value === 'down' || phase.value === 'dismissed') return;
		clearDown();
		downTimer = window.setTimeout(() => {
			downTimer = null;
			clearBack();
			phase.value = 'down';
		}, CONNECTION_DOWN_DELAY);
	}

	function connected() {
		clearDown();
		if (phase.value !== 'down' && phase.value !== 'dismissed') return;
		backShowsStrip.value = phase.value === 'down';
		phase.value = 'back';
		clearBack();
		backTimers.push(window.setTimeout(() => {
			phase.value = 'leaving';
			backTimers.push(window.setTimeout(() => {
				backTimers = [];
				phase.value = 'idle';
			}, CONNECTION_LEAVE));
		}, CONNECTION_BACK_HOLD));
	}

	function dismiss() {
		if (phase.value === 'down') phase.value = 'dismissed';
	}

	function reset() {
		clearDown();
		clearBack();
		phase.value = 'idle';
	}

	const stripOpen = computed(() => phase.value === 'down' || (phase.value === 'back' && backShowsStrip.value));

	return { phase: readonly(phase), stripOpen, disconnected, connected, dismiss, reset };
}

export type ConnectionStream = {
	on(type: '_connected_' | '_disconnected_', fn: () => void): void;
	off(type: '_connected_' | '_disconnected_', fn: () => void): void;
};

/** ストリームの切断・接続を状態につなぐ。戻り値で外す */
export function bindConnectionStatus(status: ConnectionStatus, stream: ConnectionStream): () => void {
	const onDisconnected = () => status.disconnected();
	const onConnected = () => status.connected();
	stream.on('_disconnected_', onDisconnected);
	stream.on('_connected_', onConnected);
	return () => {
		stream.off('_disconnected_', onDisconnected);
		stream.off('_connected_', onConnected);
	};
}

export type ConnectionHostKind = 'page' | 'navbar' | 'card';
export type ConnectionHost = { kind: ConnectionHostKind; active: Readonly<Ref<boolean>> };
export type ConnectionHosts = { current: Readonly<Ref<ConnectionHost | undefined>>; register(host: ConnectionHost): () => void };

// 画面（ページ）の置き場 ＞ 外側の UI のピル ＞ 右下のカード（設計 8.2）
const HOST_RANK: Record<ConnectionHostKind, number> = { page: 3, navbar: 2, card: 1 };

export function createConnectionHosts(): ConnectionHosts {
	const hosts = shallowRef<ConnectionHost[]>([]);
	// 登録の順番だけに頼らない。順位が高いものを選び、同じ順位では後に登録されたものを選ぶ
	const current = computed(() => {
		let best: ConnectionHost | undefined;
		for (const host of hosts.value) {
			if (!host.active.value) continue;
			if (best == null || HOST_RANK[host.kind] >= HOST_RANK[best.kind]) best = host;
		}
		return best;
	});

	function register(host: ConnectionHost): () => void {
		hosts.value = [...hosts.value, host];
		return () => { hosts.value = hosts.value.filter(entry => entry !== host); };
	}

	return { current, register };
}

/** アプリに 1 つの状態。設定が「控えめに表示」で、ストリームを使っているときだけ動く */
export const connectionStatus = createConnectionStatus(() => store.s.realtimeMode && prefer.s.serverDisconnectedBehavior === 'quiet');
export const connectionHosts = createConnectionHosts();

/** setup の中で呼ぶ。すぐ登録し、スコープが閉じたら外す。自分が選ばれているかを返す */
export function useConnectionHost(kind: ConnectionHostKind, active: Readonly<Ref<boolean>>, hosts: ConnectionHosts = connectionHosts): Readonly<Ref<boolean>> {
	const host: ConnectionHost = { kind, active };
	const release = hosts.register(host);
	onScopeDispose(release);
	return computed(() => hosts.current.value === host);
}

/** 帯・点線を動かしてよいか。アプリのアニメーション設定と、OS の「視差効果を減らす」の両方を見る（設計 6.6） */
export function useConnectionMotion(): Readonly<Ref<boolean>> {
	const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
	const reduced = shallowRef(query?.matches === true);
	const onChange = () => { reduced.value = query?.matches === true; };
	query?.addEventListener('change', onChange);
	onScopeDispose(() => query?.removeEventListener('change', onChange));
	return computed(() => prefer.r.animation.value && !reduced.value);
}

/**
 * 帯が開いている間と、閉じる動き（0.35 秒）の間だけ true。動きを切っている人には、閉じたらすぐ false。
 * 帯が閉じ終わるまで、置き場の幅を保ったり、置き場そのものを出したままにしたりするのに使う
 */
export function useConnectionClosing(shown: Readonly<Ref<boolean>>): Readonly<Ref<boolean>> {
	const motion = useConnectionMotion();
	const lingering = shallowRef(shown.value);
	let timer: number | null = null;
	const clear = () => {
		if (timer == null) return;
		window.clearTimeout(timer);
		timer = null;
	};
	watch(shown, value => {
		clear();
		if (value || !motion.value) {
			lingering.value = value;
			return;
		}
		timer = window.setTimeout(() => {
			timer = null;
			lingering.value = false;
		}, CONNECTION_COLLAPSE);
	}, { flush: 'sync' });
	onScopeDispose(clear);
	return readonly(lingering);
}

/**
 * 浮いているバーの下に、帯が出ている間だけ空けておく高さ（px）。active になったら、描き終えたあとに measure で測る。
 * 開いている間は、画面の大きさが変わるたびに測り直す（回転・セーフエリア）。active でなくなったら、すぐ 0。
 * 伸び縮みの動きは、使う側の CSS の transition で帯（0.35 秒）にそろえる
 */
export function useConnectionInset(active: Readonly<Ref<boolean>>, measure: () => number): Readonly<Ref<number>> {
	const inset = shallowRef(0);
	const update = () => { inset.value = active.value ? Math.max(0, measure()) : 0; };
	const onResize = () => { if (active.value) update(); };
	// バーは v-show で出る。v-show が表示を戻すのは描き直しの最後（flush: 'post' の watch よりあと）なので、
	// 描き直しが終わってから測る。隠れたまま測ると、帯の高さが 0 になる
	const measureAfterRender = () => { void nextTick(update); };
	watch(active, value => {
		if (value) measureAfterRender();
		else inset.value = 0;
	});
	if (active.value) measureAfterRender();
	window.addEventListener('resize', onResize, { passive: true });
	onScopeDispose(() => window.removeEventListener('resize', onResize));
	return readonly(inset);
}

/** root の中で、いま押せる最初の所。押せないもの・inert の中のもの・隠れているもの（箱を持たないもの）は飛ばす */
export function firstFocusableIn(root: HTMLElement | null): HTMLElement | null {
	const candidates = root?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [];
	for (const candidate of candidates) {
		if (candidate.hasAttribute('disabled') || candidate.closest('[inert]') || candidate.getClientRects().length === 0) continue;
		return candidate;
	}
	return null;
}

/** 帯をしまう前に、フォーカスを帯の外（置き場の中の、次に押せる所）へ移す。body に落とさない（設計 6.7） */
export function moveFocusOutOf(el: HTMLElement | null, fallback?: HTMLElement | null): void {
	if (el == null || !el.contains(window.document.activeElement)) return;
	if (fallback != null && fallback.isConnected) {
		fallback.focus();
		return;
	}
	const candidates = el.parentElement?.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])') ?? [];
	for (const candidate of candidates) {
		if (el.contains(candidate) || candidate.hasAttribute('disabled') || candidate.closest('[inert]')) continue;
		candidate.focus();
		if (window.document.activeElement === candidate) return;
	}
}
