/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ガラスのスキンと UI V の部品の土台の CSS は、UI V の chunk（遅延読み込み）でここを読んだときだけ入る
import './glass-skin.scss';
import './v-base.scss';

export { darkBaseVars } from './dark-base.js';

/** 板の入れ物に付けるクラス。中の本物の画面の変数を、ガラスに合わせて差し替える（glass-skin.scss） */
export const glassSkinClass = 'v-glass-skin';

/** UI V の根に付けるクラス。中の UI V の部品に、モックと同じ土台（border-box・16px・行の高さ normal）を当てる（v-base.scss）。絵には style.scss の .ti を当てない */
export const vRootClass = 'v-root';

/** UI V の中に入れた本物の部品の入れ物に付けるクラス。その要素から内側には UI V の部品の土台を当てず、アプリの決まりのままにする（v-base.scss） */
export const realContentClass = 'v-real';
