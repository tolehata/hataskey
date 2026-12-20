/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { isSame } from './same.js';
import { safeRssUrl } from '@/components/hataskey3/hk3-rss.js';

// RSS のフィードは、Hataskey UI のデッキと UI S で別々に保存されている。設定では 1 つの一覧にまとめて見せる

export type Feed = { id: string; url: string; name?: string; color?: string };

/** それぞれに保存できる数 */
export const MAX_FEEDS = 5;
export const DEFAULT_FEED_COLOR = '#4a9eff';

type Sides = { deck: readonly Feed[]; s: readonly Feed[] };
/** 一覧の 1 件と、それぞれに保存されている同じ URL の物 */
type Entry = { feed: Feed; deck?: Feed; s?: Feed };

function entriesOf({ deck, s }: Sides): Entry[] {
	const entries = new Map<string, Entry>();
	const ids = new Set<string>();
	for (const [side, feeds] of [['s', s], ['deck', deck]] as const) {
		for (const own of feeds) {
			const entry = entries.get(own.url);
			if (entry != null) {
				entry[side] ??= own;
				// 見せる側に名前が無ければ、もう片方の名前を補う
				if (entry.feed.name == null && own.name != null) entry.feed = { ...entry.feed, name: own.name };
				continue;
			}
			// 片方だけ URL を変えると、違うフィードが同じ id になる
			let id = own.id;
			while (ids.has(id)) id += '-';
			ids.add(id);
			entries.set(own.url, { feed: { ...own, id }, [side]: own });
		}
	}
	return [...entries.values()];
}

/** UI S の順に続けてデッキ。URL が同じなら 1 つ */
export function mergeFeeds(deck: readonly Feed[], s: readonly Feed[]): Feed[] {
	return entriesOf({ deck, s }).map(entry => entry.feed);
}

/**
 * まとめた一覧を変えた next を、それぞれに保存する形に分ける。
 * 両方に入りきるなら、並びと足した物をそろえる。どちらでも、変えていない物はそれぞれの写しのまま残し、変えた物だけを当てる
 */
export function splitFeeds(before: Sides, next: readonly Feed[]): { deck: Feed[]; s: Feed[] } {
	const entries = new Map(entriesOf(before).map(entry => [entry.feed.id, entry]));
	const fits = next.length <= MAX_FEEDS;
	const pick = (side: keyof Sides) => next.flatMap(feed => {
		const entry = entries.get(feed.id);
		const own = entry?.[side];
		// 片側にしか無い物は、入りきるなら足し、入りきらなければ足さない
		if (own == null) return fits ? [{ ...feed }] : [];
		return [isSame(feed, entry!.feed) ? { ...own } : { ...feed, id: own.id }];
	});
	return { deck: pick('deck'), s: pick('s') };
}

/** 以前の設定画面（HataskeyUiSRssSettings.vue）の validFeedUrl と同じ決まり */
export function isFeedUrl(value: string): boolean {
	const url = value.trim();
	return url !== '' && url.length <= 8192 && !/\s/u.test(url) && safeRssUrl(url) != null;
}

/** 空の名前は保存しない */
export function feedName(value: string): string | undefined {
	return value.trim().slice(0, 100) || undefined;
}

export function feedColor(value: string | undefined): string {
	return value != null && /^#[0-9a-f]{6}$/iu.test(value) ? value : DEFAULT_FEED_COLOR;
}
