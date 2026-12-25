/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Color, Point } from './board.js';

export interface ScoringMarks {
	readonly deadStones: readonly Point[];
	readonly neutralPoints: readonly Point[];
}

export interface ScoreResult {
	readonly black: { readonly territory: number; readonly prisoners: number; readonly deadStones: number; readonly total: number };
	readonly white: { readonly territory: number; readonly prisoners: number; readonly deadStones: number; readonly komi: number; readonly total: number };
	readonly winner: Color | 'draw';
	readonly margin: number;
	readonly territory: { readonly black: readonly Point[]; readonly white: readonly Point[]; readonly neutral: readonly Point[] };
}
