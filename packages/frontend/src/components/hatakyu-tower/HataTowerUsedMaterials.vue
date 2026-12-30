<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialog" :width="420" :height="560" fitContent @close="dialog?.close()" @esc="dialog?.close()" @closed="emit('closed')">
	<template #header>{{ copy.usedPieces }}</template>
	<ul :class="$style.list">
		<li v-for="material in materials" :key="material.id" :class="$style.item">
			<img :src="material.url" :class="$style.image" alt="" loading="lazy" decoding="async">
			<div :class="$style.text">
				<span :class="$style.title">{{ material.title }}</span>
				<MkA :to="userPage(userOf(material))" :class="$style.author" @click="dialog?.close()"><MkUserName :user="userOf(material)"/></MkA>
			</div>
			<span v-if="reported.has(material.id)" :class="$style.reported" role="status">{{ copy.reported }}</span>
			<button v-else-if="$i != null && $i.id !== material.author.id" type="button" class="_button" :class="$style.report" :aria-label="copyx.report({ title: material.title })" :title="copyx.report({ title: material.title })" @click="report(material)"><i class="ti ti-exclamation-circle" aria-hidden="true"></i></button>
		</li>
	</ul>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { reactive, useTemplateRef } from 'vue';
import type * as Misskey from 'misskey-js';
import type { UsedMaterial } from '@/utility/hata-tower/materials.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import { userPage } from '@/filters/user.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';

defineProps<{ materials: UsedMaterial[] }>();
const emit = defineEmits<{ (ev: 'closed'): void }>();

const copy = i18n.ts._hata._games._tower._materials;
const copyx = i18n.tsx._hata._games._tower._materials;
const dialog = useTemplateRef('dialog');
const reported = reactive(new Set<string>());

/** 追加できるのは、このサーバーの利用者だけ */
const userOf = ({ author }: UsedMaterial) => ({ ...author, host: null }) as Misskey.entities.User;

async function report(material: UsedMaterial) {
	const { canceled, result } = await os.inputText({ title: copy.reportReason, minLength: 1, maxLength: 500 });
	if (canceled) return;
	try {
		await misskeyApi('hata/tower/materials/report', { materialId: material.id, reason: result });
		reported.add(material.id);
	} catch (err) {
		if ((err as { code?: string } | null)?.code === 'ALREADY_REPORTED') reported.add(material.id);
		else os.alert({ type: 'error', text: copy.reportFailed });
	}
}
</script>

<style module>
.list {
	margin: 0;
	padding: 8px 20px 20px;
	list-style: none;
}

.item {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 8px 0;

	& + & {
		border-top: 1px solid var(--MI_THEME-divider);
	}
}

.image {
	flex: none;
	width: 56px;
	height: 56px;
	border-radius: 10px;
	object-fit: contain;
	background: #bfe0ee;
}

.text {
	display: grid;
	flex: 1;
	min-width: 0;
}

.title,
.author {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.title {
	font-weight: 700;
}

.author {
	font-size: 0.9em;
}

.report {
	display: grid;
	flex: none;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 12px;
	font-size: 18px;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.reported {
	flex: none;
	font-size: 0.9em;
}
</style>
