/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Component } from 'vue';

/** 「？」の見本。鍵は SettingHelp の sample。部品は on（オンの側か）を受け取り、同じ画面の部品でオフとオンの違いを見せる。開いたときに読み込む */
export const helpSamples: Readonly<Record<string, () => Promise<{ default: Component }>>> = {};
