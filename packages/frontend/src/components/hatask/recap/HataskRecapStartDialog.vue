<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<HataNoticeFrame ref="frame" :layout="layout" :label="heading" :theme="theme" :width="460" :closeLabel="i18n.ts._hata._hatask._recap.close" @dismiss="close" @closed="emit('closed')">
	<div :class="$style.body" :data-layout="layout" :data-family="family" :data-reduced="reduced || undefined">
		<img :class="$style.art" :src="hatakyuAssetUrl('waving')" alt="" decoding="async" draggable="false">
		<h2 ref="headingEl" :class="$style.title" tabindex="-1">{{ heading }}</h2>
		<p :class="$style.lead"><HataskRecapText :src="lead" :values="{ server: serverName }"/></p>
		<template v-if="form === 'making'">
			<ul :class="$style.steps">
				<li v-for="(state, i) in steps" :key="i" :class="$style.step" :data-state="state" :aria-current="state === 'doing' ? 'step' : undefined">
					<i :class="[state === 'done' ? 'ti ti-check' : 'ti ti-loader-2', state === 'doing' ? $style.spin : undefined]" aria-hidden="true"></i>
					<HataskRecapText :src="stepLabels[i]" :values="{ server: serverName }"/>
				</li>
			</ul>
			<div :class="$style.actions">
				<button type="button" :class="[$style.button, $style.secondary]" data-act="later" @click="close">{{ copy.later }}</button>
			</div>
		</template>
		<template v-else>
			<dl :class="$style.rows">
				<template v-if="form === 'make'">
					<div :class="$style.row"><dt>{{ copy.canMake }}</dt><dd><span :class="$style.pill">{{ timesLeft }}</span></dd></div>
					<div v-if="periodText != null" :class="$style.row"><dt>{{ copy.period }}</dt><dd :class="$style.val">{{ periodText }}</dd></div>
				</template>
				<template v-else>
					<div v-if="madeAtText != null" :class="$style.row"><dt>{{ copy.madeAt }}</dt><dd :class="$style.val">{{ madeAtText }}</dd></div>
					<div :class="$style.row"><dt>{{ copy.canRemake }}</dt><dd><span :class="$style.pill">{{ timesLeft }}</span></dd></div>
				</template>
			</dl>
			<p v-if="error != null" :class="$style.error" role="alert"><i class="ti ti-alert-circle" aria-hidden="true"></i>{{ error }}</p>
			<div :class="$style.actions">
				<template v-if="form === 'make'">
					<button type="button" :class="[$style.button, $style.secondary]" data-act="later" @click="close">{{ copy.later }}</button>
					<button type="button" :class="[$style.button, $style.primary]" data-act="make" :disabled="current.remaining <= 0" @click="make">{{ copy.make }}</button>
				</template>
				<template v-else>
					<button type="button" :class="[$style.button, $style.secondary]" data-act="later" @click="close">{{ copy.later }}</button>
					<button type="button" :class="[$style.button, $style.secondary]" data-act="remake" :disabled="current.remaining <= 0" @click="remake"><i class="ti ti-refresh" aria-hidden="true"></i>{{ copy.remake }}</button>
					<button type="button" :class="[$style.button, $style.primary]" data-act="view" @click="view">{{ copy.view }}</button>
				</template>
			</div>
		</template>
	</div>
</HataNoticeFrame>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import HataskRecapText from './HataskRecapText.vue';
import { hataskRecapMonthDay } from './scenes/hatask-recap-format.js';
import HataNoticeFrame from '@/components/hata-notice/HataNoticeFrame.vue';
import { HATA_LOOK_FAMILIES } from '@/utility/hata-look.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataNoticeReducedMotion } from '@/utility/hata-notice.js';
import { hataskRecapPeriod, hataskRecapZoned } from '@/utility/hatask-recap.js';
import type { HataskRecapResult, HataskRecapStatus } from '@/utility/hatask-recap.js';
import { createHataskRecap, hataskRecapCreating, hataskRecapErrorKind, hataskRecapStatus } from '@/utility/hatask-recap-status.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import { i18n } from '@/i18n.js';

