<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- ミュート・リノートのミュート・ブロックの一覧。以前の画面（pages/settings/mute-block.vue）の一部で、それだけを読み込めないので写した -->
<template>
<MkPagination :paginator="paginator" withControl>
	<template #empty><MkResult type="empty" :text="i18n.ts.noUsers"/></template>

	<template #default="{ items }">
		<ul class="_gaps_s" :class="$style.list">
			<li v-for="item in items as Item[]" :key="item.id" :class="$style.item" data-user-row>
				<div :class="$style.main">
					<MkA :class="$style.user" :to="userPage(userOf(item))">
						<MkUserCardMini :user="userOf(item)" :withChart="false"/>
					</MkA>
					<div :class="$style.detail">
						<span><MkTime :time="item.createdAt"/></span>
						<span v-if="kind === 'mutedUsers'"><i class="ti ti-clock-hour-3" aria-hidden="true"></i> {{ item.expiresAt == null ? i18n.ts.indefinitely : dateTimeFormat.format(new Date(item.expiresAt)) }}</span>
					</div>
				</div>
				<button
					type="button"
					class="_button"
					:class="$style.release"
					aria-haspopup="menu"
					:aria-label="`${releaseLabel}: @${acct(userOf(item))}`"
					:title="releaseLabel"
					:disabled="releasing.has(item.id)"
					@click="ev => showMenu(ev, item)"
				><i class="ti ti-x" aria-hidden="true"></i></button>
			</li>
		</ul>
	</template>
</MkPagination>
</template>

<script lang="ts" setup>
import { markRaw, reactive } from 'vue';
import { dateTimeFormat } from '@@/js/intl-const.js';
import type * as Misskey from 'cherrypick-js';
import type { IPaginator } from '@/utility/paginator.js';
import MkPagination from '@/components/MkPagination.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { globalEvents } from '@/events.js';
import { acct, userPage } from '@/filters/user.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { updateMutedUserState } from '@/utility/muted-users.js';
import { Paginator } from '@/utility/paginator.js';

type Item = { id: string; createdAt: string; expiresAt?: string | null; mutee?: Misskey.entities.UserDetailed; blockee?: Misskey.entities.UserDetailed };

const props = defineProps<{
	/** 開いた項目の key */
	kind: 'mutedUsers' | 'renoteMuted' | 'blocked';
}>();

const releasing = reactive(new Set<string>());

const releaseLabel = { mutedUsers: i18n.ts.unmute, renoteMuted: i18n.ts.renoteUnmute, blocked: i18n.ts.unblock }[props.kind];

const paginator = markRaw(createPaginator());

function createPaginator(): IPaginator {
	switch (props.kind) {
		case 'mutedUsers': return new Paginator('mute/list', { limit: 10 });
		case 'renoteMuted': return new Paginator('renote-mute/list', { limit: 10 });
		case 'blocked': return new Paginator('blocking/list', { limit: 10 });
	}
}

function userOf(item: Item): Misskey.entities.UserDetailed {
	return (item.mutee ?? item.blockee)!;
}

function showMenu(ev: MouseEvent, item: Item): void {
	void os.popupMenu([{ text: releaseLabel, icon: 'ti ti-x', action: () => { void release(item); } }], ev.currentTarget as HTMLElement);
}

async function release(item: Item): Promise<void> {
	if (releasing.has(item.id)) return;
	releasing.add(item.id);
	const userId = userOf(item).id;
	try {
		switch (props.kind) {
			case 'mutedUsers':
				await os.apiWithDialog('mute/delete', { userId });
				updateMutedUserState(userId, false);
				break;
			case 'renoteMuted':
				await os.apiWithDialog('renote-mute/delete', { userId });
				break;
			case 'blocked':
				await os.apiWithDialog('blocking/delete', { userId });
				globalEvents.emit('userBlockingChanged', { userId });
				break;
		}
		paginator.removeItem(item.id);
		// 読み込んだ分が無くなっても、続きが残っていることがある
		if (paginator.items.value.length === 0 && paginator.canFetchOlder.value) await paginator.reload();
	} catch (err) {
		// 失敗は apiWithDialog が知らせる
		console.error(err);
	} finally {
		releasing.delete(item.id);
	}
}
</script>

<style lang="scss" module>
.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.item {
	display: flex;
	align-items: center;
	gap: 8px;
}

.main {
	flex: 1;
	min-width: 0;
}

.user {
	display: block;

	&:hover {
		text-decoration: none;
	}
}

.detail {
	display: flex;
	flex-wrap: wrap;
	gap: 2px 14px;
	padding: 5px 12px 0;
	color: var(--MI_THEME-fgMuted);
	font-size: 85%;
}

.release {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 50%;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}

	&:disabled {
		opacity: .45;
	}
}
</style>
