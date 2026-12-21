<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
投稿のカード（設計 6.6。モック ui/note-card.js の openNoteCard の写し）。中身は Hataskey のいつものノート（MkNote）と同じ並び：
左に 58px のアイコン、右にヘッダー（名前・@ユーザー名・公開範囲・連合なし・時刻）、本文（注意書きは「もっと見る」）、画像、リアクション、
下のボタン（返信・リノート・リアクション・その他）。ガラスの板に載せ、× で閉じる。
モックの作り物の代わりに、本物の API（notes/reactions/create・delete）・本物のリアクションの選び板（ガラスの層をかけて出す）・
本物のリノートの選び・本物の通報のダイアログを使う（data/cards.ts）。返信は浮かぶ投稿欄（VActions.openComposer）。
開け閉め・外を押したとき・Esc の窓の分・フォーカスを戻すのはカードの層（VCardsLayer）。ここは × とカードの中の Esc を close で知らせる。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける
（景色のスワイプ world/swipe.js が .note-card を素の名前で避ける）。
-->

<template>
<div
	ref="cardEl"
	:class="[c('note-card', 'glass', 'mk'), closing ? c('closing') : []]"
	role="dialog"
	:aria-label="i18n.tsx._hata._uiV.noteCard.label({ name: who.name })"
	tabindex="-1"
	@keydown="onKeydown"
