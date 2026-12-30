<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-if="ready !== 'done'" :class="$style.ready">
	<div v-if="ready === 'failed'" :class="$style.failed" role="alert">
		<span>{{ copy._materials.loadFailed }}</span>
		<MkButton primary rounded @click="start">{{ i18n.ts.retry }}</MkButton>
	</div>
	<MkLoading v-else/>
	<MkButton rounded @click="emit('quit')"><i class="ti ti-arrow-left" aria-hidden="true"></i> {{ copy.backToTop }}</MkButton>
</div>
<HataTowerBoard
	v-else
	:key="round" :frame="frame" :queue="queue" :height="height" :best="Math.max(best, topHeight)" :bestLine="best > 0 ? best : null"
	:canPlay="!falling && result == null" :falling="falling" :remoteAim="null" :reduceMotion="!prefer.s.animation"
	:inert="result != null" @drop="drop" @land="playTowerSound('land')"
>
	<template #start>
		<button type="button" class="_button" :class="$style.quit" :aria-label="copy.quit" :title="copy.quit" @click="quit"><i class="ti ti-x" aria-hidden="true"></i></button>
	</template>
	<template #meter>
		<div :class="$style.lives" role="img" :aria-label="copyx.livesLeft({ n: number(lives) })">
			<i v-for="n in HATA_TOWER.SOLO_LIVES" :key="n" :class="{ [$style.left]: n <= lives }"></i>
		</div>
	</template>
	<div :class="$style.call" role="status">{{ lost > 0 ? copyx.lost({ n: number(lost) }) : '' }}</div>
</HataTowerBoard>
<HataTowerResult v-if="result != null" :title="`${result.isNewBest ? copy.newBest : copy.result} ${formatHeight(result.height)}`" :pieces="result.pieces">
	<template #detail>
		<span>{{ result.isNewBest ? copyx.usedNewBest({ n: number(result.placed) }) : copyx.used({ n: number(result.placed), height: formatHeight(best) }) }}</span>
		<span v-if="$i != null" role="status">{{ sendingText }}</span>
		<button v-if="result.materials.length > 0" type="button" class="_textButton" @click="showUsedMaterials(result.materials)"><i class="ti ti-photo" aria-hidden="true"></i> {{ copy._materials.usedPieces }}</button>
	</template>
	<template #actions>
		<MkButton primary rounded full @click="start"><i class="ti ti-refresh" aria-hidden="true"></i> {{ copy.again }}</MkButton>
		<MkButton v-if="sending === 'failed'" rounded full @click="send"><i class="ti ti-send" aria-hidden="true"></i> {{ copy.resend }}</MkButton>
		<MkButton v-if="$i != null" rounded full :disabled="sharing" @click="share"><i class="ti ti-share" aria-hidden="true"></i> {{ copy.share }}</MkButton>
		<MkButton rounded full @click="emit('quit')"><i class="ti ti-arrow-left" aria-hidden="true"></i> {{ copy.backToTop }}</MkButton>
	</template>
</HataTowerResult>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { HATA_TOWER, HataTower } from 'misskey-bubble-game';
import type { HataTowerMode, HataTowerPiece, HataTowerShape } from 'misskey-bubble-game';
import type { UsedMaterial } from '@/utility/hata-tower/materials.js';
import { url } from '@@/js/config.js';
import HataTowerBoard from '@/components/hatakyu-tower/HataTowerBoard.vue';
import HataTowerResult from '@/components/hatakyu-tower/HataTowerResult.vue';
import MkButton from '@/components/MkButton.vue';
import number from '@/filters/number.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { prefer } from '@/preferences.js';
import { uploadFile } from '@/utility/drive.js';
import { saveLocalBest } from '@/utility/hata-tower/best.js';
import { formatHeight } from '@/utility/hata-tower/format.js';
import { setTowerMaterials, usedMaterials } from '@/utility/hata-tower/materials.js';
import { preloadMaterials } from '@/utility/hata-tower/sprites.js';
import { createShareImage } from '@/utility/hata-tower/share-image.js';
import { showUsedMaterials } from '@/utility/hata-tower/show-used-materials.js';
import { playTowerSound, useTowerBgm } from '@/utility/hata-tower/sound.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const props = defineProps<{ mode: HataTowerMode; best: number }>();
const emit = defineEmits<{
	(ev: 'quit'): void;
	(ev: 'best', height: number): void;
}>();

const copy = i18n.ts._hata._games._tower;
const copyx = i18n.tsx._hata._games._tower;

/** 素材で遊ぶときは、始める前に素材を読み込む */
const ready = ref<'loading' | 'failed' | 'done'>('loading');
const round = ref(0);
const best = ref(props.best);
const topHeight = ref(0);
const height = ref(0);
const queue = shallowRef<readonly string[]>([]);
const lives = ref(0);
const lost = ref(0);
const falling = ref(false);
const result = shallowRef<{ height: number; placed: number; fallen: number; pieces: HataTowerPiece[]; materials: UsedMaterial[]; isNewBest: boolean } | null>(null);
const sending = ref<'sending' | 'done' | 'failed' | 'rejected'>('sending');
const rank = ref<number | null>(null);
const sharing = ref(false);

const sendingText = computed(() => {
	if (sending.value === 'sending') return copy.sending;
	if (sending.value !== 'done') return copy.sendFailed;
	return rank.value == null ? '' : copyx.rankIs({ n: number(rank.value) });
});

