<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定のホーム。スマホの形では、最初の画面になる -->
<template>
<div :class="$style.root">
	<HubHeading icon="ti ti-settings" :label="i18n.ts.settings"/>
	<HubHatabo :class="$style.search" @select="def => emit('select', def)"/>
	<!-- 案内の帯は、メール・自動バックアップ・テーマの統合の 3 つまで -->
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
	<!-- テーマの統合（引き継ぐまで／自動統合失敗時）・簡易トグル・最近使用した設定。
	     広い形では、テーマの統合と簡易トグルを左右に 1 行で並べ（統合後は簡易トグルを左右いっぱい）、最近使用した設定はその下に置く。
	     スマホの形では、テーマの統合・最近使用した設定・簡易トグルの順に 1 列で積む -->
	<div :class="[$style.tools, hasThemeNotice && $style.withTheme]">
		<section v-if="themeNotice" :class="$style.theme" :aria-labelledby="themeNoticeId" data-hub-notice="theme">
			<div :class="$style.themeHead">
				<span :class="$style.themeIcon" data-notice-icon><i class="ti ti-calendar-event" aria-hidden="true"></i></span>
				<div :class="$style.themeText">
					<h2 :id="themeNoticeId">{{ moveCopy.noticeTitle }}</h2>
					<p>{{ moveCopy.noticeText.replace('{version}', THEME_AUTO_MOVE_VERSION) }}</p>
				</div>
				<button
					type="button"
					class="_button"
					:class="$style.fold"
					:aria-expanded="!themeNoticeFolded"
					:aria-controls="themeNoticeBodyId"
					:aria-label="themeNoticeFolded ? moveCopy.unfold : moveCopy.fold"
					:title="themeNoticeFolded ? moveCopy.unfold : moveCopy.fold"
					data-notice-fold
					@click="toggleThemeNotice"
				><i class="ti ti-chevron-up" aria-hidden="true"></i></button>
			</div>
			<div v-if="!themeNoticeFolded" :id="themeNoticeBodyId" :class="$style.themeBody">
				<div :class="$style.compare" data-move-compare>
					<section v-for="plan in THEME_MOVE_PLANS" :key="plan.title" :class="$style.plan">
						<h3>{{ plan.title }}</h3>
						<ul>
							<li v-for="row in plan.rows" :key="row.label" :data-kept="row.kept">
								<i :class="row.kept ? 'ti ti-check' : 'ti ti-x'" aria-hidden="true"></i><span>{{ row.label }}</span><span :class="$style.unseen"> {{ row.kept ? moveCopy.kept : moveCopy.notKept }}</span>
							</li>
						</ul>
					</section>
				</div>
				<button type="button" class="_button" :class="$style.begin" data-move-begin @click="emit('go', hubPath('look', 'theme', 'themeMove'))">
					{{ moveCopy.begin }}<i class="ti ti-arrow-right" aria-hidden="true"></i>
				</button>
			</div>
		</section>
		<section v-else-if="themeAutoFailedNotice" :class="$style.theme" :aria-labelledby="themeNoticeId" data-hub-notice="theme-failed">
			<div :class="$style.themeHead">
				<span :class="$style.themeIcon" data-notice-icon><i class="ti ti-alert-triangle" aria-hidden="true"></i></span>
				<div :class="$style.themeText">
					<h2 :id="themeNoticeId">{{ moveCopy.autoFailedTitle }}</h2>
					<p>{{ moveCopy.autoFailedText }}</p>
				</div>
			</div>
			<div :class="$style.themeBody">
				<button type="button" class="_button" :class="$style.begin" data-auto-move-retry :disabled="themeAutoMovePending" @click="retryAutoMove">
					<i class="ti ti-refresh" aria-hidden="true"></i>{{ moveCopy.autoFailedRetry }}
				</button>
				<button type="button" class="_button" :class="$style.action" data-auto-move-manual @click="emit('go', hubPath('look', 'theme', 'themeMove'))">
					{{ moveCopy.autoFailedManual }}
				</button>
			</div>
		</section>
		<HubQuick :class="$style.quick" short :wide="!hasThemeNotice"/>
		<HubRecent :class="$style.recent" home @select="def => emit('select', def)"/>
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
import { computed, ref, useId } from 'vue';
import HubHeading from './HubHeading.vue';
import HubHatabo from './HubHatabo.vue';
import HubQuick from './HubQuick.vue';
import HubRecent from './HubRecent.vue';
import { hubPath } from './hub-route.js';
import type { SettingDef } from '@/settings/types.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { enableAutoBackup } from '@/preferences/utility.js';
import { settingCategories } from '@/settings/catalog.js';
import { store } from '@/store.js';
import { miLocalStorage } from '@/local-storage.js';
import { THEME_AUTO_MOVE_ENABLED, THEME_AUTO_MOVE_VERSION } from '@/theme/theme-move-version.js';
import { retryAutoThemeMove, themeAutoMoveFailed, themeAutoMovePending } from '@/theme/theme-auto-move.js';
import { themeMoved } from '@/theme/theme-moved.js';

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

