/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 体・安全にかかわる注意を持つ項目。札に警告の印を付け、オンにする前に注意を出して確かめる

import type { SettingDef } from './types.js';
import * as os from '@/os.js';

/** 定義に足す caution と confirm。risky が true を返す値にするときだけ聞く。渡さなければ、オンにするときだけ */
export function withCaution<T = boolean>(title: string, lines: readonly string[], risky: (value: T) => boolean = value => value === true): Pick<SettingDef<T>, 'caution' | 'confirm'> {
	return {
		caution: lines,
		confirm: async value => {
			if (!risky(value)) return true;
			const { canceled } = await os.confirm({ type: 'warning', title, text: lines.join('\n\n') });
			return !canceled;
		},
	};
}
