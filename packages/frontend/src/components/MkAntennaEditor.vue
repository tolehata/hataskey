<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 700px;">
	<div>
		<div class="_gaps_m">
			<MkInput v-model="name">
				<template #label>{{ i18n.ts.name }}</template>
			</MkInput>
			<MkSelect v-model="src" :items="antennaSourcesSelectDef">
				<template #label>{{ i18n.ts.antennaSource }}</template>
			</MkSelect>
			<MkSelect v-if="src === 'list'" v-model="userListId" :items="userListsSelectDef">
				<template #label>{{ i18n.ts.userList }}</template>
			</MkSelect>
			<MkTextarea v-else-if="src === 'users' || src === 'users_blacklist'" v-model="users">
				<template #label>{{ i18n.ts.users }}</template>
				<template #caption>{{ i18n.ts.antennaUsersDescription }} <button class="_textButton" @click="addUser">{{ i18n.ts.addUser }}</button><div>{{ usersLimitText }}</div></template>
			</MkTextarea>
			<MkSwitch v-model="excludeBots">{{ i18n.ts.antennaExcludeBots }}</MkSwitch>
			<MkSwitch v-model="excludeOwnNotes">{{ i18n.ts.antennaExcludeOwnNotes }}</MkSwitch>
			<MkSwitch v-model="withReplies">{{ i18n.ts.withReplies }}</MkSwitch>
			<MkTextarea v-model="keywords">
				<template #label>{{ i18n.ts.antennaKeywords }}</template>
				<template #caption><div>{{ i18n.ts.antennaKeywordsDescription }}</div><div>{{ keywordsLimitText }}</div></template>
			</MkTextarea>
			<MkTextarea v-model="excludeKeywords">
				<template #label>{{ i18n.ts.antennaExcludeKeywords }}</template>
				<template #caption><div>{{ i18n.ts.antennaKeywordsDescription }}</div><div>{{ keywordsLimitText }}</div></template>
			</MkTextarea>
			<MkSwitch v-model="localOnly">{{ i18n.ts.localOnly }}</MkSwitch>
			<MkSwitch v-model="caseSensitive">{{ i18n.ts.caseSensitive }}</MkSwitch>
			<MkSwitch v-model="withFile">{{ i18n.ts.withFileAntenna }}</MkSwitch>
			<MkSwitch v-model="excludeNotesInSensitiveChannel">{{ i18n.ts.excludeNotesInSensitiveChannel }}</MkSwitch>
		</div>
		<div :class="$style.actions">
			<div class="_buttons">
				<MkButton inline primary @click="saveAntenna()"><i class="ti ti-device-floppy"></i> {{ i18n.ts.save }}</MkButton>
				<MkButton v-if="initialAntenna.id != null" inline danger @click="deleteAntenna()"><i class="ti ti-trash"></i> {{ i18n.ts.delete }}</MkButton>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { watch, ref, computed } from 'vue';
import * as Misskey from 'misskey-js';
import type { DeepPartial } from '@/utility/merge.js';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { deepMerge } from '@/utility/merge.js';
import { useMkSelect } from '@/composables/use-mkselect.js';
import number from '@/filters/number.js';
import { ANTENNA_LIMITS, findAntennaKeywordsExcess, findAntennaUsersExcess, parseAntennaKeywords, parseAntennaUsers } from '@/utility/antenna-limits.js';
import type { AntennaExcess } from '@/utility/antenna-limits.js';

type PartialAllowedAntenna = Omit<Misskey.entities.Antenna, 'id' | 'createdAt' | 'updatedAt'> & {
	id?: string;
	createdAt?: string;
	updatedAt?: string;
};

const props = defineProps<{
	antenna?: DeepPartial<PartialAllowedAntenna>;
}>();

const initialAntenna = deepMerge<PartialAllowedAntenna>(props.antenna ?? {}, {
	name: '',
	src: 'all',
	userListId: null,
	users: [],
	keywords: [],
	excludeKeywords: [],
	excludeBots: false,
	excludeOwnNotes: false,
	withReplies: false,
	caseSensitive: false,
	localOnly: false,
	withFile: false,
	excludeNotesInSensitiveChannel: false,
	isActive: true,
	hasUnreadNote: false,
	notify: false,
});

const emit = defineEmits<{
	(ev: 'created', newAntenna: Misskey.entities.Antenna): void,
	(ev: 'updated', editedAntenna: Misskey.entities.Antenna): void,
	(ev: 'deleted'): void,
}>();

const {
	model: src,
	def: antennaSourcesSelectDef,
} = useMkSelect({
	items: [
		{ value: 'all', label: i18n.ts._antennaSources.all },
		//{ value: 'home', label: i18n.ts._antennaSources.homeTimeline },
		{ value: 'users', label: i18n.ts._antennaSources.users },
		{ value: 'list', label: i18n.ts._antennaSources.userList },
		{ value: 'users_blacklist', label: i18n.ts._antennaSources.userBlacklist },
	],
	initialValue: initialAntenna.src,
});

const {
	model: userListId,
	def: userListsSelectDef,
} = useMkSelect({
	items: computed(() => {
		if (userLists.value == null) return [];
		return userLists.value.map(list => ({
			value: list.id,
			label: list.name,
		}));
	}),
	initialValue: initialAntenna.userListId,
});

