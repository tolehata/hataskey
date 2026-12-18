<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 通知を受け取る相手。1 行に絵と名前、右に今の相手のボタン。リストを選んでいると、隣にリストのボタンが出る -->
<template>
<section :class="$style.root">
	<h3 v-if="title" :class="$style.title">{{ title }}</h3>
	<SetRowTools v-for="{ def, icon, label } in items" :key="def.key" :def="def" :class="$style.line" :data-off="whomOf(def).type === 'never' ? '' : undefined">
		<i :class="[$style.icon, icon]" aria-hidden="true"></i>
		<span :class="$style.name">{{ label ?? def.label }}</span>
		<span :class="$style.value">
			<button
				type="button"
				class="_button"
				:class="$style.select"
				aria-haspopup="menu"
				:aria-expanded="opened === `${def.key}/type`"
				:aria-label="`${def.label}: ${typeName(whomOf(def).type)}`"
				:disabled="def.enabled?.() === false"
				@click="openType(def, $event)"
			>
				<i :class="[$style.whom, WHOM_ICONS[whomOf(def).type]]" aria-hidden="true"></i>
				<span>{{ typeName(whomOf(def).type) }}</span>
				<i :class="opened === `${def.key}/type` ? 'ti ti-chevron-up' : 'ti ti-selector'" aria-hidden="true"></i>
			</button>
			<button
				v-if="whomOf(def).type === 'list'"
				type="button"
				class="_button"
				:class="[$style.select, listOf(def) === undefined && $style.missing]"
				aria-haspopup="menu"
				:aria-expanded="opened === `${def.key}/list`"
				:aria-label="`${i18n.tsx._hata._settingsHub._notify._whom.listOf({ name: def.label })}: ${listName(def)}`"
				:disabled="def.enabled?.() === false"
				@click="openList(def, $event)"
			>
				<i v-if="listOf(def) === undefined" class="ti ti-alert-triangle" aria-hidden="true"></i>
				<span>{{ listName(def) }}</span>
				<i :class="opened === `${def.key}/list` ? 'ti ti-chevron-up' : 'ti ti-selector'" aria-hidden="true"></i>
			</button>
		</span>
	</SetRowTools>
</section>
</template>

<script lang="ts" setup>
import { inject, onMounted, ref, shallowRef } from 'vue';
import SetRowTools from './SetRowTools.vue';
import type * as Misskey from 'cherrypick-js';
import type { MenuItem } from '@/types/menu.js';
import type { SettingDef } from '@/settings/types.js';
import { userListsCache } from '@/cache.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingChangerKey } from '@/settings/change.js';

type WhomType = 'all' | 'following' | 'follower' | 'mutualFollow' | 'followingOrFollower' | 'list' | 'never';
/** 保存する値（notificationRecieveConfig の 1 つの種類） */
type Whom = { type: Exclude<WhomType, 'list'> } | { type: 'list'; userListId: string };

const props = defineProps<{
	title?: string;
	items: { key: string; icon: string; label?: string; def: SettingDef }[];
}>();

const WHOM_TYPES: readonly WhomType[] = ['all', 'following', 'follower', 'mutualFollow', 'followingOrFollower', 'list', 'never'];

const WHOM_ICONS: Record<WhomType, string> = {
	all: 'ti ti-world',
	following: 'ti ti-user-check',
	follower: 'ti ti-user-star',
	mutualFollow: 'ti ti-arrows-left-right',
	followingOrFollower: 'ti ti-users',
	list: 'ti ti-list',
	never: 'ti ti-bell-off',
};

const changer = inject(settingChangerKey)!;
/** 開いているメニュー。`${key}/type` か `${key}/list` */
const opened = ref<string | null>(null);
/** 自分のリスト。読み込むまでは null、読み込めなければ false */
const lists = shallowRef<Misskey.entities.UserList[] | null | false>(null);

function typeName(type: WhomType): string {
	switch (type) {
		case 'all': return i18n.ts._hata._settingsHub._privacy._options.everyone;
		case 'following': return i18n.ts._hata._settingsHub._privacy._options.following;
		case 'follower': return i18n.ts.followers;
		case 'mutualFollow': return i18n.ts.mutualFollow;
		case 'followingOrFollower': return i18n.ts.followingOrFollower;
		case 'list': return i18n.ts.userList;
		case 'never': return i18n.ts._hata._settingsHub._notify._whom.never;
	}
}

function whomOf(def: SettingDef): Whom {
	const value = changer.valueOf(def) as Whom | null | undefined;
	return value != null && WHOM_TYPES.includes(value.type) ? value : { type: 'all' };
}

