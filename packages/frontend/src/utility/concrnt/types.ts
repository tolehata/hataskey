/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type ConcrntVisibility = 'public-observed' | 'restricted' | 'unknown';

export interface ConcrntProfile {
	id: string;
	uri: string;
	name: string;
	avatarUrl?: string;
	bannerUrl?: string;
	description?: string;
	visibility: ConcrntVisibility;
}

export interface ConcrntUserProfile extends ConcrntProfile {
	ccid: string;
}

/** プロフィールのページに出すもの。数が読めないときは null（0 と出さない）。「フォローされています」は遅いので ConcrntService.getFollowsYou で別に読む。 */
export interface ConcrntProfileDetail extends ConcrntUserProfile {
	/** https だけ。title は文書の title、無ければホストとパス。 */
	links: { title: string; url: string }[];
	followingCount: number | null;
	followersCount: number | null;
	/** entity の createdAt（はじめた日）。 */
	startedAt?: string;
	/** entity の別名（よそから来た字のまま）とサーバー。 */
	alias?: string;
	domain?: string;
	profiles: { id: string; name: string }[];
	/** 公式アプリ（concrnt.world）のプロフィールの URL。 */
	webUrl: string;
}

export interface ConcrntReactionUser {
	ccid: string;
	profile: string;
	name: string;
	avatarUrl?: string;
}

export interface ConcrntReactionUsers {
	shortcode: string;
	users: ConcrntReactionUser[];
}

/** 探す（サーバーごとの一覧）で並べるコミュニティ。t/community.json の欄と uri。 */
export interface ConcrntCommunity {
	uri: string;
	name: string;
	shortname?: string;
	description?: string;
	icon?: string;
	banner?: string;
}

/** リストの中身の 1 項目（reference.json）。 */
export interface ConcrntListEntry {
	key: string;
	href: string;
	schema?: string;
}

export interface ConcrntKnownServer {
	domain: string;
	nickname?: string;
	logo?: string;
	offline: boolean;
}

export interface ConcrntList {
	uri: string;
	name: string;
	timelines: string[];
	/** Community / ActivityPub inbox timelines in this list: the ones that can be posted to. */
	communities: string[];
	pinned: boolean;
	excludeSelf: boolean;
	defaultPostHome: boolean;
	defaultPostTimelines: string[];
	/** world-app pins may name the subprofile to post from. */
	defaultProfile?: string;
	/** list.json の iconURL（よそから来た字のまま。描く前に safeConcrntMediaUrl を通す）。 */
	iconUrl?: string;
	/** list.json の description（リストを直す窓のはじめの値）。 */
	description?: string;
}

export interface ConcrntMedia {
	url: string;
	type: string;
	thumbnailUrl?: string;
	alt?: string;
	flag?: string;
	blurhash?: string;
}

export interface ConcrntEmoji {
	shortcode: string;
	imageUrl: string;
}

export interface ConcrntReaction extends ConcrntEmoji {
	count: number;
	ownAssociationUris: string[];
}

export interface ConcrntMessage {
	uri: string;
	key?: string;
	schema: string;
	kind: 'plain' | 'markdown' | 'media' | 'reply' | 'reroute' | 'mfm' | 'ap' | 'atproto' | 'unsupported';
	author: string;
	authorName: string;
	authorAvatarUrl?: string;
	authorProfile: string;
	createdAt: string;
	body: string;
	/** m/mfm.json の flag（CW の字）。空・字でないときは無い。 */
	flag?: string;
	/** AP・Bluesky から来た投稿の指す先。本文はここから取る。 */
	external?: { origin: 'ap'; noteUrl: string; actorUrl?: string } | { origin: 'bluesky'; did: string; atUri: string; cid?: string };
	emojis: Record<string, { imageURL?: string; animURL?: string }>;
	media: ConcrntMedia[];
	targetUri?: string;
	distributes: string[];
	visibility: ConcrntVisibility;
	reactions: ConcrntReaction[];
	associationCounts: Record<string, number>;
	webUrl: string;
}

