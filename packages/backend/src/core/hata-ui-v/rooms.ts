/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hataskey UI V の「同じ火を囲む人の集まり」の決まり。
// 純粋な関数だけを置く。Redis への読み書きは呼び出し側の役目。

// 1F（ラウンジ）は 1 つの火に 7 人まで、2F（勉強部屋）は 9 人、3F（屋上）は 7 人まで。
export const ROOM_CAPACITY = { 1: 7, 2: 9, 3: 7 } as const;

export type UiVFloor = 1 | 2 | 3;

// members は来た順の userId。姿を見せない人は入らない。
export type UiVRoom = { id: string; floor: UiVFloor; members: string[] };

/**
 * 同じ階で、空きがあり、ブロックし合う相手がいない最初の集まりを選ぶ。
 * ブロックの相手は、座っている人に加えて、その集まりを見ている人（姿を見せない・見るだけの画面の人）も数える。定員は座っている人だけで数える。
 * 見つからなければ roomId は null（新しい集まりを作る）。
 */
export function chooseRoom<R extends UiVRoom>(
	rooms: readonly R[],
	floor: UiVFloor,
	userId: string,
	// 二人がブロックの関係にあるか。どちら向きのブロックでも真になる対称な判定を渡す（引数の順を問わない）
	isBlockedPair: (a: string, b: string) => boolean,
	// その集まりを見ている人（座っていない人も含む userId）。渡さなければ座っている人だけを見る
	watchers: (room: R) => readonly string[] = () => [],
): { roomId: string | null } {
	const room = rooms.find((r) =>
		r.floor === floor &&
		r.members.length < ROOM_CAPACITY[floor] &&
		!r.members.some((m) => isBlockedPair(m, userId)) &&
		!watchers(r).some((w) => isBlockedPair(w, userId)),
	);
	return { roomId: room ? room.id : null };
}

/**
 * 集まりに人を足した新しい集まりを返す。すでにいれば中身は変えない。
 * 入力の集まりは変えない。
 */
export function addMember(room: UiVRoom, userId: string): UiVRoom {
	if (room.members.includes(userId)) {
		return { ...room, members: [...room.members] };
	}
	return { ...room, members: [...room.members, userId] };
}

/**
 * 集まりから人を外した新しい集まりを返す。残りの人の来た順は保つ。
 * 入力の集まりは変えない。
 */
export function removeMember(room: UiVRoom, userId: string): UiVRoom {
	return { ...room, members: room.members.filter((m) => m !== userId) };
}
