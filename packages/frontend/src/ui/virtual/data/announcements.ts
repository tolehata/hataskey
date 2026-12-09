/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 本物のお知らせを景色へつなぐ。バナー・ダイアログの画面（Task 21）が使う。
//
// - unread は $i.unreadAnnouncements から始める。表示の種類は問わず全部入れる（UI V は自分のバナーで全部見せる）。
// - 新しいお知らせは配信ストリーム（全体）と main チャンネル（個人宛て）の announcementCreated から足す。同じ id は二重にしない。
// - readAllAnnouncements で空にする。
// - markRead は本物の MkAnnouncementDialog と同じく、既読の API → アカウントの未読を更新。失敗したら unread に残す。
// - この層が作られても共通のお知らせダイアログは自動では止まらない。止めるのは UI 側が suppressCommonAnnouncements の札を取ること。

import { ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { Ref } from 'vue';
import { $i } from '@/i.js';
import { updateCurrentAccount } from '@/accounts.js';
import { useStream } from '@/stream.js';
import { misskeyApi } from '@/utility/misskey-api.js';

/** 一覧で取る件数（pages/announcements.vue と同じ） */
const LIST_LIMIT = 100;

export type VAnnouncements = {
	/** 未読のお知らせ（全部の表示の種類） */
	unread: Ref<Misskey.entities.Announcement[]>;
	/** 有効なお知らせの一覧 */
	all(): Promise<Misskey.entities.Announcement[]>;
	markRead(id: string): Promise<void>;
	dispose(): void;
};

export function useAnnouncements(o: { stream?: Misskey.IStream; api?: typeof misskeyApi } = {}): VAnnouncements {
	const stream = o.stream ?? useStream();
	const api = o.api ?? misskeyApi;

	const unread = ref<Misskey.entities.Announcement[]>([...($i?.unreadAnnouncements ?? [])]);

	function onCreated(ev: { announcement: Misskey.entities.Announcement }): void {
		if (unread.value.some(a => a.id === ev.announcement.id)) return;
		unread.value = [...unread.value, ev.announcement];
	}

	function onReadAll(): void {
		unread.value = [];
	}

	stream.on('announcementCreated', onCreated);
	const conn = stream.useChannel('main');
	conn.on('announcementCreated', onCreated);
	conn.on('readAllAnnouncements', onReadAll);

	let disposed = false;

	async function markRead(id: string): Promise<void> {
		await api('i/read-announcement', { announcementId: id });
		unread.value = unread.value.filter(a => a.id !== id);
		if ($i) {
			updateCurrentAccount({
				unreadAnnouncements: $i.unreadAnnouncements.filter(a => a.id !== id),
			});
		}
	}

	return {
		unread,
		all: () => api('announcements', { limit: LIST_LIMIT, isActive: true }),
		markRead,
		dispose() {
			if (disposed) return;
			disposed = true;
			stream.off('announcementCreated', onCreated);
			conn.dispose();
		},
	};
}
