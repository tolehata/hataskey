/* SPDX-License-Identifier: AGPL-3.0-only */
import type { InjectionKey, Ref } from 'vue';
import type { HatagoesApp } from './hatagoes-catalog.js';
import type { HatagoesCatalogEntry } from './hatagoes-catalog.js';
import type { HataLookInput } from './hata-look.js';
import type { HataskHomeLayout } from './hatask-home-layout.js';
import type { HataShellAppsKind } from './hata-shell.js';

/** The mounted application remains the sole owner of its existing save logic. */
export type HataGoesBridge = {
	openSettings: (section?: string) => void | Promise<void>;
	/** 旗鯖fork(統合): シェルの設定画面で変えた設定を、開いている画面へすぐ映す（Hatask）。 */
	applySettings?: (settings: Record<string, unknown>) => void;
	/** 旗鯖fork(統合): シェルの設定画面の「チュートリアルをもう一度」（Hatask）。2026-11-28: 使い方（initial）か新しいところ（update）か。省くと使い方 */
	reopenTutorial?: (kind?: 'initial' | 'update') => void;
	openProjectSwitch?: (event: MouseEvent) => void | Promise<void>;
	/** 旗鯖fork(2026-11-24): 見出しの、今いるタブをもう一度押したとき（HataFeed の狭い窓の詳細を閉じる） */
	reselect?: () => void;
	toggleTodo?: (id: string) => Promise<void>;
	recordMood?: (level: 1 | 2 | 3 | 4 | 5) => Promise<void>;
	water?: (day?: string) => Promise<void>;
	recordMeal?: (slot: 'breakfast' | 'lunch' | 'dinner', signal?: AbortSignal, surface?: HTMLElement) => Promise<void>;
	recordReading?: (bookId: string) => Promise<void>;
	openTool?: (tool: 'whats-new' | 'recap') => void | Promise<void>;
	create: (kind: string, signal?: AbortSignal, surface?: HTMLElement) => void | Promise<void>;
	refresh: () => void | Promise<void>;
	openResult?: (kind: string, id: string, onClosed?: () => void) => void | Promise<void>;
};
export type HataGoesAppearance = { theme: string; projectName?: string; cssVars?: Record<string, string> };
/** Palette captured from the pane that launched a detached popup. */
export type HataGoesTheme = {
	className?: string;
	hataskTheme?: string;
	hataskMode?: string;
	hatadyTheme?: string;
	style?: Record<string, string>;
};
export const HATA_GOES_THEME: InjectionKey<Readonly<Ref<HataGoesTheme>>> = Symbol('HataGoesTheme');
export type HataGoesHost = {
	active: Readonly<Ref<boolean>>;
	hatadyHeader?: {
		date?: Readonly<Ref<HTMLElement | null>>;
		actions: Readonly<Ref<HTMLElement | null>>;
		overview?: Readonly<Ref<HTMLElement | null>>;
	};
	register: (app: HatagoesApp, bridge: HataGoesBridge) => () => void;
	changed: () => void;
	openStandalone?: (path: string) => void;
	launcherApps?: Readonly<Ref<readonly HatagoesCatalogEntry[]>>;
	wide?: Readonly<Ref<boolean>>;
	openLauncherScreen?: (id: string) => void;
	/** Hataskey fork(2026-11-30): シェルの Apps タブを開く。kind を渡すと「Hatask App」「Hataskey App」のどちらを開くか決める */
	openAllApps?: (kind?: HataShellAppsKind) => void;
	/** 旗鯖fork: 新デザインのテーマの名前。HataGoes の中では必ず渡る。渡されない（null）ときだけ各アプリは旧ホームのまま。 */
	newLook?: Readonly<Ref<HataLookInput | null>>; // 旗鯖fork(2026-12-19): 描く配色（組み込みの id か、当てているテーマの配色）
	/**
	 * 旗鯖fork(2026-11-28): 新デザインのテーマ（look）を選び終えたか。false のあいだは最初のテーマ選択（HataLookWelcome）の窓が出ている（出る）ので、
	 * アプリの案内（Hatask のチュートリアル）はその上に重ねず、選び終えるまで待つ。渡されないときは待たない。
	 */
	lookChosen?: Readonly<Ref<boolean>>;
	/**
	 * 旗鯖fork: Hatask 統合の段階①b。PC のホーム（HataskNewHome）が、ほかのアプリの画面・作成・通知の画面を開くのに使う。
	 * navigate はアプリの外の住所（ノート・ユーザーなど）も受け取り、シェルが振り分ける。
	 */
	/** 旗鯖fork: 段階③。デッキ UI の窓（MkPageWindow）の中のシェル。統合ホームをキャンバス MergedDeck の2列にする */
	windowed?: Readonly<Ref<boolean>>;
	/**
	 * 旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホ。シェルが持つ面に、HataFeed の画面が中身を差し込む（Teleport）。
	 * header＝見出しの右（アクションが必要のベル）、caseHost＝見出しの下の入れ物（2タブと「アクションが必要です」）、overlay＝全体に重ねる面（詳細・下のシート）
	 */
	feed?: {
		header: Readonly<Ref<HTMLElement | null>>;
		caseHost: Readonly<Ref<HTMLElement | null>>;
		overlay: Readonly<Ref<HTMLElement | null>>;
	};
	/**
	 * 旗鯖fork(2026-11-26 段階8): Hatady の新しいデザインの PC（キャンバス HatadyPC）。シェルの融合型の見出しに、Hatady の画面が中身を差し込む（Teleport）。
	 * actions＝見出しの右の先頭（デザインを編集・＋・横断検索）、row2＝ナビのカプセルの2段目（絞り込み）、pop＝カプセルの下に開くメニュー（カプセルの箱が基準）
	 * 2026-11-27 段階8g（スマホ）：actions＝見出しの右（横断検索・「…」か設定・じぶん）、row2＝見出しの下の2段目（3タブ・通知・＋）、overlay＝全体に重ねる面（横断検索・じぶん・管理を画面全体で）
	 */
	hatadyLook?: {
		actions: Readonly<Ref<HTMLElement | null>>;
		row2: Readonly<Ref<HTMLElement | null>>;
		pop: Readonly<Ref<HTMLElement | null>>;
		overlay?: Readonly<Ref<HTMLElement | null>>;
	};
	home?: {
		navigate: (path: string) => void;
		create: (app: HatagoesApp, kind: string) => void;
		notifications: () => void;
		/** 旗鯖fork(2026-11-20): 作成の面（スマホは下のナビのケース）を閉じる。Hatask の予定の作成欄の ✕・保存のあとに使う */
		closeCreate?: () => void;
	};
	/** 旗鯖fork(統合 2026-11-18): アプリの設定を、シェルの設定画面（Hatask の項目はその中）で開く。 */
	openSettings?: (app: HatagoesApp, section?: string) => void;
	/** 旗鯖fork: 段階⑥。統合ホームの配置（表示・非表示・列の並び・ウィジェット・ダーク連動）。保存はシェルが受け持つ */
	homeLayout?: Readonly<Ref<HataskHomeLayout>>;
	saveHomeLayout?: (layout: HataskHomeLayout) => Promise<void>;
	/** 設定の「画面で並べ替える」から入る、ホームの列の並べ替え中 */
	homeEditing?: Readonly<Ref<boolean>>;
	endHomeEdit?: () => void;
	/** Hatady・HataFeed を暗く表示する（Hatask の新しいテーマが暗い系で、ダーク連動がオン） */
	darkSync?: Readonly<Ref<boolean>>;
};
export const HATA_GOES_HOST: InjectionKey<HataGoesHost> = Symbol('HataGoesHost');

