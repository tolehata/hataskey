<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: 投稿フォームの、コンカレントへの同時投稿の注意。
送らない理由・投稿先が無いこと・送ると変わるところ・つながらないことを、本文の下に短く出す。
絵のボタンで「コンカレントでの表示」を開くと、MFM を CFM に置き換えた本文を、コンカレントの投稿の形で見せる（見るだけ）。
-->

<template>
<div v-if="visible" :class="$style.root" data-concrnt-crosspost-notice>
	<p v-if="noDestination" :class="[$style.line, $style.problem]" data-concrnt-crosspost-no-destination role="status"><i class="ti ti-alert-triangle" aria-hidden="true"></i><span>{{ copy.noDestination }}</span></p>
	<template v-if="plan.send === false">
		<template v-if="plan.skip !== 'empty'">
			<p :class="[$style.line, $style.problem]" data-concrnt-crosspost-skipped role="status"><i class="ti ti-ban" aria-hidden="true"></i><span>{{ copy.skipped }}</span></p>
			<p :class="$style.reason" data-concrnt-crosspost-reason>{{ skipCopy[plan.skip] }}</p>
		</template>
	</template>
	<template v-else>
		<ul v-if="warnings.length" :class="$style.warnings">
			<li v-for="(text, index) in warnings" :key="index" :class="$style.line" data-concrnt-crosspost-warning><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ text }}</span></li>
		</ul>
		<p v-if="offline" :class="$style.line" data-concrnt-crosspost-offline role="status"><i class="ti ti-plug-connected-x" aria-hidden="true"></i><span>{{ copy.offline }}</span></p>
		<button class="_button" :class="$style.previewButton" :aria-expanded="previewing" :aria-label="previewing ? i18n.ts.close : copy.previewOpen" :title="previewing ? i18n.ts.close : copy.previewOpen" data-concrnt-crosspost-preview-button @click="togglePreview">
			<i :class="previewing ? 'ti ti-x' : 'ti ti-eye'" aria-hidden="true"></i>
		</button>
		<div v-if="previewing" :class="$style.preview" data-concrnt-crosspost-preview inert>
			<ConcrntNote :message="previewMessage" embedded/>
		</div>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import ConcrntNote from './ConcrntNote.vue';
import type { ConcrntCrosspostPlan, ConcrntCrosspostWarning } from '@/utility/concrnt/crosspost.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
import { CONCRNT_SCHEMAS } from '@/utility/concrnt/service.js';
import type { ConcrntMessage } from '@/utility/concrnt/types.js';
import { i18n } from '@/i18n.js';
const copy = i18n.ts._hata._concrnt._crosspost;
const skipCopy = i18n.ts._hata._concrnt._crosspost._skip;
const warnCopy = i18n.ts._hata._concrnt._crosspost._warning;
const warnCopyX = i18n.tsx._hata._concrnt._crosspost._warning;

const props = defineProps<{
	plan: ConcrntCrosspostPlan;
	offline: boolean;
	/** 投稿先が選ばれていない（plan とは別に、フォームが知っている）。 */
	noDestination?: boolean;
}>();

const previewing = ref(false);
// 表示の時刻は開いたときに決めて、本文を書き直しても変えない（書くたびに作り直すと「6秒後」のような先の時刻になる）。
const previewOpenedAt = ref(new Date().toISOString());

function togglePreview(): void {
	if (!previewing.value) previewOpenedAt.value = new Date().toISOString();
	previewing.value = !previewing.value;
}

function warningText(warning: ConcrntCrosspostWarning): string {
	switch (warning.kind) {
		case 'customEmoji': return warnCopyX.customEmoji({ count: warning.count, example: warning.example });
		case 'poll': return warnCopy.poll;
		case 'hataskeyOnlyFn': return warnCopyX.hataskeyOnlyFn({ names: warning.names.join(', ') });
		case 'mention': return warnCopy.mention;
		case 'nonImageFile': return warnCopyX.nonImageFile({ count: warning.count });
		case 'mfmMotionDropped': return warnCopyX.mfmMotionDropped({ names: warning.names.join(', ') });
	}
}

const warnings = computed(() => props.plan.send ? props.plan.warnings.map(warningText) : []);

// 本文も画像も無いだけのときは入力の途中なので、注意を出さない（投稿先が無いときは出す）。
const visible = computed(() => props.noDestination === true || !(props.plan.send === false && props.plan.skip === 'empty'));

/**
 * 「コンカレントでの表示」。送る本文（plan.body）をそのまま見せる。画像が付くときは planConcrntCrosspost が CFM に置き換え済みで、無いときは MFM のまま。
 * センシティブな画像は、送るときと同じく flag: 'warn' を付けて隠して見せる。
 */
const previewMessage = computed<ConcrntMessage>(() => {
	const send = props.plan.send ? props.plan : null;
	const profile = concrntState.profiles.find(item => item.id === concrntState.settings.profile);
	return {
		uri: 'cckv://preview/concrnt.world/profiles/main/posts/preview',
		schema: send?.schema === 'media' ? CONCRNT_SCHEMAS.media : CONCRNT_SCHEMAS.mfm,
		kind: send?.schema ?? 'mfm',
		author: concrntState.connection?.ccid ?? '',
		authorName: profile?.name || concrntState.settings.profile,
		authorAvatarUrl: profile?.avatarUrl,
		authorProfile: concrntState.settings.profile,
		createdAt: previewOpenedAt.value,
		body: send?.body ?? '',
		emojis: {},
		media: send ? send.images.map(image => ({ url: image.url, type: image.type, alt: image.comment ?? undefined, ...(image.isSensitive ? { flag: 'warn' } : {}) })) : [],
		distributes: [],
		visibility: 'unknown',
		reactions: [],
		associationCounts: {},
		webUrl: '',
	};
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 6px 16px 8px;
	font-size: .85em;
}

.line {
	display: flex;
	align-items: flex-start;
	gap: 6px;
	margin: 0;
	opacity: .85;
	overflow-wrap: anywhere;
	word-break: auto-phrase;
	line-break: strict;

	> i { flex: none; margin-top: .15em; }
}

.problem { color: var(--MI_THEME-warn); opacity: 1; }

.reason {
	margin: 0 0 0 1.6em;
	opacity: .7;
	overflow-wrap: anywhere;
	word-break: auto-phrase;
	line-break: strict;
	text-wrap: pretty;
}

.warnings {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.previewButton {
	align-self: flex-start;
	display: inline-grid;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 50%;
	font-size: 16px;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: 1px; }
}

.preview {
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 12px;
	overflow: hidden;
	pointer-events: none;
}
</style>