>
	<button type="button" :class="c('glass-btn', 'icon-btn', 'small', 'nc-close')" :aria-label="T.close" :title="T.close" @click="emit('close', true)">
		<i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<article :class="c('mk-note')">
		<canvas v-face="{ person: who, image: avatar, size: 116 }" :class="c('mk-avatar')"></canvas>
		<div :class="c('mk-main')">
			<!-- ヘッダー（MkNoteHeader） -->
			<header :class="c('mk-header')">
				<!-- 名前は本物の MkUserName と同じく plain の Mfm（絵文字を絵にする） -->
				<span :class="c('mk-name')"><Mfm :text="who.name" :author="note.user" :plain="true" :nowrap="true" :emojiUrls="note.user.emojis"/></span>
				<span :class="c('mk-username')">{{ who.handle }}</span>
				<span :class="c('mk-info')">
					<i v-if="visIcon" :class="`ti ti-${visIcon}`" aria-hidden="true" :title="visLabel"></i>
					<!-- 連合なしの印（本物の MkNoteHeader と同じ ti-rocket-off） -->
					<i v-if="note.localOnly" class="ti ti-rocket-off" role="img" :aria-label="T.localOnly" :title="T.localOnly"></i>
					<MkAiUsageMark v-if="note.aiUsage" :usage="note.aiUsage" :fileIds="note.fileIds"/>
					<button type="button" :class="c('mk-time')" :title="T.openNote" @click="openNote">{{ ago }}</button>
				</span>
			</header>
			<!-- 本文 -->
			<div :class="c('mk-body')">
				<p v-if="note.cw != null" :class="c('mk-cw')">
					<span :class="c('mk-cw-text')"><Mfm v-if="note.cw !== ''" :text="note.cw" :author="note.user" :emojiUrls="note.emojis" :nyaize="nyaize"/></span>
					<button type="button" :class="c('mk-cw-btn')" @click="cwOpen = !cwOpen">{{ cwOpen ? T.hide : T.showMore }}</button>
				</p>
				<div v-if="note.text" :class="c('mk-text')" :hidden="note.cw != null && !cwOpen"><Mfm :text="note.text" :author="note.user" :emojiUrls="note.emojis" :nyaize="nyaize"/></div>
				<!-- 画像（はじめの 1 枚）。注意書きを閉じている間は出さない -->
				<div v-if="image && (note.cw == null || cwOpen)" :class="[c('nc-image', 'mk-image'), imageShown ? [] : c('sensitive')]">
					<button v-if="!imageShown" type="button" :class="c('mk-sensitive')" @click="imageShown = true">
						<i class="ti ti-eye-exclamation" aria-hidden="true"></i>
						<b>{{ T.sensitive }}</b>
						<span>{{ T.clickToShow }}</span>
					</button>
					<img v-else :src="image.thumbnailUrl ?? image.url" :alt="image.comment ?? ''" decoding="async"/>
				</div>
			</div>
			<!-- リアクション（MkReactionsViewer）。押すと自分のリアクションを付け外しする -->
			<div :class="c('mk-reactions')">
				<button
					v-for="r in chips"
					:key="r.reaction"
					type="button"
					:class="[c('mk-reaction'), r.reaction === mine ? c('reacted') : []]"
					:aria-label="`${r.text} ${r.count}`"
					@click="onChip(r.reaction)"
				>
					<span :class="c('mk-reaction-icon')">
						<template v-if="r.badge.kind === 'char'">{{ r.badge.char }}</template>
						<img v-else-if="r.badge.urls[tries[r.reaction] ?? 0] != null" :src="r.badge.urls[tries[r.reaction] ?? 0]" :alt="r.badge.alt" decoding="async" @error="tries[r.reaction] = (tries[r.reaction] ?? 0) + 1"/>
						<template v-else>{{ r.badge.alt }}</template>
					</span>
					<span :class="c('mk-reaction-count')">{{ r.count }}</span>
				</button>
			</div>
			<!-- 下のボタン（返信・リノート・リアクション・その他） -->
			<footer :class="c('mk-footer')">
				<button type="button" :class="c('mk-fbtn')" :aria-label="T.reply" :title="T.reply" @click="reply">
					<i class="ti ti-arrow-back-up" aria-hidden="true"></i>
					<span v-if="(note.repliesCount ?? 0) > 0" :class="c('mk-fcount')">{{ note.repliesCount }}</span>
				</button>
				<button ref="renoteEl" type="button" :class="c('mk-fbtn')" :aria-label="T.renote" :title="T.renote" @click="renote">
					<i class="ti ti-repeat" aria-hidden="true"></i>
					<span v-if="(note.renoteCount ?? 0) > 0" :class="c('mk-fcount')">{{ note.renoteCount }}</span>
				</button>
				<button ref="reactEl" type="button" :class="[c('mk-fbtn'), mine ? c('reacted') : []]" :aria-label="reactLabel" :title="reactLabel" @click="react">
					<i :class="`ti ti-${mine ? 'mood-edit' : 'mood-plus'}`" aria-hidden="true"></i>
				</button>
				<button type="button" :class="c('mk-fbtn')" :aria-label="T.more" :title="T.more" @click="menuOpen = !menuOpen">
					<i class="ti ti-dots" aria-hidden="true"></i>
				</button>
			</footer>
		</div>
	</article>
	<!-- その他（ノートのメニュー） -->
	<div v-if="menuOpen" :class="c('mk-menu', 'glass')" role="menu">
		<button v-for="m in menu" :key="m.icon" type="button" :class="c('mk-menu-item')" role="menuitem" @click="menuOpen = false; m.run()">
			<i :class="`ti ti-${m.icon}`" aria-hidden="true"></i>
			<span>{{ m.label }}</span>
		</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import MkAiUsageMark from '@/components/MkAiUsageMark.vue';
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useCssModule, useTemplateRef } from 'vue';
import { copyNoteLink, notePath, openRenoteMenu, reportNote, setReaction, showError, showReactionPicker } from '../data/cards.js';
import { loadAvatarImage } from '../data/avatar.js';
import { toPerson } from '../data/presence.js';
import { reactionBadge, reactionText } from '../data/notify-text.js';
import { V_ACTIONS } from '../inject.js';
import { vFace } from './face.js';
import { placeCard } from './card-place.js';
import type * as Misskey from 'cherrypick-js';
import type { CardPoint } from './card-place.js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';
import { userName } from '@/filters/user.js';
import { prefer } from '@/preferences.js';
import { $i } from '@/i.js';

const props = defineProps<{
	/** 出す投稿（リノートだけの投稿なら、層がリノートした投稿にしてから渡す） */
	note: Misskey.entities.Note;
	/** 閉じている途中（消える動き） */
	closing: boolean;
	/** この点（画面の px）から広がって開く（カプセルから。なければ下から） */
	from?: CardPoint | null;
}>();

const emit = defineEmits<{
	/** 閉じたい。restore：× や Esc なので、開く前の所へフォーカスを戻す */
	close: [restore: boolean];
}>();

