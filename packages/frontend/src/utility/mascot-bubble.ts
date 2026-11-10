/* SPDX-License-Identifier: AGPL-3.0-only */

export type MascotBubbleTail = 'left' | 'right' | 'top' | 'bottom';

export function normalizeMascotBubbleTail(value: unknown): MascotBubbleTail {
	return value === 'right' || value === 'top' || value === 'bottom' ? value : 'left';
}
