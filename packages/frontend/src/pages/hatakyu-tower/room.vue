<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader backPath="/hatakyu-tower">
	<div v-if="error != null" class="_spacer" style="--MI_SPACER-w: 480px;">
		<div :class="$style.message" role="alert">
			<p>{{ error }}</p>
			<MkButton primary rounded @click="router.push('/hatakyu-tower')">{{ copy.backToTop }}</MkButton>
		</div>
	</div>
	<div v-else-if="room == null" :class="$style.message" role="status"><MkLoading/><p>{{ copy.connecting }}</p></div>

	<div v-else-if="room.phase === 'waiting'" class="_spacer" style="--MI_SPACER-w: 480px;">
		<div :class="$style.waiting">
			<div :class="$style.code">
				<span>{{ copy.code }}</span>
				<b>{{ room.code }}</b>
				<MkButton rounded small @click="copyToClipboard(`${url}/hatakyu-tower/room/${room.code}`)"><i class="ti ti-link" aria-hidden="true"></i> {{ copy.copyLink }}</MkButton>
			</div>
			<div :class="$style.mode">{{ copy.mode }}: {{ isMaterials ? copy.modeMaterials : copy.modeHatakyu }}</div>
			<ul :class="$style.people">
				<li v-for="player in room.players" :key="player.user.id">
					<MkAvatar :user="player.user" :class="$style.avatar"/>
					<MkUserName :user="player.user" :class="$style.name"/>
					<span>{{ player.user.id === room.hostId ? copy.host : player.ready ? copy.ready : copy.notReady }}</span>
				</li>
			</ul>
			<p :class="$style.rules">{{ isMaterials ? copy.rulesMaterials : copy.rules }}</p>
			<template v-if="isHost">
				<MkButton primary rounded full large :disabled="startHint != null" @click="send('start', null)"><i class="ti ti-player-play" aria-hidden="true"></i> {{ copy.start }}</MkButton>
				<p v-if="startHint != null" :class="$style.hint">{{ startHint }}</p>
			</template>
			<template v-else>
				<MkButton :primary="!me?.ready" rounded full large @click="send('ready', !me?.ready)"><i :class="me?.ready ? 'ti ti-x' : 'ti ti-check'" aria-hidden="true"></i> {{ me?.ready ? copy.cancelReady : copy.ready }}</MkButton>
				<p v-if="me?.ready" :class="$style.hint">{{ copy.waitHost }}</p>
			</template>
			<MkButton rounded full @click="router.push('/hatakyu-tower')"><i class="ti ti-door-exit" aria-hidden="true"></i> {{ copy.leaveRoom }}</MkButton>
		</div>
	</div>

	<div v-else :class="$style.play">
		<HataTowerBoard
			:frame="now => session.frame(now)" :queue="state.queue" :height="state.height" :best="state.best" :bestLine="null"
			:canPlay="state.canPlay" :falling="state.falling" :remoteAim="state.remoteAim" :reduceMotion="!prefer.s.animation" :inert="room.phase === 'ended'"
			@aim="(x, angle) => session.aim(x, angle, clock())" @drop="drop" @land="playTowerSound('land')"
		>
			<template #start>
				<button type="button" class="_button" :class="$style.quit" :aria-label="copy.leaveRoom" :title="copy.leaveRoom" @click="router.push('/hatakyu-tower')"><i class="ti ti-x" aria-hidden="true"></i></button>
			</template>
			<ul :class="$style.turns">
				<li v-for="player in room.players" :key="player.user.id" :class="{ [$style.now]: player.user.id === room.turnUserId, [$style.out]: player.out }">
					<MkAvatar :user="player.user" :class="$style.face"/>
					<MkUserName :user="player.user" :class="$style.turnName"/>
				</li>
			</ul>
			<div :class="$style.call">
				<div role="status">
					<div v-if="noticeText != null">{{ noticeText }}</div>
					<div v-if="turnText != null">{{ turnText }}</div>
				</div>
				<div v-if="turnText != null && state.remainingSec != null" :class="[$style.time, { [$style.hurry]: state.remainingSec <= 5 }]">{{ copyx.secondsLeft({ n: number(state.remainingSec) }) }}</div>
			</div>
		</HataTowerBoard>
		<HataTowerResult v-if="room.phase === 'ended'" :title="winnerText" :pieces="session.highest()">
			<template #detail>
				<span>{{ copyx.roomResult({ n: number(state.placed), height: formatHeight(state.best) }) }}</span>
				<button v-if="materials.length > 0" type="button" class="_textButton" @click="showUsedMaterials(materials)"><i class="ti ti-photo" aria-hidden="true"></i> {{ copy._materials.usedPieces }}</button>
			</template>
			<template #actions>
				<MkButton primary rounded full @click="send('again', null)"><i class="ti ti-refresh" aria-hidden="true"></i> {{ copy.again }}</MkButton>
				<MkButton rounded full @click="router.push('/hatakyu-tower')"><i class="ti ti-door-exit" aria-hidden="true"></i> {{ copy.leaveRoom }}</MkButton>
			</template>
		</HataTowerResult>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import HataTowerBoard from '@/components/hatakyu-tower/HataTowerBoard.vue';
