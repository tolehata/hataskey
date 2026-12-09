<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
広げたカプセルの中身（モック ui/capsules-ui.js の buildFull・renderReacts・react と、index.html 401〜436 行の .cap-full*）。
VCapsules が、はじめて広げるときに .cap-clip の中（本体のボタンのあと）に作る。見せる・隠すはカプセルの .open の CSS。
頭（顔・名前・@ユーザー名・「〜前」）、本文（押すとカードで開く。注意書きは「本文を見る」で開け閉め）、画像の印、リアクションの札、
下の段（すぐ押せるリアクション・返信・カードで開く）。名前・注意書き・本文は本物の Mfm（VNoteCard と同じ書き方）。
リアクションは本物の API（data/cards.ts の setReaction。1 つの投稿に自分のリアクションは 1 つ）。押したら先に数を動かし（楽観）、
失敗したら元に戻して本物と同じく知らせる。数と自分のリアクションは控えの投稿に書き戻す（change。カードで開いたときも同じ数になる）。
中身の大きさが変わったら（注意書きの開け閉め・札の増減）、refit で VCapsules に測り直してもらう。
DOM・class 名・aria・CSS の値と時間はモックのまま（カスタム絵文字の絵を札に収める決まりだけを足す）。
要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<div :class="c('cap-full')">
	<div :class="c('cap-full-head')">
		<canvas v-face="{ person: who, image, size: 72 }" :class="c('cap-full-av')"></canvas>
		<div :class="c('cap-full-who')">
			<!-- 名前は本物の MkUserName と同じく plain の Mfm（絵文字を絵にする）。自分は「あなた」 -->
			<span :class="c('cap-full-name')"><template v-if="own">{{ T.you }}</template><Mfm v-else :text="who.name" :author="note.user" :plain="true" :nowrap="true" :emojiUrls="note.user.emojis"/></span>
			<span :class="c('cap-full-handle')">{{ who.handle }}</span>
		</div>
		<span :class="c('cap-full-time')">{{ ago }}</span>
	</div>
	<div :class="c('cap-full-body')" :title="T.openCard" @click="emit('openCard')">
		<template v-if="note.cw != null">
			<p :class="c('cap-full-cw')"><i class="ti ti-eye-off" aria-hidden="true"></i><Mfm v-if="note.cw !== ''" :text="note.cw" :author="note.user" :emojiUrls="note.emojis" :nyaize="nyaize"/></p>
			<button type="button" :class="c('cap-full-cwbtn')" :aria-expanded="cwOpen" @click.stop="cwOpen = !cwOpen">{{ cwOpen ? T.hide : T.showBody }}</button>
			<p :class="c('cap-full-text')" :hidden="!cwOpen"><Mfm v-if="note.text" :text="note.text" :author="note.user" :emojiUrls="note.emojis" :nyaize="nyaize"/></p>
		</template>
		<p v-else-if="note.text" :class="c('cap-full-text')"><Mfm :text="note.text" :author="note.user" :emojiUrls="note.emojis" :nyaize="nyaize"/></p>
		<div v-if="note.files?.length" :class="[c('cap-full-img'), sensitive ? c('sensitive') : []]">
			<i :class="`ti ti-${sensitive ? 'eye-off' : 'photo'}`" aria-hidden="true"></i><span>{{ sensitive ? T.sensitiveImage : T.image }}</span>
		</div>
	</div>
	<div :class="c('cap-full-reacts')">
		<button
			v-for="r in chips"
			:key="r.reaction"
			type="button"
			:class="[c('cap-full-react'), r.reaction === mine ? c('reacted') : []]"
			:aria-label="r.reaction === mine ? i18n.tsx._hata._uiV.capsules.reactionMine({ emoji: r.text, n: r.count }) : `${r.text} ${r.count}`"
			:aria-pressed="r.reaction === mine"
			@click="onChip(r.reaction)"
		>
			<span>
				<template v-if="r.badge.kind === 'char'">{{ r.badge.char }}</template>
				<img v-else-if="r.badge.urls[tries[r.reaction] ?? 0] != null" :src="r.badge.urls[tries[r.reaction] ?? 0]" :alt="r.badge.alt" decoding="async" @error="tries[r.reaction] = (tries[r.reaction] ?? 0) + 1"/>
				<template v-else>{{ r.badge.alt }}</template>
			</span>
			<span :class="c('cap-full-count')">{{ r.count }}</span>
		</button>
	</div>
	<div :class="c('cap-full-bar')">
		<div :class="c('cap-full-quick')" role="group" :aria-label="T.reactions">
			<button
				v-for="emoji in QUICK_REACTIONS"
				:key="emoji"
				:ref="el => bindQuick(emoji, el)"
				type="button"
				:class="c('cap-full-emoji')"
				:aria-label="i18n.tsx._hata._uiV.capsules.reactWith({ emoji })"
				:aria-pressed="emoji === mine"
				@click="react(emoji)"
			>{{ emoji }}</button>
		</div>
		<button type="button" :class="c('cap-full-act')" :aria-label="T.reply" :title="T.reply" @click="emit('reply')"><i class="ti ti-arrow-back-up" aria-hidden="true"></i></button>
		<button type="button" :class="c('cap-full-act')" :aria-label="T.openCard" :title="T.openCard" @click="emit('openCard')"><i class="ti ti-arrows-maximize" aria-hidden="true"></i></button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, reactive, ref, useCssModule, watch } from 'vue';
