/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { computed, inject } from 'vue';
import { host, url } from '@@/js/config.js';
import type { ComputedRef } from 'vue';
import type * as Misskey from 'cherrypick-js';
import type { AccountDecoration, AccountImage } from '@/settings/defs/account.js';
import { $i } from '@/i.js';
import { settingDefs } from '@/settings/catalog.js';
import { settingChangerKey } from '@/settings/change.js';

/** まだ反映していない変更を重ねた、自分のアカウント。ログインしていなければ null */
export function useSampleMe(): ComputedRef<Misskey.entities.MeDetailed | null> {
	const changer = inject(settingChangerKey)!;
	const valueOf = <T>(key: string): T => changer.valueOf(settingDefs.get(key)!);

	return computed(() => {
		if ($i == null) return null;
		const avatar = valueOf<AccountImage | null>('avatar');
		return {
			...$i,
			name: valueOf<string | null>('name'),
			description: valueOf<string | null>('bio'),
			isBot: valueOf<boolean>('isBot'),
			isCat: valueOf<boolean>('isCat'),
			// 外したあとにサーバーが付ける絵
			avatarUrl: avatar?.url ?? `${url}/identicon/${$i.username.toLowerCase()}@${host}`,
			avatarBlurhash: avatar?.id === $i.avatarId ? $i.avatarBlurhash : null,
			bannerUrl: valueOf<AccountImage | null>('banner')?.url ?? null,
			avatarDecorations: valueOf<AccountDecoration[]>('avatarDecoration') as Misskey.entities.MeDetailed['avatarDecorations'],
			showUtageSuccessCount: valueOf<boolean>('badgeUtageOk'),
			showUtageInterruptionCount: valueOf<boolean>('badgeUtageNg'),
			showHataskFlowerCount: valueOf<boolean>('badgeFlower'),
		};
	});
}
