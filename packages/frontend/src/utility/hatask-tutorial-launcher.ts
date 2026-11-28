/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HataskTutorialKind } from '@/utility/hatask-tutorial-content.js';
import type { HataskTutorialLegacy } from '@/utility/hatask-tutorial.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { completeHataskTutorial, loadHataskTutorialKind } from '@/utility/hatask-tutorial.js';

// 旗鯖fork(2026-11-28): Hatask の案内を開く係。自動表示（はじめて／前の版を見た人）と、設定からの見直し（replay）の両方が使う。
// replay は見せるだけで、記録は書かない。

let active: { isActive: () => boolean; stop: () => void } | null = null;
// 「あとで見る」で閉じた人を、同じセッションのうちに何度も止めない。
const offered = new Set<string>();

export async function showHataskTutorial(options: {
	isActive: () => boolean;
	replay?: boolean;
	/** replay のときに見せる案内。既定は使い方 */
	kind?: HataskTutorialKind;
	/** 旧い印（hatask.vue が読み込み済みの Hatask の設定） */
	legacy?: HataskTutorialLegacy;
	anchorElement?: HTMLElement | null;
	popup?: typeof os.popup;
	/** 自動表示の記録を保存できたあと、1回だけ */
	onCompleted?: () => void;
	/** 窓が閉じたとき、1回だけ（replay でも呼ぶ） */
	onClosed?: () => void;
}): Promise<(() => void) | undefined> {
	const owner = $i;
	// 設定からの見直しは利用者が押したもの。読み込み中の自動の判定（面が見えた瞬間に走る）より優先して、そちらは止める（止めた自動の判定は開かず、記録もしない）。
	if (active && (!active.isActive() || options.replay)) { active.stop(); active = null; }
	if (!owner || active || !options.isActive() || (!options.replay && offered.has(owner.id))) return;
	const id = owner.id, token = owner.token;
	const cancellation = new AbortController();
	const sameAccount = () => $i?.id === id && $i.token === token;
	const canOpen = () => !cancellation.signal.aborted && options.isActive() && sameAccount();
	// 読み込みが遅いあいだに開いた投稿欄や確認の窓を、自動の案内で覆わない。設定からの見直しは設定の上に重ねてよい。
	const canPresent = () => canOpen() && (options.replay === true || os.popups.value.length === 0);
	const stop = () => cancellation.abort();
	const ticket = { isActive: canOpen, stop };
	active = ticket;
	const release = () => { if (active === ticket) active = null; };
	try {
		const kind = options.replay ? (options.kind ?? 'initial') : await loadHataskTutorialKind(options.legacy ?? {});
		if (!kind || !canPresent()) { release(); return; }
		const component = (await import('@/components/HataskTutorial.vue')).default;
		if (!canPresent()) { release(); return; }
		let completed = false, disposed = false;
		let dispose = () => {};
		const popup = (options.popup ?? os.popup)(component, { kind, anchorElement: options.anchorElement, cancelSignal: cancellation.signal }, {
			done: async () => {
				if (completed || disposed || options.replay || !canOpen()) return;
				completed = true;
				try {
					await completeHataskTutorial();
					if (sameAccount()) options.onCompleted?.();
				} catch {
					if (sameAccount()) os.toast(i18n.ts._hata._hatask._tutorial.saveFailed);
				}
			},
			closed: () => {
				if (disposed) return;
				disposed = true;
				dispose();
				release();
				options.onClosed?.();
			},
		});
		dispose = popup.dispose;
		if (!options.replay) offered.add(id);
		return stop;
	} catch {
		// 読み込み・部品の取り込みに失敗したら、自動の案内は出さず、記録も変えない。
		release();
		if (options.replay && canOpen()) os.toast(i18n.ts._hata._hatask._tutorial.openFailed);
		return;
	}
}