export interface ConcrntPage<T> {
	items: T[];
	next: string | null;
	/** Items that could not be fetched are not reported as an empty timeline. */
	unavailable: number;
}

export interface ConcrntNotification {
	uri: string;
	schema: string;
	type: 'reaction' | 'like' | 'reply' | 'reroute' | 'mention' | 'follow' | 'other';
	author: string;
	authorName: string;
	authorAvatarUrl?: string;
	authorProfile: string;
	createdAt: string;
	targetUri?: string;
	messageUri?: string;
	emoji?: ConcrntEmoji;
	/** Plain-text excerpt of the related post; never rendered as markup. */
	preview?: string;
}

export interface ConcrntPostInput {
	profile: string;
	body: string;
	postHome?: boolean;
	destinations?: string[];
	media?: ConcrntMedia[];
	emojis?: Record<string, { imageURL?: string; animURL?: string }>;
	replyTo?: string;
	quoteOf?: string;
	/** public requires fresh anonymous reads; inherit does not promise a public audience. */
	visibility: 'public' | 'inherit';
	/** 本文の型。既定は markdown。mfm は m/mfm.json（画像・返信・引用のときは使わない）。 */
	format?: 'markdown' | 'mfm';
	/** 待ってから送る同時投稿が、最初に決めた時刻と鍵を使う。 */
	createdAt?: string;
	key?: string;
}

/** 同時投稿の送り先（どのプロフィールの、ホームと、ほかの宛先）。 */
export interface ConcrntCrosspostTarget {
	profile: string;
	postHome: boolean;
	destinations: string[];
}

export interface ConcrntWriteStep {
	/** entry は絵文字パックの一覧の項目（reference.json）。 */
	/** `delete:<鍵>` はリストの項目を消す段（複数の段を、claimStep で取り違えないよう鍵ごとに別の id にする）。 */
	id: 'record' | 'association' | 'reaction' | 'delete' | 'entry' | `delete:${string}`;
	domain: string;
	/** Exact unsigned wire document, including the original createdAt and record key. */
	document: string;
	state: 'prepared' | 'submitting' | 'confirmed' | 'unknown';
	receipt?: { cckv: string; ccfs: string };
	/** 配列をまるごと書く文書と、リストを直す文書だけ。書く直前に読み直した中身（JSON）。再開のとき、いまの文書と比べる。 */
	base?: string;
}

export interface ConcrntOperation {
	version: 1;
	id: string;
	ccid: string;
	domain: string;
	profile: string;
	createdAt: string;
	/** list はリストの文書を作る・直す（record）・消す（delete。value は `<リストの URI>*` の範囲）。 */
	type: 'post' | 'reply' | 'quote' | 'reaction' | 'delete-reaction' | 'pinned-lists' | 'emoji-packs' | 'list-item' | 'list' | 'crosspost' | 'delete-post';
	/** waiting は同時投稿がコンカレのサーバーにつながるのを待っている間。 */
	status: 'prepared' | 'complete' | 'partial' | 'unknown' | 'cancelled' | 'failed' | 'waiting';
	steps: ConcrntWriteStep[];
	/** Absent on records from before world-app destinations: those were strict public posts. */
	visibility?: 'public' | 'inherit';
	error?: string;
	/** type が crosspost のとき。待ちと送り直しの状態。 */
	crosspost?: {
		noteId: string;
		noteUpdatedAt: string | null;
		schema: 'mfm' | 'media';
		body: string;
		fileIds: string[];
		target: ConcrntCrosspostTarget;
		key: string;
		createdAt: string;
		attempts: number;
		nextAttemptAt: string;
		firstFailedAt?: string;
		cancelReason?: 'noteGone' | 'noteChanged' | 'fileGone' | 'expired';
		/** 送ってみた投稿の記録（publish が作る post の記録）の id。結果が分からない・断られたときに、その記録の確認の結果を拾う。 */
		operationId?: string;
		/** 送ってみた投稿の記録（publish が作る post の記録）の id の全部（送り直すたびに増える。送信履歴でまとめて見せるため）。 */
		operationIds?: string[];
		/** 送ったあとで写しの対応を書けなかった（ノートが消えたなど。status は partial）。自動では消さず、送信履歴から削除を選べる。 */
		copyNotRecorded?: true;
		/** copyNotRecorded の投稿を、利用者が選んで削除した。 */
		copyDeleted?: true;
		/** 送れた投稿の URI と上げた画像。あれば、あとは写しの対応（hata/concrnt/copies/create）を書くだけ。 */
		messageUri?: string;
		mediaUris?: string[];
	};
	/** type が delete-post のとき。消す写しの対応。 */
	copy?: { copyId: string; messageUri: string; mediaUris: string[] };
}

