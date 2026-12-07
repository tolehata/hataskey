/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスのスキンの CSS は、UI V の chunk（遅延読み込み）でここを読んだときだけ入る
import './glass-skin.scss';

export { darkBaseVars } from './dark-base.js';

/** 板の入れ物に付けるクラス。中の本物の画面の変数を、ガラスに合わせて差し替える（glass-skin.scss） */
export const glassSkinClass = 'v-glass-skin';
