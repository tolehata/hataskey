<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/hidden-reactions-manage.vue）は、ページの見出しを決め直すので写した -->
<template>
<div class="_gaps_m">
	<MkInfo>{{ copy.description }}</MkInfo>
	<MkResult v-if="notes.length === 0" type="empty" :text="copy.empty"/>
	<template v-else>
		<div :class="$style.summary">{{ i18n.tsx._hata._hiddenReactions.summary({ notes: String(notes.length), reactions: String(total) }) }}</div>
		<ul class="_gaps_s" :class="$style.list">
			<li v-for="{ noteId, reactions } in notes" :key="noteId" :class="$style.note" data-hidden-note>
				<div :class="$style.head">
					<MkA :class="$style.link" :to="`/notes/${noteId}`"><i class="ti ti-note" aria-hidden="true"></i> {{ noteId }}</MkA>
					<button type="button" class="_button" :class="$style.restoreAll" @click="restoreNote(noteId, reactions)"><i class="ti ti-eye" aria-hidden="true"></i> {{ copy.restoreAll }}</button>
				</div>
				<div :class="$style.reactions">
					<button v-for="reaction in reactions" :key="reaction" type="button" class="_button" :class="$style.reaction" :aria-label="`${i18n.ts.restore}: ${reaction}`" :title="i18n.ts.restore" @click="unhideReaction(noteId, reaction)">
						<MkReactionIcon :reaction="reaction" :class="$style.icon"/>
						<i class="ti ti-x" :class="$style.mark" aria-hidden="true"></i>
					</button>
				</div>
			</li>
		</ul>
		<MkButton danger rounded :class="$style.clear" @click="clearAll"><i class="ti ti-trash"></i> {{ copy.clearAll }}</MkButton>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { getHiddenReactions, hiddenReactionsVersion, unhideReaction } from '@/utility/hidden-reactions.js';

const copy = i18n.ts._hata._hiddenReactions;

/** ノートごとに、新しく非表示にした順 */
const notes = computed(() => {
	void hiddenReactionsVersion.value;
	const grouped = new Map<string, string[]>();
	for (const { noteId, reaction } of getHiddenReactions().sort((a, b) => b.timestamp - a.timestamp)) {
		grouped.set(noteId, [...grouped.get(noteId) ?? [], reaction]);
	}
	return [...grouped].map(([noteId, reactions]) => ({ noteId, reactions }));
});
const total = computed(() => notes.value.reduce((sum, { reactions }) => sum + reactions.length, 0));

async function restoreNote(noteId: string, reactions: string[]): Promise<void> {
	const { canceled } = await os.confirm({ type: 'question', text: i18n.tsx._hata._hiddenReactions.restoreConfirm({ count: String(reactions.length) }) });
	if (canceled) return;
	for (const reaction of reactions) unhideReaction(noteId, reaction);
}

async function clearAll(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: copy.clearConfirm });
	if (canceled) return;
	window.localStorage.removeItem('hiddenReactions');
	hiddenReactionsVersion.value++;
	os.success();
}
</script>

<style lang="scss" module>
.summary {
	color: var(--MI_THEME-fgMuted);
	font-size: .9em;
}

.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.note {
	padding: 12px 14px;
	border-radius: 14px;
	background: var(--MI_THEME-panel);
}

.head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 8px;
	font-size: .85em;
}

.link {
	min-width: 0;
	overflow: hidden;
	color: var(--MI_THEME-fgMuted);
	text-overflow: ellipsis;
	white-space: nowrap;
}

.restoreAll {
	flex: none;
	min-height: 36px;
	padding: 0 12px;
	border-radius: 18px;
	color: var(--MI_THEME-accent);

	&:hover {
		background: var(--MI_THEME-accentedBg);
	}
}

.reactions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.reaction {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-height: 40px;
	padding: 0 12px;
	border-radius: 20px;
	background: var(--MI_THEME-buttonBg);
	font-size: 1.2em;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.icon {
	max-width: 28px;
	max-height: 28px;
}

.mark {
	color: var(--MI_THEME-fgMuted);
	font-size: 14px;
}

.clear {
	margin-inline: auto;
}
</style>
