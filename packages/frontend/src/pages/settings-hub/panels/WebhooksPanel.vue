<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Webhook の一覧。作成と編集（削除・テストを含む）は、以前の画面と同じ部品を、このパネルの中に出す -->
<template>
<div class="_gaps_m">
	<template v-if="view.kind === 'list'">
		<MkButton primary @click="view = { kind: 'new' }"><i class="ti ti-plus" aria-hidden="true"></i> {{ i18n.ts._webhookSettings.createWebhook }}</MkButton>
		<MkPagination :paginator="paginator" withControl>
			<template #default="{ items }">
				<div class="_gaps_s">
					<button v-for="webhook in items" :key="webhook.id" type="button" class="_button" :class="$style.item" data-webhook @click="view = { kind: 'edit', id: webhook.id }">
						<i v-if="webhook.active === false" class="ti ti-player-pause" aria-hidden="true"></i>
						<i v-else-if="webhook.latestStatus === null" class="ti ti-circle" aria-hidden="true"></i>
						<i v-else-if="[200, 201, 204].includes(webhook.latestStatus)" class="ti ti-check" :class="$style.ok" aria-hidden="true"></i>
						<i v-else class="ti ti-alert-triangle" :class="$style.ng" aria-hidden="true"></i>
						<span :class="$style.name">{{ webhook.name || webhook.url }}</span>
						<MkTime v-if="webhook.latestSentAt" :time="webhook.latestSentAt" :class="$style.time"/>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
				</div>
			</template>
		</MkPagination>
	</template>
	<template v-else>
		<MkButton :class="$style.back" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i> {{ i18n.ts.goBack }}</MkButton>
		<XNew v-if="view.kind === 'new'"/>
		<Suspense v-else>
			<XEdit :key="view.id" :webhookId="view.id"/>
			<template #fallback><MkLoading/></template>
		</Suspense>
	</template>
</div>
</template>

<script lang="ts" setup>
import { markRaw, onBeforeUnmount, ref } from 'vue';
import { keepPanelTitle, providePanelRoutes } from './panel-router.js';
import MkButton from '@/components/MkButton.vue';
import MkPagination from '@/components/MkPagination.vue';
import { i18n } from '@/i18n.js';
import XEdit from '@/pages/settings/webhook.edit.vue';
import XNew from '@/pages/settings/webhook.new.vue';
import { loadLinkCounts } from '@/settings/defs/link.js';
import { Paginator } from '@/utility/paginator.js';

type View = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; id: string };

const view = ref<View>({ kind: 'list' });

const paginator = markRaw(new Paginator('i/webhooks/list', {
	limit: 100,
	noPaging: true,
}));

/** 一覧に戻る。作成・変更・削除した物を出すため、読み直す */
function back(): void {
	view.value = { kind: 'list' };
	paginator.reload();
}

// 編集の部品は、削除したあと以前の画面の一覧へ移ろうとする
keepPanelTitle();
providePanelRoutes({ '/settings/connect': back });

onBeforeUnmount(() => { void loadLinkCounts(); });
</script>

<style lang="scss" module>
.item {
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
	box-sizing: border-box;
	padding: 12px 16px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	text-align: start;
}

.name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.time {
	opacity: .7;
	font-size: .9em;
}

.ok {
	color: var(--MI_THEME-success);
}

.ng {
	color: var(--MI_THEME-error);
}

.back {
	align-self: flex-start;
}
</style>