const T = computed(() => i18n.ts._hata._uiV.noteCard);
const actions = inject(V_ACTIONS, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const cardEl = useTemplateRef<HTMLElement>('cardEl');
const renoteEl = useTemplateRef<HTMLButtonElement>('renoteEl');
const reactEl = useTemplateRef<HTMLButtonElement>('reactEl');

// ── 人 ──
// 名前は本物の画面と同じく、ニックネームの設定も見る
const who = computed(() => ({ ...toPerson(props.note.user, false), name: userName(props.note.user) }));
const avatar = shallowRef<HTMLImageElement | null>(null);
let disposed = false;

// ── ヘッダー ──
const VIS_ICON: Partial<Record<Misskey.entities.Note['visibility'], string>> = { home: 'home', followers: 'lock', specified: 'mail' };
const visIcon = computed(() => VIS_ICON[props.note.visibility] ?? null);
const visLabel = computed(() => {
	const v = props.note.visibility;
	return v === 'public' ? undefined : T.value.visibility[v];
});

/** 時刻（本物の MkTime の relative と同じ区切り。カードは短い間しか開かないので、開いたときの字のまま） */
function relativeTime(createdAt: string): string {
	const sec = (Date.now() - new Date(createdAt).getTime()) / 1000;
	if (Number.isNaN(sec)) return i18n.ts._ago.invalid;
	const n = (v: number) => v.toString();
	if (sec >= 31536000) return i18n.tsx._ago.yearsAgo({ n: n(Math.round(sec / 31536000)) });
	if (sec >= 2592000) return i18n.tsx._ago.monthsAgo({ n: n(Math.round(sec / 2592000)) });
	if (sec >= 604800) return i18n.tsx._ago.weeksAgo({ n: n(Math.round(sec / 604800)) });
	if (sec >= 86400) return i18n.tsx._ago.daysAgo({ n: n(Math.round(sec / 86400)) });
	if (sec >= 3600) return i18n.tsx._ago.hoursAgo({ n: n(Math.round(sec / 3600)) });
	if (sec >= 60) return i18n.tsx._ago.minutesAgo({ n: n(Math.floor(sec / 60)) });
	if (sec >= 10) return i18n.tsx._ago.secondsAgo({ n: n(Math.floor(sec % 60)) });
	return i18n.ts._ago.justNow;
}

const ago = relativeTime(props.note.createdAt);

// ── 本文と画像 ──
// 本文・注意書きは本物の MkNote と同じく Mfm で描く（全部の MFM。リンクを押したときの行き先は臨時のページの課題が持つ）
const nyaize = prefer.s.disableNyaize ? false : 'respect';
const cwOpen = ref(false);
const image = computed(() => props.note.files?.find(f => f.type.startsWith('image/')) ?? null);
/** センシティブな画像を隠すか（本物の MkMediaImage と同じ設定の読み方） */
const hideImage = (f: Misskey.entities.DriveFile) => prefer.s.nsfw === 'force' || (f.isSensitive && prefer.s.nsfw !== 'ignore');
const imageShown = ref(image.value ? !hideImage(image.value) : true);

// ── リアクション ──
// 数と自分のリアクションは、開いたときの投稿から持ち、付け外ししたら自分で数え直す（モックと同じ）
const counts = reactive<Record<string, number>>({ ...props.note.reactions });
const mine = ref<string | null>(props.note.myReaction ?? null);
/** カスタム絵文字の絵の何番目を試しているか（読めなければ次へ。尽きたら :名前: の字） */
const tries = reactive<Record<string, number>>({});
const still = prefer.s.disableShowingAnimatedImages || prefer.s.showingAnimatedImages === 'interaction';
const chips = computed(() => Object.entries(counts).filter(([, n]) => n > 0).map(([reaction, count]) => ({
	reaction,
	count,
	text: reactionText(reaction),
	badge: reactionBadge(reaction, props.note.reactionEmojis, { still }),
})));
const reactLabel = computed(() => (mine.value ? T.value.reactChange : T.value.react));

let pending = false;

/** 自分のリアクションを付け替える（同じものなら外す）。API が断ったら数を変えず、本物と同じく出す */
async function pick(reaction: string) {
	if (pending) return;
	const from = mine.value;
	const to = from === reaction ? null : reaction;
	pending = true;
	try {
		const created = await setReaction(props.note.id, from, to);
		if (from != null) counts[from] = Math.max(0, (counts[from] ?? 1) - 1);
		if (to == null) {
			mine.value = null;
			if (from != null) actions?.toast(i18n.tsx._hata._uiV.noteCard.unreacted({ emoji: reactionText(from) }));
		} else {
			// サーバーが整えた字（カスタム絵文字の :名前@.: など）で数える
			const r = created ?? to;
			mine.value = r;
			counts[r] = (counts[r] ?? 0) + 1;
			actions?.toast(i18n.tsx._hata._uiV.noteCard.reacted({ emoji: reactionText(r) }));
		}
	} catch (err) {
		showError(err);
	} finally {
		pending = false;
	}
}

/** リアクションを押した。ほかのサーバーのカスタム絵文字は付けられない（本物の MkReactionsViewerReaction の canToggle） */
function onChip(reaction: string) {
	if (/@\w/.test(reaction)) return;
	void pick(reaction);
}

/** リアクションのボタン：本物の選び板をガラスの層をかけて開く（いいねだけの投稿は、本物と同じく ❤️ を付け外しする） */
function react() {
	menuOpen.value = false;
	if (props.note.reactionAcceptance === 'likeOnly') {
		void pick('❤️');
		return;
	}
	const btn = reactEl.value;
	if (!btn) return;
	showReactionPicker(btn, props.note, reaction => { void pick(reaction); });
}

// ── 下のボタンとその他 ──
function reply() {
	emit('close', false);
	actions?.openComposer({ reply: props.note });
}

function renote() {
	menuOpen.value = false;
	const btn = renoteEl.value;
	if (!btn) return;
	openRenoteMenu(props.note, btn).catch(showError);
}

/** 本物の画面でノートを開く（臨時のページ。カードは閉じる） */
function openNote() {
	emit('close', false);
	actions?.openRoute(notePath(props.note.id));
}

const menuOpen = ref(false);
const menu = computed(() => [
	{ icon: 'external-link', label: T.value.openNote, run: openNote },
	{ icon: 'link', label: T.value.copyLink, run: () => {
		copyNoteLink(props.note.id).then(() => actions?.toast(T.value.linkCopied), showError);
	} },
	// 自分の投稿は通報しない（本物のノートのメニューと同じ）
	...(props.note.userId !== $i?.id ? [{ icon: 'exclamation-circle', label: T.value.report, run: () => {
		reportNote(props.note).catch(showError);
	} }] : []),
]);

/** カードの中の Esc：窓まで届けずに閉じ、開く前の所へフォーカスを戻す */
function onKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape') return;
	e.stopPropagation();
	emit('close', true);
}

