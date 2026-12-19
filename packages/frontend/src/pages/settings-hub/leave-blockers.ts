/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 設定の中で、離れる前に聞く物（テーマの引き継ぎの途中など）。反映を待つ変更と同じ関門（use-staged-leave.ts）で聞く

import { inject, onActivated, onBeforeUnmount, onDeactivated } from 'vue';
import { DI } from '@/di.js';

export type LeaveBlocker = {
	/** その道筋へ移ると、今の作業から離れるなら true */
	leaves: (fullPath: string) => boolean;
	/** 離れてよければ true */
	confirm: () => Promise<boolean>;
};

const blockers = new Set<LeaveBlocker>();

/** 出ている間だけ足す。戻り値で外す */
export function addLeaveBlocker(blocker: LeaveBlocker): () => void {
	blockers.add(blocker);
	return () => { blockers.delete(blocker); };
}

export function hasLeaveBlockers(): boolean {
	return blockers.size > 0;
}

/** その道筋へ移ると離れる物。道筋が分からないときは全部 */
export function leaveBlockersFor(fullPath: string | null): LeaveBlocker[] {
	return [...blockers].filter(blocker => fullPath == null || blocker.leaves(fullPath));
}

/**
 * 出ている間だけ、離れる前に聞く。設定のページは KeepAlive に残るので、隠れている間は聞かない。
 * ページの窓の中にいるときは、窓を閉じる前にも、未保存（pending）なら聞く。窓の中身をほかへ移すときは聞かず、handOff で控えさせる
 */
export function useLeaveBlocker(blocker: LeaveBlocker & { pending: () => boolean; handOff?: () => void }): void {
	const addCloseGuard = inject(DI.pageWindowCloseGuard, null);
	const confirmClose = () => !blocker.pending() || blocker.confirm();
	let remove: (() => void) | null = null;
	let removeCloseGuard: (() => void) | null = null;

	function on(): void {
		remove ??= addLeaveBlocker(blocker);
		removeCloseGuard ??= addCloseGuard?.(confirmClose, blocker.handOff) ?? null;
	}

	function off(): void {
		remove?.();
		remove = null;
		removeCloseGuard?.();
		removeCloseGuard = null;
	}

	on();
	onActivated(on);
	onDeactivated(off);
	onBeforeUnmount(off);
}
