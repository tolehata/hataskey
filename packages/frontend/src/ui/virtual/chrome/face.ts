/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// canvas に人の顔を描くディレクティブ（モック people.js の avatarCanvas。景色の椅子と同じ drawAvatar）。
// 左上の人の所・人の一覧（VPeople）と左メニューのアカウント（VSideMenu）が使う。<script setup> で import すると v-face になる。

import { drawAvatar } from '../scene/presence.js';
import type { Directive } from 'vue';
import type { VPerson } from '../world-types.js';

/** 描く顔。image は読めた本人の絵（なければ作った顔を描く）、size は描く大きさ（px） */
export type Face = { person: VPerson; image: HTMLImageElement | null; size: number };

/** 景色の drawAvatar（移したモックの JS）。第 3 引数の canvas は既定値の null から null 型と推されてしまうので、ここで型を付け直す */
const drawFace = drawAvatar as unknown as (person: VPerson, size: number, canvas: HTMLCanvasElement) => HTMLCanvasElement;

function paintFace(el: HTMLCanvasElement, f: Face) {
	drawFace(f.image ? { ...f.person, image: f.image } : f.person, f.size, el);
}

/** 付いたときに描き、あとは人・絵・大きさのどれかが変わったときだけ描き直す */
export const vFace: Directive<HTMLCanvasElement, Face> = {
	mounted(el, { value }) {
		paintFace(el, value);
	},
	updated(el, { value, oldValue }) {
		if (!oldValue || value.person !== oldValue.person || value.image !== oldValue.image || value.size !== oldValue.size) paintFace(el, value);
	},
};
