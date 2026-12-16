/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type FederationAvatarShapeCurrent = {
	setFederationAvatarShape?: boolean | null;
	isSquareAvatars?: boolean | null;
};

export type FederationAvatarShapeUpdate = {
	setFederationAvatarShape: boolean;
	isSquareAvatars: boolean;
};

/**
 * アイコンの形を i/update で送る必要があるかを決める。送る中身を返し、送らなくてよいときは null。
 * i/update は相手のサーバーへ配られるので、サーバー側が今の値と同じ、
 * または反映がオフのまま形だけが変わる更新は送らない。
 */
export function federationAvatarShapeUpdate(o: {
	allowed: boolean;
	enabled: boolean;
	square: boolean;
	current: FederationAvatarShapeCurrent;
}): FederationAvatarShapeUpdate | null {
	const currentOn = o.current.setFederationAvatarShape === true;
	const currentSquare = o.current.isSquareAvatars === true;

	// 反映がオフ（ロールが外れた場合も含む）。サーバー側がオンのときだけ、オフにしたことを 1 回送る。形は今の値のまま
	if (!(o.allowed && o.enabled)) {
		return currentOn ? { setFederationAvatarShape: false, isSquareAvatars: currentSquare } : null;
	}

	// 反映がオンで、サーバー側の値と同じなら送らない
	if (currentOn && currentSquare === o.square) return null;

	return { setFederationAvatarShape: true, isSquareAvatars: o.square };
}
