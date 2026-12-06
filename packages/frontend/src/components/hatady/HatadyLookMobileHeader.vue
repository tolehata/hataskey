<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-27 段階8g): スマホの Hatady の見出し（キャンバス HatadyMobile）。シェルの置き場に差し込む。
1段目の右（actionsTarget）＝横断検索・設定（モデレーターは「…」のメニュー）・じぶん。×とロゴはシェルが持つ。
2段目（row2Target）＝記録・コレクション・タイムラインの3タブ（選んだタブだけアイコン＋名前）・通知・＋。
タブの「記録」は PC のホーム、「タイムライン」は PC のタイムライン（今の records）。
-->
<template>
<Teleport v-if="actionsTarget" :to="actionsTarget">
	<button type="button" :class="$style.circle" :aria-label="mHeadCopy.searchEverywhere" :title="mHeadCopy.searchEverywhere" aria-haspopup="dialog" data-dy-mobile="search" @click="emit('search')"><HatadyIcon name="search" :size="20" :stroke="2"/></button>
	<button v-if="staff" type="button" :class="$style.circle" :aria-label="mHeadCopy.menu" :title="mHeadCopy.menu" aria-haspopup="menu" data-dy-mobile="menu" @click="emit('menu', $event)">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0"/></svg>
	</button>
	<button v-else type="button" :class="$style.circle" :aria-label="mHeadCopy.settings" :title="mHeadCopy.settings" data-dy-mobile="settings" @click="emit('settings')"><HatadyIcon name="gear" :size="20" :stroke="1.9"/></button>
	<button type="button" :class="$style.me" :aria-label="mHeadCopy.me" :title="mHeadCopy.me" aria-haspopup="dialog" data-dy-mobile="profile" @click="emit('profile')">
		<img v-if="avatarUrl" :src="avatarUrl" alt="" aria-hidden="true">
		<span v-else aria-hidden="true">{{ initial }}</span>
	</button>
</Teleport>
<Teleport v-if="row2Target" :to="row2Target">
	<div :class="$style.row2" data-dy-mobile-row2>
		<div :class="$style.tabsCase">
			<div role="tablist" :aria-label="mHeadCopy.hatadyView" :class="$style.tabs">
				<button v-for="tab in TABS" :key="tab.value" type="button" role="tab" :class="$style.tab" :aria-selected="tab.value === selected" :aria-label="tab.label" :title="tab.label" @click="emit('tab', tab.value)"><HatadyIcon :name="tab.icon" :size="24" :stroke="1.9"/><HataTabLabel :on="tab.value === selected" :gap="6">{{ tab.label }}</HataTabLabel></button>
			</div>
		</div>
		<button type="button" :class="$style.circle" :aria-label="unread ? mHeadCopyX.notificationsUnread({ unread }) : mHeadCopy.notifications" :title="mHeadCopy.notifications" data-dy-mobile="notifications" @click="emit('notifications', $event)">
			<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1"/></svg>
			<span v-if="unread" :class="$style.badge" aria-hidden="true">{{ unread > 99 ? '99+' : unread }}</span>
		</button>
		<button type="button" :class="[$style.circle, $style.create]" :aria-label="createLabel" :title="createLabel" data-dy-mobile="create" @click="emit('create', $event)"><HatadyIcon name="plus" :size="22" :stroke="2.2"/></button>
	</div>
</Teleport>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import { i18n } from '@/i18n.js';
const mHeadCopy = i18n.ts._hata._hatady._mobileHeader;
const mHeadCopyX = i18n.tsx._hata._hatady._mobileHeader;

const props = defineProps<{
	actionsTarget: HTMLElement | null;
	row2Target: HTMLElement | null;
	/** 今の画面のタブ（home・collection・records・profile・moderation） */
	current: string;
	staff: boolean;
	avatarUrl: string | null;
	initial: string;
	unread: number;
	createLabel: string;
}>();
const emit = defineEmits<{
	(event: 'search' | 'settings' | 'profile'): void;
	(event: 'menu' | 'notifications' | 'create', source: MouseEvent): void;
	(event: 'tab', value: string): void;
}>();

const TABS = [
	{ value: 'home', label: mHeadCopy.records, icon: 'records' },
	{ value: 'collection', label: mHeadCopy.collection, icon: 'collection' },
	{ value: 'records', label: mHeadCopy.timeline, icon: 'timeline' },
] as const;

// じぶん・管理は画面全体に開くので、タブは「記録」のまま
const selected = computed(() => TABS.some(tab => tab.value === props.current) ? props.current : 'home');
</script>

<style lang="scss" module>
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.circle {
	position: relative;
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	padding: 0;
	box-sizing: border-box;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-text);
	cursor: pointer;
	transition: transform 0.18s $ease;

	&:active { transform: scale(0.95); }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

.create { border: 0; background: var(--hl-accent); color: var(--hl-on-accent); }

.badge {
	position: absolute;
	top: -2px;
	right: -2px;
	min-width: 16px;
	height: 16px;
	padding: 0 4px;
	box-sizing: border-box;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 10px;
	font-weight: 700;
	line-height: 16px;
	text-align: center;
}

.me {
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	cursor: pointer;
	transition: transform 0.18s $ease;

	&:active { transform: scale(0.95); }
	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

	> img, > span {
		width: 44px;
		height: 44px;
		box-sizing: border-box;
		border: 1px solid var(--hl-line);
		border-radius: 999px;
	}

	> img { display: block; object-fit: cover; }

	> span {
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--hl-accent);
		color: var(--hl-on-accent);
		font-size: 17px;
		font-weight: 700;
		line-height: 1;
	}
}

.row2 { display: flex; align-items: center; gap: 6px; }

.tabsCase {
	flex: 1 1 auto;
	min-width: 0;
	padding: 4px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: var(--hl-panel);
}

.tabs { display: flex; align-items: center; }

// 選んだタブは幅が開いて地を塗り、名前が滑り込む（キャンバスの hm-tab と tlMove）。ほかはアイコンだけ
.tab {
	flex: 0 0 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 44px;
	height: 44px;
	padding: 0;
	box-sizing: border-box;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font: inherit;
	font-size: 14px;
	font-weight: 700;
	cursor: pointer;
	transition: flex-grow 0.46s cubic-bezier(0.3, 0.7, 0.2, 1) 0.1s, background-color 0.4s $ease, color 0.4s, padding 0.45s $ease;

	&[aria-selected='true'] {
		flex: 1 1 0;
		padding: 0 12px 0 10px;
		background: var(--hl-accent);
		color: var(--hl-on-accent);
		transition-delay: 0s;
	}

	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

@media (prefers-reduced-motion: reduce) {
	.tab, .circle, .me { transition: none; }
}

:global([data-motion='false']) .tab, :global([data-motion='false']) .circle, :global([data-motion='false']) .me { transition: none; }
</style>
