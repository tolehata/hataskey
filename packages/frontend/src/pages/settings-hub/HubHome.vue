<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定のホーム。スマホの形では、最初の画面になる -->
<template>
<div :class="$style.root">
	<HubHeading icon="ti ti-settings" :label="i18n.ts.settings"/>
	<SetSearch :class="$style.search" @select="def => emit('select', def)"/>
	<!-- 案内の帯は、メールと自動バックアップの 2 つまで -->
	<button v-if="emailMissing" type="button" class="_button" :class="$style.notice" data-hub-notice="email" @click="emit('go', hubPath('account', 'security', 'email'))">
		<i class="ti ti-mail-exclamation" aria-hidden="true"></i><span>{{ i18n.ts._hata._settingsHub._frame.emailMissing }}</span><i class="ti ti-chevron-right" aria-hidden="true"></i>
	</button>
	<div v-if="backupSuggested" :class="[$style.notice, $style.backup]" role="group" data-hub-notice="backup">
		<i class="ti ti-cloud-upload" aria-hidden="true"></i><span>{{ i18n.ts._preferencesBackup.autoPreferencesBackupIsNotEnabledForThisDevice }}</span>
		<div :class="$style.actions">
			<button type="button" class="_button" :class="$style.action" data-backup-enable @click="enableAutoBackup()">{{ i18n.ts.enable }}</button>
			<button type="button" class="_button" :class="$style.action" data-backup-skip @click="skipAutoBackup()">{{ i18n.ts.skip }}</button>
		</div>
	</div>
	<div :class="$style.categories">
		<button
			v-for="category in settingCategories"
			:key="category.id"
			type="button"
			class="_button"
			:class="$style.category"
			:style="{ '--st-hue': category.hue }"
			@click="emit('go', hubPath(category.id))"
		>
			<span :class="$style.icon"><i :class="category.icon" aria-hidden="true"></i></span><span :class="$style.name">{{ category.label }}</span>
		</button>
	</div>
	<button type="button" class="_button" :class="$style.previous" @click="emit('openPrevious')">
		<i class="ti ti-history" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._frame.openPrevious }}
	</button>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import HubHeading from './HubHeading.vue';
import { hubPath } from './hub-route.js';
import type { SettingDef } from '@/settings/types.js';
import SetSearch from '@/components/settings-hub/SetSearch.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { enableAutoBackup } from '@/preferences/utility.js';
import { settingCategories } from '@/settings/catalog.js';
import { store } from '@/store.js';

const emit = defineEmits<{
	go: [path: string];
	/** 検索で選んだ項目へ移る */
	select: [def: SettingDef];
	openPrevious: [];
}>();

/** パスワードを忘れると、メールが無ければ戻れない */
const emailMissing = computed(() => $i != null && instance.enableEmail && ($i.email == null || !$i.emailVerified));

/** この端末で設定の自動バックアップが無効で、案内をスキップしていないとき */
const backupSuggested = computed(() => $i != null && !store.r.enablePreferencesAutoCloudBackup.value && store.r.showPreferencesAutoCloudBackupSuggestion.value);

/** 案内を、この端末では二度と出さない（自動バックアップは、設定から手動でオンにできる） */
function skipAutoBackup(): void {
	void store.set('showPreferencesAutoCloudBackupSuggestion', false);
}
</script>

<style lang="scss" module>
@use './settings-hub.scss' as hub;

.root {
	@include hub.column;
	@include hub.enter;
	@include hub.clear;

	padding-bottom: calc(#{hub.$page-end} + var(--st-tray)); // 末尾の項目を、「反映」の帯の上まで流せるようにする
}

.search {
	padding-top: 12px;
}

.notice {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 10px;
	box-sizing: border-box;
	width: 100%;
	min-height: 52px;
	margin-top: 12px;
	padding: 8px 16px;
	border-radius: 18px;
	background: var(--hl-panel);
	font-size: 14px;
	font-weight: 700;
	text-align: start;

	> span {
		flex: 1;
		min-width: 0;
		text-wrap: balance;
	}

	> i {
		flex: none;
		font-size: 20px;
	}

	> i:last-child {
		color: var(--hl-muted);
		font-size: 17px;
	}
}

.backup {
	flex-wrap: wrap;
	cursor: default;

	// 文が細くなるときは、ボタンを文の下に回す。文は語の途中で折らない
	> span {
		flex: 1 1 16em;
		overflow-wrap: normal;
		text-wrap: pretty;
	}
}

.actions {
	display: flex;
	flex: none;
	gap: 4px;
	margin-left: auto;

	> .action {
		@include hub.control;

		flex: none;
		min-height: 32px;
		padding: 0 12px;
		border-radius: 16px;
		color: var(--hl-accent);
		font-size: 13px;
		font-weight: 700;
	}
}

.categories {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	gap: 10px;
	padding-top: 12px;
}

.category {
	@include hub.category;
	@include hub.control;

	display: grid;
	justify-items: center;
	align-content: center;
	gap: 8px;
	height: 124px;
	padding: 0 8px;
	border-radius: 22px;
	background: var(--st-soft);
	transition: scale .18s;

	&:active {
		scale: .95;
	}
}

.icon {
	@include hub.icon;

	width: 46px;
	height: 46px;
	border-radius: 16px;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 26px;
}

// 1 行でも 2 行でも、絵の高さをそろえる
.name {
	@include hub.name;

	display: grid;
	place-items: center;
	min-height: 2.8em;
	text-align: center;
}

.previous {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 44px;
	margin: 28px auto 0;
	padding: 0 20px;
	border: 1px solid var(--hl-line2);
	border-radius: 22px;
	background: var(--hl-panel);
	color: var(--hl-sub);
	font-size: 13px;
	font-weight: 700;

	> i {
		font-size: 18px;
	}
}

@include hub.phone {
	.search {
		padding-top: 2px;
	}

	.categories {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}
</style>
