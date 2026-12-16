<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<ul :class="$style.list">
	<li v-for="(item, index) in items" :key="index">
		<header>
			<MkReactionIcon v-if="item.reaction" :reaction="item.reaction" :class="$style.reaction"/>
			<strong>{{ item.label }}</strong>
			<span v-if="!item.read" :class="$style.unread">{{ copy.unread }}</span>
			<span v-else>{{ copy.read }}</span>
			<time :datetime="item.at">{{ new Date(item.at).toLocaleString() }}</time>
		</header>
		<span v-if="item.actor" :class="$style.actor">{{ item.actor }}</span>
		<p v-if="item.cw != null">CW · {{ item.cw }}</p>
		<p v-else-if="item.body">{{ item.body }}</p>
		<small v-if="item.files">{{ i18n.ts.files }} × {{ item.files }}</small>
		<button v-if="item.path || item.activity" type="button" class="_button" @click="open(item)">
			{{ item.path?.startsWith('/notes/') ? copy.openNote : i18n.ts.details }} <ArrowUpRight :size="14"/>
		</button>
	</li>
</ul>
</template>

<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue';
import { i18n } from '@/i18n.js';
import { useHatadyActivityActions } from '@/utility/hatady-activity-actions.js';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { copy } from './core.js';
import type { NoticeCard } from './types.js';
import { useAppLauncher } from './launch.js';

defineProps<{ items: NoticeCard[] }>();
const launch = useAppLauncher();
const actions = useHatadyActivityActions({});

function open(item: NoticeCard) {
	const activity = item.activity;
	const label = item.label;
	if (activity?.logId) return launch({ label, open: async () => { await actions.openConversation(activity.logId!); } });
	if (activity?.mediaSessionId) return launch({ label, open: async () => { await actions.openSession(activity.mediaSessionId!, activity.mediaWorkId); } });
	if (activity?.mediaWorkId) return launch({ label, open: async () => { await actions.openMediaDetailById(activity.mediaWorkId!); } });
	return launch({ label, path: item.path });
}
</script>

<style lang="scss" module>
.list {
	display: grid;
	gap: 8px;
	padding: 0;
	margin: 0;
	list-style: none;
	color: var(--hl-text);
	li { padding: 13px 16px; background: var(--hl-panel); border: 1px solid var(--hl-line); border-radius: 17px; min-width: 0; overflow-wrap: anywhere; }
	header { display: flex; flex-wrap: wrap; gap: 4px 9px; align-items: center; font-size: 12px; color: var(--hl-sub); }
	strong { font-size: 14px; color: var(--hl-text); font-weight: 600; }
	time { margin-inline-start: auto; }
	p { line-height: 1.6; white-space: pre-wrap; margin: 5px 0; }
	small, .actor { color: var(--hl-sub); font-size: 13px; display: block; }
	button { display: inline-flex; gap: 4px; align-items: center; min-height: 34px; padding: 0 6px; margin: 2px -6px -5px; font-size: 13px; border-radius: 8px; color: var(--hl-accent); }
	button:hover { background: var(--hl-accent-soft); }
}
.unread { color: var(--hl-accent); font-weight: 600; }
.reaction { font-size: 22px; }
</style>
