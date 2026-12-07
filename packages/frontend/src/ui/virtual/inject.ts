/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V の根（ui/virtual.vue）が配る、景色（V_WORLD）と部品どうしの呼び合いの口（V_ACTIONS）。
// V_ACTIONS は virtual.vue が 1 つだけ作って配り、入れ替えない。中身（投稿・人・投稿欄・画面を開く・操作の知らせ）は、
// それを受け持つ部品が registerActions であとから入れる。入るまでは何もしない。goToPage は景色を回す。
// V_CHROME は右上の島と左上・右上のカプセルの殻（chrome/VChrome.vue）が配る。受け取れるのは VChrome の口（slot）の中の部品だけ。
// V_LEFT_ISLAND は左上の島の口。virtual.vue が 1 つだけ作って配り、入れ替えない。中身（胴の伸び縮み・置き場の要素）は
// 左上の島（chrome/VLeftIsland.vue）が registerLeftIsland であとから入れる。島が入る前に頼まれた置き場は覚えておき、入ったときに作る。

import { shallowRef } from 'vue';
import type { InjectionKey, Ref, ShallowRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { VWorld } from './world-types.js';

export type VActions = {
	/** 本物の画面を開く（臨時のページ。Task 28） */
	openRoute(path: string): void;
	/**
	 * 投稿のカードを開く（Task 22）。from を渡すと、カードはその点（画面の px）から広がって開く（モック main.js の
	 * カプセルからの openNoteCard の from）。渡さなければ下から開く
	 */
	openNote(note: string | Misskey.entities.Note, o?: { from?: { x: number; y: number } }): void;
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
		openNote: (...args) => { handlers.openNote?.(...args); },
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

// ════════ 左上の島の口（モック ui/left-island.js の返す物） ════════

/** 胴に出す中身の名前（logic/left-island.js の leftBody が見る 3 つ。左のメニュー＞人の一覧＞階を移る操作盤の順に勝つ） */
export type VLeftPanelName = 'menu' | 'roster' | 'panel';

/** 出したい大きさ（幅と中身の高さ。bottom を渡すと、そのときだけ画面の下に空ける高さを変える） */
export type VLeftWant = { w: number; h: number; bottom?: number };

/**
 * panel の頼み（モックの panel(name, node, opts) の opts と、差し込む要素 node の形）。
 * 置き場の要素はモックの中身の根そのもの（tag・class・attrs をモックと同じにする。li-panel は島が足す）。中身は根の子を Teleport で描く
 */
export type VLeftPanelOptions = {
	/** 置き場の要素のタグ（省くと div。左メニューは nav） */
	tag?: string;
	/** 置き場の要素の class（CSS モジュールの class とモックの素の名前） */
	class?: readonly string[];
	/** 置き場の要素の属性（id・role・aria-label など） */
	attrs?: Readonly<Record<string, string>>;
	/** 画面の下に空けておく高さ（省くと 16） */
	bottom?: number;
	/** 押して開くもの（左メニュー・人の一覧・操作盤）。どれかを開くと、ほかの exclusive は onEvict で閉じてもらう。開いている間はカプセルに open */
	exclusive?: boolean;
	/** ほかの押して開くものが開いたので、しまった（閉じた状態にそろえてもらう） */
	onEvict?: () => void;
};

/** panel の返す物（モックの want・shown に、置き場の要素と片付けを足したもの） */
export type VLeftPanel = {
	/** 胴の中の置き場（.li-panel）。島が入っている間だけ要素で、入る前・外れたあとは null。中身はここへ Teleport で描く */
	readonly el: Readonly<ShallowRef<HTMLElement | null>>;
	/** 出したい大きさ。null でしまう */
	want(size: VLeftWant | null): void;
	/** いま胴に出ているか（反応する） */
	readonly shown: boolean;
	/** 置き場を返す（部品が外れるとき） */
	dispose(): void;
};

export type VLeftIsland = {
	/** 胴に出す中身の置き場を頼む。同じ名前で頼み直すと、前の頼みは外れる */
	panel(name: VLeftPanelName, opts?: VLeftPanelOptions): VLeftPanel;
	/** いま胴に出したいもの（'menu'・'roster'・'panel'・null。島が入っていなければ null。反応する） */
	readonly kind: VLeftPanelName | null;
	/** 頭の右と下の縁（画面の px。1 行目のまわり 1px を含む）。島が入っていなければ null */
	readonly headRect: { right: number; bottom: number } | null;
};

/** 置き場の頼み（口が持ち、島が読む）。size だけが変わる */
export type VLeftPanelEntry = {
	readonly name: VLeftPanelName;
	readonly tag: string;
	readonly class: readonly string[];
	readonly attrs: Readonly<Record<string, string>>;
	readonly bottom: number;
	readonly exclusive: boolean;
	readonly onEvict: (() => void) | null;
	/** 出したい大きさ（bottom は決めた値）。null でしまう */
	size: { w: number; h: number; bottom: number } | null;
};

/** 左上の島（VLeftIsland）が registerLeftIsland で入れる中身 */
export type VLeftIslandImpl = {
	/** 胴の中に置き場の要素を作って返す */
	add(entry: VLeftPanelEntry): HTMLElement;
	/** 置き場の要素を胴から外す */
	remove(entry: VLeftPanelEntry): void;
	readonly kind: VLeftPanelName | null;
	readonly headRect: { right: number; bottom: number };
};

export const V_LEFT_ISLAND: InjectionKey<VLeftIsland> = Symbol('V_LEFT_ISLAND');

type LeftSlot = { entry: VLeftPanelEntry; el: ShallowRef<HTMLElement | null> };
type LeftTable = { slots: Map<VLeftPanelName, LeftSlot>; impl: ShallowRef<VLeftIslandImpl | null> };

/** createVLeftIsland で作った物の、頼まれた置き場と今の島 */
const leftTables = new WeakMap<VLeftIsland, LeftTable>();

/** 左上の島の口を作る。配った物はずっと同じで、島だけが registerLeftIsland で入れ替わる */
export function createVLeftIsland(): VLeftIsland {
	const slots = new Map<VLeftPanelName, LeftSlot>();
	const impl = shallowRef<VLeftIslandImpl | null>(null);

	function panel(name: VLeftPanelName, opts: VLeftPanelOptions = {}): VLeftPanel {
		if (slots.has(name)) dropSlot(name);
		const entry: VLeftPanelEntry = {
			name,
			tag: opts.tag ?? 'div',
			class: [...(opts.class ?? [])],
			attrs: { ...(opts.attrs ?? {}) },
			bottom: opts.bottom ?? 16,
			exclusive: opts.exclusive ?? false,
			onEvict: opts.onEvict ?? null,
			size: null,
		};
		const slot: LeftSlot = { entry, el: shallowRef(null) };
		slots.set(name, slot);
		if (impl.value) slot.el.value = impl.value.add(entry);
		const live = () => slots.get(name) === slot;
		return {
			el: slot.el,
			want(size) {
				if (!live()) return;
				// どれかを開くと、ほかの押して開くものは閉じてもらう（モックの want と同じ）
				if (size && entry.exclusive) {
					for (const q of slots.values()) {
						if (q === slot || !q.entry.exclusive || !q.entry.size) continue;
						q.entry.size = null;
						q.entry.onEvict?.();
					}
				}
				entry.size = size ? { w: size.w, h: size.h, bottom: size.bottom ?? entry.bottom } : null;
			},
			get shown() {
				return live() && impl.value?.kind === name;
			},
			dispose() {
				if (live()) dropSlot(name);
			},
		};
	}

	/** 置き場を外す（頼みを忘れ、島が入っていれば胴から外す） */
	function dropSlot(name: VLeftPanelName) {
		const slot = slots.get(name);
		if (!slot) return;
		slots.delete(name);
		slot.entry.size = null;
		impl.value?.remove(slot.entry);
		slot.el.value = null;
	}

	const island: VLeftIsland = {
		panel,
		get kind() {
			return impl.value?.kind ?? null;
		},
		get headRect() {
			return impl.value?.headRect ?? null;
		},
	};
	leftTables.set(island, { slots, impl });
	return island;
}

/**
 * 左上の島の中身を入れる。入る前に頼まれていた置き場は、ここで作る。返す関数で外す（置き場の要素は消え、el は null に戻る。頼みは覚えたまま）。
 * 島からは `onBeforeUnmount(registerLeftIsland(inject(V_LEFT_ISLAND)!, impl))` のように使う
 */
export function registerLeftIsland(island: VLeftIsland, impl: VLeftIslandImpl): () => void {
	const table = leftTables.get(island);
	if (!table) throw new Error('registerLeftIsland: the island was not made by createVLeftIsland');
	const prev = table.impl.value;
	if (prev) {
		for (const slot of table.slots.values()) prev.remove(slot.entry);
	}
	table.impl.value = impl;
	for (const slot of table.slots.values()) slot.el.value = impl.add(slot.entry);
	return () => {
		if (table.impl.value !== impl) return;
		for (const slot of table.slots.values()) {
			impl.remove(slot.entry);
			slot.el.value = null;
		}
		table.impl.value = null;
	};
}
