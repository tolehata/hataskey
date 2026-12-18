<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes 新ホームの Timeline。ホーム／ローカル／ソーシャル／グローバルを切り替える。
ノートの表示・続きの読み込み・リアルタイムの新着は UI S のデッキ用タイムライン（Hk3DeckTimeline）を、
PC の投稿欄は UI S の投稿欄（Hk3Composer）をそのまま使う。色は親が渡す UI S の変数（utility/hata-hk3-bridge.ts）。
-->
<template>
<div :class="$style.root" :data-layout="layout">
	<!-- 段階⑥（キャンバス MergedPC）：見出しの「Timeline」の文字を外し、左に自分のアイコン（丸枠。押すとカラムの中でプロフィール）、
	     種類の切り替えは真ん中、更新は＋の左。種類のアイコンは通常のタイムラインと同じ -->
	<div :class="$style.head">
		<button v-if="layout === 'desktop' && $i" type="button" :class="[$style.me, $style.press]" :aria-label="tlCopy.myProfile" :title="tlCopy.profile" @click="profile = { acct: null }"><img v-if="$i.avatarUrl" :class="$style.meImg" :src="$i.avatarUrl" alt="" decoding="async"><i v-else class="ti ti-user" aria-hidden="true"></i></button>
		<div :class="$style.kindsWrap">
			<div role="group" :aria-label="tlCopy.timelineType" :class="$style.kinds">
				<span :class="$style.kindPill" :style="{ transform: `translateX(calc(${pillIndex} * var(--kind-w, 34px)))` }" aria-hidden="true"></span>
				<button v-for="item in HATA_TIMELINES" :key="item.id" type="button" :class="$style.kind" :aria-label="item.label" :title="item.label" :aria-pressed="src === item.id" @click="pickBasic(item.id)"><i :class="basicTimelineIconClass(item.id)" aria-hidden="true"></i></button>
				<!-- 旗鯖fork(2026-11-19 利用者の指示): リスト・アンテナ・チャンネルは5つ目のボタンから、カラムの中に開く一覧で選ぶ -->
				<button type="button" :class="$style.kind" :aria-label="extraButtonLabel" :title="extraButtonLabel" :aria-pressed="isExtra" :aria-expanded="kindPanelOpen" :aria-controls="kindPanelId" data-kind-more @click="toggleKindPanel"><i :class="isExtra ? currentIcon : 'ti ti-dots'" aria-hidden="true"></i></button>
			</div>
			<!-- 旗鯖fork(2026-11-19 利用者の指示): 欄が細い（340px 未満）ときは、並んだボタンの代わりにプルダウン。ポップアップではなく、カラムの中に一覧がなめらかに開く -->
			<button v-if="layout === 'desktop'" type="button" :class="[$style.kindSelect, $style.press]" :aria-expanded="kindPanelOpen" :aria-controls="kindPanelId" :aria-label="tlCopyX.timelineTypeIs({ currentLabel })" :title="currentLabel" data-kind-select @click="toggleKindPanel"><i :class="currentIcon" aria-hidden="true"></i><span>{{ currentLabel }}</span><i class="ti ti-chevron-down" :class="$style.kindChevron" :data-open="kindPanelOpen" aria-hidden="true"></i></button>
		</div>
		<button type="button" :class="[$style.iconButton, $style.press]" :aria-label="tlCopy.refreshTimeline" :title="tlCopy.refresh" :disabled="reloading" @click="reload"><svg :class="$style.spin" :data-spinning="reloading" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg></button>
		<button v-if="layout === 'desktop'" type="button" :class="[$style.compose, $style.press]" :data-open="composeOpen" :aria-label="tlCopy.post" :title="tlCopy.post" :aria-expanded="composeOpen" @click="toggleCompose"><svg :class="$style.plus" :data-open="composeOpen" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
	</div>
	<div :id="kindPanelId" :class="$style.collapse" :data-open="kindPanelOpen" :inert="!kindPanelOpen" data-kind-panel>
		<div>
			<div :class="$style.kindPanel" role="group" :aria-label="tlCopy.chooseTimeline" @keydown.esc.stop="closeKindPanel">
				<div :class="$style.kindPanelBasics">
					<button v-for="item in HATA_TIMELINES" :key="item.id" type="button" :class="[$style.kindRow, $style.press]" :aria-pressed="src === item.id" @click="pickBasic(item.id)"><i :class="basicTimelineIconClass(item.id)" aria-hidden="true"></i><span>{{ item.label }}</span></button>
				</div>
				<section v-for="group in extraGroups" :key="group.kind" :class="$style.kindGroup" :aria-label="group.label">
					<!-- 旗鯖fork(2026-11-26 利用者の指摘): 無いときは「〇〇はまだありません」の文ではなく、見出しの右の数を 0 にする（ある種類も同じ所に数を出す） -->
					<h3><i :class="group.icon" aria-hidden="true"></i>{{ group.label }}<span v-if="extraState === 'ready'" :class="$style.kindCount" data-kind-count>{{ group.items.length }}</span></h3>
					<p v-if="extraState === 'loading'" :class="$style.kindNote" role="status">{{ tlCopy.loading }}</p>
					<p v-else-if="extraState === 'error'" :class="$style.kindNote" role="alert">{{ tlCopy.couldNotLoad }}<button type="button" @click="loadExtras(true)">{{ tlCopy.retry }}</button></p>
					<button v-for="item in group.items" :key="item.id" type="button" :class="[$style.kindRow, $style.press]" :aria-pressed="src === group.kind && target?.id === item.id" @click="pickExtra(group.kind, item)"><i :class="group.icon" aria-hidden="true"></i><span>{{ item.name }}</span></button>
				</section>
			</div>
		</div>
	</div>
	<div v-if="layout === 'desktop'" :class="$style.collapse" :data-open="composeOpen" :inert="!composeOpen">
		<div>
			<div :class="$style.composer"><Hk3Composer ref="composerRef" compact deck menuPlacement="down" draftId="hatagoes:composer:desktop" @posted="composeOpen = false"/></div>
		</div>
	</div>
	<!-- 段階⑥：左右のスワイプで種類を切り替える（本体の「横スワイプ」の設定に従う） -->
	<div :class="$style.body" @pointerdown="swipeStart" @pointerup="swipeEnd" @pointercancel="cancelSwipe">
		<Hk3DeckTimeline ref="timelineRef" :key="`${src}:${target?.id ?? ''}`" :src="src" :list="src === 'list' ? target?.id : undefined" :antenna="src === 'antenna' ? target?.id : undefined" :channel="src === 'channel' ? target?.id : undefined"/>
	</div>
	<button v-if="layout === 'desktop'" type="button" :class="[$style.open, $style.press]" @click="emit('navigate', '/')">Open Timeline</button>
	<!-- 段階⑥：プロフィールはカラムの中で開く。ほかの人の名前・アイコンを押したときも同じ（左上の ← で Timeline へ） -->
	<HatagoesProfilePanel v-if="profile" :acct="profile.acct" :selfId="$i?.id ?? null" @close="profile = null" @navigate="path => emit('navigate', path)"/>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, provide, ref, useId } from 'vue';
