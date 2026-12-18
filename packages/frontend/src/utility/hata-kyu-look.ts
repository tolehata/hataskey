/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-02): ハタキュテーマ（昼「らくがき」・夜「よふかし」）の、色より先の部分。
// 色と地は hata-look.ts のトークンがそのまま効く。ここは「いまハタキュテーマか」を画面の部品へ伝える道筋だけを持つ。
// シェル（pages/hatagoes.vue）が provideHataKyuLook で配り、各部品は useHataKyuArt で絵を出すか決める。
// 手描きの線・丸ゴシックの見出し・シールの縁は、シェルの根の data-kyu と components/hatakyu/hata-kyu-look.scss が受け持つ。
// 正本はモック docs/superpowers/mocks/2026-12-02-hatakyu-theme/（kyu-theme.css・kyu-theme.js）。

import { computed, inject, provide } from 'vue';
import type { ComputedRef, InjectionKey } from 'vue';
import type { HataLookInput, HataLookTheme } from '@/utility/hata-look.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';

export const HATA_KYU_LOOKS = ['rakugaki', 'yofukashi'] as const satisfies readonly HataLookTheme[];
export type HataKyuLook = (typeof HATA_KYU_LOOKS)[number];

/**
 * ハタキュの絵（components/hatakyu/HataKyuArt.vue）の置き場所。大きさと動きが決まっている。
 * sticker … カードの縁・角に貼る（position: absolute。カードは position を持っていること）
 * tile    … やれることのタイルの角からのぞく
 * empty   … 空っぽのときの文字の上
 * inline  … 空っぽのときの文字の横（1行のとき）
 * hero    … 今日の窓・あいさつ（開いたときに2回手を振る）
 * tab     … 選んでいる画面タブの記号のかわりの顔（手を振る子の顔だけを切り抜く）
 * loading … 読み込み中のくるくるのかわり（ゆっくり上下する）
 */
export type HataKyuSpot = 'sticker' | 'tile' | 'empty' | 'inline' | 'hero' | 'tab' | 'loading';

/**
 * やれることのタイル（HataFeed・Hatady の .hfl-can）に、そのことをしているハタキュ。タイルの英字の名前（en）で引く。
 * 英字の名前は言語によらず同じ（画面の飾り）なので、ここを鍵にしている。
 */
const HATA_KYU_TILE_ART: Readonly<Record<string, HatakyuAssetKey>> = {
	// HataFeed
	'NEW ISSUE': 'drawingIssue',
	'ISSUES': 'reviewingDocuments',
	'ADD EMOJI': 'choosingEmoji',
	'CUSTOM EMOJI': 'checkingEmoji',
	'ROADMAP': 'lookingFor',
	'BETA': 'unpackingBox',
	// Hatady
	'RECORD': 'studying',
	'COLLECTION': 'readingBook',
	'TASK': 'checkingTime',
	'GOAL': 'treasureFound',
	'STATS': 'rankingView',
	'SEARCH': 'searching',
};

export function hataKyuTileArt(en: string): HatakyuAssetKey | null {
	return HATA_KYU_TILE_ART[en.trim().toUpperCase()] ?? null;
}

/** テーマがハタキュ系統ならその名前、ほかのテーマ・未選択なら null。 */
// 2026-12-19: 当てているテーマの配色（HataLook）なら、組み込みの id（look）で決める。変換したテーマ（look が null）はハタキュではない
export function hataKyuLook(theme: HataLookInput | null | undefined): HataKyuLook | null {
	const id = typeof theme === 'string' || theme == null ? theme : theme.look;
	return id === 'rakugaki' || id === 'yofukashi' ? id : null;
}

type HataKyuContext = {
	look: ComputedRef<HataKyuLook | null>;
	art: ComputedRef<HataKyuLook | null>;
	motion: ComputedRef<boolean>;
};

export type HataKyuLookOptions = {
	/** 設定のハタキュ表示（hataBranding.useHatakyu）。オフの人には、色と手描きの線だけのハタキュテーマになる */
	art: () => boolean;
	/** 設定の動き（animation）。オフなら絵は動かさない */
	motion: () => boolean;
};

const HATA_KYU: InjectionKey<HataKyuContext> = Symbol('hataKyu');
const NO_KYU: HataKyuContext = {
	look: computed(() => null),
	art: computed(() => null),
	motion: computed(() => false),
};

/**
 * シェル（とハタキュのお知らせの窓）が呼ぶ。中の画面（Hatask・Hatady・HataFeed・読み込み中）へ、いまのテーマがハタキュか、
 * 絵を出すか、動かすかを配る。設定（@/preferences.js）は呼ぶ側が読んで渡す
 * （このモジュールと HataKyuArt は設定のモジュールを読み込まない。テストで読み込みの循環を起こさないため）。
 */
export function provideHataKyuLook(theme: () => HataLookInput | null, options: HataKyuLookOptions): ComputedRef<HataKyuLook | null> {
	const look = computed(() => hataKyuLook(theme()));
	provide(HATA_KYU, {
		look,
		art: computed(() => look.value != null && options.art() ? look.value : null),
		motion: computed(() => options.motion()),
	});
	return look;
}

/** 囲んでいるシェルのテーマがハタキュか。シェルの外では常に null。 */
export function useHataKyuLook(): ComputedRef<HataKyuLook | null> {
	return inject(HATA_KYU, NO_KYU).look;
}

/** ハタキュの絵を出すか。テーマがハタキュで、かつ設定のハタキュ表示がオンのときだけ。 */
export function useHataKyuArt(): ComputedRef<HataKyuLook | null> {
	return inject(HATA_KYU, NO_KYU).art;
}

/** ハタキュの絵を動かしてよいか（設定の動き）。 */
export function useHataKyuMotion(): ComputedRef<boolean> {
	return inject(HATA_KYU, NO_KYU).motion;
}
