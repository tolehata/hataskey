/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 天気の演出の本体を作る。既定では使わない機能なので、天気を出すときに weather-effect-manager.ts から import() で読む。

import { WeatherEffect } from '@/utility/weather-effect.js';
import { RainEffect } from '@/utility/weather-effect-rain.js';
import { SunnyEffect } from '@/utility/weather-effect-sunny.js';
import { WindyEffect } from '@/utility/weather-effect-windy.js';
import { ShootingStarEffect } from '@/utility/weather-effect-shootingstar.js';
import { LeafEffect } from '@/utility/weather-effect-leaves.js';
import type { WeatherKind } from '@/utility/weather-effect-detector.js';

/** 雪・雨・日差しなどを同じに扱うための共通の形。どれも同じ 4 つの関数を持つ */
export interface IWeatherEffect {
	render(): unknown;
	fadeIn(): void;
	fadeOut(onComplete?: () => void): void;
	stop(): void;
}

export function createWeatherEffect(kind: WeatherKind): IWeatherEffect {
	switch (kind) {
		case 'snow': return new WeatherEffect({}); // {} = 雪モード(本家準拠/WebGL)
		case 'rain': return new RainEffect(); // 雨(自前2D Canvas)
		case 'heavyRain': return new RainEffect({ heavy: true }); // 土砂降り(激しい雨)
		case 'sunny': return new SunnyEffect(); // 日差し(自前2D Canvas)
		case 'windy': return new WindyEffect(); // 強風(葉っぱが右→左に流れる/自前2D Canvas)
		case 'shootingStar': return new ShootingStarEffect(); // 流れ星(夜空+流れ星/自前2D Canvas)
		case 'freshGreen': return new LeafEffect({ variant: 'fresh' }); // 新緑(明るい緑の葉が舞い落ちる/自前2D Canvas)
		case 'summerLeaves': return new LeafEffect({ variant: 'summer' }); // 夏(濃い緑の葉が舞い落ちる/自前2D Canvas)
	}
}
