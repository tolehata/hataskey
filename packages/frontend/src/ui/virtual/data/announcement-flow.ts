/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの帯・ダイアログ・一覧のつなぎ（モック main.js の refreshAnnouncements 608〜612 行・onRead 631〜635 行・
// firstDialogIn 641・1787 行・dialogOpen を見る案内の門 1837・1863 行）。virtual.vue で 1 つだけ作る。
// - 帯（chrome/VAnnouncementBanner.vue）に出すのは、未読のうち display が banner か normal のもの（新しい順。モックの作り物の並びと同じ）。
//   normal（管理画面の既定）も帯で見せる（UI V は自分のバナーで全部見せる。data/announcements.ts）。帯とダイアログで未読のすべてを覆うので、
//   未読が残る間は右上の「お知らせ」を出さない（virtual.vue の announcementsRead）ままでも、見せる所がなくならない。
//   入力バーの上の段は、帯があり、焚き火のページにいて（onFire ≧ 0.5）、ダイアログの薄暗さが 0.5 未満の間だけ出す（モック announcements.js の update）。
//   薄暗さは景色のコマの dim（ダイアログが world.dim で渡した値。1 コマ遅れ）で見る。
// - ダイアログ（chrome/VAnnouncementDialog.vue）は、未読のうち display が dialog のものを古い順に 1 つずつ。最初は景色のコマで 4.5 秒数えてから
//   （起動のときに未読のダイアログがあるときだけ待つ）。開いている間に届いたダイアログ（useAnnouncements の announcementCreated）も列に入り、
//   今のダイアログが消え終わったら開く（Task 15 で止めた本物のダイアログの代わり）。帯・一覧から開くと今のダイアログを替える（モックの openDialog）。
//   替えられたダイアログは未読のまま列に残り、あとでまた開く。
// - 丸いチェック（confirm）：未読なら useAnnouncements.markRead。できたら「既読にしました」（既読の確認が要るもの）か「お知らせを閉じました」を出して true。
//   失敗したら「既読にできませんでした」を出して false（ダイアログは閉じず、未読に残る）。既読のもの（一覧から開いた）は API を呼ばない。
//   既読は本物のサーバーの既読（$i.unreadAnnouncements と i/read-announcement）で持つので、モックの端末の覚え（logic/ann-read.js）は使わない。
// - blocking：最初のダイアログを待つ間と、ダイアログが開いている間（降りる〜開いた。チェックで閉じ始めるまで）は true。
//   なぞりの案内の門（virtual.vue）が見る。焚き火の案内の門と火の選び板（Task 24）も、これで止める・閉じる（モック main.js 1861・1863 行）。
// - 作っている間は、共通のお知らせダイアログを止める札（suppressCommonAnnouncements）を持つ（起動時の分は main-boot が uiStyle で止める）。

