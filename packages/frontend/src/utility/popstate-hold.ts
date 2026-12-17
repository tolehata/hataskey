/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

type Hold = (fullPath: string) => boolean;

const holds = new Set<Hold>();

/**
 * ブラウザーの「戻る」で画面を移すのを、hold が true を返す間だけルーターに待たせる。返り値を呼ぶと外れる。
 * popstate は window に直接届き、Chrome では capture を付けても登録した順に動く。
 * 先に登録されるルーターより前で止めることができないので、ルーターの側で聞く。止めたあとの始末は、待たせた側が popstate を受けて行う
 */
export function holdPopstate(hold: Hold): () => void {
	holds.add(hold);
	return () => { holds.delete(hold); };
}

export function isPopstateHeld(fullPath: string): boolean {
	return [...holds].some(hold => hold(fullPath));
}
