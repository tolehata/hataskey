/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork(2026-12-19): テーマの見本の画面。見本のデータだけで描き、API も stream も使わない。
import type { Component } from 'vue';

export const SAMPLE_SCENE_IDS = ['timeline', 'misskey', 'hatask'] as const;
export type SampleSceneId = typeof SAMPLE_SCENE_IDS[number];
export type SampleDevice = 'pc' | 'phone';

/** 画面の大きさ（枠はこの大きさで描いて、置き場の幅に合わせて縮める） */
export const SAMPLE_SIZES: Record<SampleDevice, { w: number; h: number }> = {
	pc: { w: 1000, h: 640 },
	phone: { w: 375, h: 720 },
};

export const sampleScenes: Record<SampleSceneId, () => Promise<Component>> = {
	timeline: () => import('./SampleTimeline.vue').then(m => m.default),
	misskey: () => import('./SampleMisskeyUi.vue').then(m => m.default),
	hatask: () => import('./SampleHatask.vue').then(m => m.default),
};
