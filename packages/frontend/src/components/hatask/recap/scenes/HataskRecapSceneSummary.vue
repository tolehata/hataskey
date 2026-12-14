<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="rootEl" class="rc-scene rc-summary" data-tone="base">
	<h2 class="rc-h" data-recap-heading><HataskRecapText :src="S.summary" :values="{ year: String(ctx.year) }" aria-hidden="true"/><span class="rc-sr">{{ headingSr }}</span></h2>
	<div class="rc-mini" aria-hidden="true">
		<div class="rc-mini-head">
			<img v-if="ctx.avatarUrl" class="rc-mini-pic" :src="ctx.avatarUrl" alt="" draggable="false">
			<span v-else class="rc-mini-pic rc-nopic"><i class="ti ti-user"></i></span>
			<div class="rc-mini-name">{{ card.userName }}<small>{{ card.acct }}</small></div>
			<div class="rc-mini-year">{{ card.year }}</div>
		</div>
		<div class="rc-mini-grid">
			<div v-for="cell in card.cells" :key="cell.label"><small>{{ cell.label }}</small><b>{{ cell.value }}<em>{{ cell.unit }}</em></b></div>
		</div>
		<div class="rc-mini-title">
			<small><HataskRecapText :src="S.summaryTitle" :values="{ name: ctx.userName }"/></small>
			<b>{{ card.titleName }}</b>
			<img class="rc-mini-art" :src="ART_URL" alt="" draggable="false">
		</div>
	</div>
	<p class="rc-sr">{{ cardSr }}</p>
	<div class="rc-actions">
		<div class="rc-actions-row">
			<button type="button" class="rc-primary" data-act="post" :disabled="posting" @click="post">
				<i :class="posting ? 'ti ti-loader-2 rc-spin' : 'ti ti-photo'" aria-hidden="true"></i><span>{{ posting ? T.making : T.post }}</span>
			</button>
			<div class="rc-capsule">
				<button type="button" data-act="save" :aria-label="T.save" :title="T.save" @click="save"><i class="ti ti-download" aria-hidden="true"></i></button>
				<hr aria-hidden="true">
				<button type="button" data-act="replay" :aria-label="T.replay" :title="T.replay" @click="emit('replay')"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
				<hr aria-hidden="true">
				<button type="button" data-act="remake" :aria-label="T.remake" :title="T.remake" @click="emit('remake')"><i class="ti ti-refresh" aria-hidden="true"></i></button>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import HataskRecapText from '../HataskRecapText.vue';
import type { HataskRecapSceneContext } from './index.js';
import type { HataskRecapTimeline } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapRise } from '@/utility/hatask-recap-timeline.js';
import { hataskRecapTitle } from '@/utility/hatask-recap.js';
import { hataskRecapCardModel, hataskRecapCardPalette, renderHataskRecapCard } from '@/utility/hatask-recap-card.js';
import type * as HataskRecapShare from '@/utility/hatask-recap-share.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import number from '@/filters/number.js';
import { i18n } from '@/i18n.js';

// まとめ（モックの SCENES の summary と miniCard）。見出し・小さなカード・操作のボタンを出す。自分では進まない（長さ 0）。
// - カードは共有の画像と同じ並びで、中身も同じ型（hataskRecapCardModel）から出す：アバター・名前・acct・年、ノートとログインの 2 つ、称号の帯。
//   よく使った絵文字と、Hataskey の機能の項目（ToDo・お気に入りの機能・花・しずく）は、カードにも画像にも入れない。
// - 「画像にして投稿」は、作る間ボタンを止めて「作っています」を出し、描いた画像をドライブに上げてから投稿欄を開く。
//   描けなかったら toast で知らせる。上げるのに失敗したら知らせは drive が出すので、ここでは出さない。どちらでもボタンは戻す。
//   作る途中で場面が外れたら（最初から・作り直す・閉じる）、上げるのを止め、投稿欄もボタンも知らせも触らない。
// - 「保存」は同じ画像を端末に落とし、できたか、描けなかったかを toast で知らせる。
// - 止めたとき以外の失敗は console.error に残す。
// - 「最初から」「作り直す」は、リールに伝えるだけ（replay で最初の場面へ、remake でリールを閉じて作り直す流れへ）。
// - 読み上げは、見出しの一文（見出しの中の .rc-sr）とカードの一文（.rc-sr）。見える字は同じことなので隠す。
// - os.js と共有の道具（ドライブ・投稿欄）は大きな部品を読み込むので、場面の表（scenes/index.ts）を読むだけの所に持ち込まず、押したときに読む。
const props = defineProps<{
	ctx: HataskRecapSceneContext;
	tl: HataskRecapTimeline;
}>();

const emit = defineEmits<{
	(ev: 'replay'): void;
	(ev: 'remake'): void;
}>();

// 称号の帯に添えるハタキュ（テーマに関わらず同じ絵。共有の画像にも描く）
const ART_URL = hatakyuAssetUrl('heartHands');