import type { PostFormProps } from '@/types/post-form.js';
import type { HataTodayWindowLayout } from '@/utility/hata-look.js';
import Hk3Composer from '@/components/hataskey3/Hk3Composer.vue';
import Hk3DeckTimeline from '@/components/hataskey3/Hk3DeckTimeline.vue';
import HatagoesProfilePanel from '@/components/hatagoes/HatagoesProfilePanel.vue';
import { basicTimelineIconClass } from '@/timelines.js';
import { DI } from '@/di.js';
import { $i } from '@/i.js';
import { horizontalSwipeEnabled } from '@/utility/horizontal-swipe-preference.js';
import { useRouter } from '@/router.js';
import type { Router } from '@/router.js';
import { hataProfileAcctFromPath } from '@/utility/hatask-home-layout.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const tlCopy = i18n.ts._hata._hatask._timelineCard;
const tlCopyX = i18n.tsx._hata._hatask._timelineCard;

export type HataTimelineBasicSrc = 'home' | 'local' | 'social' | 'global';
export type HataTimelineExtraSrc = 'list' | 'antenna' | 'channel';
export type HataTimelineSrc = HataTimelineBasicSrc | HataTimelineExtraSrc;
type ExtraItem = { id: string; name: string };

const props = withDefaults(defineProps<{ layout?: HataTodayWindowLayout }>(), { layout: 'desktop' });
const emit = defineEmits<{ navigate: [path: string] }>();

