/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { SettingChanger } from './change.js';
import type { PREF_DEF } from '@/preferences/def.js';
import type { Router } from '@/router.js';

export type PrefKey = keyof typeof PREF_DEF;

// どの UI で出すか（simple = Hataskey UI、s = UI S、c = 会話形式の Hataskey UI C、v = UI V、misskey = Misskey 標準）
export type UiId = 'simple' | 's' | 'c' | 'v' | 'misskey';

export type SettingKind = 'switch' | 'segment' | 'select' | 'range' | 'chips' | 'order' | 'color' | 'action' | 'nav' | 'text' | 'area' | 'custom';

export type AccountPatch = Misskey.Endpoints['i/update']['req'];

// 変更のあとにすること
export type SettingAfter = 'reload' | 'timeline' | 'notification';

export type SettingStore<T> = {
	/** Vue の computed の中で読むと追跡される */
	get(): T;
	/** 保存できなかったら reject する。reject したとき、端末の値はすでに新しい値になっていることがある（前の値に戻すのは呼び出し側） */
	set(value: T): Promise<void>;
	/** set(initial()) */
	reset(): Promise<void>;
	initial(): T;
	/**
	 * set が触りうる保存値だけを、今の形のまま控える。返した関数は、それを元どおりに戻す（何度呼んでもよい）。
	 * set(前の値) では、一緒に変わった値や、見えていない側の値まで戻らないので、戻すときはこちらを使う。
	 * 返した関数も set と同じで、端末の値は呼んだ時点で戻り、保存できなければ reject する
	 */
	snapshot(): () => Promise<void>;
	/** 失敗した値を戻すこともできなかったときに、見せている値を捨てて、保存されている値を見せる。端末の値を直に見せる物には要らない */
	showSaved?(): void;
	/** 同期・アカウントごとの値のメニューに使う。無ければ空 */
	prefKeys: readonly PrefKey[];
};

/** 押した行。anchor はメニューを出すボタン、router は設定を開いている所（ウィンドウやデッキの列）のルーター、changer は値を変える受け口 */
export type SettingRunContext = { anchor?: HTMLElement | null; router?: Router | null; changer?: SettingChanger };

export type SettingDef<T = any> = {
	key: string;
	page: string;
	label: string;
	kind: SettingKind;
	/** action は null */
	store: SettingStore<T> | null;
	/** group は、select のメニューで、同じ group の選択肢の前に出す見出し */
	options?: readonly { value: T; label: string; group?: string }[];
	/** 選べない選択肢の理由（「常に表示」など）。選択肢の値を渡し、選べるなら null */
	locked?: (value: unknown) => string | null;
	/** kind: 'range' */
	range?: { min: number; max: number; step: number; format?: (value: number) => string };
	after?: readonly SettingAfter[];
	/** 効く UI。無ければ全部。値を読まないと確かめた UI だけを外す */
	uis?: readonly UiId[];
	origin?: 'hataskey' | 'cherrypick';
	aliases?: readonly string[];
	/** 言うとオフを意味する別名（animation の「動きを減らす」、soundOn の「音を消す」）。HATabo が値の向きを決めるのに使う。検索には使わないので、探せるようにするなら aliases にも書く */
	invertedAliases?: readonly string[];
	/** 2 つ以上の鍵でできている項目の、鍵ごとの以前の名前。「…」のメニューで、どちらの鍵の操作かを示す */
	prefNames?: Readonly<Partial<Record<PrefKey, string>>>;
	/** false なら出さない */
	when?: () => boolean;
	/** false なら押せない */
	enabled?: () => boolean;
	/** 押せないときに、札の下に出す理由。押せるときや、理由が無いときは null */
	reason?: () => string | null;
	/** action の中身 */
	run?: (context?: SettingRunContext) => Promise<void>;
	/** ほかのサーバーに送信される項目。値を i/update の引数にする。変えてもすぐには送らず、「反映」までためる（staged.ts） */
	federated?: {
		patch: (value: T) => AccountPatch;
		/** ロールによっては、サーバーがその値を RESTRICTED_BY_ROLE で断る。まとめて送るので、どの項目のせいかを示すのに使う */
		roleLimited?: (value: T) => boolean;
	};
	/** 保存か反映ができたあと */
	applied?: (value: T) => void;
	/** 体・安全にかかわる注意（光や動き など）。札に警告の印を付ける。オンにする前の確認は confirm で出す（settings/caution.ts の withCaution で両方付ける） */
	caution?: readonly string[];
	/** 変える前の確認。false なら変えない。federated の項目では、反映する前に聞く */
	confirm?: (value: T) => Promise<boolean>;
	/** 1 つだけ選ぶ UI の項目（SettingRow の uis）で、保存の代わりにすること。画面ごと移る項目に使う。選んでいる物をもう一度押したときも呼ぶ */
	choose?: (value: T) => Promise<void>;
	/** false なら「初期値に戻す」を出さない */
	resettable?: boolean;
	/** kind が text か area の欄。maxLength は字数の上限、type は text の欄の種類 */
	/** 欄の種類。number は range の min・max・step で受け、unit を欄の右に出す */
	field?: { type?: 'text' | 'date' | 'email' | 'url' | 'number'; maxLength?: number; placeholder?: string; unit?: string };
	/** kind: 'nav' の開いた先 */
	panel?: () => Promise<Component>;
	/** 「？」で開く説明（設計書 4.4）。オフとオンの見本と一言 */
	help?: SettingHelp;
	/** switch でない項目を簡易トグルにするときの、オンとオフの値（darkMode の dark・light） */
	quick?: { on: T; off: T };
};

/** 「？」の説明。sentence は一言（説明の文なので「。」で閉じる）、labels はオフ・オンの見出しの上書き、sample は見本の id */
export type SettingHelp = { sentence: string; labels?: readonly [string, string]; sample: string };
