/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef } from 'vue';
import { MATH_MAX_SIZE } from '@@/js/math-limits.js';

type Temml = typeof import('temml/dist/temml.mjs')['default'];

const temml = shallowRef<Temml | null>(null);
let loading = false;

/**
 * 数式を MathML の HTML にする。temml は大きいので、初めて呼ばれたときに読み込む。
 * 読み終わるまでは null を返す。描画の中で呼べば、読み終わったときに描き直される。
 */
export function renderMath(formula: string, displayMode: boolean): string | null {
	if (temml.value == null) {
		if (!loading) {
			loading = true;
			import('temml/dist/temml.mjs').then(module => {
				temml.value = module.default;
			}).catch(() => {
				// 次に数式を描くときに読み直す
				loading = false;
			});
		}
		return null;
	}
	const container = window.document.createElement('span');
	temml.value.render(formula, container, { displayMode, maxSize: MATH_MAX_SIZE });
	return container.innerHTML;
}