/** 公式アプリと共用のピン留め。知らない欄は読み書きで落とさない。 */
export interface ConcrntPinnedList {
	uri: string;
	defaultPostHome: boolean;
	defaultPostTimelines: string[];
	defaultProfile?: string;
	excludeSelf?: boolean;
	isIconTab?: boolean;
	[unknown: string]: unknown;
}

export interface ConcrntPublishResult {
	status: ConcrntOperation['status'];
	operation: ConcrntOperation;
	messageUri?: string;
	associationUri?: string;
	error?: string;
	/** 絵文字パックを足そうとしたら、もう一覧にあった（何も書いていない）。 */
	alreadyAdded?: true;
	/** status が unknown で、送る段がサーバーにつながらなかった（届かない・5xx。時間切れは含めない）。画面の字には出さない。 */
	offline?: true;
}

export interface ConcrntUploadOptions {
	profile: string;
	replyTo?: string;
	postHome?: boolean;
	destinations?: string[];
	visibility: 'public' | 'inherit';
	signal?: AbortSignal;
}

export interface ConcrntEmojiPackage {
	url: string;
	name: string;
	iconUrl?: string;
	emojis: ConcrntEmoji[];
}

export interface ConcrntTimelineInfo {
	uri: string;
	name: string;
	iconUrl?: string;
	/** A read policy limits who sees posts here (鍵). */
	restricted: boolean;
	/** TL の文書の schema（コミュニティ・AP などの見分けに使う）。読めなかったときは無い。 */
	schema?: string;
	/** 旗鯖fork: コミュニティの頭（設計書 6.10）に出す説明とバナー（https のものだけ。描く前にプロキシを通す）。 */
	description?: string;
	banner?: string;
}

/** 投稿の詳細のリアクションのタブの 1 行（だれが、どの絵文字で）。 */
export interface ConcrntReactionEntry extends ConcrntReactionUser {
	/** リアクションの関連の URI（並びの鍵）。 */
	uri: string;
	imageUrl: string;
	shortcode: string;
	createdAt: string;
}

/**
 * 元の文書と署名を確かめた結果（設計書 6.5）。json は字として出す（整えた JSON）。
 * status：valid は署名が正しく鍵も本人のもの、invalid は正しくない、unverifiable はサブキーの文書を読めず確かめきれない。
 */
export interface ConcrntSignedDocument {
	json: string;
	valid: boolean;
	status: 'valid' | 'invalid' | 'unverifiable';
	signer: 'master' | 'subkey' | 'unknown';
	author: string;
	schema: string;
	/** サブキーの ID（cck…）。主鍵のときは無い。 */
	keyId?: string;
	/** 読んだ URI と文書が合わない（持ち主が書き手でない、cckv の key が違う）。このとき valid は false。 */
	uriMismatch?: true;
}

/** CTL の 2 段目の右のカプセルから開く板。 */
export type ConcrntCtlPanel = 'explore' | 'emoji' | 'lists' | 'history';
