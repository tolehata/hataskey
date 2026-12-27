/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { InjectionKey } from 'vue';

/**
 * 旗鯖fork: TL が 1 ページを読み終えるまで待つ関数（読んでいなければすぐ済む）。
 * TL は読めた投稿から順に出すので、中のカードが引用・返信先・よその本文をすぐ読むと、相手のサーバーへの同時の要求が増え、
 * 同じページにある投稿も重ねて読んでしまう。カードはこれを待ってから読む。TL の外のカードには渡らない。
 */
export const concrntPageReadKey: InjectionKey<() => Promise<void>> = Symbol('concrntPageRead');
