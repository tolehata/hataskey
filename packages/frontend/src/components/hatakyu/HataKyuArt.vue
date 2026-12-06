<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork(2026-12-02): ハタキュテーマのときだけ出るハタキュの絵（モック docs/superpowers/mocks/2026-12-02-hatakyu-theme/ の .kyu-art）。
ほかのテーマ・シェルの外・ハタキュ表示がオフのときは何も出さず、中に書いたもの（元の記号など）をそのまま出す。
置き場所（spot）ごとに大きさと動きが決まっていて、位置は top / right / bottom / left で1枚ずつ渡す（ボタンや文字に重ねないため）。
昼と夜で別の子にするときは night に夜の子を渡す。
⚠️画像の権利・ライセンスは packages/frontend/assets/hatakyu/NOTICE.md（niganigafish. / AGPL-3.0-only）。
-->
<template>
<span v-if="art && spot === 'tab'" v-bind="$attrs" :class="[$style.art, $style.tab]" :style="vars" aria-hidden="true" data-kyu-art><img :src="src" alt="" decoding="async" draggable="false"></span>
<img v-else-if="art" v-bind="$attrs" :class="[$style.art, $style[spot]]" :style="vars" :src="src" alt="" aria-hidden="true" decoding="async" draggable="false" :data-motion="motion || undefined" data-kyu-art>
<slot v-else/>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import type { CSSProperties } from 'vue';
// 設定のモジュール（@/preferences.js）は読み込まない。ハタキュ表示・動きの設定はシェルが provideHataKyuLook で配る
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { useHataKyuArt, useHataKyuMotion } from '@/utility/hata-kyu-look.js';
import type { HataKyuSpot } from '@/utility/hata-kyu-look.js';

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<{
	name: HatakyuAssetKey;
	/** 夜（よふかし）だけ別の子にするとき。星を見る・寝ころぶ など */
	night?: HatakyuAssetKey | null;
	spot: HataKyuSpot;
	size?: string | null;
	top?: string | null;
	right?: string | null;
	bottom?: string | null;
	left?: string | null;
	rotate?: string | null;
	/** false のあいだは絵を出さず中身を出す（選んでいるタブだけ顔にする、など） */
	when?: boolean;
}>(), { night: null, size: null, top: null, right: null, bottom: null, left: null, rotate: null, when: true });

const kyuArt = useHataKyuArt();
const kyuMotion = useHataKyuMotion();
const art = computed(() => props.when ? kyuArt.value : null);
const src = computed(() => hatakyuAssetUrl(art.value === 'yofukashi' && props.night ? props.night : props.name));
const motion = computed(() => (props.spot === 'hero' || props.spot === 'loading') && kyuMotion.value);
const vars = computed(() => {
	const style: Record<string, string> = {};
	if (props.size) style['--kyu-s'] = props.size;
	if (props.top) style['--kyu-t'] = props.top;
	if (props.right) style['--kyu-r'] = props.right;
	if (props.bottom) style['--kyu-b'] = props.bottom;
	if (props.left) style['--kyu-l'] = props.left;
	if (props.rotate) style['--kyu-rot'] = props.rotate;
	return style as CSSProperties;
});
</script>

<style lang="scss" module>
.art {
	display: block;
	flex: none;
	pointer-events: none;
	user-select: none;
	-webkit-user-drag: none;
	/* 昼は紙に落ちる薄い影、夜は白いふちのシール（色は hata-kyu-look.scss の --kyu-sticker-edge） */
	filter: var(--kyu-sticker-edge, none);
}

.sticker {
	position: absolute;
	z-index: 4;
	width: var(--kyu-s, 64px);
	height: auto;
	top: var(--kyu-t, auto);
	right: var(--kyu-r, auto);
	bottom: var(--kyu-b, auto);
	left: var(--kyu-l, auto);
	rotate: var(--kyu-rot, 0deg);
}

.tile {
	width: var(--kyu-s, 88px);
	height: auto;
}

.empty {
	width: var(--kyu-s, 120px);
	height: auto;
	margin: 4px auto 6px;
}

.inline {
	width: var(--kyu-s, 54px);
	height: auto;
	margin: -8px 0 -6px;
}

.hero {
	position: absolute;
	z-index: 2;
	width: var(--kyu-s, 92px);
	height: auto;
	top: var(--kyu-t, auto);
	right: var(--kyu-r, 10px);
	bottom: var(--kyu-b, auto);
	left: var(--kyu-l, auto);
	transform-origin: 50% 100%;
}

.loading {
	width: var(--kyu-s, 112px);
	height: auto;
	margin: 24px auto 0;
}

@media (prefers-reduced-motion: no-preference) {
	.hero[data-motion] {
		animation: kyuHello 2.8s ease-in-out 0.6s 2;
	}

	.loading[data-motion] {
		animation: kyuBob 1.4s ease-in-out infinite;
	}
}

@keyframes kyuHello {
	0%, 100% { rotate: 0deg; }
	20% { rotate: -6deg; }
	40% { rotate: 4deg; }
	60% { rotate: -3deg; }
}

@keyframes kyuBob {
	50% { translate: 0 -5px; }
}

/* 顔だけの丸。object-view-box は使わず（Safari が読まない）、枠からはみ出させて切り抜く。
   見せるのは手を振る子（waving）の横 32%〜96%・縦 4%〜66% */
.tab {
	position: relative;
	width: var(--kyu-s, 28px);
	height: var(--kyu-s, 28px);
	margin: 0 6px 0 -4px;
	overflow: hidden;
	border-radius: 50%;
	background: #EEFAFA;
	box-shadow: 0 0 0 2px var(--kyu-tab-ring, var(--hl-on-accent));
	filter: none;

	> img {
		position: absolute;
		width: calc(var(--kyu-s, 28px) / 0.64);
		height: auto;
		left: calc(var(--kyu-s, 28px) / 0.64 * -0.32);
		top: calc(var(--kyu-s, 28px) / 0.64 * -0.04);
	}
}
</style>