const HATA_TIMELINES: readonly { id: HataTimelineBasicSrc; label: string }[] = [
	{ id: 'home', label: tlCopy.home },
	{ id: 'local', label: tlCopy.local },
	{ id: 'social', label: tlCopy.social },
	{ id: 'global', label: tlCopy.global },
];

const EXTRA_META: Record<HataTimelineExtraSrc, { label: string; icon: string }> = {
	list: { label: tlCopy.list, icon: 'ti ti-list' },
	antenna: { label: tlCopy.antenna, icon: 'ti ti-antenna' },
	channel: { label: tlCopy.channel, icon: 'ti ti-device-tv' },
};

const src = ref<HataTimelineSrc>('home');
const target = ref<ExtraItem | null>(null);
const isExtra = computed(() => src.value === 'list' || src.value === 'antenna' || src.value === 'channel');
const pillIndex = computed(() => isExtra.value ? HATA_TIMELINES.length : Math.max(0, HATA_TIMELINES.findIndex(item => item.id === src.value)));
const currentLabel = computed(() => isExtra.value ? target.value?.name ?? EXTRA_META[src.value as HataTimelineExtraSrc].label : HATA_TIMELINES.find(item => item.id === src.value)?.label ?? tlCopy.home);
const currentIcon = computed(() => isExtra.value ? EXTRA_META[src.value as HataTimelineExtraSrc].icon : basicTimelineIconClass(src.value as HataTimelineBasicSrc));
const extraButtonLabel = computed(() => isExtra.value ? tlCopyX.extraSelected({ kind: EXTRA_META[src.value as HataTimelineExtraSrc].label, name: currentLabel.value }) : tlCopy.extras);

// 旗鯖fork(2026-11-19 利用者の指示): 種類の一覧はポップアップではなく、カラムの中に開く（見出しのすぐ下。投稿欄と同じ開き方）
const kindPanelId = useId();
const kindPanelOpen = ref(false);
const extraState = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
const extras = ref<Record<HataTimelineExtraSrc, ExtraItem[]>>({ list: [], antenna: [], channel: [] });
const extraGroups = computed(() => (['list', 'antenna', 'channel'] as const).map(kind => ({ kind, ...EXTRA_META[kind], items: extras.value[kind] })));

async function loadExtras(force = false): Promise<void> {
	if (extraState.value === 'loading' || (extraState.value === 'ready' && !force)) return;
	extraState.value = 'loading';
	try {
		const [lists, antennas, followed, favorites] = await Promise.all([
			misskeyApi('users/lists/list', {}),
			misskeyApi('antennas/list', {}),
			misskeyApi('channels/followed', { limit: 30 }),
			misskeyApi('channels/my-favorites', {}),
		]);
		const channels = new Map<string, ExtraItem>();
		for (const channel of [...favorites, ...followed]) if (!channels.has(channel.id)) channels.set(channel.id, { id: channel.id, name: channel.name });
		extras.value = {
			list: lists.map(list => ({ id: list.id, name: list.name })),
			antenna: antennas.map(antenna => ({ id: antenna.id, name: antenna.name })),
			channel: [...channels.values()],
		};
		extraState.value = 'ready';
	} catch {
		extraState.value = 'error';
	}
}