onMounted(() => {
	const el = cardEl.value;
	if (el) {
		placeCard(el, null, props.from);
		el.focus({ preventScroll: true });
	}
	const p = who.value;
	loadAvatarImage(p).then(img => {
		if (!disposed && img != null) avatar.value = img;
	}).catch(() => {});
});

onBeforeUnmount(() => {
	disposed = true;
});
</script>

<style lang="scss" module>
@use '../glass/v-glass' as g;
@use '../glass/v-note-card' as nc;

/* 投稿のカードとプロフィールのカードの殻（ガラス・×・開く動きと消える動き） */
@include nc.note-card-shell;
@include g.keyframes-rise;

/* 人が書いた文は、今の字のまま（モック 48 行の投稿のカードの分） */
.mk-text, .mk-cw, .mk-cw-text, .mk-name, .mk-username { font-family: var(--font-content); }

/* 画像の箱（モック 362・363 行） */
.nc-image { height: 150px; border-radius: 14px; background: linear-gradient(135deg, #2d3d5a, #a8664a 60%, #f2c58a); position: relative; display: grid; place-items: center; overflow: hidden; }
.nc-image.sensitive { background: linear-gradient(135deg, #1c2333, #3a2a2a); }

/* 投稿を開いたときのカード：中身は Hataskey のいつものノート（MkNote）の並び（モック 1150〜1188 行） */
.note-card.mk { width: min(440px, calc(100vw - 24px)); padding: 14px 14px 8px; gap: 0; }
.mk-note { display: flex; }
.mk-avatar { width: 58px; height: 58px; border-radius: 50%; flex: none; margin-right: 14px; }
.mk-main { flex: 1; min-width: 0; }
.mk-header { display: flex; align-items: baseline; white-space: nowrap; padding-right: 30px; line-height: 1.5; font-size: 14px; }
.mk-name { font-weight: 700; margin-right: .5em; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1; }
.mk-username { color: var(--ink-dim); font-size: .95em; margin-right: .5em; overflow: hidden; text-overflow: ellipsis; flex-shrink: 9999; }
.mk-info { margin-left: auto; font-size: .9em; color: var(--ink-dim); display: inline-flex; gap: .5em; align-items: center; flex-shrink: 0; }
.mk-time { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.mk-time:hover { text-decoration: underline; }
.mk-body { margin-top: 4px; font-size: 14.5px; line-height: 1.65; }
.mk-text { overflow-wrap: break-word; white-space: pre-wrap; -webkit-user-select: text; user-select: text; }
.mk-cw { margin: 0 0 4px; display: grid; gap: 6px; overflow-wrap: break-word; }
.mk-cw-btn { justify-self: start; font: inherit; font-size: 12px; font-weight: 700; color: var(--ink); background: rgba(255,255,255,.1); border: 0; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
.mk-cw-btn:hover { background: rgba(255,255,255,.16); }
.mk-image { margin-top: 8px; height: 160px; }
/* 本物の画像は箱いっぱいに切り抜く（モックは色の箱だけ） */
.mk-image > img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mk-sensitive { display: grid; place-items: center; gap: 2px; font: inherit; font-size: 12px; color: #fff; background: none; border: 0; cursor: pointer; }
.mk-sensitive :global(.ti) { font-size: 20px; }
.mk-reactions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.mk-reactions:empty { display: none; }
.mk-reaction { display: inline-flex; align-items: center; height: 30px; padding: 0 10px; border-radius: 999px; font: inherit; font-size: 15px; color: var(--ink); background: rgba(255,255,255,.08); border: 0; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); cursor: pointer; }
.mk-reaction:hover { background: rgba(255,255,255,.14); }
.mk-reaction-count { font-size: 12.5px; margin-left: 5px; }
.mk-reaction.reacted { background: rgba(255,190,120,.16); box-shadow: 0 0 0 3px rgba(255,190,120,.12), inset 0 0 0 1px rgba(255,200,140,.5); color: var(--warm); }
.mk-reaction.reacted .mk-reaction-count { font-weight: 700; color: var(--warm); }
/* カスタム絵文字の絵：字の高さに収める（モックは字の絵文字だけ） */
.mk-reaction-icon > img { display: block; height: 1.25em; width: auto; max-width: 3.5em; object-fit: contain; }
.mk-footer { display: flex; margin: 4px 0 0 -8px; }
.mk-fbtn { display: inline-flex; align-items: center; font: inherit; background: none; border: 0; padding: 8px; border-radius: 8px; color: var(--ink-dim); cursor: pointer; transition: color .2s; }
.mk-fbtn:not(:last-child) { margin-right: 10px; }
.mk-fbtn:hover { color: var(--ink); }
.mk-fbtn :global(.ti) { font-size: 16px; }
.mk-fbtn.reacted { color: var(--warm); }
.mk-fbtn:focus-visible, .mk-reaction:focus-visible, .mk-time:focus-visible, .mk-cw-btn:focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
.mk-fcount { font-size: .85em; margin-left: 8px; }
.mk-menu { display: grid; padding: 6px; border-radius: 14px; margin: 6px 0 4px; animation: rise .2s ease; }
.mk-menu-item { display: flex; align-items: center; gap: 10px; font: inherit; font-size: 13px; color: var(--ink); background: none; border: 0; padding: 9px 10px; border-radius: 10px; text-align: left; cursor: pointer; }
.mk-menu-item:hover { background: rgba(255,255,255,.08); }
.mk-menu-item :global(.ti) { font-size: 16px; color: var(--ink-dim); }
</style>
