/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 数式の中で指定できる余白・罫線の大きさの上限（em。[幅, 高さ]）。temml の maxSize に渡す */
export const MATH_MAX_SIZE: [number, number] = [25, 25];

// maxSize は 1 つの指定ごとの上限なので、いくつも重ねた式のために数式全体の高さも抑える
const MATH_MAX_HEIGHT = '25em';

// 分数などの字は数式の箱から少しはみ出す。その分で余計なスクロールバーが出たり、字の端が切れたりしないようにする余白
const MATH_OVERHANG = '0.5em';

/** 独立した行の数式。高さの上限を超えた分はスクロールで読める */
export const MATH_BLOCK_STYLE = `max-height: ${MATH_MAX_HEIGHT}; padding: ${MATH_OVERHANG} 0; overflow: auto;`;

/** 文の中の数式。overflow を auto にすると字の並びの基準がずれるので、clip にする */
export const MATH_INLINE_STYLE = `display: inline-block; max-height: ${MATH_MAX_HEIGHT}; overflow-y: clip; overflow-clip-margin: ${MATH_OVERHANG};`;
