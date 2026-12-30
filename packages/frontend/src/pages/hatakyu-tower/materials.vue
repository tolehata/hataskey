<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader backPath="/hatakyu-tower">
	<div class="_spacer" style="--MI_SPACER-w: 560px;">
		<div v-if="failed" :class="$style.empty" role="alert">
			<span>{{ copy.loadFailed }}</span>
			<MkButton rounded @click="load">{{ i18n.ts.retry }}</MkButton>
		</div>
		<MkLoading v-else-if="mine == null"/>
		<div v-else :class="$style.root">
			<p v-if="mine.limit === 0" :class="$style.note">{{ copy.cannotAdd }}</p>
			<template v-else>
				<p :class="$style.count">{{ copyx.used({ limit: number(mine.limit), used: number(mine.used) }) }}</p>
				<MkButton primary rounded full large :disabled="isFull" @click="add"><i class="ti ti-plus" aria-hidden="true"></i> {{ copy.add }}</MkButton>
				<p v-if="isFull" :class="$style.note">{{ copy.limitReached }}</p>
			</template>
			<div v-if="mine.items.length === 0" :class="$style.empty">{{ copy.none }}</div>
			<ul v-else :class="$style.list">
				<li v-for="material in mine.items" :key="material.id" :class="$style.item">
					<img v-if="material.imageUrl != null" :src="material.imageUrl" :class="$style.image" alt="" loading="lazy" decoding="async">
					<div v-else :class="$style.image"><i class="ti ti-photo-off" aria-hidden="true"></i></div>
					<div :class="$style.text">
						<b :class="$style.title">{{ material.title }}</b>
						<span>{{ statusText[material.status] }}</span>
						<span v-if="material.status === 'hidden'" :class="$style.small">{{ material.imageUrl == null ? copy.withdrawnNote : copy.hiddenNote }}</span>
					</div>
					<button v-if="material.status !== 'hidden' || material.imageUrl != null" type="button" class="_button" :class="$style.delete" :aria-label="copyx.delete({ title: material.title })" :title="copyx.delete({ title: material.title })" @click="remove(material)"><i class="ti ti-trash" aria-hidden="true"></i></button>
				</li>
			</ul>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue';
import type * as Misskey from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._hata._games._tower._materials;
const copyx = i18n.tsx._hata._games._tower._materials;
const statusText = { public: copy.statusPublic, hidden: copy.statusHidden, removed: copy.statusRemoved };

const mine = shallowRef<Misskey.entities.HataTowerMaterialsListMineResponse | null>(null);
const failed = ref(false);
const isFull = computed(() => mine.value != null && mine.value.used >= mine.value.limit);

async function load() {
	failed.value = false;
	try {
		mine.value = await misskeyApi('hata/tower/materials/list-mine', {});
	} catch {
		failed.value = true;
	}
}

function add() {
	const { dispose } = os.popup(defineAsyncComponent(() => import('@/components/hatakyu-tower/HataTowerMaterialDialog.vue')), {}, {
		done: () => {
			os.toast(copy.added);
			load();
		},
		closed: () => dispose(),
	});
}

async function remove(material: Misskey.entities.HataTowerMaterial) {
	const { canceled } = await os.confirm({ type: 'warning', title: copyx.deleteConfirm({ title: material.title }), text: copy.deleteConfirmText });
	if (canceled) return;
	try {
		await misskeyApi('hata/tower/materials/delete', { materialId: material.id });
	} catch (err) {
		// ほかの画面で消していたら、読み直すだけでよい
		if ((err as { code?: string } | null)?.code !== 'NOT_FOUND') os.alert({ type: 'error', text: copy.failed });
	}
	await load();
}

load();

definePage(() => ({ title: copy.title, icon: 'ti ti-photo' }));
</script>

<style module>
.root {
	display: grid;
	gap: 14px;
	word-break: auto-phrase;
	line-break: strict;
}

.count,
.note {
	margin: 0;
	text-align: center;
	text-wrap: pretty;
}

.count {
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.item {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 12px 0;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.image {
	display: grid;
	flex: none;
	place-items: center;
	width: 72px;
	height: 72px;
	border-radius: 12px;
	object-fit: contain;
	color: #143a6b;
	background: #bfe0ee;
}

.text {
	display: grid;
	flex: 1;
	gap: 2px;
	min-width: 0;
}

.title {
	overflow-wrap: anywhere;
}

.small {
	font-size: 0.9em;
	text-wrap: pretty;
}

.delete {
	display: grid;
	flex: none;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 12px;
	font-size: 18px;

	&:hover {
		color: var(--MI_THEME-error);
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.empty {
	display: grid;
	justify-items: center;
	gap: 12px;
	padding: 32px 0;
	text-align: center;
}
</style>
