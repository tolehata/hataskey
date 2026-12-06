/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V の根（ui/virtual.vue）が配る、景色（V_WORLD）と部品どうしの呼び合いの口（V_ACTIONS）。
// V_ACTIONS は virtual.vue が 1 つだけ作って配り、入れ替えない。中身（投稿・人・投稿欄・画面を開く）は、
// それを受け持つ部品が registerActions であとから入れる。入るまでは何もしない。goToPage は景色を回す。

import type { InjectionKey } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { VWorld } from './world-types.js';

export type VActions = {
	/** 本物の画面を開く（臨時のページ。Task 28） */
	openRoute(path: string): void;
	/** 投稿のカードを開く（Task 22） */
	openNote(note: string | Misskey.entities.Note): void;
	/** 人のカードを開く（Task 22） */
	openProfile(userId: string): void;
	/** 浮かぶ投稿欄を開く（Task 23） */
	openComposer(o?: { reply?: Misskey.entities.Note; renote?: Misskey.entities.Note }): void;
	/** そのページへ回る（景色の goToPage） */
	goToPage(uid: string): void;
};

/** あとから入れる中身。goToPage は景色が受け持つので入れない */
export type VActionHandlers = Pick<VActions, 'openRoute' | 'openNote' | 'openProfile' | 'openComposer'>;

export const V_WORLD: InjectionKey<VWorld> = Symbol('V_WORLD');
export const V_ACTIONS: InjectionKey<VActions> = Symbol('V_ACTIONS');

/** createVActions で作った物の、今の中身 */
const tables = new WeakMap<VActions, Partial<VActionHandlers>>();

/** 部品どうしの呼び合いの口を作る。配った物はずっと同じで、中身だけが registerActions で替わる */
export function createVActions(world: Pick<VWorld, 'goToPage'>): VActions {
	const handlers: Partial<VActionHandlers> = {};
	const actions: VActions = {
		openRoute: path => { handlers.openRoute?.(path); },
		openNote: note => { handlers.openNote?.(note); },
		openProfile: userId => { handlers.openProfile?.(userId); },
		openComposer: o => { handlers.openComposer?.(o); },
		goToPage: uid => { world.goToPage(uid); },
	};
	tables.set(actions, handlers);
	return actions;
}

/**
 * 中身を入れる。返す関数で外す（そのときまだ自分の入れた中身が入っているものだけを外す）。
 * 部品からは `onBeforeUnmount(registerActions(inject(V_ACTIONS)!, { openNote }))` のように使う
 */
export function registerActions(actions: VActions, partial: Partial<VActionHandlers>): () => void {
	const handlers = tables.get(actions);
	if (!handlers) throw new Error('registerActions: the actions were not made by createVActions');
	const keys = (Object.keys(partial) as (keyof VActionHandlers)[]).filter(k => typeof partial[k] === 'function');
	for (const k of keys) Object.assign(handlers, { [k]: partial[k] });
	return () => {
		for (const k of keys) {
			if (handlers[k] === partial[k]) delete handlers[k];
		}
	};
}