/** 選んでいるリスト。読み込む前は null、一覧に無ければ undefined */
function listOf(def: SettingDef): Misskey.entities.UserList | null | undefined {
	const whom = whomOf(def);
	if (whom.type !== 'list' || lists.value === null || lists.value === false) return null;
	return lists.value.find(list => list.id === whom.userListId);
}

function listName(def: SettingDef): string {
	const list = listOf(def);
	return list === undefined ? i18n.ts._hata._settingsHub._notify._whom.listMissing : list?.name ?? i18n.ts.userList;
}

async function loadLists(): Promise<Misskey.entities.UserList[] | false> {
	if (lists.value === null || lists.value === false) {
		lists.value = await userListsCache.fetch().catch(err => {
			console.error(err);
			return false as const;
		});
	}
	return lists.value;
}

// リストを選んでいる行があるときだけ、名前を出すために先に読む
onMounted(() => {
	if (props.items.some(({ def }) => whomOf(def).type === 'list')) void loadLists();
});

async function withMenu(id: string, anchor: HTMLElement, items: () => Promise<MenuItem[]>): Promise<void> {
	opened.value = id;
	try {
		await os.popupMenu(await items(), anchor);
	} finally {
		if (opened.value === id) opened.value = null;
	}
}

function openType(def: SettingDef, ev: MouseEvent): void {
	const anchor = ev.currentTarget as HTMLElement;
	void withMenu(`${def.key}/type`, anchor, async () => {
		const now = whomOf(def);
		const all = await loadLists();
		return WHOM_TYPES.map((type): MenuItem => {
			const name = typeName(type);
			const lock = type !== 'list' ? def.locked?.(type) : all === false ? i18n.ts._hata._settingsHub._panel.loadFailed : all.length === 0 ? i18n.ts.youHaveNoLists : def.locked?.(type);
			if (lock != null) return { type: 'label', text: `${name}: ${lock}` };
			return {
				text: name,
				icon: WHOM_ICONS[type],
				active: now.type === type,
				action: () => {
					if (type !== 'list') {
						void changer.change(def, { type });
					} else if (now.type !== 'list' && all !== false) {
						// 初めのリストを選ぶ。ほかのリストは、隣に出るリストのボタンで選ぶ
						void changer.change(def, { type: 'list', userListId: all[0].id });
					}
				},
			};
		});
	});
}

function openList(def: SettingDef, ev: MouseEvent): void {
	const anchor = ev.currentTarget as HTMLElement;
	void withMenu(`${def.key}/list`, anchor, async () => {
		const now = whomOf(def);
		const all = await loadLists();
		if (all === false) return [{ type: 'label', text: i18n.ts._hata._settingsHub._panel.loadFailed }];
		if (all.length === 0) return [{ type: 'label', text: i18n.ts.youHaveNoLists }];
		return all.map((list): MenuItem => ({
			text: list.name,
			active: now.type === 'list' && now.userListId === list.id,
			action: () => { void changer.change(def, { type: 'list', userListId: list.id }); },
		}));
	});
}
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	@include hub.card;

	padding: 10px 14px 4px;
	word-break: auto-phrase;
	line-break: strict;
}

.title {
	@include hub.heading;

	margin: 4px 0 2px;
}

.line {
	--set-tools-inset: calc(50% - 13px) 0 auto auto;
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 56px;

	& + & {
		border-top: 1px solid var(--hl-line2);
	}
}

.icon {
	flex: none;
	color: var(--hl-muted);
	font-size: 20px;
	line-height: 1;
}

.name {
	flex: 1;
	min-width: 0;
	font-size: 13.5px;
	font-weight: 700;
	text-wrap: balance;
}

.line[data-off] :is(.icon, .name) {
	opacity: .62;
}

.value {
	flex: 0 1 auto;
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 6px;
	min-width: 0;
}

.select {
	@include hub.control;

	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	max-width: 100%;
	min-height: 44px;
	padding: 4px 12px;
	border-radius: 22px;
	background: var(--hl-panel2);
	font-size: 13px;
	font-weight: 700;
	text-align: start;

	> i {
		flex: none;
		color: var(--hl-muted);
		font-size: 16px;
	}
}

.select > i.whom {
	color: var(--hl-accent);
	font-size: 18px;
}

.line[data-off] .select > i.whom {
	color: var(--hl-muted);
}

.missing {
	color: var(--st-error);

	> i:first-child {
		color: inherit;
	}
}

@include hub.hover {
	.line[data-tools] {
		padding-right: 40px;
	}
}

@include hub.phone {
	.line {
		flex-wrap: wrap;
		column-gap: 12px;
		row-gap: 0;
		padding: 6px 0;
	}

	.value {
		margin-left: auto;
		max-width: 100%;
	}
}
</style>
