/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { isSame } from './same.js';
import { local, serverStore } from './server-stores.js';
import type { SettingStore } from './types.js';
import type { ChatLayout } from '@/ui/chat/layout-model.js';
import type { VFloor, VPrefs, VQualityState, VQualityTier, VRingEntry, VSavedQuality } from '@/ui/virtual/world-types.js';
import { $i } from '@/i.js';
import { liveV } from '@/ui/virtual/data/live.js';
import { vStorage } from '@/ui/virtual/data/prefs.js';
import { normalizeRing } from '@/ui/virtual/logic/page-ring.js';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '@/ui/virtual/logic/prefs.js';
import { loadQuality, qualityFor, recommendTier, saveQuality } from '@/ui/virtual/logic/quality.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// UI C と UI V の値

// #region UI C。ワークスペースの中にあり、サーバーに保存する

/** UI C のコードは大きいので、要るときに読み込む */
const uiCModule = shallowRef<typeof import('@/ui/chat/workspace.js') | null>(null);
/** UI C を開いていないときに、サーバーから読んだ値 */
const saved = shallowRef<ChatLayout | null>(null);

async function importUiC() {
	return uiCModule.value ??= await import('@/ui/chat/workspace.js');
}

/** 値を出すページの onShown で呼ぶ。ワークスペースがまだ無くても、作らない（ensureWorkspace は作る） */
export async function loadUiC(): Promise<void> {
	if ($i?.policies.canUseUiC !== true) return;
	try {
		const { workspace } = await importUiC();
		if (workspace.value == null) saved.value = (await misskeyApi('hata/ui-c/get', {})).layout;
	} catch (err) {
		console.error(err);
	}
}

/** 使えるときだけ変えられる。ワークスペースがまだ無い間は、既定のオン */
export function uiC(field: 'showWidgets' | 'showProgress' | 'showExamples' | 'motion'): SettingStore<boolean> {
	const store = serverStore<boolean>({
		read: () => (uiCModule.value?.workspace.value ?? saved.value)?.[field] ?? true,
		write: async value => {
			const { editWorkspace } = await importUiC();
			await editWorkspace(next => {
				next[field] = value;
			});
		},
	});
	return { ...store, reset: () => store.set(true), initial: () => true };
}
// #endregion

// #region UI V。この端末に保存する。開いていれば、その画面（liveV）を変えて、保存も画面に任せる
const defaults = DEFAULT_PREFS as VPrefs;

function savedPrefs(): VPrefs {
	return loadPrefs(vStorage) as VPrefs;
}

/** UI V の保存は失敗しても投げないので、保存先を読み直して確かめる */
function checkSaved(saved: unknown, value: unknown): void {
	if (!isSame(saved, value)) throw new Error('Failed to save the UI V setting');
}

/** メニューの選択の一部。patch は、今の値を受け取り、変える分だけを返す */
function vValue<T>(read: (prefs: Readonly<VPrefs>) => T, patch: (value: T, now: Readonly<VPrefs>) => Partial<VPrefs>): SettingStore<T> {
	const now = () => liveV.value?.prefs ?? savedPrefs();
	return local<T>({
		read: () => read(now()),
		write: value => {
			const changed = patch(value, now());
			if (liveV.value != null) liveV.value.apply(changed);
			else savePrefs(vStorage, { ...savedPrefs(), ...changed });
			checkSaved(read(savedPrefs()), value);
		},
		initial: read(defaults),
	});
}

export function vPref<K extends keyof VPrefs>(key: K): SettingStore<VPrefs[K]> {
	return vValue(prefs => prefs[key], value => ({ [key]: value } as Pick<VPrefs, K>));
}

/** 時間帯と、固定する時刻。保存先の値は 1 組なので、もう片方は今の値のまま書く */
export const vTimeMode = vValue<VPrefs['time']['mode']>(prefs => prefs.time.mode, (mode, { time }) => ({ time: { mode, hour: time.hour } }));
export const vTimeHour = vValue<number>(prefs => prefs.time.hour, (hour, { time }) => ({ time: { mode: time.mode, hour } }));

