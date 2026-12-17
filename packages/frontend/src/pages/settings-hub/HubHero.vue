<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- カテゴリーの色の見出しと、実際の部品で描いた見本。スマホの形では上の帯が同じ名前を出すので、見出しは読み上げとフォーカスのためだけに残す -->
<template>
<header :class="[$style.root, bare && $style.bare]">
	<div :class="$style.title">
		<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
		<h1 :class="$style.name" tabindex="-1">{{ label }}<span :class="$style.unseen"> {{ page.label }}</span></h1>
	</div>
	<SceneFrame v-if="scene != null && active" :key="page.path" :scene="scene" :from="from" @failed="fail"/>
</header>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, ref, shallowRef, watch } from 'vue';
import { scenes } from './scenes/index.js';
import SceneFrame from './scenes/SceneFrame.vue';
import type { SettingScene } from './scenes/index.js';
import type { SettingPage } from '@/settings/catalog.js';

const props = defineProps<{
	icon: string;
	label: string;
	page: SettingPage;
	/** 見本が現れる向き */
	from: 'next' | 'prev' | 'below';
}>();

const scene = shallowRef<SettingScene | null>(null);
/** 見本が無いか、出せなかった */
const bare = ref(false);

function fail(): void {
	scene.value = null;
	bare.value = true;
}

watch(() => props.page, async (page, _, onCleanup) => {
	let stale = false;
	onCleanup(() => {
		stale = true;
	});
	scene.value = null;
	bare.value = page.scene == null;
	if (page.scene == null) return;
	const source = scenes[page.scene];
	try {
		const { default: component } = await source.load();
		if (!stale) scene.value = { component, props: source.props };
	} catch (err) {
		console.error(err);
		if (!stale) fail();
	}
}, { immediate: true });

// 設定の外へ出ている間（KeepAlive）は、見本を残さない
const active = ref(true);
onActivated(() => {
	active.value = true;
});
onDeactivated(() => {
	active.value = false;
});
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	position: relative;
	height: 232px;
	margin-top: 16px;
	border-radius: 28px;
	background: var(--st-soft);
	overflow: clip;
}

.title {
	position: absolute;
	z-index: 1;
	bottom: 24px;
	left: 28px;
	display: grid;
	gap: 12px;
	width: 236px;
	pointer-events: none;
}

.icon {
	@include hub.icon;

	width: 52px;
	height: 52px;
	border-radius: 17px;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 29px;
}

.name {
	margin: 0;
	font-size: 25px;
	font-weight: 800;
	line-height: 1.28;
	letter-spacing: -.01em;
	text-wrap: balance;

	&:focus-visible {
		outline: none;
	}
}

.unseen {
	@include hub.unseen;
}

@container st (width <= 1000px) {
	.title {
		left: 22px;
		width: 180px;
	}

	.name {
		font-size: 21px;
	}
}

@include hub.phone {
	.root {
		height: 176px;
		margin-top: 0;
		border-radius: 24px;
	}

	.title {
		@include hub.unseen;
	}

	// 色だけの面を残さない
	.bare {
		height: 0;
	}
}
</style>
