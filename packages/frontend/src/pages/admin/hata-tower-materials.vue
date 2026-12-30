<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<div :class="$style.root">
			<div :class="$style.filters" role="group">
				<button v-for="option in filters" :key="option.value" type="button" class="_button" :class="$style.filter" :aria-pressed="filter === option.value" @click="setFilter(option.value)">{{ option.label }}</button>
			</div>
			<div v-if="failed" :class="$style.empty" role="alert">
				<span>{{ i18n.ts._hata._games._tower._materials.loadFailed }}</span>
				<MkButton rounded @click="reload">{{ i18n.ts.retry }}</MkButton>
			</div>
			<MkLoading v-else-if="items == null"/>
			<div v-else-if="items.length === 0" :class="$style.empty">{{ copy.none }}</div>
			<template v-else>
				<div :class="$style.total">{{ copyx.total({ n: number(total) }) }}</div>
				<ul :class="$style.list">
					<li v-for="material in items" :key="material.id" :class="$style.item">
						<img v-if="material.imageUrl != null" :src="material.imageUrl" :class="$style.image" alt="" loading="lazy" decoding="async">
						<div :class="$style.text">
							<b :class="$style.title">{{ material.title }}</b>
							<span :class="$style.meta">
								<MkA :to="userPage(material.user)"><MkUserName :user="material.user"/></MkA>
								<MkTime :time="material.createdAt"/>
								<span>{{ material.status === 'hidden' ? statusCopy.statusHidden : statusCopy.statusPublic }}</span>
							</span>
							<template v-if="material.reportCount > 0">
								<span :class="$style.count"><i class="ti ti-exclamation-circle" aria-hidden="true"></i> {{ copyx.reportCount({ n: number(material.reportCount) }) }}</span>
								<ul :class="$style.reports">
									<li v-for="report in material.reports" :key="report.user.id">
										<span :class="$style.reason">{{ report.reason }}</span>
										<span :class="$style.meta"><MkA :to="userPage(report.user)"><MkUserName :user="report.user"/></MkA><MkTime :time="report.createdAt"/></span>
									</li>
								</ul>
							</template>
						</div>
						<div :class="$style.actions">
							<button v-if="material.status === 'hidden' && material.imageUrl != null" type="button" class="_button" :disabled="busy" :aria-label="copyx.show({ title: material.title })" :title="copyx.show({ title: material.title })" @click="moderate(material, 'show')"><i class="ti ti-eye" aria-hidden="true"></i></button>
							<button v-else-if="material.status !== 'hidden'" type="button" class="_button" :disabled="busy" :aria-label="copyx.hide({ title: material.title })" :title="copyx.hide({ title: material.title })" @click="moderate(material, 'hide')"><i class="ti ti-eye-off" aria-hidden="true"></i></button>
							<button type="button" class="_button" :disabled="busy" :aria-label="copyx.delete({ title: material.title })" :title="copyx.delete({ title: material.title })" @click="moderate(material, 'delete')"><i class="ti ti-trash" aria-hidden="true"></i></button>
						</div>
					</li>
				</ul>
				<MkButton v-if="items.length < total" rounded :class="$style.more" :disabled="loadingMore" @click="loadMore">{{ i18n.ts.loadMore }}</MkButton>
			</template>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, shallowRef } from 'vue';
import type * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import number from '@/filters/number.js';
import { userPage } from '@/filters/user.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Material = Misskey.entities.AdminHataTowerMaterialsListResponse['items'][number];
type Filter = 'all' | 'reported' | 'hidden';

const PAGE_SIZE = 30;
const LIMIT_MAX = 100;

const copy = i18n.ts._hata._admin._towerMaterials;
const copyx = i18n.tsx._hata._admin._towerMaterials;
const statusCopy = i18n.ts._hata._games._tower._materials;
const filters: { value: Filter; label: string }[] = [
	{ value: 'all', label: copy.all }, { value: 'reported', label: copy.reported }, { value: 'hidden', label: copy.hidden },
];