function toggleKindPanel(): void {
	kindPanelOpen.value = !kindPanelOpen.value;
	if (kindPanelOpen.value) void loadExtras();
}

function closeKindPanel(): void { kindPanelOpen.value = false; }

function pickBasic(id: HataTimelineBasicSrc): void {
	src.value = id;
	target.value = null;
	kindPanelOpen.value = false;
}

function pickExtra(kind: HataTimelineExtraSrc, item: ExtraItem): void {
	src.value = kind;
	target.value = item;
	kindPanelOpen.value = false;
}
const composeOpen = ref(false);
const reloading = ref(false);
const composerRef = ref<InstanceType<typeof Hk3Composer> | null>(null);
const timelineRef = ref<InstanceType<typeof Hk3DeckTimeline> | null>(null);

// 段階⑥：カラムの中のプロフィール。acct が null なら自分
const profile = ref<{ acct: string | null } | null>(null);

// ノートの中の名前・アイコン（MkA）はルーターの pushByPath で移るので、このカラムの中だけ、
// プロフィールの住所（/@user、/@user@host）を受け取ってカラムの中で開く。ほかの住所と Ctrl+クリック（別の画面）は今までどおり。
const outerRouter = useRouter();
const columnRouter = new Proxy(outerRouter, {
	get(target, key) {
		if (key === 'pushByPath') {
			return (...args: Parameters<Router['pushByPath']>) => {
				const acct = props.layout === 'desktop' && args[1] !== 'forcePage' ? hataProfileAcctFromPath(args[0]) : null;
				if (acct != null) { profile.value = { acct }; return; }
				return target.pushByPath(...args);
			};
		}
		const value = Reflect.get(target, key, target);
		return typeof value === 'function' ? value.bind(target) : value;
	},
});
provide(DI.router, columnRouter);

// 段階⑥：左右のスワイプで種類を切り替える。本体の「横スワイプ」がオンのとき、指・ペンだけ（マウスの文字選びとぶつけない）
let swipeOrigin: { x: number; y: number } | null = null;

function swipeStart(event: PointerEvent): void {
	// 旗鯖fork: Hataskey UI と UI S は、この端末の値（設定の「スワイプでタブを切り替え」）を見る
	swipeOrigin = horizontalSwipeEnabled.value && event.pointerType !== 'mouse' ? { x: event.clientX, y: event.clientY } : null;
}

function cancelSwipe(): void { swipeOrigin = null; }

function swipeEnd(event: PointerEvent): void {
	const origin = swipeOrigin;
	swipeOrigin = null;
	if (!origin) return;
	const dx = event.clientX - origin.x, dy = event.clientY - origin.y;
	if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
	// リスト・アンテナ・チャンネルを見ているときは、ホームから数え直す
	const index = Math.max(0, HATA_TIMELINES.findIndex(item => item.id === src.value));
	pickBasic(HATA_TIMELINES[(index + (dx < 0 ? 1 : HATA_TIMELINES.length - 1)) % HATA_TIMELINES.length].id);
}

function toggleCompose(): void {
	composeOpen.value = !composeOpen.value;
	if (composeOpen.value) void nextTick(() => composerRef.value?.focus());
}

async function reload(): Promise<void> {
	if (reloading.value) return;
	reloading.value = true;
	try { await timelineRef.value?.reload(); } finally { reloading.value = false; }
}

/** ノートの返信・引用を PC の投稿欄で受け取る。受け取れないときは false（通常の投稿フォームへ）。 */
function adopt(request: PostFormProps): boolean {
	const composer = composerRef.value;
	if (!composer) return false;
	const adopted = composer.adopt(request);
	if (adopted) {
		composeOpen.value = true;
		void nextTick(() => composer.focus());
	}
	return adopted;
}

/** シェルの見出しの「投稿する」から呼ばれる（旗鯖fork: 段階6.5）。 */
function openCompose(): void {
	composeOpen.value = true;
	void nextTick(() => composerRef.value?.focus());
}

defineExpose({ reload, adopt, src, openCompose, profile });
</script>

