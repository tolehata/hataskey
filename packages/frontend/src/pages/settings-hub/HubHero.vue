<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- カテゴリーの色の見出しと、実際の部品で描いた見本。スマホの形では上の帯が同じ名前を出すので、見出しは読み上げとフォーカスのためだけに残す -->
<template>
<header :class="[$style.root, bare && $style.bare]">
	<div :class="$style.title">
		<!-- アプリのページは、アプリのロゴと名前の字を見出しにする。Hataskey のタブはカテゴリーの見出しのまま（タブにロゴがある） -->
		<template v-if="app != null">
			<HataAppLogo :app="app" :size="52"/>
			<h1 :class="[$style.name, $style.appName]" tabindex="-1"><span :class="$style.unseen">{{ `${label} ` }}</span><HubAppName :app="app"/></h1>
		</template>
		<template v-else>
			<span :class="$style.icon"><i :class="icon" aria-hidden="true"></i></span>
			<h1 :class="$style.name" tabindex="-1">{{ label }}<span :class="$style.unseen"> {{ page.label }}</span></h1>
		</template>
	</div>
	<!-- ミュートした人のリアクションを隠す設定をほかの画面で変えたら、リアクションの並びが通信を始める前に、見本を枠ごと作り直す（sample-notes.ts） -->
	<SceneFrame v-if="scene != null && active" :key="`${page.path}:${hideMutedReactionsLocal}`" :scene="scene" :from="from" @failed="fail"/>
</header>
</template>

<script lang="ts" setup>
import { computed, inject, onActivated, onDeactivated, ref, shallowRef, watch } from 'vue';
import { scenes } from './scenes/index.js';
import SceneFrame from './scenes/SceneFrame.vue';
import type { SettingScene } from './scenes/index.js';
import type { SettingPage } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { hideMutedReactionsLocal } from '@/utility/hatasaba-device-prefs.js';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HubAppName from '@/components/settings-hub/HubAppName.vue';

const props = defineProps<{
	icon: string;
	label: string;
	page: SettingPage;
	/** 見本が現れる向き */
	from: 'next' | 'prev' | 'below';
}>();

const app = computed(() => props.page.app == null || props.page.app === 'hataskey' ? null : props.page.app);
const scene = shallowRef<SettingScene | null>(null);
/** 見本が無いか、出せなかった */
const bare = ref(false);
let lastLoad = 0;

function fail(err: unknown): void {
	console.error(err);
	scene.value = null;
	bare.value = true;
}

async function loadScene(): Promise<void> {
	const load = ++lastLoad;
	scene.value = null;
	if (props.page.scene == null) return;
	const source = scenes[props.page.scene];
	try {
		const { default: component } = await source.load();
		if (load !== lastLoad) return;
		scene.value = { component, props: source.props };
		bare.value = false;
	} catch (err) {
		if (load === lastLoad) fail(err);
	}
}

watch(() => props.page, page => {
	bare.value = page.scene == null;
	void loadScene();
}, { immediate: true });

// 出せなかった見本は、次に設定が変わったとき（「元に戻す」など）に試し直す
watch(inject(settingChangerKey)!.revision, () => {
	if (bare.value) void loadScene();
});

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

.appName {
	// アプリの名前の字（HubAppName が 1.06 倍にする）を、カテゴリーの名前より大きく（モックの 1.6 倍）
	font-size: 38px;
	font-weight: 400;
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

	.appName {
		font-size: 32px;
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
