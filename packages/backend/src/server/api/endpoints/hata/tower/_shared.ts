/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { HataTowerRoomError } from '@/core/HataTowerRoomService.js';
import { ApiError } from '../../../error.js';

export const modeParam = { type: 'string', enum: ['hatakyu', 'materials'], default: 'hatakyu' } as const;
export const codeParam = { type: 'string', pattern: '^[0-9]{6}$' } as const;
export const roomRes = { type: 'object', optional: false, nullable: false, ref: 'HataTowerRoom' } as const;

export const roomErrors = {
	noSuchRoom: {
		message: 'No such room.',
		code: 'NO_SUCH_ROOM',
		id: '477a9039-989f-4c97-b632-a296fa6d79e6',
	},
	roomIsFull: {
		message: 'The room is full.',
		code: 'ROOM_IS_FULL',
		id: '4d26f8d7-cd95-4bbe-a7bf-8aa963b02f7f',
	},
	alreadyPlaying: {
		message: 'The game in the room has already started.',
		code: 'ALREADY_PLAYING',
		id: '6a2ff7bf-de32-4980-9bb8-c71733b2911a',
	},
	// ブロックの関係があることは伝えない
	cannotJoin: {
		message: 'You cannot join the room.',
		code: 'CANNOT_JOIN',
		id: '70d2e52a-36c8-4ff6-a57f-4e704916441c',
	},
	tooManyRooms: {
		message: 'There are too many rooms.',
		code: 'TOO_MANY_ROOMS',
		id: '0b2ee1e5-fcf8-45f5-91ae-a40c4742eaf8',
	},
} as const;

const byReason = {
	notFound: roomErrors.noSuchRoom,
	full: roomErrors.roomIsFull,
	playing: roomErrors.alreadyPlaying,
	forbidden: roomErrors.cannotJoin,
	notMember: roomErrors.cannotJoin,
	tooMany: roomErrors.tooManyRooms,
};

export function toApiError(err: unknown): unknown {
	return err instanceof HataTowerRoomError ? new ApiError(byReason[err.reason]) : err;
}
