/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: コンカレの投稿の詳細のページ（設計書 6.5）で使う、DOM を持たない決まり。

import type { InjectionKey } from 'vue';

/**
 * 投稿の詳細のページが中のカード（ConcrntNote）に渡す印。これがあるカードは「…」に「投稿のページ」を出さず、
 * いま開いている投稿の日時を押しても同じ道すじへは進まない。
 */
export const CONCRNT_DETAIL_PAGE: InjectionKey<{ isCurrent: (uri: string) => boolean }> = Symbol('concrnt-detail-page');

export type ConcrntDistributionKind = 'home' | 'list' | 'community' | 'activitypub' | 'bluesky' | 'timeline';

export interface ConcrntDistributionChip {
	uri: string;
	kind: ConcrntDistributionKind;
	/** 分かった名前（ホームの持ち主・リスト・コミュニティ）。分からなければ無く、画面は種類の名前を出す。 */
	name?: string;
}

/** 配った TL のチップの絵（Tabler だけ）。 */
export const CONCRNT_DISTRIBUTION_ICONS: Record<ConcrntDistributionKind, string> = {
	home: 'ti ti-home',
	list: 'ti ti-list',
	community: 'ti ti-users',
	activitypub: 'ti ti-world',
	bluesky: 'ti ti-brand-bluesky',
	timeline: 'ti ti-list',
};

/** チップを出す TL の上限（それより多い分は出さない。TL の文書を読みに行く数もこれで抑える）。 */
export const CONCRNT_DISTRIBUTION_LIMIT = 12;

const COMMUNITY_SCHEMA = 'https://schema.concrnt.world/t/community.json';

/** URI の形だけで分かる種類（読む前の仮のチップ）。 */
function kindByPath(uri: string): ConcrntDistributionKind | undefined {
	if (/\/concrnt\.world\/profiles\/[^/]+\/home-timeline$/.test(uri)) return 'home';
	if (/\/concrnt\.world\/profiles\/[^/]+\/lists\/[^/]+$/.test(uri)) return 'list';
	return undefined;
}

/** TL の文書の schema で分かる種類。AP・Bluesky は schema の置き場（ap/・atproto/）で見分ける。 */
function kindBySchema(schema: string | undefined): ConcrntDistributionKind | undefined {
	if (!schema) return undefined;
	if (schema === COMMUNITY_SCHEMA) return 'community';
	if (/\/ap\/|activitypub/i.test(schema)) return 'activitypub';
	if (/atproto|bluesky/i.test(schema)) return 'bluesky';
	return undefined;
}

/**
 * 投稿の distributes（配った TL）からチップを作る。重なりは除き、上限までにする。
 * info は TL の文書を読めたときの名前と schema、lists は自分の持っているリスト（名前を出すため）。
 */
export function concrntDistributionChips(
	uris: readonly string[],
	info: Readonly<Record<string, { name?: string; schema?: string } | undefined>> = {},
	lists: readonly { uri: string; name: string }[] = [],
): ConcrntDistributionChip[] {
	return [...new Set(uris)].slice(0, CONCRNT_DISTRIBUTION_LIMIT).map(uri => {
		const list = lists.find(item => item.uri === uri);
		if (list) return { uri, kind: 'list', name: list.name };
		const found = info[uri];
		const kind = kindByPath(uri) ?? kindBySchema(found?.schema) ?? 'timeline';
		// AP・Bluesky は種類の名前だけで足りる（ブリッジの TL の名前は出さない）。
		const name = kind === 'activitypub' || kind === 'bluesky' ? undefined : found?.name || undefined;
		return { uri, kind, ...(name ? { name } : {}) };
	});
}

/** 返信先をさかのぼる数：はじめに 2 件、「さらに読む」で 5 件ずつ、ページの中では 20 件まで（それより上はその投稿のページを開く）。 */
export const CONCRNT_ANCESTOR_FIRST = 2;
export const CONCRNT_ANCESTOR_STEP = 5;
export const CONCRNT_ANCESTOR_LIMIT = 20;
