<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/hata-custom.vue）の一部で、それだけを読み込めないので写した -->
<template>
<div class="_gaps_m">
	<MkLoading v-if="loading"/>
	<MkError v-else-if="failed" @retry="load"/>
	<template v-else>
		<ul v-if="shown.length > 0" class="_gaps_s" :class="$style.list">
			<li v-for="user in shown" :key="user.id" :class="$style.item" data-user-row>
				<MkA :class="$style.user" :to="userPage(user)">
					<MkUserCardMini :user="user" :withChart="false"/>
				</MkA>
				<button type="button" class="_button" :class="$style.remove" :aria-label="`${copy.removeFromList}: @${acct(user)}`" :title="copy.removeFromList" @click="remove(user.id)">
					<i class="ti ti-x" aria-hidden="true"></i>
				</button>
			</li>
		</ul>
		<MkResult v-else type="empty" :text="copy.noAllowedBots"/>
		<MkButton primary rounded :class="$style.add" @click="add"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, ref, shallowReactive, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import MkButton from '@/components/MkButton.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { acct, userPage } from '@/filters/user.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { isSame } from '@/settings/same.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const copy = i18n.ts._hata._customSettings._general;
const changer = inject(settingChangerKey)!;
const def = settingDefs.get('botAllow')!;
const ids = computed<string[]>(() => changer.valueOf(def));
const users = shallowReactive(new Map<string, Misskey.entities.UserLite>());
const shown = computed(() => ids.value.flatMap(id => users.get(id) ?? []));
const loading = ref(true);
const failed = ref(false);

async function load(): Promise<void> {
	const asked = ids.value;
	loading.value = true;
	failed.value = false;
	try {
		const found = asked.length === 0 ? [] : await misskeyApi('users/show', { userIds: asked });
		for (const user of found) if (user.isBot) users.set(user.id, user);
		// Bot でなくなった物と、消えたアカウントは、保存した一覧からも外す。待っている間に変わっていたら、次の読み込みに任せる
		const valid = asked.filter(id => users.has(id));
		if (valid.length !== asked.length && isSame(asked, ids.value)) await def.store!.set(valid);
	} catch (err) {
		console.error(err);
		failed.value = true;
	} finally {
		loading.value = false;
	}
	if (!failed.value) loadUnknown();
}

/** ほかの端末で足された物は、まだ名前が分からない */
function loadUnknown(): void {
	if (!loading.value && ids.value.some(id => !users.has(id))) void load();
}

async function add(): Promise<void> {
	const user = await os.selectUser({ botOnly: true });
	if (!user?.isBot) {
		void os.alert({ type: 'warning', text: copy.botOnlyWarning });
		return;
	}
	if (ids.value.includes(user.id)) {
		void os.alert({ type: 'info', text: copy.alreadyAllowed });
		return;
	}
	users.set(user.id, user);
	void changer.change(def, [...ids.value, user.id]);
}

function remove(id: string): void {
	void changer.change(def, ids.value.filter(other => other !== id));
}

watch(ids, loadUnknown);
void load();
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

.user {
	flex: 1;
	min-width: 0;

	&:hover {
		text-decoration: none;
	}
}

.remove {
	flex: none;
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	border-radius: 50%;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.add {
	margin-inline: auto;
}
</style>
