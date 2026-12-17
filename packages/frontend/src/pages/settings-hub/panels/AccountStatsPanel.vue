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
import type * as Misskey from 'cherrypick-js';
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
	const { ts } = i18n;
	return [
		[ts.notesCount, number(s.notesCount)],
		[ts.repliesCount, number(s.repliesCount)],
		[ts.renotesCount, number(s.renotesCount)],
		[ts.repliedCount, number(s.repliedCount)],
		[ts.renotedCount, number(s.renotedCount)],
		[ts.pollVotesCount, number(s.pollVotesCount)],
		[ts.pollVotedCount, number(s.pollVotedCount)],
		[ts.sentReactionsCount, number(s.sentReactionsCount)],
		[ts.receivedReactionsCount, number(s.receivedReactionsCount)],
		[ts.noteFavoritesCount, number(s.noteFavoritesCount)],
		[ts.followingCount, number(s.followingCount)],
		[`${ts.followingCount} (${ts.local})`, number(s.localFollowingCount)],
		[`${ts.followingCount} (${ts.remote})`, number(s.remoteFollowingCount)],
		[ts.followersCount, number(s.followersCount)],
		[`${ts.followersCount} (${ts.local})`, number(s.localFollowersCount)],
		[`${ts.followersCount} (${ts.remote})`, number(s.remoteFollowersCount)],
		[ts.pageLikesCount, number(s.pageLikesCount)],
		[ts.pageLikedCount, number(s.pageLikedCount)],
		[ts.driveFilesCount, number(s.driveFilesCount)],
		[ts.driveUsage, bytes(s.driveUsage)],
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
