<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
アプリの「使い方」と「新しいところ」を見直す板。案内は、アプリの設定の画面と同じ係（*-tutorial-launcher.ts）が、設定画面の上に重ねて開く。
見直しは見せるだけで、見た記録は書かない。板を閉じたら、開いている案内も閉じる
-->
<template>
<div class="_gaps_m">
	<p :class="$style.note">{{ copy.note }}</p>
	<div :class="$style.choices">
		<button v-for="choice in choices" :key="choice.kind" type="button" class="_button" :class="$style.choice" :data-tutorial="choice.kind" @click="open($event, choice.kind)">
			<i :class="choice.icon" aria-hidden="true"></i>
			<span :class="$style.text"><b>{{ choice.label }}</b><small>{{ choice.hint }}</small></span>
			<i class="ti ti-chevron-right" :class="$style.go" aria-hidden="true"></i>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted } from 'vue';
import { iAmModerator } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { canManageEmoji } from '@/utility/hatafeed-emoji-portal.js';
import { showHataFeedTutorial } from '@/utility/hatafeed-tutorial-launcher.js';
import { showHatadyTutorial } from '@/utility/hatady-tutorial-launcher.js';
import { showHataskTutorial } from '@/utility/hatask-tutorial-launcher.js';

type Kind = 'initial' | 'update';

const props = defineProps<{ app: 'hatask' | 'hatady' | 'hatafeed' }>();

const copy = i18n.ts._hata._settingsHub._apps._help;
const appName = computed(() => ({ hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' })[props.app]);
const choices = computed(() => [
	{ kind: 'initial' as const, icon: 'ti ti-book', label: copy.howTo, hint: copy.howToHint.replace('{app}', appName.value) },
	{ kind: 'update' as const, icon: 'ti ti-sparkles', label: copy.whatsNew, hint: copy.whatsNewHint.replace('{app}', appName.value) },
]);

let active = true;
let stopGuide: (() => void) | undefined;

async function open(event: MouseEvent, kind: Kind): Promise<void> {
	const options = { kind, replay: true, isActive: () => active, anchorElement: event.currentTarget as HTMLElement, popup: os.popup };
	const stop = props.app === 'hatask' ? await showHataskTutorial(options)
		: props.app === 'hatady' ? await showHatadyTutorial(options)
		: await showHataFeedTutorial({ ...options, isStaff: iAmModerator, canManage: canManageEmoji() });
	if (!stop) return;
	if (active) stopGuide = stop;
	else stop();
}

onUnmounted(() => {
	active = false;
	stopGuide?.();
});
</script>

<style lang="scss" module>
.note {
	margin: 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 0.85em;
	text-wrap: pretty;
}

.choices {
	display: grid;
	gap: 8px;
}

.choice {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px 14px;
	border-radius: 12px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	text-align: start;

	> i:first-child {
		font-size: 1.25em;
		color: var(--MI_THEME-accent);
	}

	&:hover {
		border-color: var(--MI_THEME-accent);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
		outline-offset: 2px;
	}
}

.text {
	display: grid;
	flex: 1;
	gap: 2px;
	min-width: 0;

	> small {
		color: var(--MI_THEME-fgMuted);
		text-wrap: pretty;
	}
}

.go {
	color: var(--MI_THEME-fgMuted);
}
</style>
