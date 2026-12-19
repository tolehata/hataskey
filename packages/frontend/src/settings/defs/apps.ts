/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { SettingDef } from '../types.js';
import { $i } from '@/i.js';

// 「Hataskeyアプリ」の項目（Hatask・Hatady・HataFeed・地震情報と天気・マスコット）。ページの並びは pages/apps.ts

/** ロールで HataFeed を使えるか */
export const canUseHataFeed = (): boolean => $i?.policies.canAccessHataFeed === true;
/** ロールでマスコットを使えるか */
export const canUseMascot = (): boolean => $i?.policies.canUseMascot === true;

export const appsDefs: SettingDef[] = [];
