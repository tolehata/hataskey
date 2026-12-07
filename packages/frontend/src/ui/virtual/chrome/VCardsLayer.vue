<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
カードの層（設計 6.6。モック index.html の #cards の層と、ui/note-card.js の closeCurrent・show・closeNoteCard の写し）。
VActions.openNote・openProfile の中身を入れ、投稿のカード（VNoteCard）とプロフィールのカード（VProfileCard）を 1 枚ずつ出す。
投稿は id なら notes/show、人は users/show で読んでから開く（読んでいる間に別のものを開いた・閉じたら、遅れて届いたものは出さない）。
×・外を押す・Esc で閉じ、× と Esc は開く前の所へフォーカスを戻す（仕様 7.11）。閉じたカードは消える動き（.closing）の 260ms のあとに外す。
「外」は UI V の根（この層の親）の中だけ。本物の画面のポップアップ（リアクションの選び板・リノートのメニュー・通報のダイアログ）は
根の外の共通の層（XCommon）に出るので、そこを押してもカードは閉じない。ページを移った・扉が閉まり始めたら閉じる（モック main.js の closePopups）。
-->

<template>
<div id="v-cards" ref="layerEl" :class="c('layer')">
	<template v-for="card in cards" :key="card.id">
		<VNoteCard v-if="card.kind === 'note'" :data-card="card.id" :note="card.note" :closing="card.closing" @close="restore => onCardClose(card.id, restore)"/>
		<VProfileCard v-else :data-card="card.id" :user="card.user" :closing="card.closing" @close="restore => onCardClose(card.id, restore)"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { inject, onBeforeUnmount, onMounted, shallowRef, useCssModule, useTemplateRef } from 'vue';
import { fetchNote, fetchUser } from '../data/cards.js';
import { escStack } from '../esc.js';
import { V_ACTIONS, V_WORLD, registerActions } from '../inject.js';
import VNoteCard from './VNoteCard.vue';
import VProfileCard from './VProfileCard.vue';
import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import { getAppearNote } from '@/utility/get-appear-note.js';

type Note = Misskey.entities.Note;
type UserDetailed = Misskey.entities.UserDetailed;
type Card = { id: number; closing: boolean } & ({ kind: 'note'; note: Note } | { kind: 'profile'; user: UserDetailed });

/** 消える動き（.note-card.closing の card-out .26s）のあとに外す */
const CLOSE_MS = 260;
const ESC_ID = 'note-card';

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

const actions = inject(V_ACTIONS, null);
const world = inject(V_WORLD, null);
const layerEl = useTemplateRef<HTMLElement>('layerEl');

/** 出ているカード（開いている 1 枚と、消える動きの途中のもの） */
const cards = shallowRef<Card[]>([]);
/** 開いているカードの id */
let currentId: number | null = null;
/** 開く前にフォーカスのあった所（× や Esc で閉じたら戻す） */
let opener: HTMLElement | null = null;
let nextId = 0;
/** 読んでから開く頼みの番号（新しい頼みと閉じるで進み、古い返事を捨てる） */
let request = 0;
let disposed = false;
const timers = new Set<number>();

const cardEl = (id: number) => layerEl.value?.querySelector<HTMLElement>(`:scope > [data-card="${id}"]`) ?? null;

/** 開く前の所。カードの中にフォーカスがあれば（カードから別のカードを開いた）、最初に開く前の所のまま */
function captureOpener(): HTMLElement | null {
	const a = window.document.activeElement;
	if (!(a instanceof HTMLElement) || a === window.document.body) return null;
	if (layerEl.value?.contains(a)) return opener;
	return a;
}

/** 開いているカードを閉じる。restore：× や Esc で閉じたので、開く前の所へフォーカスを戻す（外を押したときは、押した先に任せる） */
function closeCurrent(restore = false) {
	if (currentId == null) return;
	const id = currentId;
	const back = opener;
	currentId = null;
	opener = null;
	escStack.close(ESC_ID);
	cards.value = cards.value.map(k => (k.id === id ? { ...k, closing: true } : k));
	const t = window.setTimeout(() => {
		timers.delete(t);
		cards.value = cards.value.filter(k => k.id !== id);
	}, CLOSE_MS);
	timers.add(t);
	if (restore && back?.isConnected) back.focus({ preventScroll: true });
}

/** 閉じる（読んでいる途中の頼みも捨てる） */
function close(restore = false) {
	request++;
	closeCurrent(restore);
}

/** カードを出す（前のカードは消える動きに入る）。カードは描いたあとに自分で置き場所を決め、自分にフォーカスを移す */
function show(card: { kind: 'note'; note: Note } | { kind: 'profile'; user: UserDetailed }, back: HTMLElement | null) {
	closeCurrent();
	const id = nextId++;
	cards.value = [...cards.value, { ...card, id, closing: false }];
	currentId = id;
	opener = back;
	// フォーカスがカードの外にあっても、窓の Esc で閉じる（最後の読み手の I4）
	escStack.open(ESC_ID, () => close(true));
}

/** 投稿のカードを開く。id なら notes/show で読む。リノートだけの投稿は、リノートした投稿を出す */
function openNote(target: string | Note) {
	const back = captureOpener();
	const my = ++request;
	if (typeof target !== 'string') {
		show({ kind: 'note', note: getAppearNote(target) ?? target }, back);
		return;
	}
	fetchNote(target).then(note => {
		if (disposed || my !== request) return;
		show({ kind: 'note', note: getAppearNote(note) ?? note }, back);
	}, () => {
		if (disposed || my !== request) return;
		actions?.toast(i18n.ts._hata._uiV.noteCard.loadFailed);
	});
}

/** プロフィールのカードを開く（users/show で読む。フォローの間柄・フォローリクエストも付いてくる） */
function openProfile(userId: string) {
	const back = captureOpener();
	const my = ++request;
	fetchUser(userId).then(user => {
		if (disposed || my !== request) return;
		show({ kind: 'profile', user }, back);
	}, () => {
		if (disposed || my !== request) return;
		actions?.toast(i18n.ts._hata._uiV.profileCard.loadFailed);
	});
}

/** カードが閉じたいと言った（× や Esc、ボタンを押した） */
function onCardClose(id: number, restore: boolean) {
	if (id !== currentId) return;
	close(restore);
}

/** 外を押したら閉じる。UI V の根の外（本物の画面のポップアップ）は外に数えない */
function onPointerDown(e: PointerEvent) {
	if (currentId == null) return;
	const t = e.target;
	const root = layerEl.value?.parentElement;
	if (!(t instanceof Node) || !root?.contains(t)) return;
	if (cardEl(currentId)?.contains(t)) return;
	close();
}

const unregister = actions ? registerActions(actions, { openNote, openProfile }) : null;
const offs: Array<() => void> = [];

onMounted(() => {
	window.addEventListener('pointerdown', onPointerDown, true);
	if (world) {
		offs.push(
			world.events.on('pageLeave', () => close()),
			world.events.on('rideStarted', () => close()),
		);
	}
});

onBeforeUnmount(() => {
	disposed = true;
	unregister?.();
	window.removeEventListener('pointerdown', onPointerDown, true);
	for (const off of offs.splice(0)) off();
	for (const t of timers) window.clearTimeout(t);
	timers.clear();
	if (currentId != null) escStack.close(ESC_ID);
});

</script>

<style lang="scss" module>
/* 景色の上の層（モック 52・53 行の .layer と 208 行の #cards。押せるのは中のカードだけ） */
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 22; }
.layer > * { pointer-events: auto; }
</style>
