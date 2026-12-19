/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// テーマのカスタマイズのパネルを開く道筋。?from= はもとにするテーマ、?edit= は上書きできる自分のテーマ

import { hubPath } from '../hub-route.js';

export function themeMakeOpenFrom(id: string, own: boolean): string {
	return `${hubPath('look', 'theme', 'themeMake')}&${own ? 'edit' : 'from'}=${encodeURIComponent(id)}`;
}

/** 道筋から、もとにするテーマと上書きするテーマの id を読む */
export function themeMakeQuery(fullPath: string): { from: string | null; edit: string | null } {
	const at = fullPath.indexOf('?');
	const query = new URLSearchParams(at < 0 ? '' : fullPath.slice(at + 1).split('#', 1)[0]);
	return { from: query.get('from'), edit: query.get('edit') };
}

/** カスタマイズのパネルの道筋なら true（?from= などの値だけが違うときは、同じパネルの中） */
export function isThemeMakePath(fullPath: string): boolean {
	const at = fullPath.indexOf('?');
	const path = at < 0 ? fullPath.split('#', 1)[0] : fullPath.slice(0, at);
	const query = new URLSearchParams(at < 0 ? '' : fullPath.slice(at + 1).split('#', 1)[0]);
	return `${path}?open=${query.get('open')}` === hubPath('look', 'theme', 'themeMake');
}
