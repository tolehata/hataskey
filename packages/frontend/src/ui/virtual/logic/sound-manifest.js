/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// モックで鳴らす音の一覧（設計書 6.1）。tools/make-sounds.mjs が書くので、手で直さない。
// 直すときは tools/sound-cuts.json（切り出す秒）か tools/sound-plan.js（形式）を変えて、道具を走らせ直す。
// SOUND_VERSION は全部の .m4a の中身から作る。音を作り直すと変わり、端末の古い保存は消える（src/audio/sound-cache.js）。

export const SOUND_VERSION = "24fe2f80";
export const TOTAL_BYTES = 4939406;
export const SOUNDS = Object.freeze([
	Object.freeze({ id: "fire-a", kind: "loop", group: null, file: "audio/fire-a.m4a", bytes: 317214, durationSec: 76.069, loopSec: 73.069, channels: 1, source: "bsb0988-big-branching-fire-2.wav", cut: Object.freeze({ start: 0, end: 76.069 }) }),
	Object.freeze({ id: "fire-b", kind: "loop", group: null, file: "audio/fire-b.m4a", bytes: 329250, durationSec: 79.139, loopSec: 76.139, channels: 2, source: "bsb2856-fireplace-4.wav", cut: Object.freeze({ start: 0, end: 79.139 }) }),
	Object.freeze({ id: "wave", kind: "loop", group: null, file: "audio/wave.m4a", bytes: 385558, durationSec: 93, loopSec: 90, channels: 2, source: "bsb1444-pontoon-marina.wav", cut: Object.freeze({ start: 50.5, end: 143.5 }) }),
	Object.freeze({ id: "rain-light", kind: "loop", group: null, file: "audio/rain-light.m4a", bytes: 133560, durationSec: 31.238, loopSec: 28.238, channels: 2, source: "bsb2679-rain-under-an-umbrella.wav", cut: Object.freeze({ start: 0, end: 31.238 }) }),
	Object.freeze({ id: "rain-heavy", kind: "loop", group: null, file: "audio/rain-heavy.m4a", bytes: 384717, durationSec: 93, loopSec: 90, channels: 2, source: "bsb1019-summer-rain-on-terrace.wav", cut: Object.freeze({ start: 1, end: 94 }) }),
	Object.freeze({ id: "wind", kind: "loop", group: null, file: "audio/wind.m4a", bytes: 385661, durationSec: 93, loopSec: 90, channels: 2, source: "bsb0904-wind-in-the-trees.wav", cut: Object.freeze({ start: 36, end: 129 }) }),
	Object.freeze({ id: "dawn", kind: "loop", group: null, file: "audio/dawn.m4a", bytes: 385617, durationSec: 93, loopSec: 90, channels: 2, source: "bsb0912-campaign-morning.wav", cut: Object.freeze({ start: 1.5, end: 94.5 }) }),
	Object.freeze({ id: "morning", kind: "loop", group: null, file: "audio/morning.m4a", bytes: 384744, durationSec: 93, loopSec: 90, channels: 2, source: "bsb0222-birds-waking-1.wav", cut: Object.freeze({ start: 20, end: 113 }) }),
	Object.freeze({ id: "day-spring", kind: "loop", group: null, file: "audio/day-spring.m4a", bytes: 385007, durationSec: 93, loopSec: 90, channels: 2, source: "bsb1353-cherry-blossom-and-goats.wav", cut: Object.freeze({ start: 128, end: 221 }) }),
	Object.freeze({ id: "day-autumn", kind: "loop", group: null, file: "audio/day-autumn.m4a", bytes: 385364, durationSec: 93, loopSec: 90, channels: 2, source: "park_ambience_birds.wav", cut: Object.freeze({ start: 7.5, end: 100.5 }) }),
	Object.freeze({ id: "night", kind: "loop", group: null, file: "audio/night.m4a", bytes: 384717, durationSec: 93, loopSec: 90, channels: 2, source: "bsb1880-campaign-at-night-4.wav", cut: Object.freeze({ start: 201, end: 294 }) }),
	Object.freeze({ id: "night-crickets", kind: "loop", group: null, file: "audio/night-crickets.m4a", bytes: 278733, durationSec: 66.498, loopSec: 63.498, channels: 2, source: "Grillos Capilla Sant Jordi.wav", cut: Object.freeze({ start: 0, end: 66.498 }) }),
	Object.freeze({ id: "midnight", kind: "loop", group: null, file: "audio/midnight.m4a", bytes: 384717, durationSec: 93, loopSec: 90, channels: 2, source: "160328-001_Rainforest_Night.flac", cut: Object.freeze({ start: 148.5, end: 241.5 }) }),
	Object.freeze({ id: "pop-01", kind: "shot", group: "pop", file: "audio/pop-01.m4a", bytes: 5746, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 0.773, end: 0.933 }) }),
	Object.freeze({ id: "pop-02", kind: "shot", group: "pop", file: "audio/pop-02.m4a", bytes: 5842, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 1.365, end: 1.525 }) }),
	Object.freeze({ id: "pop-03", kind: "shot", group: "pop", file: "audio/pop-03.m4a", bytes: 5850, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 3.578, end: 3.738 }) }),
	Object.freeze({ id: "pop-04", kind: "shot", group: "pop", file: "audio/pop-04.m4a", bytes: 5876, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 4.045, end: 4.205 }) }),
	Object.freeze({ id: "pop-05", kind: "shot", group: "pop", file: "audio/pop-05.m4a", bytes: 5777, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 5.275, end: 5.435 }) }),
	Object.freeze({ id: "pop-06", kind: "shot", group: "pop", file: "audio/pop-06.m4a", bytes: 5809, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 10.145, end: 10.305 }) }),
	Object.freeze({ id: "pop-07", kind: "shot", group: "pop", file: "audio/pop-07.m4a", bytes: 5813, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb0987-big-branching-fire-1.wav", cut: Object.freeze({ start: 31.555, end: 31.715 }) }),
	Object.freeze({ id: "pop-08", kind: "shot", group: "pop", file: "audio/pop-08.m4a", bytes: 5754, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 7.248, end: 7.408 }) }),
	Object.freeze({ id: "pop-09", kind: "shot", group: "pop", file: "audio/pop-09.m4a", bytes: 5746, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 8.708, end: 8.868 }) }),
	Object.freeze({ id: "pop-10", kind: "shot", group: "pop", file: "audio/pop-10.m4a", bytes: 5750, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 9.89, end: 10.05 }) }),
	Object.freeze({ id: "pop-11", kind: "shot", group: "pop", file: "audio/pop-11.m4a", bytes: 5748, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 13.875, end: 14.035 }) }),
	Object.freeze({ id: "pop-12", kind: "shot", group: "pop", file: "audio/pop-12.m4a", bytes: 5756, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 14.68, end: 14.84 }) }),
	Object.freeze({ id: "pop-13", kind: "shot", group: "pop", file: "audio/pop-13.m4a", bytes: 5770, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 25.218, end: 25.378 }) }),
	Object.freeze({ id: "pop-14", kind: "shot", group: "pop", file: "audio/pop-14.m4a", bytes: 5776, durationSec: 0.16, loopSec: null, channels: 1, source: "bsb3322-fire-foley.wav", cut: Object.freeze({ start: 28.433, end: 28.593 }) }),
	Object.freeze({ id: "gull-01", kind: "shot", group: "gull", file: "audio/gull-01.m4a", bytes: 8600, durationSec: 1, loopSec: null, channels: 1, source: "bsb2573-gulls-on-the-harbor.wav", cut: Object.freeze({ start: 15.125, end: 16.125 }) }),
	Object.freeze({ id: "gull-02", kind: "shot", group: "gull", file: "audio/gull-02.m4a", bytes: 8507, durationSec: 1, loopSec: null, channels: 1, source: "bsb2573-gulls-on-the-harbor.wav", cut: Object.freeze({ start: 24.875, end: 25.875 }) }),
	Object.freeze({ id: "gull-03", kind: "shot", group: "gull", file: "audio/gull-03.m4a", bytes: 8517, durationSec: 1, loopSec: null, channels: 1, source: "bsb2573-gulls-on-the-harbor.wav", cut: Object.freeze({ start: 26.1, end: 27.1 }) }),
	Object.freeze({ id: "gull-04", kind: "shot", group: "gull", file: "audio/gull-04.m4a", bytes: 8503, durationSec: 1, loopSec: null, channels: 1, source: "bsb2573-gulls-on-the-harbor.wav", cut: Object.freeze({ start: 111.15, end: 112.15 }) }),
	Object.freeze({ id: "gull-05", kind: "shot", group: "gull", file: "audio/gull-05.m4a", bytes: 8564, durationSec: 1, loopSec: null, channels: 1, source: "bsb0267-sea-waves-with-tern-calls.wav", cut: Object.freeze({ start: 27.2, end: 28.2 }) }),
	Object.freeze({ id: "gull-06", kind: "shot", group: "gull", file: "audio/gull-06.m4a", bytes: 10369, durationSec: 1.45, loopSec: null, channels: 1, source: "bsb0267-sea-waves-with-tern-calls.wav", cut: Object.freeze({ start: 35.45, end: 36.9 }) }),
	Object.freeze({ id: "gull-07", kind: "shot", group: "gull", file: "audio/gull-07.m4a", bytes: 8490, durationSec: 1, loopSec: null, channels: 1, source: "bsb0267-sea-waves-with-tern-calls.wav", cut: Object.freeze({ start: 51.55, end: 52.55 }) }),
	Object.freeze({ id: "horn", kind: "shot", group: null, file: "audio/horn.m4a", bytes: 35825, durationSec: 7.82, loopSec: null, channels: 1, source: "bsb0261-ocean-liner-horn-1.wav", cut: Object.freeze({ start: 0, end: 7.82 }) }),
	Object.freeze({ id: "frog", kind: "shot", group: null, file: "audio/frog.m4a", bytes: 62264, durationSec: 14.43, loopSec: null, channels: 1, source: "bsb0819-one-frog.wav", cut: Object.freeze({ start: 0.09, end: 14.52 }) }),
	Object.freeze({ id: "insect-a", kind: "shot", group: null, file: "audio/insect-a.m4a", bytes: 61429, durationSec: 14.135, loopSec: null, channels: 1, source: "bsb0425-nocturnal-insect-2.wav", cut: Object.freeze({ start: 0, end: 14.135 }) }),
	Object.freeze({ id: "insect-b", kind: "shot", group: null, file: "audio/insect-b.m4a", bytes: 112466, durationSec: 25.868, loopSec: null, channels: 1, source: "bsb3187-insect-song-4.wav", cut: Object.freeze({ start: 0, end: 25.868 }) }),
]);
