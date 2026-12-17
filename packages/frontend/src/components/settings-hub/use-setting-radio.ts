/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** 1 つを選ぶ項目（SetPictures・SetSegment）の、選択とキーの操作。radio は選択肢と同じ順に並べる */
export function useSettingRadio(def: () => SettingDef) {
	const changer = inject(settingChangerKey)!;
	const options = computed(() => def().options ?? []);
	/** 選んでいる選択肢の番号。どれでもなければ -1 */
	const selected = computed(() => options.value.findIndex(option => option.value === changer.valueOf(def())));
	/** Tab で止まる選択肢。どれも選ばれていなければ先頭 */
	const tabStop = computed(() => Math.max(0, selected.value));
	const disabled = computed(() => def().enabled?.() === false);

	function choose(index: number): Promise<void> {
		return changer.change(def(), options.value[index].value);
	}

	function onKeydown(ev: KeyboardEvent): void {
		const step = STEPS[ev.key];
		if (step == null || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
		const radios = [...(ev.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]')];
		const from = radios.indexOf(ev.target as HTMLElement);
		if (from < 0) return;
		ev.preventDefault();
		const to = (from + step + radios.length) % radios.length;
		choose(to);
		radios[to].focus();
	}

	return { options, selected, tabStop, disabled, choose, onKeydown };
}
