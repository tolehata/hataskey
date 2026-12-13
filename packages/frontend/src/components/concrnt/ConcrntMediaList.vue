<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
CTL の添付。画像と、プロキシ経由のサムネイルがある動画は MkMediaList にそのまま渡す。
サムネイルが無い動画・音声・HLS は、MkMediaVideo が描いた時点で <video> から相手のサーバーを読んでしまう（押していなくても IP が届く）ので、
「押すと再生」の覆いにして、押すまで <video> も <source> も描かない。センシティブの覆いがあるときは、そちらを先に外す。
-->

<template>
<div v-if="direct.length || covered.length" :class="$style.root">
	<MkMediaList v-if="direct.length" :mediaList="direct"/>
	<template v-for="file in covered" :key="file.id">
		<button v-if="hiddenBySensitive(file)" type="button" class="_button" :class="$style.cover" data-concrnt-sensitive-cover="" @click="revealSensitive(file)">
			<span :class="$style.coverText">
				<b><i :class="file.isSensitive ? 'ti ti-eye-exclamation' : 'ti ti-movie'" aria-hidden="true"></i> {{ file.isSensitive ? i18n.ts.sensitive : i18n.ts.video }}</b>
				<span>{{ i18n.ts.clickToShow }}</span>
			</span>
		</button>
		<button v-else-if="!played.has(file.id)" type="button" class="_button" :class="$style.cover" data-concrnt-play-cover="" @click="played.add(file.id)">
			<span :class="$style.coverText">
				<i class="ti ti-player-play" :class="$style.playIcon" aria-hidden="true"></i>
				<span>{{ noteCopy.playFromOrigin }}</span>
			</span>
		</button>
		<!-- 押したあとは、利用者の操作なので元の URL で再生する。覆いは外したので、MkMediaVideo の覆いが二重に出ないようにする。 -->
		<MkMediaList v-else :mediaList="[{ ...file, isSensitive: false }]"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, reactive } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkMediaList from '@/components/MkMediaList.vue';
import { concrntNeedsPlayCover } from '@/utility/concrnt/content.js';
import { canRevealFile, shouldHideFileByDefault } from '@/utility/sensitive-file.js';
import { i18n } from '@/i18n.js';

const noteCopy = i18n.ts._hata._concrnt._note;

const props = defineProps<{ mediaList: Misskey.entities.DriveFile[] }>();

const direct = computed(() => props.mediaList.filter(file => !concrntNeedsPlayCover(file)));
const covered = computed(() => props.mediaList.filter(file => concrntNeedsPlayCover(file)));
const played = reactive(new Set<string>());
const revealed = reactive(new Set<string>());

function hiddenBySensitive(file: Misskey.entities.DriveFile): boolean {
	return !revealed.has(file.id) && shouldHideFileByDefault(file, true);
}

async function revealSensitive(file: Misskey.entities.DriveFile): Promise<void> {
	if (await canRevealFile(file)) revealed.add(file.id);
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.cover {
	display: grid;
	place-items: center;
	width: 100%;
	aspect-ratio: 16 / 9;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
	text-align: center;
	word-break: auto-phrase;
	line-break: strict;
}

.coverText {
	display: grid;
	gap: 4px;
	padding: 8px 16px;
	font-size: 0.9em;
}

.playIcon {
	font-size: 28px;
}
</style>
