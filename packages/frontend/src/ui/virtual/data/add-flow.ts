/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ＋の追加メニューのつなぎ（設計 4.6。モック main.js 1350〜1375 行の pickAdd・createAddSheet、ui/add-sheet.js の開け閉め、
// 1297〜1310 行の closePopups）。virtual.vue で 1 つだけ作る。板（chrome/VAddSheet.vue）は props と emit だけを持ち、
// 開いているか・並べる項目・閉じる時機・選んだあとの行き先はここが持つ。
// - 項目：logic/add-menu.js の addItemsFor（今いるページの項目が先頭）の並びと絵で、字は locales（_hata._uiV.add.items）。
//   移した .js の日本語は出さない（英語の設定で日本語が混じらないように）。
// - 開く・閉じる：＋（toggle）・幕・Esc・ページを離れた・扉が閉まり始めた・階が変わった。開いている間は Esc の積み重ね
//   （esc.ts の escStack）に入り、どの道で閉じても抜ける（それだけでブラウザの戻るの順にも入る。use-v-history.ts）。
//   focusBack は、閉じたあとに ＋ へフォーカスを返すか（× になった ＋・幕・Esc は返す。項目を選んだ・ページを移ったは返さない）。
// - 選ぶ：「ノートを書く」は浮かぶ投稿欄（openComposer）。ほかはそのページへ回り（今いるならそのまま。openRoute は輪にない種類なら
//   臨時のページを開く）、着いたら（pageSettled）その板の口（VPageHost の createOf）へ本物の作成を渡す。渡す値は本物の HataGoes の
//   外枠（pages/hatagoes.vue）の create(app, kind) と同じ（ADD_CREATE）。着く前に別のページで止まった・扉が閉まり始めたら、やめる。
// - createOn は、集中タイマーの「記録する」も使う（Hatady の板へ回って、本物の Hatask と同じく create('hatady', 'activity')）。

import { nextTick, ref, shallowRef } from 'vue';
import { escStack } from '../esc.js';
import { PAGE_PATHS } from '../pages.js';
import { addItemsFor } from '../logic/add-menu.js';
import type { Ref, ShallowRef } from 'vue';
import type { VRingEntry, VWorld } from '../world-types.js';
import type { HatagoesApp } from '@/utility/hatagoes-catalog.js';
import { i18n } from '@/i18n.js';

/** Esc の積み重ねの名前（モックと同じ） */
export const ADD_ESC_ID = 'add-sheet';

/** 板の口（VAppPane の create。VGlassPage が渡し、VPageHost が uid で引く）。外枠の create(app, kind) と同じ値を受ける */
export type VBoardCreate = (app: HatagoesApp, kind: string) => void;

/** 追加メニューの 1 行。kind は押したときに回る先のページの種類 */
export type VAddItem = { id: string; icon: string; kind: string; label: string; desc: string };

type AddItemId = keyof typeof i18n.ts._hata._uiV.add.items;

/** 項目ごとの本物の作成（外枠の create(app, kind) に渡す値。外枠の createKinds の garden・recipe・cooking と同じ名前）。ノートは作成ではない */
export const ADD_CREATE: Readonly<Partial<Record<string, { app: HatagoesApp; kind: string }>>> = Object.freeze({
	event: { app: 'hatask', kind: 'event' },
	todo: { app: 'hatask', kind: 'todo' },
	mood: { app: 'hatask', kind: 'mood' },
	meal: { app: 'hatask', kind: 'meal' },
	cooking: { app: 'hatask', kind: 'cooking' },
	flower: { app: 'hatask', kind: 'garden' },
});

/** そのページで出す項目（今いるページの項目が先頭）。字は locales から */
export function addItems(kind: string): VAddItem[] {
	const words = i18n.ts._hata._uiV.add.items;
	return (addItemsFor(kind) as { id: string; icon: string; kind: string }[]).map(item => {
		const w = words[item.id as AddItemId];
		return { id: item.id, icon: item.icon, kind: item.kind, label: w.label, desc: w.desc };
	});
}

/** 板がまだ描けていない（口がない）とき、待つ回数（Vue の描く時機ごとに 1 回） */
const CREATE_TRIES = 8;