/** ページの並びを保存する階。3F（屋上）は 1F と同じ並びを使う */
export type VRingFloor = Exclude<VFloor, 3>;
export type VRings = Record<VRingFloor, VRingEntry[]>;

/** 1F（3F と共通）と 2F のページの並び。変えた階だけを書く */
export const vRings = vValue<VRings>(
	({ pages, pagesUpper, favorites }) => ({
		1: normalizeRing(pages, { legacyFavorites: favorites as null }) as VRingEntry[],
		2: normalizeRing(pagesUpper, { floor: 2 }) as VRingEntry[],
	}),
	(value, now) => ({
		...isSame(value[1], normalizeRing(now.pages, { legacyFavorites: now.favorites as null })) ? {} : { pages: value[1] },
		...isSame(value[2], normalizeRing(now.pagesUpper, { floor: 2 })) ? {} : { pagesUpper: value[2] },
	}),
);

function chosenQuality(quality: VQualityState | VSavedQuality | null): VSavedQuality | null {
	if (quality == null || quality.auto === true) return null;
	return { tier: quality.tier, custom: quality.custom && { ...quality.custom } };
}

/** 選んだ画質の全体。null は推奨 */
export const vSavedQuality: SettingStore<VSavedQuality | null> = local<VSavedQuality | null>({
	read: () => chosenQuality(liveV.value?.quality.value ?? loadQuality(vStorage) as VSavedQuality | null),
	write: value => {
		const live = liveV.value;
		live?.setQuality(value);
		// 景色が始まる前の UI V は、始まってから保存する
		if (live?.quality.value == null) saveQuality(vStorage, value);
		checkSaved(chosenQuality(loadQuality(vStorage) as VSavedQuality | null), value);
	},
	initial: null,
});

/** 画質の段階。項目ごとに選んでいる間は 'custom'（選択肢には無い） */
export const vQuality: SettingStore<'auto' | VQualityTier | 'custom'> = {
	get: () => {
		const saved = vSavedQuality.get();
		return saved == null ? 'auto' : saved.custom != null ? 'custom' : saved.tier;
	},
	set: value => value === 'custom' ? Promise.reject(new Error('Choose each item instead')) : vSavedQuality.set(value === 'auto' ? null : { tier: value, custom: null }),
	reset: () => vSavedQuality.reset(),
	initial: () => 'auto',
	snapshot: () => vSavedQuality.snapshot(),
	showSaved: () => vSavedQuality.showSaved?.(),
	prefKeys: [],
};

/** 項目ごとの今の画質。UI V を開いていなければ、景色（world.js）と同じ決め方で推奨の段階を求める */
export function currentVQuality(): VQualityState {
	const live = liveV.value?.quality.value;
	if (live != null) return live;
	return qualityFor(vSavedQuality.get(), recommendTier({
		backend: 'gpu' in navigator ? 'WebGPU' : 'WebGL2',
		isMobile: window.matchMedia('(pointer: coarse)').matches,
		memoryGb: (navigator as { deviceMemory?: number }).deviceMemory ?? null,
		screenPx: window.screen.width * window.screen.height * Math.min(window.devicePixelRatio, 2) ** 2,
	})) as VQualityState;
}

/** 姿を表示しない。開いている UI V だけの値で、保存しない */
export const vInvisible: SettingStore<boolean> = {
	get: () => liveV.value?.hidden.value ?? false,
	set: async value => {
		if (liveV.value != null) liveV.value.hidden.value = value;
	},
	reset: () => vInvisible.set(false),
	initial: () => false,
	snapshot: () => {
		const before = vInvisible.get();
		return () => vInvisible.set(before);
	},
	prefKeys: [],
};
// #endregion
