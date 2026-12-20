/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** いくつでも選べる項目（SetChips・SetUis）の、id を入れるか外した値。並びは order の順で、order に無い値は、消さずに後ろへ残す */
export function toggled<T>(value: readonly T[], id: T, order: readonly T[]): T[] {
	return [
		...order.filter(item => value.includes(item) !== (item === id)),
		...value.filter(item => !order.includes(item)),
	];
}