import { QUICK_REACTIONS } from '../logic/capsule-hover.js';
import { setReaction, showError } from '../data/cards.js';
import { toPerson } from '../data/presence.js';
import { reactionBadge, reactionText } from '../data/notify-text.js';
import { V_ACTIONS } from '../inject.js';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';
import { userName } from '@/filters/user.js';
import { prefer } from '@/preferences.js';

type Note = Misskey.entities.Note;

const props = defineProps<{
	/** 控えの投稿（数と自分のリアクションは change で書き戻したものが返ってくる） */
	note: Note;
	/** 自分の投稿（名前を「あなた」にする） */
	own: boolean;
	/** 読めた本人の絵（なければ作った顔） */
	image: HTMLImageElement | null;
	/** 動きを減らす設定（リアクションの弾みをなくす） */
	calm: boolean;
}>();

const emit = defineEmits<{
	/** 数と自分のリアクションを変えた投稿（控えに書き戻す） */
	change: [note: Note];
	/** 中身の大きさが変わった（測り直してもらう） */
	refit: [];
	reply: [];
	openCard: [];
}>();

const T = computed(() => i18n.ts._hata._uiV.capsules);
const actions = inject(V_ACTIONS, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

// ── 頭 ──
// 名前は本物の画面と同じく、ニックネームの設定も見る。リアクションで投稿を差し替えても人は同じなので、顔を描き直さない
const user = computed(() => props.note.user);
const who = computed(() => ({ ...toPerson(user.value, false), name: userName(user.value) }));

/** 時刻（モックの ago と同じ区切り：60 秒までは秒、1 時間までは分、それより前は時間。字は本物の _ago。作ったときの字のまま） */
function relativeTime(createdAt: string): string {
	const sec = Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 1000));
	if (sec < 60) return i18n.tsx._ago.secondsAgo({ n: sec });
	if (sec < 3600) return i18n.tsx._ago.minutesAgo({ n: Math.floor(sec / 60) });
	return i18n.tsx._ago.hoursAgo({ n: Math.floor(sec / 3600) });
}

const ago = relativeTime(props.note.createdAt);

// ── 本文と画像 ──
// 本文・注意書きは本物の MkNote と同じく Mfm で描く
const nyaize = prefer.s.disableNyaize ? false : 'respect';
const cwOpen = ref(false);
/** 画像の印は、どれかが閲覧注意なら閲覧注意（モックの sensitiveImage） */
const sensitive = computed(() => props.note.files?.some(f => f.isSensitive) ?? false);

