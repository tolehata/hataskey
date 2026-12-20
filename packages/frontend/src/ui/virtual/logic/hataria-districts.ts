/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const DISTRICTS = ['garden', 'business', 'market', 'residential', 'port', 'rail', 'lower', 'coast', 'science'] as const;
export type District = typeof DISTRICTS[number];

export function cityLighting(hour: number, sky: { capsuleDay: number; cityLights?: number; overcast?: number }) {
	// 深夜は空室や消灯を増やす。空の色に合わせ、真夜中をまたいでも連続にする。
	const late = Math.max(0, Math.min(1, 4 - Math.abs(((hour + 10) % 24) - 12)));
	return {
		lights: (sky.cityLights ?? 1 - sky.capsuleDay) * (1 - late * 0.32),
		fog: 0.00125 + (sky.overcast ?? 0) * 0.0021,
	};
}