import HataTowerResult from '@/components/hatakyu-tower/HataTowerResult.vue';
import MkButton from '@/components/MkButton.vue';
import number from '@/filters/number.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { useRouter } from '@/router.js';
import { useStream } from '@/stream.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { formatHeight } from '@/utility/hata-tower/format.js';
import { useLeaveConfirm } from '@/utility/hata-tower/leave-confirm.js';
import { roomErrorText } from '@/utility/hata-tower/room-error.js';
import { usedMaterials } from '@/utility/hata-tower/materials.js';
import { createRoomSession } from '@/utility/hata-tower/room-session.js';
import { showUsedMaterials } from '@/utility/hata-tower/show-used-materials.js';
import { playTowerSound, useTowerBgm } from '@/utility/hata-tower/sound.js';
import { misskeyApi } from '@/utility/misskey-api.js';

type Connection = Misskey.IChannelConnection<Misskey.Channels['hataTowerRoom']>;

const props = defineProps<{ code: string }>();

const copy = i18n.ts._hata._games._tower;
const copyx = i18n.tsx._hata._games._tower;
const router = useRouter();
const stream = useStream();
const clock = () => window.performance.now();

const error = ref<string | null>(null);
let connection: Connection | null = null;
/** 部屋に入っている間は番号。入り直しと行き違いになった返事を見分ける */
let entered: string | null = null;
let timer: number | null = null;

const send: Connection['send'] = (type, body) => connection?.send(type, body);
const session = createRoomSession({ meId: $i!.id, send });
const state = session.state;

const room = computed(() => state.room);
const me = computed(() => room.value?.players.find(player => player.user.id === $i!.id));
const isMaterials = computed(() => room.value?.mode === 'materials');
const materials = computed(() => room.value?.phase === 'ended' ? usedMaterials(session.used()) : []);
const isHost = computed(() => room.value?.hostId === $i!.id);
const nameOf = (userId: string | null) => {
	const user = room.value?.players.find(player => player.user.id === userId)?.user;
	return user == null ? '' : user.name || user.username;
};
const startHint = computed(() => {
	const players = room.value?.players ?? [];
	if (players.length < 2) return copy.needPlayers;
	return players.some(player => !player.ready && player.user.id !== room.value?.hostId) ? copy.needReady : null;
});
const turnText = computed(() => {
	const userId = room.value?.turnUserId;
	if (state.falling || room.value?.phase !== 'playing' || userId == null) return null;
	return userId === $i!.id ? copy.yourTurn : copyx.turnOf({ name: nameOf(userId) });
});
const noticeText = computed(() => {
	if (state.notice == null) return null;
	const name = nameOf(state.notice.userId);
	switch (state.notice.reason) {
		case 'fell': return copyx.outFell({ name });
		case 'timeout': return copyx.outTimeout({ name });
		default: return copyx.outLeft({ name });
	}
});
const winnerText = computed(() => room.value?.winnerId === $i!.id ? copy.youWin : copyx.winnerIs({ name: nameOf(room.value?.winnerId ?? null) }));

function drop(x: number, angle: number) {
	session.drop(x, angle, clock());
}

watch(() => state.falling, falling => { if (falling) playTowerSound('drop'); });
watch(() => state.room?.phase, (phase, before) => { if (phase === 'ended' && before === 'playing') playTowerSound('over'); });
useTowerBgm(() => error.value == null && room.value?.phase === 'playing');
watch(() => state.closed, closed => { if (closed) fail(copy.closed); });

function disconnect() {
	connection?.dispose();
	connection = null;
	stream.off('_connected_', recheck);
	if (timer != null) window.clearInterval(timer);
	timer = null;
	entered = null;
}

function fail(text: string) {
	disconnect();
	error.value = text;
}

function connect(code: string) {
	connection?.dispose();
	const channel = connection = stream.useChannel('hataTowerRoom', { code });
	channel.on('room', body => session.receive('room', body, clock()));
	channel.on('pool', body => session.receive('pool', body, clock()));
	channel.on('aim', body => session.receive('aim', body, clock()));
	channel.on('dropped', body => session.receive('dropped', body, clock()));
	channel.on('turn', body => session.receive('turn', body, clock()));
	channel.on('out', body => session.receive('out', body, clock()));
	channel.on('ended', body => session.receive('ended', body, clock()));
	channel.on('closed', () => session.receive('closed', null, clock()));
}

