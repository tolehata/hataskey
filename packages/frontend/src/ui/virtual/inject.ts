/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V の根（ui/virtual.vue）が配る、景色（V_WORLD）と部品どうしの呼び合いの口（V_ACTIONS）。
// V_ACTIONS は virtual.vue が 1 つだけ作って配り、入れ替えない。中身（投稿・人・投稿欄・画面を開く・操作の知らせ）は、
// それを受け持つ部品が registerActions であとから入れる。入るまでは何もしない。goToPage は景色を回す。
// V_CHROME は右上の島と左上・右上のカプセルの殻（chrome/VChrome.vue）が配る。受け取れるのは VChrome の口（slot）の中の部品だけ。

import type { InjectionKey, Ref } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { VWorld } from './world-types.js';

export type VActions = {
	/** 本物の画面を開く（臨時のページ。Task 28） */
	openRoute(path: string): void;
	/** 投稿のカードを開く（Task 22） */
	openNote(note: string | Misskey.entities.Note): void;
	/** 人のカードを開く（Task 22） */
	openProfile(userId: string): void;
	/** 浮かぶ投稿欄を開く（Task 23） */
	openComposer(o?: { reply?: Misskey.entities.Note; renote?: Misskey.entities.Note }): void;
	/** そのページへ回る（景色の goToPage） */
	goToPage(uid: string): void;
	/**
	 * 操作の知らせ（「音を出します」など。モック main.js の notifyUI.say と setToastSink）。人のカード・投稿のカード・Focus・メニューなど、
	 * どの部品もここから出す。VChrome が右上の島に出し、島がまだ測れていなければ virtual.vue の受け皿（画面の上の真ん中の知らせ）へ回す
	 */
	toast(text: string): void;
};

/** あとから入れる中身。goToPage は景色が受け持つので入れない */
export type VActionHandlers = Pick<VActions, 'openRoute' | 'openNote' | 'openProfile' | 'openComposer' | 'toast'>;

export const V_WORLD: InjectionKey<VWorld> = Symbol('V_WORLD');
export const V_ACTIONS: InjectionKey<VActions> = Symbol('V_ACTIONS');

/**
 * 右上の島の胴を板にして開くときの頼み（モック notifications.js の openSheet の opts）。
 * 中身は頼んだ側が Teleport で sheetBody（頭の題を自分で描くなら sheetTitle、頭のボタンは sheetTools）へ描く。
 * 描いてよいのは shownKey が key の間だけ（閉じたあとも、島が縮んで薄れきるまでは shownKey は残る）
 */
export type VSheetOptions = {
	/** どの板か（menu・bell・ann・focus など）。shownKey・sheetKey がこの値になる */
	key: string;
	/** 板の名前（aria-label）。開いたボタンの名前は「{label}を閉じる」になる */
	label: string;
	/** 頭の題の字（省くと label）。空の字なら、頼んだ側が sheetTitle へ描く */
	title?: string;
	/** 開いたボタン。開いている間は × に変わる（aria-expanded）。閉じたらここへフォーカスを返す */
	opener: HTMLElement;
	/** 行の数（5 行まで伸び、それより多いと中で送る）か { height }（胴の高さ） */
	rows?: number | { height: number };
	/** 画面の下から 16px まで伸ばす（通知の一覧・メニュー） */
	fill?: boolean;
	/** 中身の高さに合わせる（Focus） */
	fit?: boolean;
	/** 板の幅（省くと 330） */
	width?: number;
	/** 中身が自分で送る（頭の行の下を中身にそのまま渡す。通知の一覧） */
	bare?: boolean;
	/** 閉じた（どの閉じ方でも） */
	onClose?(): void;
	/** Esc：板の中で戻れる所（通知のフィルタ）から先に戻ったなら true（閉じない） */
	onEscape?(): boolean;
};

/** 左上の箱に、ほかの部品（Task 18 の左上の島・人の所）が付ける印 */
export type VCapFlag = 'open' | 'lifted' | 'off-fire';

