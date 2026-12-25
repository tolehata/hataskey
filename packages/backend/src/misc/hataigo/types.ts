/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { BoardSize } from './rules/board.js';
import type { GameAction } from './rules/game.js';
import type { ClockConfig } from './clock.js';

export interface HataigoSettings { size: BoardSize; handicap: 0 | 2 | 3 | 4 | 9; komi: number; rules: 'japanese'; clock: ClockConfig }
export interface HataigoVisibilityVote { allowSpectate: boolean; allowSpectatorChat: boolean; publicAfterEnd: boolean }
export interface HataigoVisibility { user1: HataigoVisibilityVote; user2: HataigoVisibilityVote }
export type HataigoPhase = 'waiting' | 'playing' | 'scoring' | 'ended';
export type StoredHataigoAction = GameAction;
export interface HataigoAnnouncement { enabled: boolean; visibility: 'home' | 'followers' | 'public'; allowName: boolean }
export interface HataigoAnnouncementState { status: 'none' | 'pending' | 'sent' | 'cancelled'; text: string | null; noteId: string | null; attempts: number; nextAttemptAtMs: number; lastError: string | null }
export interface HataigoAnnouncements { user1: HataigoAnnouncement; user2: HataigoAnnouncement }
export interface HataigoAnnouncementStates { user1: HataigoAnnouncementState; user2: HataigoAnnouncementState }

export function announcementVote(value: Partial<HataigoAnnouncement> = {}): HataigoAnnouncement {
	// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- HTTP/stream payloads are untrusted at runtime despite the nominal input type.
	if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['enabled', 'visibility', 'allowName'].includes(key))) throw new HataigoError('INVALID_SETTINGS');
	if ((value.enabled !== undefined && typeof value.enabled !== 'boolean') || (value.allowName !== undefined && typeof value.allowName !== 'boolean') || (value.visibility !== undefined && !['home', 'followers', 'public'].includes(value.visibility))) throw new HataigoError('INVALID_SETTINGS');
	return { enabled: value.enabled ?? false, visibility: value.visibility ?? 'home', allowName: value.allowName ?? false };
}

export function emptyAnnouncementState(): HataigoAnnouncementState {
	return { status: 'none', text: null, noteId: null, attempts: 0, nextAttemptAtMs: 0, lastError: null };
}

export class HataigoError extends Error {
	constructor(readonly code: 'CHAT_DISABLED' | 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_STATE' | 'INVALID_SETTINGS' | 'INVALID_ACTION' | 'STALE_REVISION' | 'RATE_LIMIT' | 'MATCH_BUSY' | 'BLOCKED' | 'NOT_FOLLOWING' | 'NOT_LOCAL' | 'LIMIT', message: string = code, readonly limitUserId?: string) { super(message); this.name = 'HataigoError'; }
}

export function visibilityVote(value: Partial<HataigoVisibilityVote> = {}): HataigoVisibilityVote {
	for (const key of ['allowSpectate', 'allowSpectatorChat', 'publicAfterEnd'] as const) if (value[key] !== undefined && typeof value[key] !== 'boolean') throw new HataigoError('INVALID_SETTINGS');
	return { allowSpectate: value.allowSpectate ?? false, allowSpectatorChat: value.allowSpectatorChat ?? false, publicAfterEnd: value.publicAfterEnd ?? false };
}