// ── リアクション ──
const mine = computed(() => props.note.myReaction ?? null);
/** カスタム絵文字の絵の何番目を試しているか（読めなければ次へ。尽きたら :名前: の字） */
const tries = reactive<Record<string, number>>({});
const still = prefer.s.disableShowingAnimatedImages || prefer.s.showingAnimatedImages === 'interaction';
const chips = computed(() => Object.entries(props.note.reactions).filter(([, n]) => n > 0).map(([reaction, count]) => ({
	reaction,
	count,
	text: reactionText(reaction),
	badge: reactionBadge(reaction, props.note.reactionEmojis, { still }),
})));

const quickEls = new Map<string, HTMLButtonElement>();

function bindQuick(emoji: string, el: unknown) {
	if (el instanceof HTMLButtonElement) quickEls.set(emoji, el);
	else quickEls.delete(emoji);
}

/** 自分のリアクションを from から to へ付け替えた投稿（0 になった札は消す） */
function withReaction(note: Note, from: string | null, to: string | null): Note {
	const reactions = { ...note.reactions };
	if (from != null) {
		const n = (reactions[from] ?? 1) - 1;
		if (n > 0) reactions[from] = n;
		else delete reactions[from];
	}
	if (to != null) reactions[to] = (reactions[to] ?? 0) + 1;
	return { ...note, reactions, myReaction: to };
}

/** 付けたリアクションの印を弾ませる（モックの .pop。すぐ押せるボタンの分だけ） */
function pop(emoji: string) {
	const b = quickEls.get(emoji);
	if (props.calm || !b) return;
	for (const n of c('pop')) b.classList.remove(n);
	void b.offsetWidth;
	for (const n of c('pop')) b.classList.add(n);
}

let pending = false;

/** 自分のリアクションを付け替える（同じものなら外す）。先に数を動かし、API が断ったら元に戻して本物と同じく知らせる */
async function react(reaction: string) {
	if (pending) return;
	const before = props.note;
	const from = before.myReaction ?? null;
	const to = from === reaction ? null : reaction;
	emit('change', withReaction(before, from, to));
	if (to != null) pop(to);
	pending = true;
	try {
		const created = await setReaction(before.id, from, to);
		if (to == null) {
			if (from != null) actions?.toast(i18n.tsx._hata._uiV.capsules.unreacted({ was: reactionText(from) }));
		} else {
			// サーバーが整えた字（いいねだけの投稿の ❤ など）で数え直す
			const r = created ?? to;
			if (r !== to) emit('change', withReaction(before, from, r));
			actions?.toast(i18n.tsx._hata._uiV.capsules.reacted({ emoji: reactionText(r) }));
		}
	} catch (err) {
		emit('change', before);
		showError(err);
	} finally {
		pending = false;
	}
}

/** リアクションの札を押した。ほかのサーバーのカスタム絵文字は付けられない（本物の MkReactionsViewerReaction の canToggle） */
function onChip(reaction: string) {
	if (/@\w/.test(reaction)) return;
	void react(reaction);
}

// 注意書きの開け閉め・札の増減で中身の大きさが変わったら、描き直したあとで測り直してもらう（モックの refit）
watch([cwOpen, () => props.note.reactions], () => emit('refit'), { flush: 'post' });
</script>

