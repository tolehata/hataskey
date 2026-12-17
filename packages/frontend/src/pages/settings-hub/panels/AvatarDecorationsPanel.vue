<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 以前の画面（pages/settings/avatar-decoration.vue）は definePage でウィンドウの見出しを変え、選ぶたびに保存するので、処理を写して、ためるようにした -->
<template>
<MkLoading v-if="loading"/>
<MkError v-else-if="failed && decorations.length === 0" @retry="load"/>
<div v-else class="_gaps_m">
	<MkInfo v-if="failed" warn>{{ i18n.ts._hataskDecoration.loadFailed }}</MkInfo>
	<MkInfo>{{ i18n.tsx._profile.avatarDecorationMax({ max: limit }) }} ({{ i18n.tsx.remainingN({ n: limit - wornCount }) }})</MkInfo>

	<section v-if="worn.length > 0" v-panel :class="$style.worn" class="_gaps_s">
		<div>{{ i18n.ts.inUse }}</div>
		<div :class="$style.list">
			<XDecoration
				v-for="(decoration, i) in worn"
				:key="`${i}/${decoration.id}`"
				:decoration="knownOf(decoration.id)"
				:angle="decoration.angle"
				:flipH="decoration.flipH"
				:offsetX="decoration.offsetX"
				:offsetY="decoration.offsetY"
				:scale="decoration.scale"
				:opacity="decoration.opacity"
				active
				@click="open(knownOf(decoration.id), i)"
			/>
		</div>
		<MkButton danger rounded @click="detachAll">{{ i18n.ts.detachAll }}</MkButton>
	</section>

	<div :class="$style.list">
		<XDecoration v-for="decoration in decorations" :key="decoration.id" :decoration="decoration" @click="open(decoration)"/>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import XDialog from './AvatarDecorationDialog.vue';
import type * as Misskey from 'cherrypick-js';
import type { DecorationLook } from './AvatarDecorationDialog.vue';
import type { AccountDecoration } from '@/settings/defs/account.js';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import type { DecorationAvailability } from '@/utility/avatar-decoration-availability.js';
import { useAvatarDecorationClock } from '@/composables/use-avatar-decoration-clock.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import XDecoration from '@/pages/settings/avatar-decoration.decoration.vue';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';
import { decorationUnavailableReason, isDecorationWithinPeriod } from '@/utility/avatar-decoration-availability.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Decoration = DecorationAvailability & Pick<Misskey.entities.GetAvatarDecorationsResponse[number], 'id' | 'url' | 'name' | 'roleIdsThatCanBeUsedThisDecoration'>;

const $i = ensureSignin();
const changer = inject(settingChangerKey)!;
const def = settingDefs.get('avatarDecoration')!;

/** ためた物も含む、今付けている装飾 */
const worn = computed(() => changer.valueOf(def) as AccountDecoration[]);
const limit = $i.policies.avatarDecorationLimit;

const decorations = ref<Decoration[]>([]);
const loading = ref(true);
const failed = ref(false);
let pending: Promise<void> | null = null;

function load(): Promise<void> {
	return pending ??= misskeyApi('get-avatar-decorations').then(list => {
		decorations.value = list;
		failed.value = false;
	}, err => {
		console.error(err);
		failed.value = true;
	}).finally(() => {
		loading.value = false;
		pending = null;
	});
}

void load();
const now = useAvatarDecorationClock(() => [...decorations.value, ...worn.value], () => { void load(); });
const wornCount = computed(() => worn.value.filter(decoration => isDecorationWithinPeriod(decoration, now.value)).length);
onMounted(() => window.addEventListener('focus', load));
onUnmounted(() => window.removeEventListener('focus', load));

/** 配布が終わった物は、一覧に無い */
function knownOf(id: string): Decoration {
	return decorations.value.find(decoration => decoration.id === id) ?? { id, url: worn.value.find(decoration => decoration.id === id)?.url ?? '', name: '?', roleIdsThatCanBeUsedThisDecoration: [] };
}

function put(next: AccountDecoration[]): void {
	void changer.change(def, next);
}

async function open(selected: Decoration, index?: number): Promise<void> {
	await load();
	if (failed.value) return;
	const decoration = knownOf(selected.id);
	/** 選んでいる間に、並びが変わっていないか */
	const isSameWorn = () => index != null && worn.value.at(index)?.id === decoration.id;
	if (index != null ? !isSameWorn() : decorationUnavailableReason(decoration, $i.roles.map(role => role.id), Date.now())) return;
	const looked = (look: DecorationLook): AccountDecoration => ({ id: decoration.id, url: decoration.url, ...look });
	const { dispose } = os.popup(XDialog, {
		decoration,
		worn: worn.value,
		usingIndex: index ?? null,
	}, {
		attach: look => put([...worn.value.filter(item => isDecorationWithinPeriod(item, Date.now())), looked(look)]),
		update: look => {
			if (isSameWorn()) put(worn.value.map((item, i) => i === index ? looked(look) : item));
		},
		detach: () => {
			if (isSameWorn()) put(worn.value.filter((_, i) => i !== index));
		},
		closed: () => dispose(),
	});
}

async function detachAll(): Promise<void> {
	const { canceled } = await os.confirm({ type: 'warning', text: i18n.ts.areYouSure });
	if (!canceled) put([]);
}
</script>

<style lang="scss" module>
.worn {
	padding: 16px;
	border-radius: 18px;
}

.list {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
	gap: 12px;
}
</style>
