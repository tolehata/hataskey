/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-20): バージョン 14.3 以降向けのテーマ自動統合。
// 定数 THEME_AUTO_MOVE_ENABLED が false の間は何もしない（通信も保存もお知らせも行わない）。
// 有効時は、印の無いアカウントの「その端末の lightTheme / darkTheme だけ」を変換し、
// prefer.s.themes は 1 文字も触らず、最後に { version: 1, at, auto: true } を書く。

import { ref } from 'vue';
import { $i } from '@/i.js';
import { fetchInstance } from '@/instance.js';
import { prefer } from '@/preferences.js';
import { isSame } from '@/settings/same.js';
import { store } from '@/store.js';
import { toMovedTheme } from './theme-admit.js';
import { builtinDefaultTheme, serverDefaultTheme } from './theme-defaults.js';
import { claimThemeAction } from './theme-claim.js';
import { writeBackup } from './theme-move.js';
import { HATASKEY_THEME_PUBLISHED_AT, THEME_AUTO_MOVE_ENABLED } from './theme-move-version.js';
import { fetchThemeMovedStatus, themeMoved, writeThemeMoved } from './theme-moved.js';
import { markNewAccountMoved, startsOnHataskeyTheme } from './theme-new-account.js';

/** 引き継ぎのウィザードを開いているか。開いている間は自動統合を保留する */
export const themeMoveWizardOpen = ref(false);
/** 自動統合（またはその前の読み込み）に失敗し、まだ完了していないか */
export const themeAutoMoveFailed = ref(false);
/** 自動統合の判定・実行中か */
export const themeAutoMovePending = ref(false);
/** 手動引き継ぎと自動統合の共通排他ロック */
export const themeMoveInFlight = ref(false);

let failedCloud: Promise<void> | null = null;
let startupPromise: Promise<void> | null = null;
let lastOptions: { fetchInstanceMetaPromise: Promise<unknown>; applyThemeNow: (darkMode: boolean) => void; isSafeMode: boolean } | null = null;

function isWizardOpenInUrl(): boolean {
	try {
		return new URLSearchParams(window.location.search).get('open') === 'themeMove';
	} catch {
		return false;
	}
}

function shouldDeferForWizard(): boolean {
	return themeMoveWizardOpen.value || isWizardOpenInUrl();
}

/** 起動時の自動統合処理の完了を待つための Promise（main-boot.ts のお知らせから参照） */
export function getStartupThemeFlowPromise(): Promise<void> | null {
	return startupPromise;
}

/** テスト用：内部状態を初期化する */
export function resetAutoThemeMoveStateForTest(): void {
	failedCloud = null;
	startupPromise = null;
	lastOptions = null;
	themeMoveWizardOpen.value = false;
	themeAutoMoveFailed.value = false;
	themeAutoMovePending.value = false;
	themeMoveInFlight.value = false;
}

/**
 * その端末の lightTheme / darkTheme だけを自動統合する。
 * prefer.s.themes は一切触らない。失敗したら lightTheme / darkTheme を元に戻し、印は書かない。
 * 他端末の統合（'moved'）を保存後に検知した場合は、sync: true の相手側を古い未変換値で上書きしないよう戻さずに終了する。
 */
export async function runAutoThemeMove(now = new Date()): Promise<boolean> {
	if (!THEME_AUTO_MOVE_ENABLED || $i == null || themeMoveInFlight.value || themeMoved.value || shouldDeferForWizard()) {
		return false;
	}
	const at = now.toISOString();
	themeMoveInFlight.value = true;
	themeAutoMovePending.value = true;
	themeAutoMoveFailed.value = false;

	let claim: Awaited<ReturnType<typeof claimThemeAction>> | null = null;
	let written: { lightTheme: unknown; darkTheme: unknown } | null = null;
	const sync = prefer.cloudReady;
	const unchanged = () => sync === prefer.cloudReady && !shouldDeferForWizard() && !themeMoved.value;
	const before = {
		lightTheme: prefer.s.lightTheme ?? null,
		darkTheme: prefer.s.darkTheme ?? null,
	};

	try {
		if (shouldDeferForWizard()) return false;
		const checkBeforeCommit = await fetchThemeMovedStatus();
		if (checkBeforeCommit.status === 'moved') return false;
		if (checkBeforeCommit.status !== 'missing') {
			themeAutoMoveFailed.value = true;
			return false;
		}

		// 他端末の統合やウィザード起動を先に確認してから控えを書く（先に書くと他端末の手動引き継ぎ前の値を固定し得るため）
		claim = await claimThemeAction('themeMoveClaim');
		if (!unchanged()) return false;
		await writeBackup(at, claim.id);
		if (!unchanged() || before.lightTheme !== prefer.s.lightTheme || before.darkTheme !== prefer.s.darkTheme) return false;

		const fix = prefer.s.themeReadableFix;
		const lightSource = before.lightTheme ?? serverDefaultTheme('light') ?? builtinDefaultTheme('light', false);
		const darkSource = before.darkTheme ?? serverDefaultTheme('dark') ?? builtinDefaultTheme('dark', false);
		const light = toMovedTheme(lightSource, { fix });
		const dark = toMovedTheme(darkSource, { fix });

		written = { lightTheme: light, darkTheme: dark };
		await Promise.all([
			prefer.commit('lightTheme', light),
			prefer.commit('darkTheme', dark),
		]);

		// 印を書く直前にもう一度確認。他端末が先に統合していたら、sync: true を古い未変換値で潰さないよう書き戻さない
		const checkBeforeWrite = await fetchThemeMovedStatus();
		if (checkBeforeWrite.status === 'moved') return false;
		if (checkBeforeWrite.status !== 'missing') {
			throw new Error('theme moved status could not be confirmed before writing marker');
		}

		if (!unchanged() || !isSame(prefer.s.lightTheme, light) || !isSame(prefer.s.darkTheme, dark)) throw new Error('Theme selection interrupted');
		await writeThemeMoved({ version: 1, at, auto: true }, claim.id);
		claim.stop();
		claim = null;
		themeAutoMoveFailed.value = false;
		return true;
	} catch (err) {
		if (written && sync === prefer.cloudReady && !themeMoved.value) {
			const undo = (['lightTheme', 'darkTheme'] as const).map(key => {
				if (!written || !isSame(prefer.s[key], written[key])) return;
				try {
					return Promise.resolve(prefer.commit(key, before[key] as never)).catch(() => {});
				} catch {
					return Promise.resolve();
				}
			});
			await Promise.all(undo);
		}
		console.warn('Automatic theme move failed; will retry on next launch', err);
		themeAutoMoveFailed.value = true;
		return false;
	} finally {
		if (claim) await claim.release();
		themeMoveInFlight.value = false;
		themeAutoMovePending.value = false;
	}
}

