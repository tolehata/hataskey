/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 雨や雪の日の空。時間帯の空を、天気の強さに合わせて灰色に寄せ、星を隠す。three も DOM も使わない。

const AMOUNT = { rainLight: 0.55, rainHeavy: 0.85, snow: 0.6 };

function grey(c, k) {
	const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	const g = lum * 0.92;
	return c.map(v => v + (g - v) * k);
}

/** sky は sampleSky の形、weather は WeatherDirector の state。 */
export function applyOvercast(sky, weather) {
	const k = (AMOUNT[weather.kind] ?? 0) * weather.intensity;
	if (k === 0) return sky;
	return {
		...sky,
		skyTop: grey(sky.skyTop, k),
		skyHorizon: grey(sky.skyHorizon, k),
		sea: grey(sky.sea, k * 0.8),
		ambient: grey(sky.ambient, k * 0.6),
		ambientIntensity: sky.ambientIntensity * (1 - 0.3 * k),
		starAlpha: sky.starAlpha * (1 - k),
		overcast: k,
	};
}
