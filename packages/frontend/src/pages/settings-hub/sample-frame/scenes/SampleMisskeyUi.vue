<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
	テーマの見本：Misskey UI。本物のナビ（navbar.vue）は通信とルーターを使うので、同じ変数（navBg・navFg など）で
	ナビの形を組み、中身は本物のノート・ボタン・入力欄・スイッチで描く。スマートフォンでは下のメニューの形にする。
-->
<template>
<div :class="$style.root" :data-device="device">
	<nav v-if="device === 'pc'" :class="$style.nav">
		<div :class="$style.instance">{{ instanceName }}</div>
		<div v-for="item in items" :key="item.icon" :class="[$style.item, item.active && $style.active]" data-sample-nav-item>
			<i :class="item.icon" aria-hidden="true"></i><span>{{ item.label }}</span>
		</div>
		<div :class="$style.post"><i class="ti ti-pencil" aria-hidden="true"></i><span>{{ i18n.ts.note }}</span></div>
	</nav>
	<main :class="$style.main">
		<header :class="$style.header"><i class="ti ti-home" aria-hidden="true"></i>{{ i18n.ts.home }}</header>
		<div :class="$style.notes">
			<div v-for="note in notes" :key="note.id" :class="$style.note" data-sample-note>
				<MkNote :note="note" :mock="true"/>
			</div>
		</div>
	</main>
	<aside v-if="device === 'pc'" :class="$style.side" data-sample-controls>
		<MkInput v-model="query" type="search">
			<template #prefix><i class="ti ti-search"></i></template>
			<template #label>{{ i18n.ts.search }}</template>
		</MkInput>
		<MkSwitch v-model="on">{{ i18n.ts.notifications }}</MkSwitch>
		<div :class="$style.buttons">
			<MkButton primary>{{ i18n.ts.ok }}</MkButton>
			<MkButton>{{ i18n.ts.cancel }}</MkButton>
		</div>
	</aside>
	<footer v-if="device === 'phone'" :class="$style.footer" data-sample-footer>
		<button v-for="item in items" :key="item.icon" type="button" :class="[$style.tab, item.active && $style.active]" :aria-label="item.label"><i :class="item.icon" aria-hidden="true"></i></button>
		<button type="button" :class="$style.fab" :aria-label="i18n.ts.note"><i class="ti ti-pencil" aria-hidden="true"></i></button>
	</footer>
</div>
</template>

<script lang="ts" setup>
import { provide, ref } from 'vue';
import { instanceName } from '@@/js/config.js';
import { sampleNote } from '../../scenes/sample-notes.js';
import type { SampleNoteId } from '../../scenes/sample-notes.js';
import type { SampleDevice } from './index.js';
import MkNote from '@/components/MkNote.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { i18n } from '@/i18n.js';

defineProps<{ device: SampleDevice }>();

provide('inTimeline', true);
provide('tl_withSensitive', ref(true));
provide('forceNoteRealtimeCapture', false);

const items = [
	{ icon: 'ti ti-home', label: i18n.ts.home, active: true },
	{ icon: 'ti ti-bell', label: i18n.ts.notifications, active: false },
	{ icon: 'ti ti-hash', label: i18n.ts.explore, active: false },
	{ icon: 'ti ti-star', label: i18n.ts.favorites, active: false },
	{ icon: 'ti ti-settings', label: i18n.ts.settings, active: false },
];
const query = ref('');
const on = ref(true);
const now = Date.now();
const notes = (['lunch', 'renote', 'long'] satisfies SampleNoteId[]).map(id => sampleNote(id, now));
</script>

<style lang="scss" module>
.root {
	box-sizing: border-box;
	display: flex;
	min-height: 100vh;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
}

.nav {
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 2px;
	width: 220px;
	padding: 16px 12px;
	box-sizing: border-box;
	background: var(--MI_THEME-navBg);
	color: var(--MI_THEME-navFg);
}

.instance {
	padding: 6px 12px 18px;
	font-weight: 700;
}

.item {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border-radius: 999px;

	&.active {
		color: var(--MI_THEME-navActive);
		background: var(--MI_THEME-accentedBg);
	}
}

.post {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	margin-top: 16px;
	padding: 10px;
	border-radius: 999px;
	background: linear-gradient(90deg, var(--MI_THEME-buttonGradateA), var(--MI_THEME-buttonGradateB));
	color: var(--MI_THEME-fgOnAccent);
	font-weight: 700;
}

.main {
	flex: 1;
	min-width: 0;
	padding: 0 16px 16px;
}

.header {
	display: flex;
	align-items: center;
	gap: 8px;
	height: 52px;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.notes {
	overflow: clip;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
}

.note + .note {
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.side {
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 16px;
	width: 260px;
	padding: 16px;
	box-sizing: border-box;
}

.buttons {
	display: flex;
	gap: 8px;
}

.root[data-device="phone"] {
	flex-direction: column;

	.main {
		padding: 0 0 72px;
	}

	.header {
		padding: 0 16px;
	}

	.notes {
		border-radius: 0;
	}
}

.footer {
	position: absolute;
	inset: auto 0 0;
	display: flex;
	align-items: center;
	justify-content: space-around;
	height: 60px;
	background: var(--MI_THEME-navBg);
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.tab {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border: none;
	border-radius: 999px;
	background: none;
	color: var(--MI_THEME-navFg);
	font-size: 20px;

	&.active {
		color: var(--MI_THEME-accent);
	}
}

.fab {
	display: grid;
	place-items: center;
	width: 48px;
	height: 48px;
	border: none;
	border-radius: 999px;
	background: linear-gradient(90deg, var(--MI_THEME-buttonGradateA), var(--MI_THEME-buttonGradateB));
	color: var(--MI_THEME-fgOnAccent);
	font-size: 20px;
}
</style>
