/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 旗鯖fork: チャンネルの色。画面の style にそのまま入るので、色コード（#rgb・#rgba・#rrggbb・#rrggbbaa）と色の名前だけを通す。
 * 変えるときは、保存済みの値を直すマイグレーション（normalize-channel-color）とのずれに注意する
 */
export const channelColorParam = {
	type: 'string',
	minLength: 1,
	maxLength: 16,
	pattern: '^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|[a-zA-Z]+)$',
} as const;
