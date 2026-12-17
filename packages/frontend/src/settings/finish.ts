/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingDef } from './types.js';
import { globalEvents } from '@/events.js';
import { suggestReload } from '@/utility/reload-suggest.js';

/** 保存か反映ができたあとにすること */
export function finishSetting(def: SettingDef, value: unknown): void {
	for (const after of def.after ?? []) {
		switch (after) {
			case 'reload': suggestReload(); break;
			case 'timeline': globalEvents.emit('reloadTimeline'); break;
			case 'notification': globalEvents.emit('reloadNotification'); break;
		}
	}
	def.applied?.(value);
}
