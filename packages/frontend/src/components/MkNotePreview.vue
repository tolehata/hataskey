<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_s">
	<div v-for="away in aiUsage && !localOnly ? [false, true] : [false]" :key="Number(away)">
		<strong v-if="aiUsage">{{ away ? i18n.ts._aiUsage.remote : i18n.ts._aiUsage.internal }}</strong>
		<MkAiUsageMark v-if="aiUsage && !away" :usage="aiUsage" :fileIds="(aiFiles ?? files).map(file => file.id)"/>
		<div :class="$style.root">
			<MkAvatar v-if="!prefer.s.hideAvatarsInNote && showProfile" :class="$style.avatar" :user="user"/>
			<div :class="$style.main">
				<div v-if="showProfile" :class="$style.header">
					<MkUserName :user="user" :nowrap="true"/>
				</div>
				<div>
					<p v-if="useCw" :class="$style.cw">
						<Mfm v-if="cw != null && cw != ''" :text="cw" :author="user" :nyaize="'respect'" :i="user" style="margin-right: 8px;"/>
						<MkCwButton v-model="showContent" :text="text.trim()" :files="files" :poll="poll" style="margin: 4px 0;"/>
					</p>
					<div v-show="!useCw || showContent">
						<Mfm :text="Misskey.note.aiText(text.trim(), aiUsage, away)" :author="user" :nyaize="'respect'" :i="user"/>
						<template v-if="aiUsage?.images?.length">
							<div v-for="(file, i) in aiFiles ?? files" :key="file.id" :class="$style.caption">
								<template v-if="file.type.startsWith('image/')">{{ i18n.tsx._aiUsage.image({ number: i + 1 }) }}&ensp;{{ Misskey.note.aiCaption(file.comment, file.id, aiUsage, away) }}</template>
							</div>
						</template>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import type { AiAttachment } from './ai-usage.js';
import { ref } from 'vue';
import * as Misskey from 'cherrypick-js';
import type { PollEditorModelValue } from '@/components/MkPollEditor.vue';
import { i18n } from '@/i18n.js';
import MkAiUsageMark from '@/components/MkAiUsageMark.vue';
import MkCwButton from '@/components/MkCwButton.vue';
import { prefer } from '@/preferences.js';

const showContent = ref(false);

const props = defineProps<{
	text: string;
	files: Misskey.entities.DriveFile[];
	poll?: PollEditorModelValue;
	useCw: boolean;
	cw: string | null;
	user: Misskey.entities.User;
	showProfile?: boolean;
	aiUsage?: Misskey.note.AiUsage | null;
	aiFiles?: AiAttachment[];
	localOnly?: boolean;
}>();

if (prefer.s.alwaysShowCw) showContent.value = true;
</script>

<style lang="scss" module>
.caption {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	font-size: .9em;
	margin-top: 4px;
}
.root {
	display: flex;
	margin: 0;
	padding: 0;
	overflow: clip;
	font-size: 0.95em;
}

.avatar {
	flex-shrink: 0 !important;
	display: block !important;
	margin: 0 10px 0 0 !important;
	width: 40px !important;
	height: 40px !important;
	border-radius: 8px !important;
	pointer-events: none !important;
	background: var(--MI_THEME-panel);
}

.main {
	flex: 1;
	min-width: 0;
}

.cw {
	cursor: default;
	display: block;
	margin: 0;
	padding: 0;
	overflow-wrap: break-word;
}

.header {
	margin-bottom: 2px;
	font-weight: bold;
	width: 100%;
	overflow: clip;
	text-overflow: ellipsis;
}

@container (min-width: 350px) {
	.avatar {
		margin: 0 10px 0 0 !important;
		width: 44px !important;
		height: 44px !important;
	}
}

@container (min-width: 500px) {
	.avatar {
		margin: 0 12px 0 0 !important;
		width: 48px !important;
		height: 48px !important;
	}
}
</style>