// Hatask Recap のはじめの窓（お知らせの窓の HataNoticeFrame の中に組む）。見た目と字はモックの start・making のまま。
// 形は 3 つ：作る（作ったことが無いか、mode が make）・作った後・作る間。作り直すは「作る」の形に移るだけで、すぐには作らない。
// - 作る間は 4 つの手順を時刻で進める。作るのが終わり、4 つが済んだら made を出して閉じる。
//   最後の手順は、作り終わるまで「している」のまま（作るのに時間がかかるときに、済んだと見せない）。
// - 失敗したら字を出し、読み直した状態（createHataskRecap が決まる前に読み直す）で「作った後」か「作る」の形に戻る。回数は自分で減らさない。
// - 閉じても作るのは止めない（Promise は hatask-recap-status にある）。閉じた後や外した後は、何も出さない。
// - 作っている途中に開き直したら、初めから作る間の形で開き、その作るに乗る（2 回目を作らない）。
// - 「作る」「作った後」の形の間に状態が読み直されたら、回数と形を新しい値にする。
// 根にコメントを置くとフラグメントになるので、説明はここに書く。
const props = defineProps<{
	status: HataskRecapStatus;
	theme: HataLookTheme;
	motion: boolean;
	layout: 'dialog' | 'sheet';
	mode: 'auto' | 'make';
	serverName: string;
}>();

const emit = defineEmits<{
	(ev: 'view'): void;
	(ev: 'made', result: HataskRecapResult): void;
	(ev: 'closed'): void;
}>();

// 手順の時刻（モックの making のまま）。i 番目は i × 520ms で「している」、その 480ms 後に「済んだ」。4 つ目が済んで 540ms おいて made
const STEP_MS = 520;
const STEP_DONE_MS = 480;
const FINISH_MS = 540;

const copy = i18n.ts._hata._hatask._recap._start;
const copyX = i18n.tsx._hata._hatask._recap._start;
const stepLabels = [copy.step1, copy.step2, copy.step3, copy.step4];

type Form = 'make' | 'made' | 'making';
type StepState = 'wait' | 'doing' | 'done';

const frame = ref<InstanceType<typeof HataNoticeFrame> | null>(null);
const headingEl = ref<HTMLElement | null>(null);
const current = shallowRef<HataskRecapStatus>(props.status);
// 作っている途中（作る間に閉じて開き直したとき）なら、初めから「作る間」の形で開く（下の follow で、その作るに乗る）
const joining = hataskRecapCreating();
// 作った Recap があっても、mode が make で回数が残っているときだけ「作る」で開く（残り 0 で作るの形だと、押せない「つくる」しか無い行き止まりになる）
const form = ref<Form>(joining ? 'making' : props.status.createdAt == null || (props.mode === 'make' && props.status.remaining > 0) ? 'make' : 'made');
const steps = ref<StepState[]>(stepLabels.map(() => 'wait'));
const error = ref<string | null>(null);

const family = computed(() => HATA_LOOK_FAMILIES.find(f => f.themes.includes(props.theme))?.id);
const reduced = computed(() => !props.motion || hataNoticeReducedMotion());

const year = computed(() => current.value.year ?? '');
const heading = computed(() => {
	if (form.value === 'making') return copy.makingTitle;
	return form.value === 'made' ? copyX.madeTitle({ year: year.value }) : copyX.title({ year: year.value });
});
const lead = computed(() => {
	if (form.value === 'making') return copy.makingLead;
	return form.value === 'made' ? copy.madeLead : copy.lead;
});
const timesLeft = computed(() => copyX.timesLeft({ n: current.value.remaining }));
// 使える期間。終わりは含まないので、前の日まで（hataskRecapPeriod が 1 ミリ秒前を読む）
const periodText = computed(() => {
	const p = hataskRecapPeriod(current.value);
	if (p == null) return null;
	return copyX.periodValue({ start: hataskRecapMonthDay(p.start.month, p.start.day), end: hataskRecapMonthDay(p.end.month, p.end.day) });
});
// 作った日と時刻（Asia/Tokyo）。つなぎ方は訳に持たせる
const madeAtText = computed(() => {
	const at = current.value.createdAt;
	if (at == null) return null;
	const z = hataskRecapZoned(at);
	return copyX.madeAtValue({ date: hataskRecapMonthDay(z.month, z.day), time: `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}` });
});

