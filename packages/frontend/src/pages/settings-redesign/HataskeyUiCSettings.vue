<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" :class="$style.root" data-settings-surface="hataskey-ui-c">
	<h2>Hataskey UI C <small v-if="ui === 'code'">{{ i18n.ts.inUse }}</small></h2>
	<MkInfo v-if="!$i?.policies.canUseUiC">{{ copy.unavailable }}</MkInfo>
	<div v-else class="_gaps_m">
		<template v-if="workspace">
			<MkSwitch v-for="key in fields" :key="key" :modelValue="workspace[key]" :data-settings-search-id="'settings.control.ui-c.' + key" @update:modelValue="set(key, $event)">
				<template #label>{{ copy[key] }}</template>
			</MkSwitch>
			<button type="button" class="_button" :class="$style.theme" data-settings-search-id="settings.control.ui-c.theme" aria-haspopup="dialog" :aria-expanded="themeOpen" @click="themeOpen = true">
				<i class="ti ti-palette" aria-hidden="true"></i>
				<span>{{ copy.theme }}</span>
				<span :class="$style.swatch" :style="themeVars" aria-hidden="true"></span>
				<span>{{ hataLookLocalName(chatTheme) }}</span>
				<i class="ti ti-chevron-right" aria-hidden="true"></i>
			</button>
			<HataLookDialog :open="themeOpen" :look="chatTheme" :motion="motion" :disabled="themeSaving" @saveLook="pick" @close="themeOpen = false"/>
		</template>
		<LayoutEditor/>
	</div>
</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { ui } from '@@/js/config.js';
import LayoutEditor from '@/ui/chat/LayoutEditor.vue';
import { workspace, editWorkspace, chatTheme, saveTheme, themeSaving, themeVars, motion } from '@/ui/chat/workspace.js';
import { hataLookLocalName } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import HataLookDialog from '@/components/hatagoes/HataLookDialog.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

const copy = i18n.ts._hata._uiC;
const themeOpen = ref(false);
const fields = ['showWidgets', 'showProgress', 'showExamples', 'motion'] as const;

function set(key: typeof fields[number], value: boolean) {
	void editWorkspace(next => { next[key] = value; }).catch(() => {});
}

async function pick(theme: HataLookTheme) {
	try {
		await saveTheme(theme);
	} catch {
		await os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	}
}
</script>

<style lang="scss" module>
.root {
	--MI_SPACER-w: 760px;
	--MI_SPACER-min: 16px;
	--MI_SPACER-max: 32px;
	> h2 { font: 400 1.35em Righteous, sans-serif; margin: 0 0 20px; }
	small { margin-inline-start: 6px; font: 500 .68em system-ui, sans-serif; color: var(--MI_THEME-accent); }
}
.theme {
	display: flex;
	align-items: center;
	width: 100%;
	gap: 10px;
	padding: 14px 16px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-panel);
	text-align: start;
	&:hover { background: var(--MI_THEME-buttonHoverBg); }
	> span:first-of-type { flex: 1; }
}
.swatch {
	flex: none;
	width: 24px;
	height: 24px;
	border: 1px solid var(--MI_THEME-divider);
	border-radius: 50%;
	background: linear-gradient(135deg, var(--hl-bg) 50%, var(--hl-accent) 50%);
}
</style>
