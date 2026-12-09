<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
プロフィールのカード（設計 6.6。モック ui/note-card.js の openProfileCard の写し）。ガラスの板に ×・顔と名前・自己紹介・ボタンの並び。
フォローリクエストなら許可・拒否、フォローされていてまだフォローしていなければ「フォローし返す」、どちらもなければ「フォローする」、
いつも「プロフィールを開く」（本物の画面）。モックの作り物の代わりに、本物の API（following/create・following/requests/accept・reject）を使う。
ボタンを押すとカードは閉じ、済んだら UI V の知らせで知らせる（断られたら本物と同じくダイアログ）。
開け閉め・外を押したとき・Esc の窓の分・フォーカスを戻すのはカードの層（VCardsLayer）。ここは × とカードの中の Esc を close で知らせる。
DOM・class 名・aria・CSS の値と時間はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<div
	ref="cardEl"
	:class="[c('note-card', 'glass', 'profile'), closing ? c('closing') : []]"
	role="dialog"
	:aria-label="i18n.tsx._hata._uiV.profileCard.label({ name: who.name })"
	tabindex="-1"
	@keydown="onKeydown"
>
	<button type="button" :class="c('glass-btn', 'icon-btn', 'small', 'nc-close')" :aria-label="i18n.ts._hata._uiV.noteCard.close" :title="i18n.ts._hata._uiV.noteCard.close" @click="emit('close', true)">
		<i class="ti ti-x" aria-hidden="true"></i>
	</button>
	<div :class="c('nc-head')">
		<canvas v-face="{ person: who, image: avatar, size: 80 }"></canvas>
		<div>
			<!-- 名前は本物の MkUserName と同じく plain の Mfm（絵文字を絵にする） -->
			<div :class="c('nc-name')"><Mfm :text="who.name" :author="user" :plain="true" :nowrap="true" :emojiUrls="user.emojis"/></div>
			<div :class="c('nc-handle')">{{ who.handle }}</div>
		</div>
	</div>
	<!-- 自己紹介は本物のユーザーのポップアップと同じく Mfm（全部の MFM） -->
	<div v-if="user.description" :class="c('nc-text')"><Mfm :text="user.description" :author="user" :emojiUrls="user.emojis"/></div>
	<div :class="c('nc-acts', 'text')">
		<button v-for="b in buttons" :key="b.label" type="button" :class="[c('glass-btn'), b.send ? c('send-btn') : []]" @click="press(b.run)">{{ b.label }}</button>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, inject, onBeforeUnmount, onMounted, shallowRef, useCssModule, useTemplateRef } from 'vue';
import { acceptFollowRequest, followUser, rejectFollowRequest, showError, userPath } from '../data/cards.js';
import { loadAvatarImage } from '../data/avatar.js';
import { toPerson } from '../data/presence.js';
import { V_ACTIONS } from '../inject.js';
import { vFace } from './face.js';
import { placeCard } from './card-place.js';
import type * as Misskey from 'cherrypick-js';
import Mfm from '@/components/global/MkMfm.js';
import { i18n } from '@/i18n.js';
import { userName } from '@/filters/user.js';
import { $i } from '@/i.js';

const props = defineProps<{
	/** 出す人（users/show の返事。フォローの間柄が付いてくる） */
	user: Misskey.entities.UserDetailed;
	/** 閉じている途中（消える動き） */
	closing: boolean;
}>();

const emit = defineEmits<{
	/** 閉じたい。restore：× や Esc なので、開く前の所へフォーカスを戻す */
	close: [restore: boolean];
}>();

const T = computed(() => i18n.ts._hata._uiV.profileCard);
const tsx = i18n.tsx._hata._uiV.profileCard;
const actions = inject(V_ACTIONS, null);

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const cardEl = useTemplateRef<HTMLElement>('cardEl');

// 名前は本物の画面と同じく、ニックネームの設定も見る
const who = computed(() => ({ ...toPerson(props.user, false), name: userName(props.user) }));
const avatar = shallowRef<HTMLImageElement | null>(null);
let disposed = false;

