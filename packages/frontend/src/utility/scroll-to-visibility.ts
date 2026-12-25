/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { effect, effectScope, ref } from 'vue';
import { globalEvents } from '@/events.js';
import { prefer } from '@/preferences.js';

const showEl = ref(false);
const showEl2 = ref(false);

// 旗鯖fork: 値は共有なので、購読も部品ごとではなく全体で 1 回だけにする（ノートとアイコンの数だけリスナーが増えていた）
let subscribed = false;

export function scrollToVisibility() {
	if (!subscribed) {
		subscribed = true;
		globalEvents.on('showEl', value => { showEl.value = value; });
		globalEvents.on('showEl2', value => { showEl2.value = value; });
	}

	return { showEl, showEl2 };
}

// 旗鯖fork: ノートのアイコンの張り付き位置は html の data 属性で切り替える。
// ノートのテンプレートで showEl を読むと、スクロールの向きが変わるたびに全ノートが描き直されるため。
let trackingNoteAvatar = false;

export function trackNoteAvatarScroll(currentRoute: { readonly value: { name?: string } }): void {
	if (trackingNoteAvatar) return;
	trackingNoteAvatar = true;
	scrollToVisibility();
	// 最初に呼んだノートが消えても続くよう、部品から切り離す
	effectScope(true).run(() => {
		effect(() => {
			const { dataset } = window.document.documentElement;
			if (showEl.value && ['hideHeaderOnly', 'hideHeaderFloatBtn', 'hide'].includes(<string>prefer.s.displayHeaderNavBarWhenScroll)) {
				dataset.noteAvatarScroll = currentRoute.value.name === 'index' ? 'index' : 'tab';
			} else {
				delete dataset.noteAvatarScroll;
			}
		});
	});
}
