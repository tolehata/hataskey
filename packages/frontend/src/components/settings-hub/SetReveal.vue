<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 親のスイッチがオンの間だけ開く行 -->
<template>
<div :class="$style.root" :data-open="expanded" :inert="!expanded">
	<div :class="$style.clip">
		<div :class="$style.body"><slot></slot></div>
	</div>
</div>
</template>

<script lang="ts" setup>
defineProps<{
	expanded: boolean;
}>();
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

// 閉じている間は、行の間（SetRows の 10px）も詰める
.root {
	display: grid;
	grid-template-rows: 0fr;
	grid-template-columns: minmax(0, 1fr);
	margin-top: -10px;
	transition: grid-template-rows .36s hub.$ease, margin .36s hub.$ease;
}

.clip {
	min-height: 0;
	overflow: clip;
	overflow-clip-margin: 5px; // フォーカスの枠の分
	visibility: hidden;
	transition: visibility .36s;
}

.body {
	padding-left: 16px;
	border-left: 3px solid var(--hl-accent-soft);
	opacity: 0;
	translate: 0 -8px;
	transition: opacity .25s, translate .36s hub.$ease;
}

.root[data-open="true"] {
	grid-template-rows: 1fr;
	margin-top: 0;

	> .clip {
		visibility: visible;

		> .body {
			opacity: 1;
			translate: 0;
		}
	}
}
</style>
