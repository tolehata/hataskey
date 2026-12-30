/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import number from '@/filters/number.js';

/** 高さを「120 cm」の形にする */
export function formatHeight(cm: number): string {
	return i18n.tsx._hata._games._tower.cm({ n: number(Math.round(cm)) });
}
