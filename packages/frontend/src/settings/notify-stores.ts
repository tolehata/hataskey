/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { accountObject } from './object-store.js';
import type { ObjectStore } from './object-store.js';
import type { SettingStore } from './types.js';

// 通知の受信設定（notificationRecieveConfig）の、種類ごとの保存先。
// 全体を 1 つの保存先で持つので、続けて 2 つの種類を変えても、前の変更を古い全体で消さない

/** 通知を受け取る相手。list は、そのリストのメンバーだけ */
export type NotificationRecieve =
	| { type: 'all' | 'following' | 'follower' | 'mutualFollow' | 'followingOrFollower' | 'never' }
	| { type: 'list'; userListId: string };

type ReceiveConfig = Record<string, NotificationRecieve>;

const ALL: NotificationRecieve = { type: 'all' };
const NEVER: NotificationRecieve = { type: 'never' };

// i/update の型には、autoRenoteStopped・login・createToken・earthquake・addedToPrivateChannel・removedFromPrivateChannel の鍵が無い。
// サーバーは受け取って保存するので（今の画面も送っている）、型の穴はここで 1 回だけ広げる
const config = accountObject('notificationRecieveConfig') as unknown as ObjectStore<ReceiveConfig>;

/** 1 つの種類の、受け取る相手 */
export function receiveWhom(type: string): SettingStore<NotificationRecieve> {
	return config.field(type, ALL);
}

/** 1 つの種類の、受け取る（all）か受け取らない（never）か。ほかの相手が入っていても、受け取る側に数える */
export function receiveSwitch(type: string): SettingStore<boolean> {
	const inner = receiveWhom(type);
	const self: SettingStore<boolean> = {
		get: () => inner.get().type !== 'never',
		set: on => inner.set(on ? ALL : NEVER),
		reset: () => self.set(self.initial()),
		initial: () => inner.initial().type !== 'never',
		snapshot: () => inner.snapshot(),
		showSaved: () => inner.showSaved?.(),
		prefKeys: [],
	};
	return self;
}