<style lang="scss" module>
/* 広げたカード（モック index.html 401〜436 行）。カプセルが .open のときだけ見せる（.cap は VCapsules の class。素の名前で読む） */
.cap-full { position: absolute; left: 0; top: 0; width: min(300px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px 8px; font: 400 13.5px/1.6 var(--font-content); letter-spacing: 0; color: #fff4e6; text-shadow: 0 1px 2px rgba(0, 0, 0, .45); cursor: auto; visibility: hidden; opacity: 0; pointer-events: none; transition: opacity .14s, visibility 0s .14s; }
:global(.cap.open) .cap-full { position: relative; visibility: visible; opacity: 1; pointer-events: auto; transition: opacity .22s .12s, visibility 0s; }
.cap-full-head { display: flex; align-items: center; gap: 10px; }
.cap-full-av { width: 34px; height: 34px; border-radius: 50%; flex: none; box-shadow: 0 0 0 1.5px rgba(255, 236, 210, .7), 0 0 12px rgba(255, 170, 90, calc((1 - var(--day)) * .55)); }
.cap-full-who { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.3; }
.cap-full-name, .cap-full-handle { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cap-full-name { font-weight: 700; font-size: 13.5px; }
.cap-full-handle { font-size: 11.5px; color: var(--ink-dim); }
.cap-full-time { flex: none; align-self: flex-start; padding-top: 1px; font: 500 11px/1.3 var(--font); color: var(--ink-dim); }
.cap-full-body { margin: 8px -6px 0; padding: 4px 6px; border-radius: 10px; cursor: pointer; transition: background .16s; }
.cap-full-body:hover { background: rgba(255, 255, 255, .05); }
.cap-full-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 9.6em; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.cap-full-cw { display: flex; align-items: center; gap: 6px; margin: 0; color: #ffe2b4; }
.cap-full-cwbtn { height: 26px; margin: 6px 0; padding: 0 12px; border: 0; border-radius: 999px; font: 600 12px/1 var(--font); color: var(--ink); background: rgba(255, 255, 255, .1); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .16); cursor: pointer; }
.cap-full-cwbtn:hover { background: rgba(255, 255, 255, .16); }
.cap-full-img { display: flex; align-items: center; justify-content: center; gap: 6px; height: 88px; margin-top: 8px; border-radius: 12px; font: 500 12px/1 var(--font); color: var(--ink-dim); background: radial-gradient(120% 140% at 20% 10%, rgba(255, 196, 128, .22), rgba(110, 150, 220, .14) 70%); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .12); }
.cap-full-img.sensitive { background: repeating-linear-gradient(135deg, rgba(255, 255, 255, .05) 0 8px, rgba(255, 255, 255, .1) 8px 16px); }
.cap-full-reacts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cap-full-reacts:empty { display: none; }
.cap-full-react { display: inline-flex; align-items: center; height: 26px; padding: 0 9px; border: 0; border-radius: 999px; font: inherit; font-size: 13.5px; color: var(--ink); background: rgba(255, 255, 255, .08); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .12); cursor: pointer; transition: background .16s, box-shadow .16s; }
.cap-full-react:hover { background: rgba(255, 255, 255, .14); }
.cap-full-count { margin-left: 5px; font: 600 12px/1 var(--font); }
.cap-full-react.reacted { color: var(--warm); background: rgba(255, 190, 120, .16); box-shadow: 0 0 0 3px rgba(255, 190, 120, .12), inset 0 0 0 1px rgba(255, 200, 140, .5); }
.cap-full-react.reacted .cap-full-count { font-weight: 700; color: var(--warm); }
/* カスタム絵文字の絵：字の高さに収める（モックは字の絵文字だけ） */
.cap-full-react img { display: block; height: 1.25em; width: auto; max-width: 3.5em; object-fit: contain; }
.cap-full-bar { display: flex; align-items: center; gap: 2px; margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, .1); }
.cap-full-quick { display: flex; flex: 1; }
.cap-full-emoji, .cap-full-act { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; transition: transform .16s, background .16s, color .16s; }
.cap-full-emoji { font-size: 17px; line-height: 1; }
.cap-full-emoji:hover { background: rgba(255, 255, 255, .1); transform: scale(1.15); }
.cap-full-emoji[aria-pressed="true"] { background: rgba(255, 190, 120, .2); box-shadow: inset 0 0 0 1px rgba(255, 200, 140, .5); }
.cap-full-emoji.pop { animation: cap-pop .42s cubic-bezier(.3, 1.6, .5, 1); }
@keyframes cap-pop { 40% { transform: scale(1.45); } }
.cap-full-act { font-size: 17px; color: var(--ink-dim); }
.cap-full-act:hover { color: var(--ink); background: rgba(255, 255, 255, .1); }
:is(.cap-full-emoji, .cap-full-act, .cap-full-react, .cap-full-cwbtn):focus-visible { outline: 2px solid var(--cool); outline-offset: 2px; }
/* 人が書いた文は、今の字のまま（モック 48 行の広げたカードの分） */
.cap-full-text, .cap-full-cw, .cap-full-name, .cap-full-handle { font-family: var(--font-content); }
@media (prefers-reduced-motion: reduce) { .cap-full, :global(.cap.open) .cap-full { transition: none; } .cap-full-emoji.pop { animation: none; } }
</style>
