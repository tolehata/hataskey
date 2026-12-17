<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 自分を囲む 2 つの輪。内側はフォロワー、外側は全員。一覧の印は、見せる相手の所まで動く -->
<template>
<div :class="$style.root">
	<span :class="$style.everyone"></span>
	<span :class="$style.followers" :data-on="locked"></span>
	<span :class="$style.gate" :data-on="locked"><i :class="locked ? 'ti ti-lock' : 'ti ti-lock-open'" aria-hidden="true"></i></span>
	<span v-for="{ key, icon, place } in marks" :key="key" :class="$style.mark" :style="place" :data-mark="key"><i :class="icon" aria-hidden="true"></i></span>
	<div :class="$style.me">
		<MkAvatar v-if="me != null" :user="me" :class="$style.avatar"/>
		<span v-if="online" :class="$style.online" data-online></span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleMe } from './use-sample-me.js';
import { useSampleValue } from './use-sample-value.js';

const me = useSampleMe();
const valueOf = useSampleValue();
const locked = computed(() => valueOf<boolean>('locked'));
const online = computed(() => valueOf<boolean>('online'));

/** 中央からの横と縦の半径。輪（168×82 と 88×46）と、アイコンのすぐ横 */
const RADII: Record<string, [x: number, y: number]> = { private: [50, 36], followers: [88, 46], public: [168, 82] };

const marks = computed(() => [
	{ key: 'followingVis', icon: 'ti ti-user-share', angle: 205, seenBy: valueOf<string>('followingVis') },
	{ key: 'followersVis', icon: 'ti ti-users', angle: 335, seenBy: valueOf<string>('followersVis') },
	{ key: 'publicReactions', icon: 'ti ti-heart', angle: 145, seenBy: valueOf<boolean>('publicReactions') ? 'public' : 'private' },
].map(({ key, icon, angle, seenBy }) => {
	const [x, y] = RADII[seenBy] ?? RADII.public;
	const turn = angle * Math.PI / 180;
	return { key, icon, place: { translate: `${Math.round(x * Math.cos(turn))}px ${Math.round(y * Math.sin(turn))}px` } };
}));
</script>

<style lang="scss" module>
.root {
	position: relative;
	width: 400px;
	height: 200px;
	zoom: var(--st-zoom, 1);

	> * {
		position: absolute;
		top: 50%;
		left: 50%;
	}
}

.everyone,
.followers {
	box-sizing: border-box;
	border-radius: 50%;
	border: 2px dashed color-mix(in oklab, var(--st-color) 40%, transparent);
}

.everyone {
	width: 336px;
	height: 164px;
	margin: -82px 0 0 -168px;
}

.followers {
	width: 176px;
	height: 92px;
	margin: -46px 0 0 -88px;

	&[data-on='true'] {
		border-style: solid;
		border-color: var(--st-color);
	}
}

.gate {
	display: grid;
	place-items: center;
	width: 28px;
	height: 28px;
	margin: 32px 0 0 -14px;
	border-radius: 50%;
	background: var(--hl-panel);
	color: var(--hl-muted);
	font-size: 16px;

	&[data-on='true'] {
		background: var(--st-color);
		color: var(--hl-on-accent);
	}
}

.mark {
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	margin: -18px 0 0 -18px;
	border-radius: 12px;
	background: var(--hl-panel);
	color: var(--st-color);
	font-size: 20px;
	transition: translate .4s cubic-bezier(.3, .7, .2, 1);
}

.me {
	width: 52px;
	height: 52px;
	margin: -26px 0 0 -26px;
}

.avatar {
	width: 100%;
	height: 100%;
}

.online {
	position: absolute;
	right: 0;
	bottom: 0;
	width: 12px;
	height: 12px;
	border: 3px solid var(--st-soft);
	border-radius: 50%;
	background: var(--st-color);
}
</style>
