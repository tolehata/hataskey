/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork(2026-12-02): 表と URL はこのファイル、設定を読む関数（useHatakyuBranding など）は hatakyu-assets.ts に分けた。
 *   表だけを使う部品（HataKyuArt など）が設定のモジュール（@/preferences.js）を読み込まないようにするため
 *   （テストで設定のモジュールが最初に読まれると、そこからの循環で prefer が未定義のまま使われる）。
 *   ほかの画面は今までどおり hatakyu-assets.js から読めばよい（同じものを出し直している）。
 */

/**
 * Hataskey fork: ハタキュアセットの中央レジストリ。
 *
 * ⚠️画面ごとに raw な URL を書かず、必ずこのレジストリの key を経由する。
 *   実体は packages/frontend/assets/hatakyu/ に置き、/client-assets/hatakyu/ で配信される。
 * ⚠️このファイルは対応表(Hataskey_ハタキュアセット対応表.csv)から生成した内容と一致させること。
 *   canonical 名を変えるときは、実ファイル・この表・利用箇所を同時に直す。
 *   アセットの権利・ライセンス条件は assets/hatakyu/NOTICE.md を正本とする。
 *
 * status は対応表の区分をそのまま持つ:
 *   'active'   … 今回の統合で実際に使う
 *   'reserved' … 将来用に登録だけする(使い切りを目的に無理へ差し込まない)
 */

export const HATAKYU_ASSET_BASE = '/client-assets/hatakyu' as const;

export type HatakyuAssetStatus = 'active' | 'reserved';

export type HatakyuAssetDef = {
	/** 配信ファイル名(ASCII kebab-case)。 */
	file: string;
	status: HatakyuAssetStatus;
};

