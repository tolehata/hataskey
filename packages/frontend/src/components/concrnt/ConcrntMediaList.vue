<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
CTL の添付。画像と、プロキシ経由のサムネイルがある動画は MkMediaList にそのまま渡す。
サムネイルが無い動画・音声・HLS は、MkMediaVideo が描いた時点で <video> から相手のサーバーを読んでしまう（押していなくても IP が届く）ので、
「押すと再生」の覆いにして、押すまで <video> も <source> も描かない。押したら Hataskey の MkLightbox（MkMediaList が開くのと同じビューア）を直に開いて、1 回で再生する
（MkMediaVideo を挟むと、最初のこまに替わるだけで再生にもう 1 回かかり、覆いも二重になる）。
センシティブ・「常に隠す」・データセーバーの覆いは、こちらが先に受け持つ（shouldHideFileByDefault）。
サムネイルのある動画・音声も、ビューアで再生すると元のサーバーから読むので、並びの下に覆いと同じ一言を添える（ビューアには手を入れない。裁定 17）。
-->

<template>
<div v-if="direct.length || covered.length" :class="$style.root">
	<MkMediaList v-if="direct.length" :mediaList="direct"/>
	<p v-if="directPlayable" :class="$style.originNote" data-concrnt-origin-note=""><i class="ti ti-world" aria-hidden="true"></i>{{ noteCopy.playFromOrigin }}</p>
	<template v-for="file in covered" :key="file.id">
		<button v-if="hiddenBySensitive(file)" type="button" class="_button" :class="$style.cover" data-concrnt-sensitive-cover="" @click="revealSensitive(file)">
			<span :class="$style.coverText">
				<b><i :class="file.isSensitive ? 'ti ti-eye-exclamation' : kindIcon(file)" aria-hidden="true"></i> {{ file.isSensitive ? i18n.ts.sensitive : kindLabel(file) }}</b>
				<span>{{ i18n.ts.clickToShow }}</span>
			</span>
		</button>
		<button v-else-if="!played.has(file.id)" type="button" class="_button" :class="$style.cover" data-concrnt-play-cover="" @click="play(file, $event)">
			<span :class="$style.coverText">
				<i class="ti ti-player-play" :class="$style.playIcon" aria-hidden="true"></i>
				<span>{{ noteCopy.playFromOrigin }}</span>
			</span>
		</button>
		<!-- ビューアで開けない型（HLS）は、押したあとに MkMediaList の「ファイル」の行を出す（読み込みはしない）。 -->
		<MkMediaList v-else :mediaList="[file]"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, markRaw, reactive } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkMediaList from '@/components/MkMediaList.vue';
import { concrntNeedsPlayCover } from '@/utility/concrnt/content.js';
import { canRevealFile, shouldHideFileByDefault } from '@/utility/sensitive-file.js';
import * as os from '@/os.js';
import { getType, isPreviewable } from '@/utility/lightbox.js';
import { i18n } from '@/i18n.js';

const noteCopy = i18n.ts._hata._concrnt._note;

const props = defineProps<{ mediaList: Misskey.entities.DriveFile[] }>();

const direct = computed(() => props.mediaList.filter(file => !concrntNeedsPlayCover(file)));
const covered = computed(() => props.mediaList.filter(file => concrntNeedsPlayCover(file)));
/** そのまま渡す中に、再生すると元のサーバーから読むもの（サムネイルのある動画・音声）があるか。 */
const directPlayable = computed(() => direct.value.some(file => file.type.startsWith('video/') || file.type.startsWith('audio/')));
const played = reactive(new Set<string>());
const revealed = reactive(new Set<string>());

function hiddenBySensitive(file: Misskey.entities.DriveFile): boolean {
	return !revealed.has(file.id) && shouldHideFileByDefault(file);
}

const isAudio = (file: Misskey.entities.DriveFile): boolean => file.type.startsWith('audio/');
const kindIcon = (file: Misskey.entities.DriveFile): string => isAudio(file) ? 'ti ti-music' : 'ti ti-movie';
const kindLabel = (file: Misskey.entities.DriveFile): string => isAudio(file) ? i18n.ts.audio : i18n.ts.video;

async function play(file: Misskey.entities.DriveFile, ev: MouseEvent): Promise<void> {
	if (!isPreviewable(file.type)) { played.add(file.id); return; }
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkLightbox.vue').then(x => x.default), {
		defaultIndex: 0,
		contents: [{
			id: file.id, type: getType(file.type), url: file.url, thumbnailUrl: file.thumbnailUrl, width: file.properties.width, height: file.properties.height,
			filename: file.name, file, sourceElement: ev.currentTarget instanceof HTMLElement ? markRaw(ev.currentTarget) : null,
		}],
		// 覆いはこちらで外したので、ビューアの中で二重に覆わない。
		initiallyRevealedContentIds: [file.id],
	}, { closed: () => dispose() });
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

.originNote {
	display: flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	font-size: 0.8em;
	opacity: .7;
	word-break: auto-phrase;
	line-break: strict;
}
</style>
