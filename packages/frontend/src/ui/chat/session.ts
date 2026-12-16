/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onBeforeUnmount, onMounted, provide, ref, shallowReactive, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';
import type { Note } from './timeline-source.js';
import type { Activity } from './activity.js';
import { createHighlights } from './highlight.js';
import { createActivityLog } from './activity.js';
import { workspace } from './workspace.js';
import { createHataskeyNotificationToasts, registerNotificationPageContext, hataskeyNotificationToastsKey } from '@/utility/hataskey-notification-toast.js';
import type { HataskeyToast } from '@/utility/hataskey-notification-toast.js';
import { useGlobalEvent } from '@/events.js';
import { useStream } from '@/stream.js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import { CONCRNT_NOTIFICATION_EVENT } from '@/utility/concrnt/events.js';
import { connectionHosts } from '@/utility/connection-status.js';
import { useHataskeyNavbarNotices } from '@/composables/use-hataskey-navbar-notices.js';

export type Notice = { scope: string; createdAt: number; toast: HataskeyToast };
const copy = i18n.ts._hata._uiC;

export function createChatSession(scope: Ref<string>, target: Ref<HTMLElement | null>, onHome: Ref<boolean>, chatScope: Ref<string> = ref('')) {
	const log = createActivityLog();
	const highlights = createHighlights();
	const notices = shallowRef<Notice[]>([]);
	const offline = ref(!navigator.onLine);
	const inline = computed(() => onHome.value || !!chatScope.value);
	const destination = computed(() => onHome.value ? scope.value : chatScope.value || scope.value);
	const context = createHataskeyNotificationToasts(computed(() => false), computed(() => onHome.value), inline);
	useHataskeyNavbarNotices(context, inline);
	provide(hataskeyNotificationToastsKey, context);
	const stream = useStream();
	let connection: Activity | null = null;
	let release: (() => void) | undefined;
	let releaseHost: (() => void) | undefined;
	const pendingReply = shallowRef<Note | null>(null);
	// KeepAlive の外でも件数とアイコンを同じデータから得る。ノート本文は保存しない。
	const unread = shallowReactive(new Map<string, Map<string, Note['user']>>());
	useGlobalEvent('noteDeleted', noteId => {
		for (const [id, authors] of unread) {
			if (authors.delete(noteId) && !authors.size) unread.delete(id);
		}
	});
	useGlobalEvent('noteRemovedFromAntenna', (antennaId, noteId) => {
		const id = 'antenna:' + antennaId;
		const authors = unread.get(id);
		if (authors?.delete(noteId) && !authors.size) unread.delete(id);
	});
	const positions = new Map<string, number>();

	function disconnected() {
		offline.value = true;
		if (connection || prefer.s.serverDisconnectedBehavior !== 'quiet') return;
		connection = log.begin(destination.value, 'connect', copy.reconnecting, true);
	}

	function networkRestored() {
		// 接続が切れた直後の online はストリーム復帰の保証にならない。
		if (stream.state === 'connected' || !store.r.realtimeMode.value) connected();
	}

	function connected() {
		offline.value = false;
		if (connection) log.complete(connection, copy.reconnected);
		connection = null;
	}

	// 既存の通知の非表示条件を通ったものだけを受け取る。連続した通知も同じフレーム内で落とさない。
	watch(onHome, active => {
		if (active) context.clear();
	}, { flush: 'sync' });
	watch(context.items, (list, previous) => {
		const toast = list[0];
		if (!toast || previous.some(t => t.id === toast.id)) return;
		if (toast.source === 'status') {
			if (!inline.value) return;
			// 通常の通知はチャットでも従来の表示先に残し、今回の案内だけを引き取る。
			context.dismiss(toast.id);
			if (toast.welcomeUser) {
				log.welcome.value = { user: toast.welcomeUser, message: toast.message };
				return;
			}
			const notice = toast.navbarNotice;
			const message = notice?.kind === 'hourlyTime' ? i18n.tsx._hata._navbarNotice.timeSignal({ time: notice.time })
				: notice?.kind === 'emojiAdded' ? i18n.ts._hata._navbarNotice.emojiPrefix + ' :' + notice.emoji.name + ': ' + i18n.ts._hata._navbarNotice.emojiRest
				: toast.message;
			if (message) {
				const manual = notice?.kind === 'noteAction' || toast.favoriteSaved ||
					notice?.kind === 'status' && (notice.icon === 'copied' || notice.icon === 'renote' || notice.icon === 'favorite');
				const row = log.begin(destination.value, 'notice', message, !manual);
				if (notice?.kind === 'emojiAdded') row.emoji = notice.emoji;
				log.complete(row, message);
			}
		} else {
			const key = (t: HataskeyToast) => t.source === 'concrnt' ? t.notification.uri : t.source === 'status' ? '' : t.source + ':' + (t.host ?? '') + ':' + t.notification.id;
			notices.value = [...notices.value.filter(row => key(row.toast) !== key(toast)), { toast, scope: scope.value, createdAt: Date.now() }];
		}
		// 独立ページ上では通常のトーストも表示し、戻ったときは履歴だけを残す。
		if (onHome.value) context.clear();
	}, { flush: 'sync' });

	function concrnt(event: Event) {
		const notification = (event as CustomEvent).detail;
		if (notification) context.enqueueConcrnt(notification, performance.now());
	}

	function external(event: Event) {
		const n = (event as CustomEvent).detail;
		if (n && prefer.s['external.enabled']) context.enqueue(n, 'external', performance.now(), prefer.s['external.host'] || undefined);
	}

	onMounted(() => {
		context.target.value = target.value;
		release = registerNotificationPageContext(context, () => inline.value);
		releaseHost = connectionHosts.register({ kind: 'navbar', active: inline });
		stream.on('_connected_', connected);
		stream.on('_disconnected_', disconnected);
		window.addEventListener('offline', disconnected);
		window.addEventListener('online', networkRestored);
		window.addEventListener('external-notification', external);
		window.addEventListener(CONCRNT_NOTIFICATION_EVENT, concrnt);
		if (offline.value || stream.state === 'reconnecting') disconnected();
	});
	onBeforeUnmount(() => {
		stream.off('_connected_', connected);
		stream.off('_disconnected_', disconnected);
		window.removeEventListener('offline', disconnected);
		window.removeEventListener('online', networkRestored);
		window.removeEventListener('external-notification', external);
		window.removeEventListener(CONCRNT_NOTIFICATION_EVENT, concrnt);
		release?.();
		releaseHost?.();
		log.dispose();
		notices.value = [];
	});
	return { log, highlights, notices, unread, positions, pendingReply, offline, live: computed(() => store.r.realtimeMode.value), progress: computed(() => workspace.value?.showProgress !== false) };
}
