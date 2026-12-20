<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- Misskey UI のステータスバー。項目は以前の画面（pages/settings/statusbar.statusbar.vue）と同じで、保存は設定画面の受け口を通す -->
<template>
<div class="_gaps_m">
	<MkFolder v-for="bar in bars" :key="bar.id" :defaultOpen="bar.id === added" :canPage="false" :data-statusbar="bar.id">
		<template #icon><i :class="typeOf(bar.type)?.icon ?? 'ti ti-layout-bottombar'"></i></template>
		<template #label>{{ bar.name || (typeOf(bar.type)?.label ?? i18n.ts.notSet) }}</template>
		<template #suffix>{{ typeOf(bar.type)?.label ?? i18n.ts.notSet }}</template>

		<div class="_gaps_m">
			<MkSelect :modelValue="bar.type" :items="typeItems(bar.type)" @update:modelValue="type => update(bar.id, startOf(type))">
				<template #label>{{ i18n.ts.type }}</template>
			</MkSelect>
			<MkInput :modelValue="bar.name" manualSave @update:modelValue="name => update(bar.id, { name })">
				<template #label>{{ i18n.ts.label }}</template>
			</MkInput>
			<MkSwitch :modelValue="bar.black" @update:modelValue="black => update(bar.id, { black })">
				<template #label>{{ i18n.ts._hata._settingsHub._ui._statusbar.black }}</template>
			</MkSwitch>
			<MkSelect :modelValue="bar.size" :items="sizes" @update:modelValue="size => update(bar.id, { size })">
				<template #label>{{ i18n.ts.size }}</template>
			</MkSelect>

			<template v-if="bar.type != null">
				<template v-if="bar.type === 'rss'">
					<MkInput :modelValue="bar.props.url" manualSave type="url" @update:modelValue="url => updateProps(bar, { url })">
						<template #label>URL</template>
					</MkInput>
					<MkSwitch :modelValue="bar.props.shuffle" @update:modelValue="shuffle => updateProps(bar, { shuffle })">
						<template #label>{{ i18n.ts.shuffle }}</template>
					</MkSwitch>
				</template>
				<MkSelect v-else-if="bar.type === 'userList' && lists != null" :modelValue="bar.props.userListId ?? null" :items="lists.map(list => ({ value: list.id, label: list.name }))" @update:modelValue="userListId => updateProps(bar, { userListId })">
					<template #label>{{ i18n.ts.userList }}</template>
				</MkSelect>
				<MkInput :modelValue="bar.props.refreshIntervalSec" manualSave type="number" :min="1" @update:modelValue="sec => saveInterval(bar, sec)">
					<template #label>{{ i18n.ts.refreshInterval }}</template>
					<template #suffix>{{ i18n.ts._time.second }}</template>
				</MkInput>
				<MkRange :modelValue="bar.props.marqueeDuration" :min="5" :max="150" :step="1" @update:modelValue="marqueeDuration => updateProps(bar, { marqueeDuration })">
					<template #label>{{ i18n.ts.speed }}</template>
					<template #caption>{{ i18n.ts.fast }} &lt;-&gt; {{ i18n.ts.slow }}</template>
				</MkRange>
				<MkSwitch :modelValue="bar.props.marqueeReverse" @update:modelValue="marqueeReverse => updateProps(bar, { marqueeReverse })">
					<template #label>{{ i18n.ts.reverse }}</template>
				</MkSwitch>
				<MkSwitch v-if="bar.type === 'federation'" :modelValue="bar.props.colored" @update:modelValue="colored => updateProps(bar, { colored })">
					<template #label>{{ i18n.ts.colored }}</template>
				</MkSwitch>
			</template>

			<MkButton danger rounded data-statusbar-remove @click="remove(bar.id)"><i class="ti ti-trash"></i> {{ i18n.ts.delete }}</MkButton>
		</div>
	</MkFolder>
	<MkResult v-if="bars.length === 0" type="empty"/>
	<div class="_buttonsCenter">
		<MkButton primary rounded data-statusbar-add @click="add"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, ref, shallowRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { StatusbarStore } from '@/preferences/def.js';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInput from '@/components/MkInput.vue';
import MkRange from '@/components/MkRange.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { genId } from '@/utility/id.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const changer = inject(settingChangerKey)!;
const def = settingDefs.get('statusbar')!;
const bars = computed<StatusbarStore[]>(() => changer.valueOf(def));
/** 読み込めるまでと、読み込めなかったときは null。その間は、リストを選べない */
const lists = shallowRef<Misskey.entities.UserList[] | null>(null);
/** 追加した物だけ、開いておく */
const added = ref<string | null>(null);

const marquee = { refreshIntervalSec: 120, display: 'marquee', marqueeDuration: 100, marqueeReverse: false };
const types = [
	{ value: 'rss', label: 'RSS', icon: 'ti ti-rss', name: 'NEWS', props: { url: 'http://feeds.afpbb.com/rss/afpbb/afpbbnews', shuffle: true, ...marquee } },
	{ value: 'federation', label: i18n.ts.federation, icon: 'ti ti-whirl', name: 'FEDERATION', props: { ...marquee, colored: false } },
	{ value: 'userList', label: i18n.ts.userList, icon: 'ti ti-list', name: 'LIST TL', props: { ...marquee } },
];
const available = computed(() => types.filter(({ value }) => value === 'federation' ? instance.federation !== 'none' : value !== 'userList' || lists.value != null));

const sizes = [
	{ value: 'verySmall' as const, label: `${i18n.ts.small}+` },
	{ value: 'small' as const, label: i18n.ts.small },
	{ value: 'medium' as const, label: i18n.ts.medium },
	{ value: 'large' as const, label: i18n.ts.large },
	{ value: 'veryLarge' as const, label: `${i18n.ts.large}+` },
];

function typeOf(type: string | null) {
	return types.find(({ value }) => value === type);
}

/** 今は選べない種類でも、使っている物は出す */
function typeItems(type: string | null) {
	return types.filter(item => available.value.includes(item) || item.value === type).map(({ value, label }) => ({ value, label }));
}

/** 種類を選んだときの初めの値 */
function startOf(type: string | null): Pick<StatusbarStore, 'type' | 'name' | 'props'> {
	const { name, props } = typeOf(type) ?? types[0];
	return { type, name, props: { ...props } };
}

function update(id: string, patch: Partial<StatusbarStore>): void {
	void changer.change(def, bars.value.map(bar => bar.id === id ? { ...bar, ...patch } : bar));
}

function updateProps(bar: StatusbarStore, patch: Record<string, unknown>): void {
	update(bar.id, { props: { ...bar.props, ...patch } });
}

/** 空の欄や 0 を保存すると、取得が止まらなくなる */
function saveInterval(bar: StatusbarStore, refreshIntervalSec: number): void {
	if (refreshIntervalSec >= 1) updateProps(bar, { refreshIntervalSec });
}

function remove(id: string): void {
	void changer.change(def, bars.value.filter(bar => bar.id !== id));
}

function add(ev: MouseEvent): void {
	void os.popupMenu(available.value.map(({ value, label, icon }) => ({
		icon, text: label,
		action: () => {
			const id = genId();
			added.value = id;
			void changer.change(def, [...bars.value, { id, black: false, size: 'medium', ...startOf(value) }]);
		},
	})), ev.currentTarget ?? ev.target);
}

misskeyApi('users/lists/list').then(found => { lists.value = found; }, err => { console.error(err); });
</script>
