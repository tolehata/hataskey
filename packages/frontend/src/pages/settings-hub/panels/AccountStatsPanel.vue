<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/account-stats.vue）は definePage でウィンドウの見出しを変えるので、読み込み方と項目を写した -->
<template>
<MkLoading v-if="stats == null && !failed"/>
<MkError v-else-if="failed" @retry="load"/>
<div v-else class="_gaps_m">
	<div :class="$style.list">
		<MkKeyValue v-for="[name, value] in counts" :key="name" oneline>
			<template #key>{{ name }}</template>
			<template #value>{{ value }}</template>
		</MkKeyValue>
	</div>
	<FormSection>
		<template #label>{{ i18n.ts.other }}</template>
		<div :class="$style.list">
			<MkKeyValue v-for="name in flags" :key="name" oneline>
				<template #key>{{ name }}</template>
				<template #value>{{ $i[name] ? i18n.ts.yes : i18n.ts.no }}</template>
			</MkKeyValue>
		</div>
	</FormSection>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import type * as Misskey from 'misskey-js';
import FormSection from '@/components/form/section.vue';
import MkKeyValue from '@/components/MkKeyValue.vue';
import bytes from '@/filters/bytes.js';
import number from '@/filters/number.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const $i = ensureSignin();
const flags = ['emailVerified', 'twoFactorEnabled', 'securityKeys', 'usePasswordLessLogin', 'isModerator', 'isAdmin'] as const;

const stats = shallowRef<Misskey.entities.UsersStatsResponse | null>(null);
const failed = ref(false);

const counts = computed<[name: string, value: string][]>(() => {
	const s = stats.value;
	if (s == null) return [];
	// 鍵ごとに i18n.ts から直接引く。まとめて取り出すと、全部の訳を読む塊になる
	return [
		[i18n.ts.notesCount, number(s.notesCount)],
		[i18n.ts.repliesCount, number(s.repliesCount)],
		[i18n.ts.renotesCount, number(s.renotesCount)],
		[i18n.ts.repliedCount, number(s.repliedCount)],
		[i18n.ts.renotedCount, number(s.renotedCount)],
		[i18n.ts.pollVotesCount, number(s.pollVotesCount)],
		[i18n.ts.pollVotedCount, number(s.pollVotedCount)],
		[i18n.ts.sentReactionsCount, number(s.sentReactionsCount)],
		[i18n.ts.receivedReactionsCount, number(s.receivedReactionsCount)],
		[i18n.ts.noteFavoritesCount, number(s.noteFavoritesCount)],
		[i18n.ts.followingCount, number(s.followingCount)],
		[`${i18n.ts.followingCount} (${i18n.ts.local})`, number(s.localFollowingCount)],
		[`${i18n.ts.followingCount} (${i18n.ts.remote})`, number(s.remoteFollowingCount)],
		[i18n.ts.followersCount, number(s.followersCount)],
		[`${i18n.ts.followersCount} (${i18n.ts.local})`, number(s.localFollowersCount)],
		[`${i18n.ts.followersCount} (${i18n.ts.remote})`, number(s.remoteFollowersCount)],
		[i18n.ts.pageLikesCount, number(s.pageLikesCount)],
		[i18n.ts.pageLikedCount, number(s.pageLikedCount)],
		[i18n.ts.driveFilesCount, number(s.driveFilesCount)],
		[i18n.ts.driveUsage, bytes(s.driveUsage)],
	];
});

async function load(): Promise<void> {
	failed.value = false;
	try {
		stats.value = await misskeyApi('users/stats', { userId: $i.id });
	} catch (err) {
		console.error(err);
		failed.value = true;
	}
}

void load();
</script>

<style lang="scss" module>
.list {
	display: grid;
	gap: 14px;
	margin: 0;
}
</style>
