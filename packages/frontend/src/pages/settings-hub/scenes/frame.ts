/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { InjectionKey } from 'vue';

/** 見本の枠（SceneFrame）が、作り直す見本をまたいで持っておく物 */
export type SceneFrameState = {
	/** 枠を開いた時刻。作り直しても、ノートの日時が今に戻らないようにする */
	openedAt: number;
	/** 最後に見せた「新しいノートの現れ方」 */
	arrival?: string;
	/** 用意している見本を見せるときに呼ぶ。先に用意した見本の分は、見せずに終わるので忘れる */
	whenShown(callback: () => void): void;
};

export const sceneFrameKey: InjectionKey<SceneFrameState> = Symbol('settingSceneFrame');
