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
	const guards = new Set<CloseGuard>();
	return {
		add(guard: CloseGuard): () => void {
			guards.add(guard);
			return () => { guards.delete(guard); };
		},
		async beforeClose(): Promise<boolean> {
			for (const guard of [...guards]) {
				if (!await guard()) return false;
			}
			return true;
		},
	};
}