export const HATAKYU_ASSETS = {
	/** デフォルト「ありません」 */
	bored: { file: 'bored.png', status: 'active' },
	/** アカウント削除確認ダイアログ */
	bowDeep: { file: 'bow-deep.png', status: 'active' },
	/** 謝意・クレジット用候補 */
	bowRespectful: { file: 'bow-respectful.png', status: 'reserved' },
	/** 完了/謝意用候補 */
	bowSimple: { file: 'bow-simple.png', status: 'reserved' },
	/** info のダイアログ、会話/フィードバック候補 */
	chatting: { file: 'chatting.png', status: 'active' },
	/** 絵文字を確かめる(眺める)。絵文字の詳細・HataFeedの絵文字申請の確認候補・ハタキュテーマの HataFeed「CUSTOM EMOJI」のタイル */
	checkingEmoji: { file: 'checking-emoji.png', status: 'active' },
	/** Hatask、予定/時刻関連 */
	checkingTime: { file: 'checking-time.png', status: 'active' },
	/** Hataskの食事記録・食事系の空状態/案内 */
	chefCooking: { file: 'chef-cooking.png', status: 'active' },
	/** 新しい設定画面の見本の画像（縦長）。chef-cooking.png を、無地の地（500×750・#fff6e0）に等倍で置いたもの */
	chefCookingTall: { file: 'chef-cooking-tall.png', status: 'active' },
	/** 絵文字パレット設定・リアクション選択 */
	choosingEmoji: { file: 'choosing-emoji.png', status: 'active' },
	/** 冬・聖夜の季節案内候補 */
	christmasTree: { file: 'christmas-tree.png', status: 'reserved' },
	/** 天気エフェクト説明候補 */
	coldShivering: { file: 'cold-shivering.png', status: 'reserved' },
	/** サービス連携、UIカテゴリ */
	computerChat: { file: 'computer-chat.png', status: 'active' },
	/** マスコット設定カテゴリ */
	dogPawUp: { file: 'dog-paw-up.png', status: 'active' },
	/** オンボーディング/開始演出候補・ハタキュテーマの空っぽ表示（Hatady・HataFeed のスマホ） */
	dogRunning: { file: 'dog-running.png', status: 'active' },
	/** 遷移/移動の案内候補・ハタキュテーマの Hatady のフィードの空っぽ表示（昼） */
	dogSidewalk: { file: 'dog-sidewalk.png', status: 'active' },
	/** HataFeedのイシュー作成候補・ハタキュテーマの HataFeed「NEW ISSUE」のタイル */
	drawingIssue: { file: 'drawing-issue.png', status: 'active' },
	/** Hataskの食事記録(間食)候補・ハタキュテーマの Hatask の Meal（夜） */
	eatingSnack: { file: 'eating-snack.png', status: 'active' },
	/** Hataskの食事記録(甘いもの)・ごほうび候補 */
	eatingSweets: { file: 'eating-sweets.png', status: 'reserved' },
	/** エラーのダイアログ(記号アイコンの✕の置き換え)・アップロード失敗 */
	faceCrossed: { file: 'face-crossed.png', status: 'active' },
	/** 学校・大学の予定候補 */
	goingToSchool: { file: 'going-to-school.png', status: 'reserved' },
	/** 仕事・職場の予定候補 */
	goingToWork: { file: 'going-to-work.png', status: 'reserved' },
	/** 招待コードの発行完了ダイアログ */
	handingInviteCode: { file: 'handing-invite-code.png', status: 'active' },
	/** Hataskの応援 */
	heartHands: { file: 'heart-hands.png', status: 'active' },
	/** Hataskeyプロジェクトメンバーのアセットブランディング表示 */
	heartHug: { file: 'heart-hug.png', status: 'active' },
	/** 支援/フィードバック候補 */
	heartHugAlt: { file: 'heart-hug-alt.png', status: 'reserved' },
	/** 天気エフェクト説明候補 */
	hotSun: { file: 'hot-sun.png', status: 'reserved' },
	/** サウンド設定 */
	listeningMusic: { file: 'listening-music.png', status: 'active' },
	/** 大きなブランド付き待機状態、削除/整理開始後の案内 */
	loadingWait: { file: 'loading-wait.png', status: 'active' },
	/** 秋の季節案内・のんびり系の空状態候補 */
	lookingAtPotato: { file: 'looking-at-potato.png', status: 'reserved' },
	/** notFound、Hataskの予定/項目なし候補 */
	lookingFor: { file: 'looking-for.png', status: 'active' },
	/** 認証失敗/パスキー未発見候補 */
	lostKey: { file: 'lost-key.png', status: 'reserved' },
	/** 活動なし/休憩候補・ハタキュテーマの「対応が必要」が無いとき・Hatask ToDo が空のとき（夜）・お知らせ */
	lyingDown: { file: 'lying-down.png', status: 'active' },
	/** デフォルト「問題が発生しました」 */
	overwhelmed: { file: 'overwhelmed.png', status: 'active' },
	/** ドライブ、アカウント整理、エクスポート */
	packingBox: { file: 'packing-box.png', status: 'active' },
	/** 画面の読み込みエラー(_error_) */
	pcExploding: { file: 'pc-exploding.png', status: 'active' },
	/** 設定「その他」 */
	questioning: { file: 'questioning.png', status: 'active' },
	/** Hatask/HataFeedのランキング・集計候補・ハタキュテーマの「軌跡」・「STATS」のタイル */
	rankingView: { file: 'ranking-view.png', status: 'active' },
	/** Hatady、フォント設定 */
	readingBook: { file: 'reading-book.png', status: 'active' },
	/** デフォルト「ブロックされています」、ミュートとブロック */
	refusing: { file: 'refusing.png', status: 'active' },
	/** メール設定、HataFeedの空状態 */
	reviewingDocuments: { file: 'reviewing-documents.png', status: 'active' },
	/** 移動・引っ越し・通勤の案内候補 */
	ridingTrain: { file: 'riding-train.png', status: 'reserved' },
	/** 検索結果なし、Hatady/HataFeed検索 */
	searching: { file: 'searching.png', status: 'active' },
	/** セキュリティ、HataFeed利用不可 */
	showingId: { file: 'showing-id.png', status: 'active' },
	/** プライバシー設定 */
	showingKey: { file: 'showing-key.png', status: 'active' },
	/** 休止・おやすみ候補。⚠️この1枚だけ背景が透過でなく、緑の地(#84AEA4)で塗られている */
	sleeping: { file: 'sleeping.png', status: 'reserved' },
	/** テーマ/ビジュアル設定 */
	stargazing: { file: 'stargazing.png', status: 'active' },
	/** Hatadyの勉強記録候補・ハタキュテーマの Hatady「RECORD」のタイル */
	studying: { file: 'studying.png', status: 'active' },
	/** 予期しない事象の案内候補 */
	surprised: { file: 'surprised.png', status: 'active' },
	/** 「今回の更新内容」ヘッダー、Hataskey独自機能入口 */
	treasureFound: { file: 'treasure-found.png', status: 'active' },
	/** Hataskey独自設定の「その他/天気エフェクト」 */
	umbrellaRain: { file: 'umbrella-rain.png', status: 'active' },
	/** アカウントデータ・インポート */
	unpackingBox: { file: 'unpacking-box.png', status: 'active' },
	/** Hatadyを使っている。Hatadyの入口・案内候補・ハタキュテーマの Hatady「記録状況」 */
	usingHatady: { file: 'using-hatady.png', status: 'active' },
	/** HataFeedを使っている。HataFeedの入口・案内候補 */
	usingHatafeed: { file: 'using-hatafeed.png', status: 'reserved' },
	/** Hataskを使っている。Hatask Recap の「使った Hataskey の機能」・Hataskの入口・案内候補 */
	usingHatask: { file: 'using-hatask.png', status: 'active' },
	/** 休止・オフライン・季節案内候補・ハタキュテーマの Hatask ToDo が空のとき（昼） */
	vacation: { file: 'vacation.png', status: 'active' },
	/** Hatadyの映像作品の記録候補 */
	watchingMovie: { file: 'watching-movie.png', status: 'reserved' },
	/** Hataskのお庭/花育成 */
	wateringFlower: { file: 'watering-flower.png', status: 'active' },
	/** 通知カテゴリ、未設定時のデフォルトサーバーアイコン */
	waving: { file: 'waving.png', status: 'active' },
	/** 設定・環境設定・Hataskey全体 */
	wrench: { file: 'wrench.png', status: 'active' },
	/** プラグイン、Hataskey独自機能バナー候補 */
	wrenchAlt: { file: 'wrench-alt.png', status: 'active' },
} as const satisfies Record<string, HatakyuAssetDef>;

export type HatakyuAssetKey = keyof typeof HATAKYU_ASSETS;

/** レジストリの key から配信URLを作る。⚠️URLの組み立てはここに一本化する。 */
export function hatakyuAssetUrl(key: HatakyuAssetKey): string {
	return `${HATAKYU_ASSET_BASE}/${HATAKYU_ASSETS[key].file}`;
}