async function enter() {
	if (entered != null) return;
	const code = entered = props.code;
	error.value = null;
	try {
		const joined = await misskeyApi('hata/tower/join-room', { code });
		if (entered !== code) return;
		session.receive('room', joined, clock());
	} catch (err) {
		if (entered === code) fail(roomErrorText(err));
		return;
	}
	connect(code);
	stream.on('_connected_', recheck);
	// 画面を隠している間は描画が止まるので、残り時間と再生はここでも進める
	timer = window.setInterval(() => session.tick(clock()), 250);
}

/** 通信が切れている間に、部屋が無くなったり、いない人として外れたりしていないかを確かめる。外れていれば、入り直したあとのチャンネルでないと受け取れない */
async function recheck() {
	const code = entered;
	if (code == null) return;
	try {
		await misskeyApi('hata/tower/join-room', { code });
		if (entered === code) connect(code);
	} catch (err) {
		// 通信の失敗だけなら、次につながったときに確かめ直す
		if (entered === code && (err as { code?: string } | null)?.code != null) fail(roomErrorText(err));
	}
}

function exit() {
	const code = entered;
	disconnect();
	if (code != null) misskeyApi('hata/tower/leave-room', { code }).catch(() => {}); // 届かなくても、時間がたてば部屋から外れる
}

useLeaveConfirm(router, () => entered != null && room.value?.phase === 'playing' && me.value?.out === false, async () => {
	const { canceled } = await os.confirm({ type: 'warning', title: copy.leaveConfirm, text: copy.leaveConfirmText });
	return !canceled;
});

onMounted(enter);
onActivated(enter);
onDeactivated(exit);
onBeforeUnmount(exit);

definePage(() => ({ title: copy.title, icon: 'ti ti-stack-2' }));
</script>

<style module>
.message {
	display: grid;
	justify-items: center;
	gap: 16px;
	padding: 48px 16px;
	text-align: center;
	word-break: auto-phrase;
	text-wrap: balance;

	p {
		margin: 0;
	}
}

.waiting {
	display: grid;
	gap: 18px;
	word-break: auto-phrase;
	line-break: strict;
}

.code {
	display: grid;
	justify-items: center;
	gap: 4px;
	padding: 14px 0 18px;
	border-block: 1px solid var(--MI_THEME-divider);

	b {
		font-size: 34px;
		line-height: 1.3;
		letter-spacing: 0.2em;
		text-indent: 0.2em;
		font-variant-numeric: tabular-nums;
	}
}

.mode {
	font-weight: 700;
	text-align: center;
}

.people {
	margin: 0;
	padding: 0;
	list-style: none;

	li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 0;
		border-bottom: 1px solid var(--MI_THEME-divider);
	}
}

.avatar {
	flex: none;
	width: 40px;
	height: 40px;
}

.name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.rules {
	margin: 0;
	line-height: 1.7;
	text-wrap: pretty;
}

.hint {
	margin: 0;
	font-size: 0.9em;
	text-align: center;
	text-wrap: pretty;
}

.play {
	position: relative;
	/* --MI-page-bottom-inset は、スマートフォンの UI S が下に浮かべるドックの分。操作のボタンと重ねない */
	height: calc(100cqh - var(--MI-stickyTop, 0px) - var(--MI-stickyBottom, 0px) - var(--MI-page-bottom-inset, 0px));
	min-height: 420px;
	overflow: hidden;
}

.quit {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	border-radius: 12px;
	font-size: 20px;
	color: #143a6b;
	background: #fff8e6;
}

.turns {
	position: absolute;
	z-index: 2;
	top: 68px;
	left: 14px;
	display: grid;
	justify-items: start;
	gap: 6px;
	margin: 0;
	padding: 0;
	list-style: none;
	pointer-events: none;

	li {
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: 128px;
		padding: 3px 10px 3px 3px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 700;
		color: #143a6b;
		background: #fff8e6;
	}

	.now {
		color: #fff;
		background: #143a6b;
	}

	.out {
		opacity: 0.6;
		text-decoration: line-through;
	}
}

.face {
	flex: none;
	width: 28px;
	height: 28px;
}

.turnName {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.call {
	position: absolute;
	z-index: 2;
	left: 50%;
	bottom: calc(84px + env(safe-area-inset-bottom));
	width: max-content;
	max-width: calc(100% - 28px);
	padding: 6px 16px;
	border-radius: 14px;
	font-weight: 700;
	line-height: 1.5;
	text-align: center;
	text-wrap: balance;
	color: #fff;
	background: #143a6b;
	translate: -50%;
	pointer-events: none;

	&:not(:has(div > div, .time)) {
		display: none;
	}
}

.time {
	font-size: 0.9em;
	font-variant-numeric: tabular-nums;
}

.hurry {
	color: #ffd489;
}
</style>