/** 右上の島と、左上・右上のカプセルの殻（VChrome が配る口。モック chrome.js と notifications.js の返す物） */
export type VChromeApi = {
	/** 島の胴を板にして開く。別の板が開いている・縮んでいる途中なら、縮み終わってから開く（動きを減らす設定では待たない） */
	openSheet(o: VSheetOptions): void;
	/** 板を閉じる。restoreFocus なら開いたボタンへフォーカスを返す（板の中にフォーカスがあれば、いつも返す） */
	closeSheet(restoreFocus?: boolean): void;
	/** 板が開いているか */
	readonly sheetOpen: Readonly<Ref<boolean>>;
	/** 開いている板の key（閉じている・待っている間は null） */
	readonly sheetKey: Readonly<Ref<string | null>>;
	/** 開いている板（か、縮み終わるのを待っている板）を開いたボタン */
	readonly sheetOpener: Readonly<Ref<HTMLElement | null>>;
	/** 板の箱に今いる中身の key。頼んだ側はこの間だけ Teleport で描く */
	readonly shownKey: Readonly<Ref<string | null>>;
	/** 頭の題（h2）。title を空にした板の頼み手が、絵つきの題を描く所 */
	readonly sheetTitle: Readonly<Ref<HTMLElement | null>>;
	/** 頭の × の左のボタンの並び（.ns-tools） */
	readonly sheetTools: Readonly<Ref<HTMLElement | null>>;
	/** 中身の入れ物（.ns-rows） */
	readonly sheetBody: Readonly<Ref<HTMLElement | null>>;
	/** 操作の知らせを島に出す（トーストの代わり）。島がまだ測れていなければ false（呼んだ側が別の出し方をする） */
	say(text: string): boolean;
	/** 板を閉じ、浮かんでいる通知を鐘へしまう（ページを移ったとき。読んだことにはしない） */
	tuckAway(): void;
	/** 胴が出ていれば { left }（胴の左の縁、画面の px）。出ていなければ null（左上の島が譲るかどうかに使う） */
	readonly body: { left: number } | null;
	/** 浮かんでいる通知の数と「ほか N 件」の数（Task 20 が渡す。島の胴の高さになる） */
	setFloats(f: { count: number; overflow: number }): void;
	/** 浮かんでいる通知を鐘へしまう時（板を開いた・tuckAway）に呼ぶ関数を足す。返す関数で外す */
	onTuck(fn: () => void): () => void;
	/** 左上の箱（.top-left.lc-cap）。Task 18 の島が大きさと輪郭を書く */
	readonly cap: Readonly<Ref<HTMLElement | null>>;
	/** 左上の 1 行目（.lc-row） */
	readonly row: Readonly<Ref<HTMLElement | null>>;
	/** 右上の並び（.top-right。その外 5px が右上のカプセル） */
	readonly cluster: Readonly<Ref<HTMLElement | null>>;
	readonly bellButton: Readonly<Ref<HTMLButtonElement | null>>;
	readonly menuButton: Readonly<Ref<HTMLButtonElement | null>>;
	readonly annButton: Readonly<Ref<HTMLButtonElement | null>>;
	readonly homeButton: Readonly<Ref<HTMLButtonElement | null>>;
	/** 左上の ≡（Task 18 の左メニュー） */
	readonly sideMenuButton: Readonly<Ref<HTMLButtonElement | null>>;
	/** 左上の階の札（Task 18 の操作盤） */
	readonly floorButton: Readonly<Ref<HTMLButtonElement | null>>;
	/** 左上の箱に印を付ける・外す（open は薄れを止める。lifted は幕より手前に上げる。off-fire は人の所を縮める） */
	setCapFlag(name: VCapFlag, on: boolean): void;
	/** 並びを詰め直す（人の所の幅が変わったときなど。大きさの変化は自分でも見ている） */
	fit(): void;
};

export const V_CHROME: InjectionKey<VChromeApi> = Symbol('V_CHROME');

/** createVActions で作った物の、今の中身 */
const tables = new WeakMap<VActions, Partial<VActionHandlers>>();

/** 部品どうしの呼び合いの口を作る。配った物はずっと同じで、中身だけが registerActions で替わる */
export function createVActions(world: Pick<VWorld, 'goToPage'>): VActions {
	const handlers: Partial<VActionHandlers> = {};
	const actions: VActions = {
		openRoute: path => { handlers.openRoute?.(path); },
		openNote: note => { handlers.openNote?.(note); },
		openProfile: userId => { handlers.openProfile?.(userId); },
		openComposer: o => { handlers.openComposer?.(o); },
		goToPage: uid => { world.goToPage(uid); },
		toast: text => { handlers.toast?.(text); },
	};
	tables.set(actions, handlers);
	return actions;
}

/**
 * 中身を入れる。返す関数で外す（そのときまだ自分の入れた中身が入っているものだけを外す）。
 * 部品からは `onBeforeUnmount(registerActions(inject(V_ACTIONS)!, { openNote }))` のように使う
 */
export function registerActions(actions: VActions, partial: Partial<VActionHandlers>): () => void {
	const handlers = tables.get(actions);
	if (!handlers) throw new Error('registerActions: the actions were not made by createVActions');
	const keys = (Object.keys(partial) as (keyof VActionHandlers)[]).filter(k => typeof partial[k] === 'function');
	for (const k of keys) Object.assign(handlers, { [k]: partial[k] });
	return () => {
		for (const k of keys) {
			if (handlers[k] === partial[k]) delete handlers[k];
		}
	};
}
