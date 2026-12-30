<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 560px;">
	<div :class="$style.root">
		<div :class="$style.head">
			<button type="button" class="_button" :class="$style.round" :aria-label="copy.backToTop" :title="copy.backToTop" @click="emit('back')"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<h1>{{ copy.multi }}</h1>
		</div>
		<p :class="$style.rules">{{ mode === 'materials' ? copy.rulesMaterials : copy.rules }}</p>
		<div v-if="error != null" :class="$style.error" role="alert">{{ error }}</div>

		<section :class="$style.section">
			<h2>{{ copy.createRoom }}</h2>
			<HataTowerModeSelect v-model="mode"/>
			<MkSwitch v-model="listed">
				<template #label>{{ copy.listed }}</template>
				<template #caption>{{ copy.listedCaption }}</template>
			</MkSwitch>
			<MkButton primary rounded full :disabled="creating" @click="create"><i class="ti ti-plus" aria-hidden="true"></i> {{ copy.createRoom }}</MkButton>
		</section>

		<section :class="$style.section">
			<h2>{{ copy.joinByCode }}</h2>
			<MkInput v-model="input" inputmode="numeric" autocomplete="off" :placeholder="copy.codePlaceholder" @enter="join(code)">
				<template #label>{{ copy.code }}</template>
			</MkInput>
			<MkButton rounded full :disabled="!isCode(code)" @click="join(code)"><i class="ti ti-login-2" aria-hidden="true"></i> {{ copy.join }}</MkButton>
		</section>

		<section :class="$style.section">
			<div :class="$style.head">
				<h2>{{ copy.openRooms }}</h2>
				<button type="button" class="_button" :class="$style.round" :aria-label="copy.roomsReload" :title="copy.roomsReload" @click="load"><i class="ti ti-refresh" aria-hidden="true"></i></button>
			</div>
			<div v-if="failed" :class="$style.empty" role="alert">{{ copy.roomsFailed }}</div>
			<MkLoading v-else-if="rooms == null"/>
			<div v-else-if="rooms.length === 0" :class="$style.empty">{{ copy.noRooms }}</div>
			<ul v-else :class="$style.rooms">
				<li v-for="room in rooms" :key="room.code">
					<button type="button" class="_button" :class="$style.room" :disabled="!isOpen(room)" @click="join(room.code)">
						<MkAvatar :user="hostOf(room)" :class="$style.avatar"/>
						<span :class="$style.name">{{ copyx.roomOf({ name: hostOf(room).name || hostOf(room).username }) }}</span>
						<span v-if="room.mode === 'materials'" :class="$style.count">{{ copy.modeMaterials }}</span>
						<span v-if="room.phase !== 'waiting'" :class="$style.count">{{ room.phase === 'playing' ? copy.statusPlaying : copy.statusEnded }}</span>
						<span :class="$style.count">{{ copyx.players({ n: number(room.players.length), max: number(PLAYERS_MAX) }) }}</span>
						<i v-if="isOpen(room)" class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
				</li>
			</ul>
		</section>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref, shallowRef } from 'vue';
import type * as Misskey from 'misskey-js';
import type { HataTowerMode } from 'misskey-bubble-game';
import type { HataTowerRoom } from '@/utility/hata-tower/room-session.js';
import HataTowerModeSelect from '@/components/hatakyu-tower/HataTowerModeSelect.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';
import { roomErrorText } from '@/utility/hata-tower/room-error.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const PLAYERS_MAX = 4;

const props = defineProps<{ mode: HataTowerMode }>();
const emit = defineEmits<{ (ev: 'back'): void }>();

const copy = i18n.ts._hata._games._tower;
const copyx = i18n.tsx._hata._games._tower;
const router = useRouter();

const mode = ref(props.mode);
const listed = ref(true);
const creating = ref(false);
const input = ref('');
const error = ref<string | null>(null);
const rooms = shallowRef<HataTowerRoom[] | null>(null);
const failed = ref(false);

// 全角で入力した数字と、間に入った空白も受け取る
const code = computed(() => input.value.normalize('NFKC').replace(/\s/g, ''));
const isCode = (text: string) => /^[0-9]{6}$/.test(text);

const isOpen = (room: HataTowerRoom) => room.phase === 'waiting' && room.players.length < PLAYERS_MAX;

function hostOf(room: HataTowerRoom): Misskey.entities.UserLite {
	return (room.players.find(player => player.user.id === room.hostId) ?? room.players[0]).user;
}

async function load() {
	failed.value = false;
	try {
		rooms.value = await misskeyApi('hata/tower/rooms', {});
	} catch {
		failed.value = true;
	}
}

function join(target: string) {
	if (isCode(target)) router.push(`/hatakyu-tower/room/${target}` as '/hatakyu-tower/room/:code');
}

async function create() {
	if (creating.value) return;
	creating.value = true;
	error.value = null;
	try {
		join((await misskeyApi('hata/tower/create-room', { isPublic: listed.value, mode: mode.value })).code);
	} catch (err) {
		error.value = roomErrorText(err);
	} finally {
		creating.value = false;
	}
}

load();
</script>

<style module>
.root {
	display: grid;
	gap: 24px;
	word-break: auto-phrase;
	line-break: strict;
}

.head {
	display: flex;
	align-items: center;
	gap: 8px;

	h1,
	h2 {
		flex: 1;
	}

	h1 {
		margin: 0;
		font-size: 1.3em;
	}
}

.round {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 12px;
	font-size: 18px;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
	}
}

.rules {
	margin: 0;
	line-height: 1.7;
	text-wrap: pretty;
}

.error {
	padding: 12px 14px;
	border-radius: 10px;
	color: var(--MI_THEME-error);
	border: 1px solid var(--MI_THEME-error);
}

.section {
	display: grid;
	gap: 12px;

	h2 {
		margin: 0;
		font-size: 1.1em;
	}
}

.empty {
	padding: 16px 0;
	text-align: center;
}

.rooms {
	margin: 0;
	padding: 0;
	list-style: none;
}

.room {
	display: flex;
	align-items: center;
	gap: 10px;
	width: 100%;
	min-height: 56px;
	padding: 6px 4px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	text-align: start;

	&:disabled {
		opacity: 0.6;
		cursor: default;
	}

	&:not(:disabled):hover {
		background: var(--MI_THEME-buttonHoverBg);
	}

	&:focus-visible {
		outline: 2px solid var(--MI_THEME-focus);
	}
}

.avatar {
	flex: none;
	width: 40px;
	height: 40px;
	pointer-events: none;
}

.name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.count {
	flex: none;
	font-variant-numeric: tabular-nums;
}
</style>