const filter = ref<Filter>('all');
const items = shallowRef<Material[] | null>(null);
const total = ref(0);
const failed = ref(false);
const loadingMore = ref(false);
const busy = ref(false);
let request = 0;

async function fetchPage(limit: number, offset: number) {
	const current = ++request;
	failed.value = false;
	try {
		const page = await misskeyApi('admin/hata/tower/materials/list', { filter: filter.value, limit, offset });
		if (current !== request) return;
		const known = new Set(offset === 0 ? [] : items.value?.map(item => item.id));
		items.value = [...(offset === 0 ? [] : items.value ?? []), ...page.items.filter(item => !known.has(item.id))];
		total.value = page.total;
	} catch {
		if (current === request) failed.value = true;
	}
}

/** 今出している分を読み直す */
const reload = () => fetchPage(Math.min(LIMIT_MAX, Math.max(PAGE_SIZE, items.value?.length ?? 0)), 0);

function setFilter(value: Filter) {
	filter.value = value;
	items.value = null;
	reload();
}

async function loadMore() {
	loadingMore.value = true;
	await fetchPage(PAGE_SIZE, items.value?.length ?? 0);
	loadingMore.value = false;
}

async function moderate(material: Material, action: 'hide' | 'show' | 'delete') {
	if (action === 'delete') {
		const { canceled } = await os.confirm({ type: 'warning', title: copyx.deleteConfirm({ title: material.title }), text: copy.deleteConfirmText });
		if (canceled) return;
	}
	const { canceled, result } = await os.inputText({ title: copy.reason, maxLength: 500 });
	if (canceled) return;
	busy.value = true;
	try {
		await misskeyApi('admin/hata/tower/materials/moderate', { materialId: material.id, action, reason: result ?? '' });
	} catch {
		os.alert({ type: 'error', text: copy.failed });
	}
	await reload();
	busy.value = false;
}

reload();

definePage(() => ({ title: copy.title, icon: 'ti ti-photo' }));
</script>

<style module>
.root {
	display: grid;
	gap: 16px;
	word-break: auto-phrase;
	line-break: strict;
}

.filters {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.filter {
	min-height: 40px;
	padding: 0 16px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);

	&[aria-pressed='true'] {
		font-weight: 700;
		color: var(--MI_THEME-fgOnAccent);
		background: var(--MI_THEME-accent);
	}
}

.total {
	font-variant-numeric: tabular-nums;
}

.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.item {
	display: flex;
	align-items: flex-start;
	gap: 14px;
	padding: 14px 0;
	border-top: 1px solid var(--MI_THEME-divider);
}

.image {
	flex: none;
	width: 80px;
	height: 80px;
	border-radius: 12px;
	object-fit: contain;
	background: #bfe0ee;
}

.text {
	display: grid;
	flex: 1;
	gap: 4px;
	min-width: 0;
}

.title,
.reason {
	overflow-wrap: anywhere;
}

.reason {
	white-space: pre-wrap;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	gap: 2px 12px;
	font-size: 0.9em;
}

.count {
	font-weight: 700;
}

.reports {
	display: grid;
	gap: 8px;
	margin: 0;
	padding: 0 0 0 12px;
	border-left: 2px solid var(--MI_THEME-divider);
	list-style: none;

	li {
		display: grid;
	}
}

.actions {
	display: flex;
	flex: none;
	overflow: hidden;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);

	button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 40px;
		font-size: 17px;

		&:hover {
			background: var(--MI_THEME-buttonHoverBg);
		}

		& + button {
			border-left: 1px solid var(--MI_THEME-divider);
		}
	}
}

.more {
	justify-self: center;
}

.empty {
	display: grid;
	justify-items: center;
	gap: 12px;
	padding: 32px 0;
	text-align: center;
}
</style>
