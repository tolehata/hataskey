/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, onActivated, onDeactivated, onScopeDispose, getCurrentInstance, ref, watch } from 'vue';
import { miLocalStorage } from '@/local-storage.js';
import { createSourceNode, isMute, loadAudio, playUrl } from '@/utility/sound.js';

const DIR = '/client-assets/sounds/hatakyu-tower';
/** 曲は 36 秒。圧縮で頭に入る余白がつなぎ目に出ないよう、ファイルの前後に曲の続きを 0.5 秒ずつ足してある */
const BGM = { file: 'wata-gumo.m4a', from: 0.5, to: 36.5, volume: 0.2, fade: 0.5 };

/** BGM と効果音を鳴らすか。この端末に残す */
export const towerSound = ref(miLocalStorage.getItem('hataTowerSound') !== 'false');
watch(towerSound, on => miLocalStorage.setItem('hataTowerSound', String(on)));

export function playTowerSound(name: 'drop' | 'land' | 'over'): void {
	if (!towerSound.value || isMute()) return;
	playUrl(`${DIR}/${name}.wav`, { volume: 0.5 }).catch(() => {}); // 音が出なくても遊べる
}

function startBgm(): () => void {
	let stopped = false;
	let stop = () => {};
	loadAudio(`${DIR}/${BGM.file}`).then(buffer => {
		if (buffer == null || stopped) return;
		const { soundSource, gainNode } = createSourceNode(buffer, { volume: BGM.volume });
		const context = gainNode.context as AudioContext;
		soundSource.loop = true;
		soundSource.loopStart = BGM.from;
		soundSource.loopEnd = BGM.to;
		soundSource.start(0, BGM.from);
		// 部屋を読み込み直した直後などは、画面を押すまでブラウザーが音を止めている
		const resume = () => { context.resume().catch(() => {}); };
		if (context.state !== 'running') window.addEventListener('pointerdown', resume, { once: true });
		stop = () => {
			window.removeEventListener('pointerdown', resume);
			gainNode.gain.setValueAtTime(gainNode.gain.value, context.currentTime);
			gainNode.gain.linearRampToValueAtTime(0, context.currentTime + BGM.fade);
			soundSource.stop(context.currentTime + BGM.fade);
		};
	}).catch(() => {}); // 曲が出なくても遊べる
	return () => {
		stopped = true;
		stop();
	};
}

/** 遊んでいる間だけ BGM をくり返す。画面を隠すか離れると止め、戻ると頭から鳴らす */
export function useTowerBgm(playing: () => boolean): void {
	const visible = ref(window.document.visibilityState === 'visible');
	const active = ref(true);
	const onVisibility = () => { visible.value = window.document.visibilityState === 'visible'; };
	window.document.addEventListener('visibilitychange', onVisibility);
	if (getCurrentInstance() != null) {
		onActivated(() => { active.value = true; });
		onDeactivated(() => { active.value = false; });
	}

	let stop: (() => void) | null = null;
	const on = computed(() => playing() && towerSound.value && visible.value && active.value && !isMute());
	watch(on, value => {
		stop?.();
		stop = value ? startBgm() : null;
	}, { immediate: true });
	onScopeDispose(() => {
		window.document.removeEventListener('visibilitychange', onVisibility);
		stop?.();
	});
}
