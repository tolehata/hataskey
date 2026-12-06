/* SPDX-License-Identifier: AGPL-3.0-only */
import { i18n } from '@/i18n.js';
const labels = {
	deleteHatadyRecord: () => i18n.ts._hata._recordModeration.logTypeDeleteHatady,
	deleteHataskRecord: () => i18n.ts._hata._recordModeration.logTypeDeleteHatask,
	warnHatadyUser: () => i18n.ts._hata._recordModeration.logTypeWarnHatady,
	warnHataskUser: () => i18n.ts._hata._recordModeration.logTypeWarnHatask,
} as const satisfies Record<string, () => string>;
export const isRecordModerationLog = (type: string) => Object.hasOwn(labels, type);
export const moderationLogLabel = (type: string): string => isRecordModerationLog(type)
	? labels[type as keyof typeof labels]()
	: (i18n.ts._moderationLogTypes as Record<string, string>)[type] ?? type;
