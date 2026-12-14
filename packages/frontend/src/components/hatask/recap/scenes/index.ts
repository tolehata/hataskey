/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Hatask Recap の場面の部品の表と、場面の部品が守る決まり。
// - 場面の部品の props は { ctx: HataskRecapSceneContext; tl: HataskRecapTimeline }。
// - onMounted で自分の動きを tl に足す（DOM を見てから足す。吹き出しの位置などは nextTick の後に測ってから足す）。
//   リールが時計の時刻を tl.seek に入れて進める。動きを減らす人には tl.seek(tl.settle + 4000) で最後の形を出す。
// - 場面の根は <div class="rc-scene" :data-tone="HATASK_RECAP_SCENE_TONES[id]">。根は 1 つの要素にする（コメントも置かない）。
//   リールは根に data-leaving・aria-hidden・inert を付けて、溶けて外れる途中の場面を読み上げから外す。
// - 見出しには data-recap-heading を付ける。場面が変わると、リールがそこへフォーカスを移す（tabindex="-1"、枠は出さない）。
// - 読み上げの 1 文は <p class="rc-sr">（見えない箱）に _a11y の訳で出し、数え上げで動く数字は aria-hidden="true" にする。
//   見える字が 1 文と同じことを言うなら、その字は aria-hidden にして 2 度読ませない（見出しが 1 文と同じなら、見出しの字を隠して 1 文を見出しの中に置く）。
//   ほかに読める所の無い数（使った機能の行の日数）だけは、数え上げで動いても隠さない。
// - まとめの場面だけは、さらに emit('replay')（最初の場面へ）・emit('remake')（閉じて作り直す）を出す。

import { defineComponent, h } from 'vue';
import type { Component, PropType } from 'vue';
import HataskRecapSceneCover from './HataskRecapSceneCover.vue';
import HataskRecapSceneMonths from './HataskRecapSceneMonths.vue';
import HataskRecapSceneServerHours from './HataskRecapSceneServerHours.vue';
import HataskRecapSceneServerOnline from './HataskRecapSceneServerOnline.vue';
import HataskRecapSceneServerEmoji from './HataskRecapSceneServerEmoji.vue';
import HataskRecapSceneServerUtage from './HataskRecapSceneServerUtage.vue';
import HataskRecapSceneServerFlowers from './HataskRecapSceneServerFlowers.vue';
import HataskRecapSceneNewcomers from './HataskRecapSceneNewcomers.vue';
import HataskRecapSceneMe from './HataskRecapSceneMe.vue';
import HataskRecapSceneMyEmoji from './HataskRecapSceneMyEmoji.vue';
import HataskRecapSceneFeatures from './HataskRecapSceneFeatures.vue';
import HataskRecapSceneFavorite from './HataskRecapSceneFavorite.vue';
import HataskRecapSceneTodo from './HataskRecapSceneTodo.vue';
import HataskRecapSceneMyFlowers from './HataskRecapSceneMyFlowers.vue';
import HataskRecapSceneLogin from './HataskRecapSceneLogin.vue';
import HataskRecapSceneHatady from './HataskRecapSceneHatady.vue';
import HataskRecapSceneTogether from './HataskRecapSceneTogether.vue';
import HataskRecapSceneTitle from './HataskRecapSceneTitle.vue';
import HataskRecapSceneSummary from './HataskRecapSceneSummary.vue';
import type { HataskRecapResult, HataskRecapSceneId } from '@/utility/hatask-recap.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import type { HataLookTheme } from '@/utility/hata-look.js';

export type HataskRecapSceneContext = {
	recap: HataskRecapResult;
	year: number;
	serverName: string;
	userName: string;
	acct: string;
	avatarUrl: string | null;
	host: string;
	theme: HataLookTheme;
	reduced: boolean;
};

export type HataskRecapSceneTone = 'ink' | 'base' | 'tint' | 'panel';

// 場面の地（モックの tone のまま）。ink はアクセントの塗り、base はテーマの地、tint はアクセントを少し混ぜた地、panel は面の色
export const HATASK_RECAP_SCENE_TONES: Record<HataskRecapSceneId, HataskRecapSceneTone> = {
	'cover': 'ink',
	'server-notes': 'base',
	'server-hours': 'tint',
	'server-online': 'base',
	'server-emoji': 'tint',
	'server-utage': 'base',
	'server-flowers': 'base',
	'newcomers': 'panel',
	'me': 'ink',
	'my-notes': 'base',
	'my-emoji': 'tint',
	'features': 'panel',
	'favorite': 'ink',
	'todo': 'panel',
	'my-flowers': 'base',
	'login': 'panel',
	'hatady': 'tint',
	'together': 'base',
	'title': 'ink',
	'summary': 'base',
};

/**
 * 月ごとのノートの場面（HataskRecapSceneMonths）に、みんな（server）かあなた（you）かを決めて渡す部品。
 * リールは場面の部品に ctx と tl しか渡さないので、who はここで決める。リールが根に付ける属性は、そのまま場面の根に届く。
 */
function hataskRecapMonthsScene(who: 'server' | 'you'): Component {
	return defineComponent({
		props: {
			ctx: { type: Object as PropType<HataskRecapSceneContext>, required: true },
			tl: { type: Object as PropType<HataskRecapTimeline>, required: true },
		},
		setup(props) {
			return () => h(HataskRecapSceneMonths, { ctx: props.ctx, tl: props.tl, who });
		},
	});
}

// 場面の部品（20 の id のどれも本物の部品）
export const HATASK_RECAP_SCENE_COMPONENTS: Record<HataskRecapSceneId, Component> = {
	'cover': HataskRecapSceneCover,
	'server-notes': hataskRecapMonthsScene('server'),
	'server-hours': HataskRecapSceneServerHours,
	'server-online': HataskRecapSceneServerOnline,
	'server-emoji': HataskRecapSceneServerEmoji,
	'server-utage': HataskRecapSceneServerUtage,
	'server-flowers': HataskRecapSceneServerFlowers,
	'newcomers': HataskRecapSceneNewcomers,
	'me': HataskRecapSceneMe,
	'my-notes': hataskRecapMonthsScene('you'),
	'my-emoji': HataskRecapSceneMyEmoji,
	'features': HataskRecapSceneFeatures,
	'favorite': HataskRecapSceneFavorite,
	'todo': HataskRecapSceneTodo,
	'my-flowers': HataskRecapSceneMyFlowers,
	'login': HataskRecapSceneLogin,
	'hatady': HataskRecapSceneHatady,
	'together': HataskRecapSceneTogether,
	'title': HataskRecapSceneTitle,
	'summary': HataskRecapSceneSummary,
};