export type VAddFlow = {
	/** 板が開いているか */
	open: Readonly<Ref<boolean>>;
	/** 開いたときの項目 */
	items: Readonly<ShallowRef<VAddItem[]>>;
	/** 閉じたあとに ＋ へフォーカスを返すか（最後に閉じたときの値） */
	focusBack: Readonly<Ref<boolean>>;
	/** ＋：開いていれば閉じ、閉じていれば開く */
	toggle(): void;
	/** 開く（開いていれば何もしない） */
	show(): void;
	/** 閉じる。focusBack なら ＋ へフォーカスを返す（×・幕・Esc） */
	close(focusBack?: boolean): void;
	/** 項目を選んだ（閉じてから行き先へ） */
	pick(id: string): void;
	/** その種類のページへ回って（今いるならそのまま）、着いたらその板で本物の作成を開く */
	createOn(pageKind: string, app: HatagoesApp, kind: string): void;
	dispose(): void;
};

export function useAddFlow(o: {
	world: Pick<VWorld, 'events'>;
	/** 今の輪（臨時のページを含む） */
	ring(): readonly VRingEntry[];
	/** 今のページの uid */
	current(): string | null;
	/** 浮かぶ投稿欄を開く（VActions.openComposer） */
	openComposer(): void;
	/** 輪のページか臨時のページを開く（VActions.openRoute） */
	openRoute(path: string): void;
	/** その板の口へ作成を渡す。口がまだない（描けていない）なら false */
	create(uid: string, app: HatagoesApp, kind: string): boolean;
}): VAddFlow {
	const open = ref(false);
	const items = shallowRef<VAddItem[]>([]);
	const focusBack = ref(false);
	/** 輪が止まっているページ（離れたら null） */
	let settled: string | null = null;
	/** 着いたら作るもの（回っている途中） */
	let pending: { pageKind: string; app: HatagoesApp; kind: string } | null = null;
	/** 作るたびに増やす（待っている間に次を頼まれたら、前のものは渡さない） */
	let serial = 0;
	let disposed = false;

	const kindOf = (uid: string | null) => (uid == null ? null : o.ring().find(entry => entry.uid === uid)?.kind ?? null);

	function show() {
		if (open.value) return;
		const cur = o.current();
		items.value = addItems(kindOf(cur) ?? 'home');
		open.value = true;
		escStack.open(ADD_ESC_ID, () => close(true));
	}

	function close(back = true) {
		if (!open.value) return;
		focusBack.value = back;
		open.value = false;
		escStack.close(ADD_ESC_ID);
	}

	/** 板の口へ作成を渡す。描けていなければ、描く時機ごとに少し待つ */
	function createAt(uid: string, app: HatagoesApp, kind: string) {
		const mine = ++serial;
		let left = CREATE_TRIES;
		const attempt = () => {
			if (disposed || mine !== serial) return;
			if (o.create(uid, app, kind) || --left <= 0) return;
			void nextTick(attempt);
		};
		void nextTick(attempt);
	}

	function createOn(pageKind: string, app: HatagoesApp, kind: string) {
		const cur = o.current();
		if (cur != null && settled === cur && kindOf(cur) === pageKind) {
			pending = null;
			createAt(cur, app, kind);
			return;
		}
		pending = { pageKind, app, kind };
		serial++;
		o.openRoute(PAGE_PATHS[pageKind]);
	}

	function pick(id: string) {
		close(false);
		if (id === 'note') {
			o.openComposer();
			return;
		}
		const item = addItemsFor('home').find((x: { id: string }) => x.id === id) as { kind: string } | undefined;
		const make = ADD_CREATE[id];
		if (item && make) createOn(item.kind, make.app, make.kind);
	}

	const offs = [
		o.world.events.on('pageSettled', ({ uid }) => {
			settled = uid;
			const want = pending;
			if (!want) return;
			pending = null;
			// 着く前に別のページで止まったら、やめる
			if (kindOf(uid) === want.pageKind) createAt(uid, want.app, want.kind);
		}),
		o.world.events.on('pageLeave', () => {
			settled = null;
			close(false);
		}),
		o.world.events.on('rideStarted', () => {
			pending = null;
			close(false);
		}),
		o.world.events.on('floorArrived', () => close(false)),
	];

	return {
		open,
		items,
		focusBack,
		toggle() {
			if (open.value) close(true);
			else show();
		},
		show,
		close,
		pick,
		createOn,
		dispose() {
			disposed = true;
			pending = null;
			for (const off of offs.splice(0)) off();
			if (!open.value) return;
			open.value = false;
			escStack.close(ADD_ESC_ID);
		},
	};
}
