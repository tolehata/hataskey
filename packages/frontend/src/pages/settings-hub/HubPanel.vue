<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ページの中身の代わりに開く、一覧や本人確認の要る操作。中では製品の部品を、設定画面の色で描く -->
<template>
<section :aria-labelledby="titleId" :class="$style.root" data-hub-panel>
	<header :class="$style.head">
		<!-- 続けて押しても、1 つしか戻らない -->
		<button type="button" class="_button" :class="$style.back" :aria-label="i18n.ts.goBack" :title="i18n.ts.goBack" @click="ev => ev.detail > 1 || emit('close')">
			<i class="ti ti-arrow-left" aria-hidden="true"></i>
		</button>
		<h2 :id="titleId" ref="titleEl" :class="$style.title" tabindex="-1" data-hub-panel-title>{{ def.label }}</h2>
	</header>
	<div :class="$style.body" :style="hubProductVars(theme)">
		<component :is="content" v-if="content != null"/>
		<div v-else-if="failed" role="alert" :class="$style.state">
			<i class="ti ti-alert-triangle" aria-hidden="true"></i>
			<span>{{ i18n.ts._hata._settingsHub._panel.loadFailed }}</span>
			<button type="button" class="_button" :class="$style.retry" @click="retry">
				<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts.retry }}
			</button>
		</div>
		<div v-else role="status" :aria-label="i18n.ts.loading" :class="$style.state">
			<i class="ti ti-loader-2" :class="$style.spin" aria-hidden="true"></i>
		</div>
	</div>
</section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, provide, ref, shallowRef, useId, useTemplateRef } from 'vue';
import { hubProductVars } from './product-vars.js';
import type { Component } from 'vue';
import type { SettingDef } from '@/settings/types.js';
import type { HataLookInput } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import { DI } from '@/di.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{
	def: SettingDef;
	theme: HataLookInput;
}>();

const emit = defineEmits<{
	close: [];
}>();

const titleId = useId();
const titleEl = useTemplateRef('titleEl');
const content = shallowRef<Component | null>(null);
const failed = ref(false);
let closed = false;

// 中の MkStickyContainer が、設定の外の見出しの高さを足さないようにする
provide(DI.currentStickyTop, ref(0));
provide(DI.currentStickyBottom, ref(0));

async function load(): Promise<void> {
	failed.value = false;
	try {
		const component = await props.def.panel!();
		if (!closed) content.value = component;
	} catch (err) {
		console.error(err);
		failed.value = true;
	}
}

function retry(): void {
	// 押したボタンは消える
	titleEl.value?.focus({ preventScroll: true });
	void load();
}

void load();
onBeforeUnmount(() => { closed = true; });
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 16px;
}

.head {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-left: -8px;
}

.back {
	@include hub.round-button;
}

.title {
	margin: 0;
	font-size: 17px;
	font-weight: 700;
	line-height: 1.5;
	text-wrap: balance;

	&:focus-visible {
		outline: none;
	}
}

.body {
	// 上に残る見出しと、下の「反映」の帯を避けて止める
	--MI-stickyTop: var(--st-above, 0px);
	--MI-stickyBottom: var(--st-tray, 0px);

	min-width: 0;
	color: var(--MI_THEME-fg);
	accent-color: var(--MI_THEME-accent);
}

.state {
	display: grid;
	justify-items: center;
	align-content: center;
	gap: 12px;
	min-height: 200px;
	color: var(--hl-sub);
	font-weight: 700;
	text-align: center;
	text-wrap: balance;

	> i {
		color: var(--hl-muted);
		font-size: 28px;
		line-height: 1;
	}
}

.spin {
	animation: spin 1s linear infinite;
}

@keyframes spin {
	to { rotate: 1turn; }
}

.retry {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 42px;
	padding: 0 20px;
	border-radius: 21px;
	background: var(--hl-panel);
	color: var(--hl-text);
	font-size: 13px;

	> i {
		font-size: 17px;
	}
}

// 名前と「戻る」は、上の帯に出る
@include hub.phone {
	.root {
		gap: 0;
	}

	.head {
		@include hub.unseen;
	}

	.back {
		display: none;
	}
}
</style>
