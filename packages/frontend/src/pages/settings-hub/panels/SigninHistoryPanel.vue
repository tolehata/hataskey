<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面では pages/settings/security.vue の一部で、それだけを読み込めないので、一覧を写した -->
<template>
<MkPagination :paginator="paginator" withControl>
	<template #default="{ items }">
		<ul :class="$style.list">
			<li v-for="item in items" :key="item.id" :class="$style.item">
				<i v-if="item.success" class="ti ti-check" :class="$style.success" aria-hidden="true"></i>
				<i v-else class="ti ti-circle-x" :class="$style.failed" aria-hidden="true"></i>
				<code class="_monospace" :class="$style.ip">{{ item.ip }}</code>
				<MkTime :time="item.createdAt" :class="$style.time"/>
			</li>
		</ul>
	</template>
</MkPagination>
</template>

<script lang="ts" setup>
import { markRaw } from 'vue';
import MkPagination from '@/components/MkPagination.vue';
import { Paginator } from '@/utility/paginator.js';

const paginator = markRaw(new Paginator('i/signin-history', { limit: 5 }));
</script>

<style lang="scss" module>
.list {
	margin: 0;
	padding: 0;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	list-style: none;
	overflow: clip;
}

.item {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 12px 16px;

	& + & {
		border-top: solid .5px var(--MI_THEME-divider);
	}
}

.success {
	color: var(--MI_THEME-success);
}

.failed {
	color: var(--MI_THEME-error);
}

.ip {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.time {
	color: var(--MI_THEME-fgMuted);
}
</style>
