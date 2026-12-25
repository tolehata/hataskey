/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Color } from './rules/board.js';

export type ClockConfig = { kind: 'byoyomi'; mainSec: number; periodSec: number; periods: number } | { kind: 'correspondence'; perMoveSec: 86400 };
export interface PlayerClock { mainRemainingMs: number; periodsRemaining: number }
export interface ClockState { black: PlayerClock; white: PlayerClock; runningColor: Color | null; turnStartedAtMs: number | null }