<style lang="scss" module>
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	// 2026-11-18：統合ホームの5列（画面に収める）では欄が細くなるので、幅で種類のボタンの大きさを変える
	container: htl / inline-size;
	--kind-w: 34px;
	position: relative;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.me {
	flex: none;
	width: 34px;
	height: 34px;
	padding: 2px;
	border: 2px solid var(--hl-accent);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	overflow: hidden;
}

.meImg { width: 100%; height: 100%; border-radius: 999px; object-fit: cover; }

.kindsWrap { flex: 1; min-width: 0; display: flex; justify-content: center; }

.head {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 8px 12px 6px 18px;

	// 旗鯖fork(2026-11-19 利用者の指摘): スマホは種類の切り替えを本当の真ん中に置く（右の更新の分だけ左に寄っていた）。左に同じ幅の空きを取る
	// 旗鯖fork(2026-11-20 利用者の指示): スマホはスクロールしても種類の切り替えを上に出したまま（ホームのスクロールの上端に貼り付く）
	.root[data-layout='mobile'] & {
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) 40px;
		gap: 8px;
		padding: 8px 10px;
		position: sticky;
		top: 0;
		z-index: 3;
		// 旗鯖fork(2026-11-20 利用者の指摘): 角は丸めない。スクロール前はカード（.flush の overflow: clip と角の丸み）が丸く切り取る。
		//   見出しに丸みを付けると、貼り付いたときに左上・右上の切り欠きからノートの角と公開範囲の帯が透けていた
		background: var(--hl-panel);
	}
	.root[data-layout='mobile'] & > .kindsWrap { grid-column: 2; }
	.root[data-layout='mobile'] & > .iconButton { grid-column: 3; }
}

.iconButton, .compose {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.compose {
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	transition: background-color 0.3s, color 0.3s;

	&[data-open='true'] { background: var(--hl-accent); color: var(--hl-on-accent); }
}

.plus { transition: transform 0.45s $ease; }
.plus[data-open='true'] { transform: rotate(45deg); }

.kinds {
	position: relative;
	flex: none;
	display: flex;
	padding: 3px;
	border-radius: 999px;
	background: var(--hl-bg);
}

.kindPill {
	position: absolute;
	top: 3px;
	left: 3px;
	box-sizing: border-box;
	width: var(--kind-w);
	height: 32px;
	border: 1px solid var(--hl-accent);
	border-radius: 999px;
	background: var(--hl-accent-soft);
	transition: transform 0.5s $ease;
}

.kind {
	position: relative;
	z-index: 1;
	width: var(--kind-w);
	height: 32px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	transition: color 0.4s;

	&[aria-pressed='true'] { color: var(--hl-accent); }
}

// 細い欄（300px 未満）では、自分のアイコンと種類の切り替えが重ならないよう、ボタンを小さくして左右の余白を詰める（実機で 26px 重なっていた）
// ⚠️ .head / .iconButton の通常の指定より後ろに置く（前に置くと同じ詳細度で負けて効かない。実機で確認 2026-11-18）
// 2026-11-19 利用者の指示：それでも詰まって見にくいので、細い欄では種類の切り替えをプルダウン（.kindSelect）にする
.kindSelect {
	display: none;
	min-width: 0;
	max-width: 100%;
	height: 34px;
	padding: 0 10px 0 12px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: var(--hl-bg);
	color: var(--hl-accent);
	align-items: center;
	gap: 6px;
	font: inherit;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;

	> span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--hl-text); }
}
.kindChevron { font-size: 14px; color: var(--hl-muted); transition: transform 0.3s ; }
.kindChevron[data-open='true'] { transform: rotate(180deg); }

