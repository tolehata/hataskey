/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';

/** 部屋の API が断った理由を、画面に出す文にする */
export function roomErrorText(err: unknown): string {
	const copy = i18n.ts._hata._games._tower;
	switch ((err as { code?: string } | null)?.code) {
		case 'NO_SUCH_ROOM': return copy.noSuchRoom;
		case 'ROOM_IS_FULL': return copy.roomIsFull;
		case 'ALREADY_PLAYING': return copy.alreadyPlaying;
		case 'CANNOT_JOIN': return copy.cannotJoin;
		case 'TOO_MANY_ROOMS': return copy.tooManyRooms;
		case 'RATE_LIMIT_EXCEEDED': return i18n.ts.rateLimitExceeded;
		default: return copy.joinFailed;
	}
}
