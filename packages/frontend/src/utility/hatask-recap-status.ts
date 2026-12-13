/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の状態（期間・残りの回数・作った時刻）の置き場。モジュールに 1 つだけ持ち、Apps のタイル・はじめの窓・開く流れが同じものを見る。
// 作るのもここで 1 つにまとめる（作っている間の呼び出しは同じ Promise）。はじめの窓を閉じても、作るのはここで続く。
// 回数は自分で減らさず、作った後（成功でも失敗でも）にサーバーの状態を読み直して出す。

import { shallowRef } from 'vue';
import type { Ref } from 'vue';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { hataskRecapTileVisible } from '@/utility/hatask-recap.js';
import type { HataskRecapResult, HataskRecapStatus } from '@/utility/hatask-recap.js';

/** API の失敗の id（backend の hata/hatask/recap/_schema.ts の hataskRecapErrors） */
export const HATASK_RECAP_ERROR_IDS = {
	notActive: '09ce648f-447c-45a7-8031-d0e93728f298',
	limitReached: '4bfe16e9-5657-4dac-bedf-b0b84a590f97',
	notFound: '1fdd9809-bf33-4156-a76e-a9a3ae587658',
} as const;

export type HataskRecapErrorKind = keyof typeof HATASK_RECAP_ERROR_IDS;

/** API の失敗がどれか。知らない id や通信の失敗は null。 */
export function hataskRecapErrorKind(err: unknown): HataskRecapErrorKind | null {
	const id = (err as { id?: unknown } | null | undefined)?.id;
	for (const kind of Object.keys(HATASK_RECAP_ERROR_IDS) as HataskRecapErrorKind[]) {
		if (id === HATASK_RECAP_ERROR_IDS[kind]) return kind;
	}
	return null;
}

/** いまの状態。読めたことが無ければ null。 */
export const hataskRecapStatus: Ref<HataskRecapStatus | null> = shallowRef(null);

let loaded = false;
let reading: Promise<HataskRecapStatus | null> | null = null;
let rereading: Promise<HataskRecapStatus | null> | null = null;
let creating: Promise<HataskRecapResult> | null = null;

function read(): Promise<HataskRecapStatus | null> {
	const p = misskeyApi('hata/hatask/recap/status', {}).then(s => {
		hataskRecapStatus.value = s;
		loaded = true;
		return s;
	}, (err: unknown) => {
		// 読めなければ前の値を残す（タイルは前の形のまま）
		console.warn('Failed to load the Hatask Recap status', err);
		return hataskRecapStatus.value;
	}).finally(() => {
		if (reading === p) reading = null;
	});
	reading = p;
	return p;
}

/**
 * 状態を読む。ログインしていなければ null。
 * - force でなければ、読めたことがあればそれをそのまま返す。
 * - 同時の呼び出しは 1 回の API にまとめる。読んでいる途中に force で呼ばれたら、その読みの後でもう 1 回だけ読む（途中の読みは、呼ばれる前の状態かもしれないため）。
 * - 失敗しても落とさず、前の値（無ければ null）を返す。
 */
export function loadHataskRecapStatus(force = false): Promise<HataskRecapStatus | null> {
	if ($i == null) return Promise.resolve(null);
	if (!force && loaded) return Promise.resolve(hataskRecapStatus.value);
	if (reading == null) return read();
	if (!force) return reading;
	rereading ??= reading.then(() => {
		rereading = null;
		return read();
	});
	return rereading;
}

/** Recap の画面（Apps のタイル）を出すか。状態があり、期間中で、作れるか作ったことがあるときだけ。 */
export function hataskRecapScreenVisible(): boolean {
	const s = hataskRecapStatus.value;
	return s != null && hataskRecapTileVisible(s);
}

// 作る本体。返り値の型を書いておく（書かないと、misskeyApi の型が代入先の型から null を含んで決まる）
async function make(): Promise<HataskRecapResult> {
	try {
		return await misskeyApi('hata/hatask/recap/create', {});
	} finally {
		await loadHataskRecapStatus(true);
		creating = null;
	}
}

/**
 * Recap を作る（作り直す）。作っている間の呼び出しは同じ Promise を返す。
 * 終わったら成功でも失敗でも状態を読み直し、読み直してから決まる（呼ぶ側は、決まった後の hataskRecapStatus を見ればよい）。
 */
export function createHataskRecap(): Promise<HataskRecapResult> {
	const p = creating ?? make();
	creating = p;
	return p;
}

/** 作っている途中か。作る間に窓を閉じて開き直したとき、窓は初めから「作る間」の形で開き、createHataskRecap() で同じ Promise に乗る。 */
export function hataskRecapCreating(): boolean {
	return creating != null;
}

/** 作った Recap を読む。 */
export function showHataskRecap(): Promise<HataskRecapResult> {
	return misskeyApi('hata/hatask/recap/show', {});
}