// 訳は字だけの写しで持つ（開発の build の訳は Proxy で、テンプレートから読むと知らない鍵の警告が出る）
const S = { ...i18n.ts._hata._hatask._recap._scenes };
const T = { ...i18n.ts._hata._hatask._recap._summary };
const UNITS = { ...i18n.ts._hata._hatask._recap._units };
const TITLES = { ...i18n.ts._hata._hatask._recap._titles };

const titleName = computed(() => TITLES[hataskRecapTitle(props.ctx.recap.personal.title).id].name);

const card = computed(() => hataskRecapCardModel({
	recap: props.ctx.recap,
	serverName: props.ctx.serverName,
	host: props.ctx.host,
	userName: props.ctx.userName,
	// ctx の acct は「@username」。型は username を受け取って「@」を付け直す
	username: props.ctx.acct.replace(/^@/, ''),
	themeId: props.ctx.theme,
	labels: { notes: T.notes, login: T.login, title: T.title, notesUnit: UNITS.notes, loginUnit: UNITS.days, titleName: titleName.value },
}));

const headingSr = computed(() => i18n.tsx._hata._hatask._recap._a11y.summary({ year: props.ctx.year }));
const cardSr = computed(() => i18n.tsx._hata._hatask._recap._a11y.summaryCard({
	name: props.ctx.userName,
	acct: props.ctx.acct,
	notes: number(props.ctx.recap.personal.notes.total),
	login: number(props.ctx.recap.personal.login.days),
	title: titleName.value,
}));

const rootEl = ref<HTMLElement | null>(null);
// 作っている間の印（場面ごとに持つので、外して次に開いたまとめのボタンは止まっていない）
const posting = ref(false);
let saving = false;
// 投稿を作っている間だけある。場面が外れるときに止める
let postAbort: AbortController | null = null;

type PostOutcome = 'done' | 'renderFailed' | 'uploadFailed' | 'aborted';

/** 共有の画像を描く。色はリールの根（テーマの --hl-* が入っている所）から読む。 */
function renderCard(): Promise<Blob> {
	const root = rootEl.value;
	if (!root) return Promise.reject(new Error('summary scene is not mounted'));
	const palette = hataskRecapCardPalette(root.closest('.hataskRecap') ?? root);
	return renderHataskRecapCard(card.value, palette, { avatarUrl: props.ctx.avatarUrl, artUrl: ART_URL });
}

async function toast(text: string): Promise<void> {
	const os = await import('@/os.js');
	os.toast(text);
}

/** 描いて、上げて、投稿欄を開く。描く失敗と上げる失敗と止めたことを分けて返す（投げない）。 */
async function shareCard(signal: AbortSignal): Promise<PostOutcome> {
	let blob: Blob;
	let share: typeof HataskRecapShare;
	try {
		[blob, share] = await Promise.all([renderCard(), import('@/utility/hatask-recap-share.js')]);
	} catch (err) {
		if (signal.aborted) return 'aborted';
		console.error('Failed to render the Recap card', err);
		return 'renderFailed';
	}
	try {
		await share.shareHataskRecapCard({ blob, year: props.ctx.year, serverName: props.ctx.serverName, signal });
		return 'done';
	} catch (err) {
		if (signal.aborted || err instanceof share.UploadAbortedError) return 'aborted';
		console.error('Failed to share the Recap card', err);
		return 'uploadFailed';
	}
}

async function post(): Promise<void> {
	if (posting.value) return;
	const controller = new AbortController();
	postAbort = controller;
	posting.value = true;
	const outcome = await shareCard(controller.signal);
	// 場面が外れて止めた後は、ボタンにも知らせにも触らない
	if (controller.signal.aborted) return;
	postAbort = null;
	posting.value = false;
	if (outcome === 'renderFailed') await toast(T.failed);
}

async function save(): Promise<void> {
	if (saving) return;
	saving = true;
	let ok = false;
	try {
		const [blob, share] = await Promise.all([renderCard(), import('@/utility/hatask-recap-share.js')]);
		share.saveHataskRecapCard({ blob, year: props.ctx.year });
		ok = true;
	} catch (err) {
		console.error('Failed to save the Recap card', err);
	}
	saving = false;
	await toast(ok ? T.saved : T.failed);
}

onMounted(() => {
	const root = rootEl.value;
	if (!root) return;
	const tl = props.tl;
	hataskRecapRise(tl, root.querySelector('.rc-h'), 100);
	tl.anim(root.querySelector('.rc-mini'), [{ opacity: 0, transform: 'translateY(6cqh) scale(.96)' }, { opacity: 1, transform: 'none' }], { dur: 760, delay: 350 });
	root.querySelectorAll('.rc-mini-grid > div').forEach((d, i) => hataskRecapRise(tl, d, 700 + i * 70, '1.5cqh'));
	hataskRecapRise(tl, root.querySelector('.rc-mini-title'), 1200, '1.5cqh');
	hataskRecapRise(tl, root.querySelector('.rc-actions'), 1300, '2cqh');
});

onBeforeUnmount(() => {
	postAbort?.abort();
	postAbort = null;
});
</script>
