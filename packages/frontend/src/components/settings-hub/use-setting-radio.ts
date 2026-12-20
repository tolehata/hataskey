/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import { settingChangerKey } from '@/settings/change.js';

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/** 1 つを選ぶ項目（SetPictures・SetSegment・SetChoice）の、選択とキーの操作。radio は choices（無ければ定義の選択肢）と同じ順に並べる */
export function useSettingRadio<T extends { value: unknown; label: string } = { value: any; label: string }>(def: () => SettingDef, choices: () => readonly T[] = () => (def().options ?? []) as readonly T[]) {
	const changer = inject(settingChangerKey)!;
	const options = computed(choices);
	/** 選んでいる選択肢の番号。どれでもなければ -1 */
	const selected = computed(() => options.value.findIndex(option => option.value === changer.valueOf(def())));
	/** 選択肢ごとの、選べない理由。選べるなら null */
	const locks = computed(() => options.value.map(option => def().locked?.(option.value) ?? null));
	/** Tab で止まる選択肢。選ばれている物に触れなければ、選べる物の先頭 */
	const tabStop = computed(() => selected.value >= 0 && locks.value[selected.value] == null ? selected.value : Math.max(0, locks.value.indexOf(null)));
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
		let to = from;
		do to = (to + step + radios.length) % radios.length; while (to !== from && locks.value[to] != null);
		choose(to);
		radios[to].focus();
	}

	return { options, selected, locks, tabStop, disabled, choose, onKeydown };
}