const moveCopy = i18n.ts._hata._settingsHub._theme._move;
const themeNoticeId = useId();
const themeNoticeBodyId = useId();

/** テーマをまだ引き継いでいないとき。自動統合オフの間だけ予告と比較表を出す */
const themeNotice = computed(() => !THEME_AUTO_MOVE_ENABLED && $i != null && !themeMoved.value);
/** 自動統合が有効で、実際に失敗したときだけ失敗案内を出す（実行中・保留中には出さない） */
const themeAutoFailedNotice = computed(() => THEME_AUTO_MOVE_ENABLED && $i != null && !themeMoved.value && themeAutoMoveFailed.value);
const hasThemeNotice = computed(() => themeNotice.value || themeAutoFailedNotice.value);

function retryAutoMove(): void {
	void retryAutoThemeMove();
}

/** 小さくしたかは、この端末に控える */
const themeNoticeFolded = ref(miLocalStorage.getItem('themeMoveNoticeFolded') === '1');

function toggleThemeNotice(): void {
	themeNoticeFolded.value = !themeNoticeFolded.value;
	if (themeNoticeFolded.value) miLocalStorage.setItem('themeMoveNoticeFolded', '1');
	else miLocalStorage.removeItem('themeMoveNoticeFolded');
}

/** 今すぐ引き継ぐときと、自動で統合されるときに、何が引き継がれるか */
const THEME_MOVE_PLANS = [
	{ title: moveCopy.nowTitle, rows: [{ label: moveCopy.rowCurrent, kept: true }, { label: moveCopy.rowAdded, kept: true }, { label: moveCopy.rowOther, kept: true }] },
	{ title: moveCopy.autoTitle.replace('{version}', THEME_AUTO_MOVE_VERSION), rows: [{ label: moveCopy.rowCurrent, kept: true }, { label: moveCopy.rowAdded, kept: false }, { label: moveCopy.rowOther, kept: false }] },
];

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

.tools {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	align-items: start;
	gap: 14px;
	margin-top: 14px;

	@include hub.phone {
		gap: 10px;
	}
}

.withTheme {
	@include hub.wide {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

// 広い形では最近使用した設定を下の行に全幅で置き、スマホの形ではテーマの統合・最近使用した設定・簡易トグルの順に積む
.recent {
	@include hub.wide {
		grid-column: 1 / -1;
	}

	@include hub.phone {
		order: -1;
	}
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

.theme {
	box-sizing: border-box;
	width: 100%;
	padding: 14px 16px;
	border: 2px solid var(--hl-accent);
	border-radius: 22px;
	background: var(--hl-panel);

	@include hub.phone {
		order: -2;
		padding: 14px;
	}
}

.themeHead {
	display: flex;
	align-items: center;
	gap: 11px;
}

.themeIcon {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 13px;
	background: var(--hl-accent-fill);
	color: var(--hl-on-accent);
	font-size: 22px;

	@include hub.phone {
		width: 38px;
		height: 38px;
		border-radius: 12px;
	}
}

.themeText {
	flex: 1;
	min-width: 0;
	word-break: auto-phrase;
	line-break: strict;

	> h2 {
		margin: 0;
		font-size: 16px;
		font-weight: 800;
		line-height: 1.45;
		text-wrap: balance;

		@include hub.phone {
			font-size: 15.5px;
		}
	}

	> p {
		margin: 2px 0 0;
		color: var(--hl-sub);
		font-size: 12.5px;
		line-height: 1.6;
		text-wrap: pretty;

		@include hub.phone {
			font-size: 12px;
		}
	}
}

// 小さくしている間は、山形を下に向ける
.fold {
	@include hub.control;

	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 20px;
	color: var(--hl-sub);
	font-size: 20px;

	&:hover {
		background: var(--hl-panel2);
		color: var(--hl-text);
	}

	> i {
		transition: rotate .3s hub.$ease;
	}

	&[aria-expanded='false'] > i {
		rotate: 180deg;
	}
}

.themeBody {
	display: grid;
	gap: 12px;
	margin-top: 12px;
}

.compare {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;

	@include hub.phone {
		gap: 8px;
	}
}

.plan {
	padding: 11px 12px;
	border-radius: 16px;
	background: var(--hl-bg);

	h3 {
		margin: 0 0 7px;
		font-size: 13px;
		font-weight: 800;
	}

	ul {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		font-weight: 600;

		> i {
			color: var(--hl-accent);
			font-size: 17px;
		}

		&[data-kept='false'] {
			color: var(--hl-muted);

			> i {
				color: var(--st-error, var(--hl-muted));
			}
		}
	}
}

.unseen {
	@include hub.unseen;
}

.begin {
	@include hub.control;

	display: inline-flex;
	align-items: center;
	justify-content: center;
	justify-self: center;
	gap: 8px;
	min-width: min(220px, 100%);
	max-width: 100%;
	min-height: 44px;
	padding: 0 22px;
	border-radius: 23px;
	background: var(--hl-accent-fill);
	color: var(--hl-on-accent);
	font-size: 14px;
	font-weight: 700;

	@include hub.phone {
		width: 100%;
		min-width: 0;
	}

	> i {
		font-size: 18px;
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
