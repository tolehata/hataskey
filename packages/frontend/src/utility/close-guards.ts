/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 閉じてよければ true */
export type CloseGuard = () => Promise<boolean> | boolean;

/**
 * 閉じる前に聞く物の束。足した順に 1 つずつ聞き、どれか 1 つが断れば閉じない。
 * ページの窓（MkPageWindow）が持ち、中の画面が DI.pageWindowCloseGuard で足す
 */
export function createCloseGuards() {
	/** 聞く物と、移すときに控えさせる物 */
	const guards = new Map<CloseGuard, (() => void) | undefined>();
	let handedOff = false;
	return {
		add(guard: CloseGuard, handOff?: () => void): () => void {
			guards.set(guard, handOff);
			return () => { guards.delete(guard); };
		},
		/**
		 * 窓の中身をほかへ移す（ページで表示・ポップアウト・新しいタブ）。中の画面に今の作業を控えさせ、閉じるときにはもう聞かない。
		 * 移った先で続きから始められるので、窓と移った先の 2 か所で聞かないようにする
		 */
		handOff(): void {
			for (const handOff of [...guards.values()]) handOff?.();
			handedOff = true;
		},
		async beforeClose(): Promise<boolean> {
			if (handedOff) return true;
			for (const guard of [...guards.keys()]) {
				if (!await guard()) return false;
			}
			return true;
		},
	};
}
