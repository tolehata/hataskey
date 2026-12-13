<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
AP・Bluesky から来た投稿の中身。コンカレのサーバーで元の投稿を取り、ふつうのカードの本文と同じ形で描く。
生の HTML は描かない（AP の HTML は字にしてある）。CW（summary）は Hataskey の CW と同じ「もっと見る」で畳む。
取れないときは「元の投稿を読めませんでした」と、元の投稿を開くリンクだけを出す。
-->

<template>
<div :class="$style.root" data-concrnt-external="" :data-concrnt-external-origin="message.external?.origin">
	<div v-if="loading" :class="$style.state" role="status">{{ noteCopy.loadingOriginal }}</div>
	<div v-else-if="!post" :class="$style.state">
		<span>{{ noteCopy.externalUnavailable }}</span>
		<a v-if="originalUrl" :class="$style.original" :href="originalUrl" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">
			<i :class="originIcon" aria-hidden="true"></i><span>{{ noteCopy.openOriginal }}</span>
		</a>
	</div>
	<template v-else>
		<p v-if="post.summary" :class="$style.cw">
			<span :class="$style.cwText">{{ post.summary }}</span>
			<MkCwButton v-model="showContent" :text="post.mfm ?? post.text" :files="files" style="margin: 4px 0;" @click.stop/>
		</p>
		<template v-if="!post.summary || showContent">
			<div v-if="post.mfm" :class="$style.text">
				<Mfm :text="post.mfm" :parsedNodes="mfmNodes" :author="concrntMfmAuthor" :emojiUrls="{}" :isNote="false"/>
			</div>
			<div v-else-if="parts.length" :class="$style.text">
				<template v-for="(part, index) in parts" :key="index">
					<a v-if="part.type === 'link'" :class="$style.link" :href="part.url" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">{{ part.text }}</a>
					<span v-else>{{ part.text }}</span>
				</template>
			</div>
			<MkMediaList v-if="files.length" :class="$style.media" :mediaList="files"/>
			<MkUrlPreview v-if="showUrlPreview && previewUrl" :class="$style.urlPreview" :url="previewUrl" :compact="true" :detail="false"/>
		</template>
		<a :class="$style.original" :href="post.url" target="_blank" rel="noopener noreferrer nofollow" referrerpolicy="no-referrer">
			<i :class="originIcon" aria-hidden="true"></i><span>{{ noteCopy.openOriginal }}</span>
		</a>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { ConcrntMessage } from '@/utility/concrnt/types.js';
import type { ConcrntExternalPost } from '@/utility/concrnt/external.js';
import MkMediaList from '@/components/MkMediaList.vue';
import MkUrlPreview from '@/components/MkUrlPreview.vue';
import MkCwButton from '@/components/MkCwButton.vue';
import { resolveConcrntExternal } from '@/utility/concrnt/external.js';
import { runConcrntAction } from '@/utility/concrnt/runtime.js';
import { concrntContentParts, concrntDriveFiles, concrntFirstUrlInMfm, concrntFirstUrlInParts, concrntMfmNodes, concrntMfmAuthor, concrntOriginIcon, concrntExternalUrl, safeConcrntMediaUrl } from '@/utility/concrnt/content.js';
import { isEnabledUrlPreview } from '@/utility/url-preview.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

const noteCopy = i18n.ts._hata._concrnt._note;

const props = withDefaults(defineProps<{
	message: ConcrntMessage;
	/** 引用・リルート先として埋め込むときは URL のカードを出さない。 */
	embedded?: boolean;
}>(), { embedded: false });

const emit = defineEmits<{ resolved: [post: ConcrntExternalPost | null] }>();

const post = ref<ConcrntExternalPost | null>(null);
const loading = ref(true);
const showContent = ref(prefer.s.alwaysShowCw);
let alive = true;

const originIcon = computed(() => concrntOriginIcon(props.message.external?.origin));
const originalUrl = computed(() => concrntExternalUrl(props.message.external));
const mfmNodes = computed(() => post.value?.mfm ? concrntMfmNodes(post.value.mfm) : []);
// よその字の中の「![…](…)」は絵にせず、リンクとして残す（画像は添付の並びだけ）。
const parts = computed(() => post.value && !post.value.mfm ? concrntContentParts(post.value.text).map(part => part.type === 'image' ? { ...part, type: 'link' as const } : part) : []);
const files = computed(() => {
	const current = post.value;
	if (!current) return [];
	return concrntDriveFiles({ uri: props.message.uri, createdAt: props.message.createdAt }, current.media.map(media => ({ ...media, sensitive: current.sensitive || Boolean(media.flag) })));
});
const previewUrl = computed(() => {
	const exclude = post.value?.media.map(media => media.url) ?? [];
	return post.value?.mfm ? concrntFirstUrlInMfm(mfmNodes.value, exclude) : concrntFirstUrlInParts(parts.value, exclude);
});
const showUrlPreview = computed(() => !props.embedded && !!previewUrl.value && isEnabledUrlPreview.value);

async function load(): Promise<void> {
	const target = props.message.external;
	loading.value = true;
	post.value = null;
	let found: ConcrntExternalPost | null = null;
	if (target) {
		try {
			found = await runConcrntAction(client => resolveConcrntExternal(client, target));
		} catch { /* つながらないときも「読めませんでした」と元へのリンクを出す */ }
	}
	if (!alive || props.message.external !== target) return;
	// 取った中身の URL も、ここでもう一度確かめる。
	if (found && !safeConcrntMediaUrl(found.url)) found = { ...found, url: originalUrl.value ?? '' };
	post.value = found;
	loading.value = false;
	showContent.value = prefer.s.alwaysShowCw;
	emit('resolved', found);
}

watch(() => props.message.external, () => { void load(); }, { immediate: true });
onBeforeUnmount(() => { alive = false; });
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.state {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 10px;
	margin: 4px 0;
	font-size: .9em;
	opacity: .75;
}

.cw {
	display: grid;
	margin: 0;
	padding: 0;
	overflow-wrap: anywhere;
	cursor: default;
}

.cwText {
	white-space: pre-wrap;
}

.text {
	line-height: 1.6;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.link {
	color: var(--MI_THEME-link);

	&:hover { text-decoration: underline; }
}

.media {
	margin-top: 8px;
}

.urlPreview {
	margin-top: 8px;
}

.original {
	display: inline-flex;
	align-items: center;
	align-self: flex-start;
	gap: 4px;
	margin-top: 6px;
	color: var(--MI_THEME-link);
	font-size: .85em;

	&:hover { text-decoration: underline; }
}
</style>