const timers = new Set<number>();
let closing = false;
let disposed = false;

function later(ms: number, fn: () => void): void {
	const id = window.setTimeout(() => {
		timers.delete(id);
		fn();
	}, ms);
	timers.add(id);
}

function clearTimers(): void {
	for (const id of timers) window.clearTimeout(id);
	timers.clear();
}

function setForm(next: Form): void {
	form.value = next;
	// 押したボタンが消えるので、焦点を見出しへ移す（焦点が窓の外へ落ちて Esc が効かなくならないように）
	void nextTick(() => headingEl.value?.focus({ preventScroll: true }));
}

function close(): void {
	if (closing) return;
	closing = true;
	clearTimers();
	void frame.value?.leave();
}

function view(): void {
	if (closing || form.value !== 'made') return;
	emit('view');
	close();
}

function remake(): void {
	if (closing || form.value !== 'made' || current.value.remaining <= 0) return;
	error.value = null;
	setForm('make');
}

function make(): void {
	if (closing || form.value !== 'make' || current.value.remaining <= 0) return;
	setForm('making');
	follow(createHataskRecap());
}

/**
 * 作るのに乗って、4 つの手順を時刻で進める。作るのが終わり、4 つが済んだら made を出して閉じる。
 * 押して作り始めたときにも、作っている途中の Promise に乗るとき（開き直したとき）にも使う。
 */
function follow(making: Promise<HataskRecapResult>): void {
	error.value = null;
	steps.value = stepLabels.map(() => 'wait');

	const last = stepLabels.length - 1;
	let result: HataskRecapResult | null = null;
	let lastTimeUp = false;
	// 最後の手順は、時刻が来て、作り終わってから済ませる
	const settle = () => {
		if (!lastTimeUp || result == null) return;
		const made = result;
		steps.value[last] = 'done';
		later(FINISH_MS, () => {
			emit('made', made);
			close();
		});
	};
	stepLabels.forEach((_, i) => {
		later(i * STEP_MS, () => { steps.value[i] = 'doing'; });
		later(i * STEP_MS + STEP_DONE_MS, () => {
			if (i < last) {
				steps.value[i] = 'done';
			} else {
				lastTimeUp = true;
				settle();
			}
		});
	});

	making.then(r => {
		if (closing || disposed) return;
		result = r;
		settle();
	}, (err: unknown) => {
		if (closing || disposed) return;
		fail(err);
	});
}

function fail(err: unknown): void {
	clearTimers();
	const kind = hataskRecapErrorKind(err);
	if (kind == null) console.error('Failed to make the Recap', err);
	error.value = kind === 'limitReached' ? copy.limitReached : kind === 'notActive' ? copy.notActive : copy.failed;
	// 作るのが決まる前に読み直した状態（読み直せなければ前の値）で戻る
	const fresh = hataskRecapStatus.value ?? current.value;
	current.value = fresh;
	setForm(fresh.createdAt != null ? 'made' : 'make');
}

// 「作る」「作った後」の形の間に状態が読み直されたら（前の窓で作っていたものができたときなど）、回数はそこから出す。
// 作った日が変わったら「作った後」の形へ移す（作り直すから開いた mode が make の窓は、形を変えない）。
// 作る間は見ない（終わったら fail か made が、読み直した状態を使う）
watch(hataskRecapStatus, s => {
	if (s == null || closing || form.value === 'making') return;
	const before = current.value.createdAt;
	current.value = s;
	if (s.createdAt != null && s.createdAt !== before && props.mode !== 'make' && form.value !== 'made') {
		error.value = null;
		setForm('made');
	}
});

if (joining) follow(createHataskRecap());

onBeforeUnmount(() => {
	disposed = true;
	clearTimers();
});
</script>

<style lang="scss" module>
.body {
	--rc-ease: cubic-bezier(.2, .75, .2, 1);
	--rc-head: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	text-align: center;
	-webkit-font-smoothing: antialiased;
}

// ハタキュ系統のテーマは、見出しを丸ゴシックにする（Zen Maru Gothic は 700・900 しか無いので、見出しとボタンは 700）
.body[data-family='hatakyu'] {
	--rc-head: 'Zen Maru Gothic', 'Zen Kaku Gothic New', sans-serif;
}

