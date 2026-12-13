/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: CTL の新着をリアルタイムで受ける。いま開いているリストの TL を、つないでいるコンカレのサーバーの socket で聞く。
//   socket が使えない（つくれない・つながらない・途中で切れた）間は、30 秒ごとに TL の先頭を取りに行き、増えた投稿だけを知らせる。
//   同意（hasConcrntConsent）が無い間・pause の間は、socket もつくらず、取りにも行かない。

import { Socket } from '@concrnt/client';
import { hasConcrntConsent } from './consent.js';
import { CONCRNT_SCHEMAS } from './service.js';
import type { RealtimeEvent } from '@concrnt/client';
import type { ConcrntService } from './service.js';

export type ConcrntRealtimeState = 'live' | 'reconnecting' | 'polling';

export interface ConcrntTimelineStreamOptions {
	service: ConcrntService;
	timelines: string[];
	/** 新しく見えた投稿の URI。取りに行きでまとめて見つかったときは、TL の並び（新しい順）で渡す。 */
	onNew: (uris: string[]) => void;
	onDeleted: (uri: string) => void;
	/** リアクション・返信などが付いた・外れた投稿の URI。 */
	onUpdated?: (uri: string) => void;
	/** 'idle' は、同意が外れて自分から止まったときだけ知らせる（pause・dispose では知らせない）。 */
	onState: (state: ConcrntRealtimeState | 'idle') => void;
	pollIntervalMs?: number;
	/** false なら socket をつながず、pollIntervalMs ごとに取りに行くだけにする（Hataskey の「リアルタイム」を切っているとき）。この間は onState に点の状態を知らせない。 */
	socket?: boolean;
}

export interface ConcrntTimelineStream {
	setTimelines(timelines: string[]): void;
	/** socket を使うかと、取りに行く間隔（省略は今のまま）を替える。動いている間に替えたら、つなぎ直す・止める。 */
	setSocket(enabled: boolean, pollIntervalMs?: number): void;
	pause(): void;
	resume(): void;
	dispose(): void;
}

export const CONCRNT_POLL_INTERVAL_MS = 30000;
/** socket が開くのを待つ長さ。過ぎたら取りに行きに落とす（socket は裏でつなぎ直しを続ける）。 */
const OPEN_TIMEOUT_MS = 10000;
/** Socket は切れたことを知らせないので、開いているかをこの間隔で見る（Socket 自身の見回りと同じ 1 秒）。 */
const WATCH_INTERVAL_MS = 1000;
/** 取りに行きの差分に使う、見た URI の上限。新しく見たものから残す。 */
const SEEN_LIMIT = 500;
/** 参照をたどる深さの上限（コミュニティの TL は投稿への参照を載せる）。 */
const REFERENCE_DEPTH = 4;

/** created の知らせから、TL に並べる投稿の URI を取り出す（@concrnt/client の TimelineReader と同じたどり方）。 */
function postUriOf(event: RealtimeEvent): string | null {
	let href = event.uri;
	for (let depth = 0; depth < REFERENCE_DEPTH; depth++) {
		const signed = event.documents?.[href];
		if (!signed) break;
		let document: { schema?: unknown; value?: { href?: unknown } };
		try { document = JSON.parse(signed.document); } catch { return null; }
		if (document.schema !== CONCRNT_SCHEMAS.reference) break;
		if (typeof document.value?.href !== 'string') return null;
		href = document.value.href;
	}
	return typeof href === 'string' && href ? href : null;
}

