/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { existsSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import type { EffectScope } from 'vue';
import { playTowerSound, towerSound, useTowerBgm } from './sound.js';

const audio = vi.hoisted(() => ({
	playUrl: vi.fn(async (_url: string, _opts: { volume?: number }) => {}),
	loadAudio: vi.fn(async (_url: string): Promise<object | undefined> => ({})),
	createSourceNode: vi.fn(),
	isMute: vi.fn(() => false),
}));
vi.mock('@/utility/sound.js', () => audio);

type Track = { loop: boolean; loopStart: number; loopEnd: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
let tracks: Track[];
let scope: EffectScope;
const flush = async () => { await nextTick(); for (let i = 0; i < 5; i++) await Promise.resolve(); };
const sounding = () => tracks.filter(track => track.start.mock.calls.length > 0 && track.stop.mock.calls.length === 0).length;
const show = (state: string) => {
	vi.spyOn(window.document, 'visibilityState', 'get').mockReturnValue(state as DocumentVisibilityState);
	window.document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
	tracks = [];
	scope = effectScope();
	towerSound.value = true;
	audio.isMute.mockReturnValue(false);
	audio.loadAudio.mockImplementation(async () => ({}));
	audio.createSourceNode.mockImplementation(() => {
		const soundSource = { loop: false, loopStart: 0, loopEnd: 0, start: vi.fn(), stop: vi.fn() };
		tracks.push(soundSource);
		return { soundSource, gainNode: { gain: { value: 0.2, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, context: { state: 'running', currentTime: 3, resume: vi.fn() } } };
	});
});
afterEach(() => {
	scope.stop();
	vi.restoreAllMocks();
	audio.playUrl.mockReset().mockResolvedValue(undefined);
	audio.loadAudio.mockReset();
	audio.createSourceNode.mockReset();
});

test('専用の音のファイルを使う', async () => {
	for (const name of ['drop', 'land', 'over'] as const) playTowerSound(name);
	scope.run(() => useTowerBgm(() => true));
	await flush();
	const urls = [...audio.playUrl.mock.calls, ...audio.loadAudio.mock.calls].map(([url]) => url);
	expect(urls).toHaveLength(4);
	for (const url of urls) {
		expect(url).toMatch(/^\/client-assets\/sounds\/hatakyu-tower\//);
		expect(existsSync(url.replace('/client-assets/', 'assets/'))).toBe(true);
	}
});

test('遊んでいる間だけ、36 秒の区間をくり返す', async () => {
	const playing = ref(false);
	scope.run(() => useTowerBgm(() => playing.value));
	await flush();
	expect(tracks).toHaveLength(0);
	playing.value = true;
	await flush();
	expect(sounding()).toBe(1);
	expect(tracks[0].loop).toBe(true);
	expect(tracks[0].loopEnd - tracks[0].loopStart).toBe(36);
	expect(tracks[0].start).toHaveBeenCalledWith(0, tracks[0].loopStart);
	playing.value = false;
	await flush();
	expect(sounding()).toBe(0);
	playing.value = true;
	await flush();
	expect(sounding()).toBe(1);
});

test('読み込みの途中で終わったら鳴らさず、すぐ再挑戦しても重ならない', async () => {
	const playing = ref(true);
	const waits: ((buffer: object) => void)[] = [];
	audio.loadAudio.mockImplementation(() => new Promise(resolve => waits.push(resolve)));
	scope.run(() => useTowerBgm(() => playing.value));
	await flush();
	playing.value = false;
	await flush();
	playing.value = true;
	await flush();
	for (const done of waits) done({});
	await flush();
	expect(sounding()).toBe(1);
});

test('サウンドがオフ、または Hataskey の音を出さない設定なら鳴らさない', async () => {
	towerSound.value = false;
	scope.run(() => useTowerBgm(() => true));
	playTowerSound('drop');
	await flush();
	expect(tracks).toHaveLength(0);
	towerSound.value = true;
	await flush();
	expect(sounding()).toBe(1);
	audio.isMute.mockReturnValue(true);
	playTowerSound('drop');
	expect(audio.playUrl).not.toHaveBeenCalled();
});

test('画面を隠している間と、離れたあとは止める', async () => {
	scope.run(() => useTowerBgm(() => true));
	await flush();
	show('hidden');
	await flush();
	expect(sounding()).toBe(0);
	show('visible');
	await flush();
	expect(sounding()).toBe(1);
	scope.stop();
	expect(sounding()).toBe(0);
});

test('曲を読み込めなくても遊べる', async () => {
	audio.loadAudio.mockRejectedValue(new Error('decode'));
	scope.run(() => useTowerBgm(() => true));
	await flush();
	expect(tracks).toHaveLength(0);
});