// 窓の下の余白を、モックの 24px にそろえる（枠の窓は下が 14px）
.body[data-layout='dialog'] {
	padding-bottom: 10px;
}

.art {
	display: block;
	width: 104px;
	height: auto;
	margin: -2px auto 6px;
}

.title {
	margin: 4px 0 0;
	font-family: var(--rc-head);
	font-size: 20px;
	line-height: 1.4;
	font-weight: 700;
	text-wrap: balance;

	// 焦点は読み上げのためだけに移す。枠は出さない
	&:focus {
		outline: none;
	}
}

.lead {
	margin: 8px 0 0;
	font-size: 15px;
	line-height: 1.8;
	color: var(--hl-sub);
	text-wrap: balance;
}

// ---------- 行の表（左揃え） ----------
.rows {
	margin: 16px 0 0;
	padding: 4px 14px;
	border-radius: 16px;
	background: var(--hl-panel2);
	text-align: left;
}

.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	min-height: 46px;
	font-size: 13px;
	font-weight: 700;

	& + & {
		border-top: 1px solid var(--hl-line);
	}

	> dt,
	> dd {
		margin: 0;
	}
}

.val {
	font-weight: 500;
	color: var(--hl-sub);
}

.pill {
	display: inline-flex;
	align-items: center;
	height: 24px;
	padding: 0 10px;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-size: 11px;
	font-weight: 700;
	white-space: nowrap;
}

.error {
	margin: 14px 0 0;
	font-size: 13px;
	font-weight: 700;
	line-height: 1.7;
	color: var(--hl-text);
	text-wrap: pretty;

	> i {
		margin-right: 4px;
		color: var(--hl-accent);
		vertical-align: -1px;
	}
}

// ---------- ボタン ----------
.actions {
	display: flex;
	justify-content: center;
	gap: 10px;
	margin-top: 20px;
}

.body[data-layout='sheet'] .actions {
	flex-direction: column-reverse;

	> .button {
		width: 100%;
		height: 52px;
	}
}

.button {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 48px;
	padding: 0 22px;
	border: 0;
	border-radius: 999px;
	font: 700 15px var(--rc-head);
	white-space: nowrap;
	cursor: pointer;
	transition: transform .18s var(--rc-ease), opacity .2s;

	&:active {
		transform: scale(.96);
	}

	&:focus-visible {
		outline: 2px solid var(--hl-accent);
		outline-offset: 2px;
	}

	&[disabled] {
		opacity: .7;
		cursor: default;
	}

	&[disabled]:active {
		transform: none;
	}
}

.secondary {
	gap: 6px;
	background: var(--hl-panel2);
	color: var(--hl-text);
}

.primary {
	gap: 8px;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
}

// ---------- 作る間の手順（左揃え） ----------
.steps {
	list-style: none;
	margin: 16px auto 0;
	padding: 0;
	width: fit-content;
	display: flex;
	flex-direction: column;
	gap: 10px;
	text-align: left;
}

.step {
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 14px;
	color: var(--hl-muted);
	transition: color .2s;

	> i {
		flex: none;
		width: 22px;
		height: 22px;
		display: grid;
		place-items: center;
		border-radius: 999px;
		font-size: 15px;
	}

	&[data-state='doing'],
	&[data-state='done'] {
		color: var(--hl-text);
	}

	&[data-state='done'] > i {
		background: var(--hl-accent);
		color: var(--hl-on-accent);
	}
}

// 作っている間の絵を回す（動きを減らす人には回さない。字の「数えています…」が伝える）
.spin {
	animation: hataskRecapStartSpin .9s linear infinite;
}

@keyframes hataskRecapStartSpin {
	to {
		transform: rotate(360deg);
	}
}

// 動きを減らす人（Hatask の「動き」を切った人か、prefers-reduced-motion）には、何も動かさない。手順の時刻はそのまま
.body[data-reduced] {
	.spin {
		animation: none;
	}

	.step,
	.button {
		transition: none;
	}

	.button:active {
		transform: none;
	}
}
</style>

<style lang="scss">
@use "../hatask-fonts.scss";
</style>
