/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Color, Point } from './board.js';
import type { ScoreResult, ScoringMarks } from './score.js';

export type FinishReason = 'score' | 'resign' | 'timeout' | 'noResult';
export interface GameResult {
	readonly reason: FinishReason;
	readonly winner: Color | 'draw' | null;
	readonly score?: ScoreResult;
}
export type GameAction =
	| { type: 'play'; color: Color; point: Point }
	| { type: 'pass'; color: Color }
	| { type: 'setScoring'; color: Color; marks: ScoringMarks }
	| { type: 'acceptScore'; color: Color }
	| { type: 'requestResume'; color: Color }
	| { type: 'acceptResume'; color: Color }
	| { type: 'resign'; color: Color }
	| { type: 'timeout'; color: Color }
	| { type: 'acceptNoResult'; color: Color };