export function createConcrntTimelineStream(options: ConcrntTimelineStreamOptions): ConcrntTimelineStream {
	let pollIntervalMs = options.pollIntervalMs ?? CONCRNT_POLL_INTERVAL_MS;
	let socketEnabled = options.socket ?? true;
	let timelines = [...new Set(options.timelines)];
	let socket: Socket | null = null;
	let mode: 'connecting' | ConcrntRealtimeState = 'connecting';
	let running = false;
	let disposed = false;
	/** pause・dispose のたびに進め、前の回の応答を捨てる。 */
	let run = 0;
	let pollingRun = -1;
	let openDeadline = 0;
	let watchTimer: ReturnType<typeof setInterval> | undefined;
	let pollTimer: ReturnType<typeof setInterval> | undefined;
	const seen = new Set<string>();

	function remember(uri: string): void {
		seen.delete(uri);
		seen.add(uri);
		while (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value!);
	}

	function setMode(next: ConcrntRealtimeState): void {
		if (mode === next) return;
		mode = next;
		// 取りに行くだけの間は、つながらない印ではないので点の状態を知らせない。
		if (socketEnabled) options.onState(next);
	}

	function handle(event: RealtimeEvent): void {
		// 同意が外れてから次の見回りまでの間に届いた知らせも、何も送らせない（受けた側は getMessage を送る）。
		if (!running || !hasConcrntConsent()) return;
		switch (event.type) {
			case 'created': {
				const uri = postUriOf(event);
				if (!uri || seen.has(uri)) return;
				remember(uri);
				options.onNew([uri]);
				return;
			}
			case 'deleted': options.onDeleted(event.uri); return;
			case 'associated':
			case 'unassociated': options.onUpdated?.(event.uri); return;
		}
	}

	async function poll(): Promise<void> {
		const current = run;
		if (!running || pollingRun === current || !hasConcrntConsent()) return;
		pollingRun = current;
		const reading = timelines;
		try {
			const uris = await options.service.getRecentTimelineUris(reading);
			// 待つ間に pause された・リストが替わったなら捨てる。
			if (current !== run || !running || reading !== timelines) return;
			const fresh = [...new Set(uris)].filter(uri => !seen.has(uri));
			// 古いものから覚え、上限で消えるのを古い側にする。
			for (const uri of [...fresh].reverse()) remember(uri);
			if (fresh.length) options.onNew(fresh);
		} catch {
			// 次の回にまた取りに行く。
		} finally {
			if (pollingRun === current) pollingRun = -1;
		}
	}

	function stopPolling(): void {
		globalThis.clearInterval(pollTimer);
		pollTimer = undefined;
	}

	function fallBack(next: 'reconnecting' | 'polling'): void {
		setMode(next);
		pollTimer ??= globalThis.setInterval(() => { void poll(); }, pollIntervalMs);
	}

	function onOpen(): void {
		if (!running) return;
		setMode('live');
		stopPolling();
		// 開くまで・切れていた間の新着は socket に乗らないので、開くたびに 1 度だけ先頭を読み直す。
		void poll();
	}

	function watch(): void {
		if (!running) return;
		if (!hasConcrntConsent()) {
			stop();
			options.onState('idle');
			return;
		}
		if (!socketEnabled) return;
		if (socket?.isOpen) {
			if (mode !== 'live') onOpen();
		} else if (mode === 'live') {
			fallBack('reconnecting');
		} else if (mode === 'connecting' && Date.now() >= openDeadline) {
			fallBack('polling');
		}
	}

	function start(): void {
		if (disposed || running || !hasConcrntConsent()) return;
		running = true;
		const current = ++run;
		mode = 'connecting';
		openDeadline = Date.now() + OPEN_TIMEOUT_MS;
		watchTimer = globalThis.setInterval(watch, WATCH_INTERVAL_MS);
		if (!socketEnabled) {
			// 取りに行くだけ。最初の 1 回は間隔のあとで（いまの TL は読んだばかり）。
			mode = 'polling';
			pollTimer = globalThis.setInterval(() => { void poll(); }, pollIntervalMs);
			return;
		}
		try {
			// Socket はつくった時点でつなぎに行き、切れても自分でつなぎ直す。
			const next = new Socket(options.service.api, options.service.domain);
			socket = next;
			next.listen(timelines, handle);
			next.addOpenListener(onOpen);
			next.connect().catch(() => { if (current === run && mode === 'connecting') fallBack('polling'); });
		} catch {
			socket = null;
			fallBack('polling');
		}
	}

	function stop(): void {
		if (!running) return;
		running = false;
		run++;
		globalThis.clearInterval(watchTimer);
		watchTimer = undefined;
		stopPolling();
		if (socket) {
			retire(socket);
			socket = null;
		}
	}

	function retire(old: Socket): void {
		old.unlisten(timelines, handle);
		old.removeOpenListener(onOpen);
		old.dispose();
		// dispose は呼んだ時点の WebSocket しか閉じない。getServer を待っている connect は、そのあとで WebSocket をつくる。
		// connect() は走っている分をそのまま返す（走っていなければ disposed を見てすぐ終わる）ので、終わるのを待って閉じる。
		void old.connect().catch(() => undefined).then(() => { old.ws?.close?.(); });
	}

	start();

	return {
		setTimelines(next) {
			const value = [...new Set(next)];
			if (value.length === timelines.length && value.every((uri, index) => uri === timelines[index])) return;
			socket?.unlisten(timelines, handle);
			timelines = value;
			socket?.listen(timelines, handle);
			// 差分は新しいリストで取り直す（読みかけの前のリストの応答は poll が捨てる）。
			seen.clear();
		},
		setSocket(enabled, interval) {
			const nextInterval = interval ?? pollIntervalMs;
			if (enabled === socketEnabled && nextInterval === pollIntervalMs) return;
			const wasRunning = running;
			stop();
			socketEnabled = enabled;
			pollIntervalMs = nextInterval;
			if (wasRunning) start();
		},
		pause: stop,
		resume: start,
		dispose() {
			stop();
			disposed = true;
		},
	};
}
