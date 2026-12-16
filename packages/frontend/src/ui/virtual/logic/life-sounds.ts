/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 生活音は一つのモノラル AAC にまとめ、隣の音との間に 53 ms ずつ無音を挟む。
// 元録音は BigSoundBank の番号と開始秒で辿れる。提供者・ライセンスは assets/CREDITS.md を参照。
export const LIFE_FILE = 'life-ac70a4cd.m4a';
export const LIFE_BYTES = 59_198;
export const LIFE_CLIPS = {
	sole1: { offset: 0.08, duration: 0.309, recording: '0514', from: 0.346 },
	sole2: { offset: 0.442, duration: 0.303, recording: '0514', from: 1.424 },
	sole3: { offset: 0.798, duration: 0.269, recording: '0514', from: 2.143 },
	sole4: { offset: 1.12, duration: 0.396, recording: '0514', from: 5.387 },
	board1: { offset: 1.569, duration: 0.414, recording: '0165', from: 1.002 },
	board2: { offset: 2.036, duration: 0.406, recording: '0165', from: 2.237 },
	rustle: { offset: 2.495, duration: 0.371, recording: '1104', from: 4.094 },
	pant: { offset: 2.919, duration: 1.384, recording: '1547', from: 3.352 },
	bark: { offset: 4.356, duration: 0.653, recording: '0682', from: 0.627 },
	spoon: { offset: 5.062, duration: 1.363, recording: '0410', from: 0.202 },
	cup: { offset: 6.478, duration: 0.68, recording: '0410', from: 4.157 },
	laugh: { offset: 7.211, duration: 1.62, recording: '0370', from: 0.126 },
	page: { offset: 8.884, duration: 0.569, recording: '0164', from: 0.001 },
	splash: { offset: 9.5061, duration: 1.332, recording: '1529', from: 0.053 },
} as const;

export type LifeSound = keyof typeof LIFE_CLIPS;