/**
 * 起動時のテーマ確認・新規アカウント判定・自動統合を順序付けて実行する。
 * THEME_AUTO_MOVE_ENABLED が false のときは何もしない（呼び出し側で既存処理をそのまま動かす）。
 */
export function runStartupThemeFlow(options: {
	fetchInstanceMetaPromise: Promise<unknown>;
	applyThemeNow: (darkMode: boolean) => void;
	isSafeMode: boolean;
}): Promise<void> {
	lastOptions = options;
	if (!THEME_AUTO_MOVE_ENABLED || options.isSafeMode || $i == null) {
		startupPromise = Promise.resolve();
		return startupPromise;
	}

	const run = (async () => {
		themeAutoMovePending.value = true;
		themeAutoMoveFailed.value = false;
		try {
			const status = await fetchThemeMovedStatus();
			if (status.status === 'moved') {
				options.applyThemeNow(store.s.darkMode);
				return;
			}
			if (status.status !== 'missing') {
				themeAutoMoveFailed.value = status.status === 'error';
				return;
			}

			// 同期済みテーマが届く前に未設定と誤認しないよう cloudReady を待つ。失敗したら誤ロック・上書き防止のため見送る
			const sync = prefer.cloudReady;
			try {
				await sync;
				if (sync !== prefer.cloudReady) return;
				failedCloud = null;
			} catch (err) {
				failedCloud = sync;
				console.warn('Preferences cloud sync failed; deferring theme move', err);
				themeAutoMoveFailed.value = true;
				return;
			}

			// 新しいアカウントは自動統合より先に印を書く。書き込みに失敗しても自動統合には進まない
			if ($i != null && startsOnHataskeyTheme($i.createdAt, { lightTheme: prefer.s.lightTheme, darkTheme: prefer.s.darkTheme }, themeMoved.value, HATASKEY_THEME_PUBLISHED_AT)) {
				await markNewAccountMoved();
				return;
			}

			// サーバーの既定のテーマを取得してから変換対象を決める。取得失敗時は見送る
			try {
				await options.fetchInstanceMetaPromise;
			} catch (err) {
				console.warn('Instance meta fetch failed; deferring theme move', err);
				themeAutoMoveFailed.value = true;
				return;
			}

			if (sync !== prefer.cloudReady || shouldDeferForWizard()) return;
			await runAutoThemeMove();
		} finally {
			themeAutoMovePending.value = false;
		}
	})();

	startupPromise = run;
	return run;
}

/** 失敗案内からの「もう一度試す」。reject 済みの起動時 meta Promise を再利用せず、新しく fetchInstance() を呼ぶ */
export async function retryAutoThemeMove(): Promise<boolean> {
	if (!THEME_AUTO_MOVE_ENABLED || themeMoveInFlight.value || themeAutoMovePending.value) return false;
	if (failedCloud) void prefer.retryCloudValues(failedCloud).catch(() => {});
	const options = {
		fetchInstanceMetaPromise: fetchInstance(true),
		applyThemeNow: lastOptions?.applyThemeNow ?? (() => {}),
		isSafeMode: lastOptions?.isSafeMode ?? false,
	};
	void options.fetchInstanceMetaPromise.catch(() => {});
	await runStartupThemeFlow(options);
	return themeMoved.value;
}