import { computed, readonly, ref, shallowRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { ComputedRef, Ref, ShallowRef } from 'vue';
import type { VAnnouncements } from './announcements.js';
import type { VWorld } from '../world-types.js';
import { suppressCommonAnnouncements } from '@/utility/announcement-dialog-suppression.js';
import { i18n } from '@/i18n.js';

type Announcement = Misskey.entities.Announcement;

/** 起動から最初のダイアログまで（モック main.js の firstDialogIn） */
export const FIRST_DIALOG_MS = 4500;

/** 入力バーの上の段を出す、焚き火のページにいる度合いの下限と、ダイアログの薄暗さの上限（モック announcements.js の update） */
const ON_FIRE = 0.5;
const DIM_MAX = 0.5;

/** 開いているダイアログ。serial は開くたびに増える（同じお知らせを開き直しても別の物。部品の key に使う） */
export type VAnnouncementEntry = { readonly announcement: Announcement; readonly serial: number };

export type VAnnouncementFlow = {
	/** 帯に出すお知らせ（未読の banner と normal。新しい順） */
	banners: ComputedRef<Announcement[]>;
	/** 開いているダイアログ（なければ null） */
	current: Readonly<ShallowRef<VAnnouncementEntry | null>>;
	/** 入力バーの上の段を出したいか（VInputBar の annWanted） */
	annWanted: Readonly<Ref<boolean>>;
	/** ダイアログが開いている（降りる〜開いた）間 */
	dialogOpen: Readonly<Ref<boolean>>;
	/** ほかの案内を出し始めない間（最初のダイアログを待つ間と、ダイアログが開いている間） */
	blocking: ComputedRef<boolean>;
	/** そのお知らせのダイアログを開く（帯・一覧から。開いているダイアログは替える） */
	open(a: Announcement): void;
	/** 丸いチェックを押した：既読にして知らせる。閉じてよければ true */
	confirm(a: Announcement): Promise<boolean>;
	/** そのダイアログがチェックで閉じ始めた */
	closing(serial: number): void;
	/** そのダイアログが消え終わった */
	done(serial: number): void;
	dispose(): void;
};

const at = (a: Announcement) => Date.parse(a.createdAt) || 0;
/** 帯に出す表示の種類（dialog はダイアログの列へ） */
const onBanner = (a: Announcement) => a.display === 'banner' || a.display === 'normal';

export function useAnnouncementFlow(o: {
	/** useAnnouncements（ログインしていなければ null） */
	feed: VAnnouncements | null;
	world: Pick<VWorld, 'events'>;
	/** 操作の知らせ（V_ACTIONS の toast） */
	toast(text: string): void;
}): VAnnouncementFlow {
	const releaseSuppress = suppressCommonAnnouncements();
	const unread = computed(() => o.feed?.unread.value ?? []);
	const banners = computed(() => unread.value.filter(onBanner).sort((a, b) => at(b) - at(a)));
	/** 開くのを待っているダイアログ（古い順） */
	const queue = computed(() => unread.value.filter(a => a.display === 'dialog').sort((a, b) => at(a) - at(b)));

	const current = shallowRef<VAnnouncementEntry | null>(null);
	const dialogOpen = ref(false);
	const annWanted = ref(false);
	/** 最初のダイアログまでの残り（ms。起動のときに未読のダイアログがなければ待たない） */
	let firstIn = queue.value.length > 0 ? FIRST_DIALOG_MS : 0;
	const waiting = ref(firstIn > 0);
	let serial = 0;

	function open(a: Announcement) {
		current.value = { announcement: a, serial: ++serial };
		dialogOpen.value = true;
	}

	const offFrame = o.world.events.on('frame', f => {
		if (firstIn > 0) {
			firstIn -= f.dt;
			if (firstIn <= 0) {
				firstIn = 0;
				waiting.value = false;
			}
		}
		if (firstIn <= 0 && current.value == null) {
			const next = queue.value.at(0);
			if (next) open(next);
		}
		annWanted.value = banners.value.length > 0 && f.onFire >= ON_FIRE && f.dim < DIM_MAX;
	});

	async function confirm(a: Announcement): Promise<boolean> {
		const T = i18n.ts._hata._uiV.announcements;
		try {
			if (o.feed && unread.value.some(x => x.id === a.id)) await o.feed.markRead(a.id);
		} catch {
			o.toast(T.readFailed);
			return false;
		}
		o.toast(a.needConfirmationToRead ? T.readSay : T.closedSay);
		return true;
	}

	let disposed = false;

	return {
		banners,
		// 中身のお知らせはそのまま渡す（readonly で包むと、帯・一覧から受けた物と別の物になる）
		current,
		annWanted: readonly(annWanted),
		dialogOpen: readonly(dialogOpen),
		blocking: computed(() => waiting.value || dialogOpen.value),
		open,
		confirm,
		closing(n) {
			if (current.value?.serial === n) dialogOpen.value = false;
		},
		done(n) {
			if (current.value?.serial !== n) return;
			current.value = null;
			dialogOpen.value = false;
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			offFrame();
			releaseSuppress();
		},
	};
}
