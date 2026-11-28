/* SPDX-License-Identifier: AGPL-3.0-only */
import { ref } from 'vue';
import { normalizeHatagoesAppPins } from './hatagoes-app-pins.js';
import { normalizeHatagoesPins } from './hatagoes-catalog.js';
import { normalizeHatagoesHataskPins, normalizeHatagoesHataskPinsDesktop } from './hatagoes-hatask-pins.js';
import { normalizeHataskHomeLayout } from './hatask-home-layout.js';
import { misskeyApi } from './misskey-api.js';

export type HatagoesPreferenceKey = 'pins' | 'hataskPins' | 'hataskPinsDesktop' | 'appPins' | 'homeV4';
const scope = ['client', 'hatagoes'];
const object = (v: unknown): Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};

/**
 * 旗鯖fork: Hatask 統合の段階⑦（2026-11-18 利用者の裁定「データも消す」）。旧 HataGoes ホームの保存データ。
 * 旧ホームのテーマ（theme：暁・クリスマスなど）と旧ホームのカード（cards・cardsV3）は、もうどの画面にも効かない。
 * 読み込んだときに見つかったら registry から消す（元には戻せない）。統合ホームの配置は homeV4。
 */
export const HATAGOES_RETIRED_KEYS = ['theme', 'cards', 'cardsV3'] as const;

/** 残っている旧キーを消す。消せなかったキーは次に開いたときにもう一度消す（設定の読み込みは止めない） */
async function removeRetiredKeys(data: Record<string, unknown>): Promise<void> {
	for (const key of HATAGOES_RETIRED_KEYS) {
		if (!Object.hasOwn(data, key)) continue;
		try {
			await misskeyApi('i/registry/remove', { scope, key });
		} catch { /* 次に開いたときにもう一度 */ }
	}
}

/** A failed read never becomes a write of defaults. Each key is saved independently. */
export function useHatagoesPreferences() {
	const pins = ref(normalizeHatagoesPins(undefined));
	const hataskPins = ref(normalizeHatagoesHataskPins(undefined));
	const hataskPinsDesktop = ref(normalizeHatagoesHataskPinsDesktop(undefined));
	const appPins = ref(normalizeHatagoesAppPins(undefined));
	// 旗鯖fork: 段階⑥。統合ホームの配置（表示・非表示・列の並び・ウィジェット・ダーク連動）
	const homeLayout = ref(normalizeHataskHomeLayout(undefined));
	const ready = ref(false);
	const saving = ref(false);
	const error = ref(false);
	let generation = 0;
	let queue = Promise.resolve();
	let desktopPinsConfigured = false;

	async function load() {
		if (saving.value) return;
		const request = ++generation;
		try {
			const data = object(await misskeyApi('i/registry/get-all', { scope }));
			if (request !== generation) return;
			pins.value = normalizeHatagoesPins(data.pins);
			hataskPins.value = normalizeHatagoesHataskPins(data.hataskPins);
			desktopPinsConfigured = Array.isArray(data.hataskPinsDesktop);
			hataskPinsDesktop.value = normalizeHatagoesHataskPinsDesktop(data.hataskPinsDesktop, data.hataskPins);
			appPins.value = normalizeHatagoesAppPins(data.appPins);
			homeLayout.value = normalizeHataskHomeLayout(data.homeV4);
			ready.value = true;
			error.value = false;
			void removeRetiredKeys(data);
		} catch { if (request === generation) error.value = true; }
	}

	function save(key: HatagoesPreferenceKey, value: unknown) {
		if (!ready.value) return Promise.reject(new Error('HataGoes settings have not loaded'));
		generation++;
		saving.value = true;
		const normalized = key === 'pins' ? normalizeHatagoesPins(value) : key === 'hataskPins' ? normalizeHatagoesHataskPins(value) : key === 'hataskPinsDesktop' ? normalizeHatagoesHataskPinsDesktop(value) : key === 'appPins' ? normalizeHatagoesAppPins(value) : normalizeHataskHomeLayout(value);
		const operation = queue.then(async () => {
			await misskeyApi('i/registry/set', { scope, key, value: normalized });
			if (key === 'pins') pins.value = normalizeHatagoesPins(normalized);
			else if (key === 'hataskPins') {
				hataskPins.value = normalizeHatagoesHataskPins(normalized);
				if (!desktopPinsConfigured) hataskPinsDesktop.value = normalizeHatagoesHataskPinsDesktop(undefined, normalized);
			} else if (key === 'hataskPinsDesktop') {
				hataskPinsDesktop.value = normalizeHatagoesHataskPinsDesktop(normalized);
				desktopPinsConfigured = true;
			} else if (key === 'appPins') appPins.value = normalizeHatagoesAppPins(normalized);
			else homeLayout.value = normalizeHataskHomeLayout(normalized);
			error.value = false;
		});
		queue = operation.catch(() => { error.value = true; });
		void queue.then(() => { if (queue === settled) saving.value = false; });
		const settled = queue;
		return operation;
	}

	return { pins, hataskPins, hataskPinsDesktop, appPins, homeLayout, ready, saving, error, load, save };
}