/**
 * 旗鯖fork(2026-12-25): 殻の「もどる」は外側のルーターで画面を置き換え、中の画面の navHook を通らない。未保存の編集がある画面は、ここに足して引き止める。
 * true を返すと殻は移らない。確認が済んだら、渡された leave を呼んで続きを任せる。
 */
export type HataGoesLeaveGuard = (leave: () => void) => boolean;
export const HATA_GOES_LEAVE_GUARDS: InjectionKey<Set<HataGoesLeaveGuard>> = Symbol('HataGoesLeaveGuards');

/** Popup lifetime belongs to a HataGoes shell, not its currently selected app. */
export type HataGoesPopupSession = {
	active: Readonly<Ref<boolean>>;
	track: (close: () => void) => () => void;
	/** Save dirty local form state before forced popup disposal. */
	preserveDraft: (save: () => void) => () => void;
};
export const HATA_GOES_SESSION: InjectionKey<HataGoesPopupSession> = Symbol('HataGoesPopupSession');

/** Drafts within a detached popup are saved only when that popup is forcibly removed. */
export type HataGoesPopupScope = Pick<HataGoesPopupSession, 'preserveDraft'>;
export const HATA_GOES_POPUP_SCOPE: InjectionKey<HataGoesPopupScope> = Symbol('HataGoesPopupScope');