const name = ref<string>(initialAntenna.name);
const users = ref<string>(initialAntenna.users.join('\n'));
const keywords = ref<string>(initialAntenna.keywords.map(x => x.join(' ')).join('\n'));
const excludeKeywords = ref<string>(initialAntenna.excludeKeywords.map(x => x.join(' ')).join('\n'));
// 旗鯖fork: 上限を設ける前に保存したアンテナを見分けるため、開いたときの字を控える
const initialText = { users: users.value, keywords: keywords.value, excludeKeywords: excludeKeywords.value };
const caseSensitive = ref<boolean>(initialAntenna.caseSensitive);
const localOnly = ref<boolean>(initialAntenna.localOnly);
const excludeBots = ref<boolean>(initialAntenna.excludeBots);
const excludeOwnNotes = ref<boolean>(initialAntenna.excludeOwnNotes);
const withReplies = ref<boolean>(initialAntenna.withReplies);
const withFile = ref<boolean>(initialAntenna.withFile);
const excludeNotesInSensitiveChannel = ref<boolean>(initialAntenna.excludeNotesInSensitiveChannel);
const userLists = ref<Misskey.entities.UserList[] | null>(null);

watch(() => src.value, async () => {
	if (src.value === 'list' && userLists.value === null) {
		userLists.value = await misskeyApi('users/lists/list');
	}
});

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

// 旗鯖fork: サーバーが受け付ける上限を、欄の説明と保存の前の確認で示す
const usersLimitText = i18n.tsx._antennaLimits.users({ max: number(ANTENNA_LIMITS.users) });
const keywordsLimitText = i18n.tsx._antennaLimits.keywords({
	lines: number(ANTENNA_LIMITS.keywordGroups),
	words: number(ANTENNA_LIMITS.keywordsPerGroup),
	length: number(ANTENNA_LIMITS.keywordLength),
});

function describeExcess(field: string, excess: AntennaExcess): string {
	const count = number(excess.count);
	const max = number(excess.max);
	switch (excess.kind) {
		case 'lines': return i18n.tsx._antennaLimits.tooManyLines({ field, count, max });
		case 'words': return i18n.tsx._antennaLimits.tooManyWords({ field, line: number(excess.line), count, max });
		case 'length': return i18n.tsx._antennaLimits.tooLong({ field, line: number(excess.line), count, max });
	}
}

async function saveAntenna() {
	const excesses = {
		users: findAntennaUsersExcess(users.value),
		keywords: findAntennaKeywordsExcess(keywords.value),
		excludeKeywords: findAntennaKeywordsExcess(excludeKeywords.value),
	};
	// 上限を設ける前に保存した欄は今も働いている。変えていなければ送らず、ほかの設定だけを保存できるようにする
	const kept = (field: keyof typeof excesses, text: string) => initialAntenna.id != null && excesses[field].length > 0 && text === initialText[field];
	const keepUsers = kept('users', users.value);
	const keepKeywords = kept('keywords', keywords.value);
	const keepExcludeKeywords = kept('excludeKeywords', excludeKeywords.value);
	const problems = [
		...(keepUsers ? [] : excesses.users.map(x => describeExcess(i18n.ts.users, x))),
		...(keepKeywords ? [] : excesses.keywords.map(x => describeExcess(i18n.ts.antennaKeywords, x))),
		...(keepExcludeKeywords ? [] : excesses.excludeKeywords.map(x => describeExcess(i18n.ts.antennaExcludeKeywords, x))),
	];
	if (problems.length > 0) {
		await os.alert({ type: 'warning', title: i18n.ts._antennaLimits.exceeded, text: problems.join('\n') });
		return;
	}

	const antennaData = {
		name: name.value,
		src: src.value,
		userListId: userListId.value,
		excludeBots: excludeBots.value,
		excludeOwnNotes: excludeOwnNotes.value,
		withReplies: withReplies.value,
		withFile: withFile.value,
		excludeNotesInSensitiveChannel: excludeNotesInSensitiveChannel.value,
		caseSensitive: caseSensitive.value,
		localOnly: localOnly.value,
		users: parseAntennaUsers(users.value),
		keywords: parseAntennaKeywords(keywords.value),
		excludeKeywords: parseAntennaKeywords(excludeKeywords.value),
	};

	if (initialAntenna.id == null) {
		const res = await os.apiWithDialog('antennas/create', antennaData);
		emit('created', res);
	} else {
		const res = await os.apiWithDialog('antennas/update', {
			...antennaData,
			// 旗鯖fork: 送らなかった項目は、サーバーが元のまま残す
			users: keepUsers ? undefined : antennaData.users,
			keywords: keepKeywords ? undefined : antennaData.keywords,
			excludeKeywords: keepExcludeKeywords ? undefined : antennaData.excludeKeywords,
			antennaId: initialAntenna.id,
		});
		emit('updated', res);
	}
}

async function deleteAntenna() {
	if (initialAntenna.id == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.tsx.removeAreYouSure({ x: initialAntenna.name }),
	});
	if (canceled) return;

	await misskeyApi('antennas/delete', {
		antennaId: initialAntenna.id,
	});

	os.success();
	emit('deleted');
}

function addUser() {
	os.selectUser({ includeSelf: true }).then(user => {
		users.value = users.value.trim();
		users.value += '\n@' + Misskey.acct.toString(user);
		users.value = users.value.trim();
	});
}
</script>

<style lang="scss" module>
.actions {
	margin-top: 16px;
	padding: 24px 0;
	border-top: solid 0.5px var(--MI_THEME-divider);
}
</style>