// 種類の一覧（カラムの中に開く。見出しの下）。細い欄（ボタンが並ばない）ときだけ、ホーム・ローカルなどの4つも一覧に出す
.kindPanel { display: flex; flex-direction: column; gap: 10px; max-height: min(320px, 50vh); margin: 0 12px 10px; padding: 8px; overflow-y: auto; overscroll-behavior: contain; border: 1px solid var(--hl-line2); border-radius: 16px; background: var(--hl-bg); }
.kindPanelBasics { display: none; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 4px; }
.kindGroup { display: flex; flex-direction: column; gap: 2px; }
.kindGroup h3 { display: flex; align-items: center; gap: 6px; margin: 2px 6px 4px; color: var(--hl-muted); font-size: 11px; font-weight: 700; }
.kindCount { margin-left: auto; min-width: 18px; padding: 0 6px; border-radius: 999px; background: var(--hl-panel2); color: var(--hl-sub); font-family: Righteous, sans-serif; font-size: 11px; font-weight: 400; line-height: 18px; text-align: center; }
.kindRow { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 36px; padding: 0 10px; border: 0; border-radius: 10px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.kindRow > span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.kindRow > i { flex: none; color: var(--hl-sub); font-size: 16px; }
.kindRow:hover { background: var(--hl-panel2); }
.kindRow[aria-pressed='true'] { background: var(--hl-accent-soft); color: var(--hl-accent); }
.kindRow[aria-pressed='true'] > i { color: var(--hl-accent); }
.kindNote { margin: 0 10px 4px; color: var(--hl-muted); font-size: 12px; }
.kindNote button { margin-left: 6px; padding: 0; border: 0; background: transparent; color: var(--hl-accent); font: inherit; cursor: pointer; }

@container htl (max-width: 339px) {
	// 変数は見出しに置く（コンテナ自身にはこの条件が効かない）
	.head { padding-inline: 8px; gap: 4px; }
	.iconButton, .compose { width: 34px; height: 34px; }
	.root[data-layout='desktop'] .kinds { display: none; }
	.root[data-layout='desktop'] .kindSelect { display: flex; }
	.root[data-layout='desktop'] .kindPanelBasics { display: grid; }
}
// さらに細い（240px 未満）ときは種類の名前を省いてアイコンと ▾ だけ（名前は読み上げ名と title に残る。1280px 幅の実機で「ホ…」と切れていた）
@container htl (max-width: 259px) {
	.kindSelect { padding: 0 8px 0 10px; gap: 4px; }
	.kindSelect > span { display: none; }
}

.collapse {
	display: grid;
	grid-template-rows: 0fr;
	opacity: 0;
	transition: grid-template-rows 0.48s $ease, opacity 0.32s $ease;

	> div { min-height: 0; overflow: hidden; }

	&[data-open='true'] { grid-template-rows: 1fr; opacity: 1; }

	// 種類の一覧も見出しのすぐ下に貼り付ける（下までスクロールしてから開いても見える）
	.root[data-layout='mobile'] & { position: sticky; top: 56px; z-index: 2; background: var(--hl-panel); }
}

.composer {
	margin: 2px 14px 10px;
	overflow: hidden;
	border: 1px solid var(--hl-line2);
	border-radius: 14px;
}

.body {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	border-top: 1px solid var(--hl-line);
	scrollbar-width: none;

	&::-webkit-scrollbar { display: none; }

	// スマホはホーム全体のスクロールに任せる（Hk3DeckTimeline は一番近いスクロールする祖先で続きを読む）。
	.root[data-layout='mobile'] & { overflow: visible; }
}

.open {
	display: block;
	width: 100%;
	padding: 11px 18px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-sub);
	font-family: 'Righteous', sans-serif !important;
	font-size: 14px;
	letter-spacing: 0.03em;
	text-align: center;
	cursor: pointer;
}

.press {
	transition: transform 0.18s $ease, background-color 0.25s, color 0.25s, opacity 0.25s;

	&:hover { opacity: 0.92; }
	&:disabled { opacity: 0.5; cursor: default; }
}

.spin[data-spinning='true'] { animation: hgSpin 0.9s linear infinite; }

@keyframes hgSpin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
	.spin, .plus, .kindPill, .collapse, .press, .kind, .compose { animation: none !important; transition: none !important; }
}
</style>