/** フォローの間柄（自分なら付いてこない） */
const rel = computed(() => props.user as Partial<Misskey.entities.UserDetailedNotMeOnly>);

type Act = { label: string; send?: boolean; run: () => Promise<void> };

const buttons = computed<Act[]>(() => {
	const u = props.user;
	const name = who.value.name;
	const list: Act[] = [];
	if (u.id !== $i?.id) {
		if (rel.value.hasPendingFollowRequestToYou) {
			list.push(
				{ label: T.value.accept, send: true, run: async () => { await acceptFollowRequest(u.id); actions?.toast(tsx.accepted({ name })); } },
				{ label: T.value.reject, run: async () => { await rejectFollowRequest(u.id); actions?.toast(tsx.rejected({ name })); } },
			);
		} else if (!rel.value.isFollowing && !rel.value.hasPendingFollowRequestFromYou) {
			list.push({
				label: rel.value.isFollowed ? T.value.followBack : T.value.follow,
				send: true,
				run: async () => {
					await followUser(u.id);
					// 鍵のかかった人には、フォローではなくフォローリクエストが届く
					actions?.toast(u.isLocked ? tsx.followRequested({ name }) : tsx.followed({ name }));
				},
			});
		}
	}
	list.push({ label: T.value.openProfile, run: async () => { actions?.openRoute(userPath(u)); } });
	return list;
});

/** ボタン：カードを閉じてから行う（モックと同じ）。断られたら本物と同じく出す */
function press(run: () => Promise<void>) {
	emit('close', false);
	run().catch(showError);
}

/** カードの中の Esc：窓まで届けずに閉じ、開く前の所へフォーカスを戻す */
function onKeydown(e: KeyboardEvent) {
	if (e.key !== 'Escape') return;
	e.stopPropagation();
	emit('close', true);
}

onMounted(() => {
	const el = cardEl.value;
	if (el) {
		placeCard(el);
		el.focus({ preventScroll: true });
	}
	loadAvatarImage(who.value).then(img => {
		if (!disposed && img != null) avatar.value = img;
	}).catch(() => {});
});

onBeforeUnmount(() => {
	disposed = true;
});
</script>

<style lang="scss" module>
@use '../glass/v-note-card' as nc;

/* 投稿のカードとプロフィールのカードの殻（ガラス・×・開く動きと消える動き） */
@include nc.note-card-shell;

/* 人が書いた文は、今の字のまま（モック 48 行のプロフィールのカードの分） */
.nc-text, .nc-name, .nc-handle { font-family: var(--font-content); }

/* 送るボタンの色（モック 103 行。フォローする・許可） */
.send-btn { background: rgba(255,207,138,.22); border-color: rgba(255,207,138,.45); }

/* 顔と名前・自己紹介・ボタンの並び（モック 355〜360 行・366・367 行） */
/* 長い名前・ハンドルは 1 行で「…」で切る（カードの列は minmax(0, 1fr)、名前の箱は縮められる） */
.profile { grid-template-columns: minmax(0, 1fr); }
.nc-head { display: flex; gap: 10px; align-items: center; padding-right: 36px; }
.nc-head canvas { flex: none; width: 40px; height: 40px; border-radius: 50%; }
.nc-head > div { flex: 1; min-width: 0; }
.nc-name { font-size: 14px; font-weight: 600; }
.nc-handle { font-size: 11.5px; color: var(--ink-dim); }
.nc-name, .nc-handle { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nc-text { font-size: 14px; line-height: 1.7; -webkit-user-select: text; user-select: text; }
/* 本物の自己紹介は改行と長い字を含む（モックは 1 行の作り物） */
.nc-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.nc-acts { display: flex; gap: 6px; justify-content: space-between; }
.nc-acts.text { justify-content: flex-start; flex-wrap: wrap; }
/* ボタンの字が長くても、板の幅に収める */
.nc-acts.text .glass-btn { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
</style>