let tower: HataTower;
let ticket: Promise<string | null>;
let fallingId: number | null = null;
let highest: HataTowerPiece[] = [];
let last: number | null = null;
let rest = 0;
let used = new Set<string>();
let disposed = false;
onBeforeUnmount(() => { disposed = true; });

async function start() {
	if (props.mode !== 'materials') {
		begin();
		return;
	}
	ready.value = 'loading';
	result.value = null;
	try {
		const pool = await misskeyApi('hata/tower/materials/pool', {});
		if (disposed) return;
		setTowerMaterials(pool);
		void preloadMaterials();
		begin(pool.shapes);
	} catch {
		ready.value = 'failed';
	}
}

function begin(shapes?: HataTowerShape[]) {
	tower = new HataTower({ shapes });
	used = new Set();
	// もらえなくても遊べる。送るときに失敗として扱う
	ticket = $i == null ? Promise.resolve(null) : misskeyApi('hata/tower/start', { mode: props.mode }).then(res => res.ticket, () => null);
	fallingId = null;
	highest = [];
	last = null;
	rest = 0;
	topHeight.value = 0;
	lost.value = 0;
	result.value = null;
	round.value++;
	sync();
	ready.value = 'done';
}

function sync() {
	height.value = tower.height;
	queue.value = tower.queue.slice();
	lives.value = Math.max(0, HATA_TOWER.SOLO_LIVES - tower.fallen);
	falling.value = tower.busy;
}

function drop(x: number, angle: number) {
	if (result.value != null) return;
	const name = tower.queue[0];
	const piece = tower.drop(x, angle);
	if (piece == null) return;
	used.add(name);
	fallingId = piece.id;
	lost.value = 0;
	playTowerSound('drop');
	sync();
}

/** 画面の更新の速さによらず、同じ速さで塔を進める */
function frame(now: number) {
	rest += last == null ? 0 : Math.min(50, now - last);
	last = now;
	while (rest >= HATA_TOWER.STEP_MS && result.value == null) {
		rest -= HATA_TOWER.STEP_MS;
		const settled = tower.step();
		if (settled != null) settle(settled);
	}
	return { pieces: tower.pieces, fallingId };
}

function settle(settled: { lost: number; height: number }) {
	fallingId = null;
	lost.value = settled.lost;
	if (settled.height >= tower.best) highest = tower.pieces;
	topHeight.value = tower.best;
	sync();
	if (tower.fallen >= HATA_TOWER.SOLO_LIVES) finish();
}

function finish() {
	const reached = Math.round(tower.best);
	const isNewBest = reached > best.value;
	result.value = { height: reached, placed: tower.placed, fallen: tower.fallen, pieces: highest, materials: usedMaterials(used), isNewBest };
	playTowerSound('over');
	if (isNewBest) {
		best.value = reached;
		saveLocalBest(props.mode, reached);
		emit('best', reached);
	}
	if ($i != null) send();
}

async function send() {
	const current = result.value;
	if (current == null) return;
	sending.value = 'sending';
	const id = await ticket;
	if (result.value !== current) return;
	if (id == null) {
		sending.value = 'rejected';
		return;
	}
	try {
		const res = await misskeyApi('hata/tower/register', { ticket: id, height: current.height, placed: current.placed, fallen: current.fallen });
		if (result.value !== current) return;
		rank.value = res.rank;
		sending.value = 'done';
	} catch (err) {
		if (result.value !== current) return;
		// サーバーが断った記録は、送り直しても通らない
		const code = (err as { code?: string } | null)?.code;
		sending.value = code === 'INVALID_TICKET' || code === 'IMPLAUSIBLE' ? 'rejected' : 'failed';
	}
}

async function share() {
	const current = result.value;
	if (current == null || sharing.value) return;
	sharing.value = true;
	const upload = createShareImage(current.pieces, current.height)
		.then(blob => uploadFile(blob, { name: `hatakyu-tower-${Date.now()}.png`, folderId: prefer.s.uploadFolder }).filePromise)
		.catch(() => null); // 画像を用意できなければ、文だけで開く
	os.promiseDialog(upload, () => {});
	const file = await upload;
	sharing.value = false;
	os.post({
		initialText: `${(props.mode === 'materials' ? copyx.shareTextMaterials : copyx.shareText)({ height: formatHeight(current.height) })}\n${url}/hatakyu-tower`,
		initialFiles: file == null ? undefined : [file],
		instant: true, // 書きかけの下書きに、文と画像を上書きさせない
	});
}

async function quit() {
	if (tower.placed > 0 || tower.busy) {
		const { canceled } = await os.confirm({ type: 'warning', title: copy.quitConfirm, text: copy.quitConfirmText });
		if (canceled) return;
	}
	emit('quit');
}

start();
useTowerBgm(() => ready.value === 'done' && result.value == null);
</script>

<style module>
.ready {
	display: grid;
	place-content: center;
	justify-items: center;
	gap: 20px;
	height: 100%;
}

.failed {
	display: grid;
	justify-items: center;
	gap: 12px;
	text-align: center;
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

.lives {
	display: flex;
	gap: 4px;
	margin-top: 4px;

	i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		box-shadow: inset 0 0 0 2px currentColor;
	}

	.left {
		background: currentColor;
	}
}

.call {
	position: absolute;
	z-index: 2;
	left: 50%;
	top: 128px;
	padding: 4px 14px;
	border-radius: 999px;
	font-weight: 700;
	color: #143a6b;
	background: #fff8e6;
	translate: -50%;
	pointer-events: none;

	&:empty {
		display: none;
	}
}
</style>
