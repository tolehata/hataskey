/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: HataIgo の対局は廃止した。保存済みの対局の記録（models/HataigoGame.ts）を読むための型だけを残す。
export type BoardSize = 9 | 13 | 19;
export type Color = 'black' | 'white';
export type Point = { readonly x: number; readonly y: number };
