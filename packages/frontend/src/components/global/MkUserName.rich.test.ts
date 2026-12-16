/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, it, vi } from 'vitest';
import { createApp, h } from 'vue';
import type { entities } from 'cherrypick-js';
import MkUserName from './MkUserName.vue';

vi.mock('@/filters/user.js', () => ({ userName: (u: entities.User) => u.name || u.username }));

function render(name: string, rich = false) {
	const user = { id: 'user', name, username: 'user', emojis: { tulip: '/tulip.png' } } as unknown as entities.User;
	const app = createApp({ render: () => h(MkUserName, { user, rich }) });
	let result: Record<string, unknown> = {};
	app.component('Mfm', {
		props: ['plain', 'text', 'parsedNodes', 'emojiUrls', 'enableEmojiMenu'],
		setup(props) {
			result = { ...props };
			return () => null;
		},
	});
	app.mount(window.document.createElement('div'));
	app.unmount();
	return result;
}

describe('チャットのユーザー名', () => {
	it('装飾と登録絵文字の対応を同時に渡す', () => {
		expect(render('$[tada こはる] :tulip:', true)).toMatchObject({
			plain: false, emojiUrls: { tulip: '/tulip.png' }, enableEmojiMenu: false,
			parsedNodes: [{ type: 'fn' }, { type: 'text' }, { type: 'emojiCode' }],
		});
	});
	it('既定の名前とプロフィール内に入れ子のリンクを作る書き方は簡易表示にする', () => {
		expect(render('$[tada こはる]')).toMatchObject({ plain: true, parsedNodes: null });
		for (const text of ['@other', '[ここ](https://example.com)', '$[tada @other]', '<center>名前</center>']) {
			expect(render(text, true)).toMatchObject({ plain: true, parsedNodes: null });
		}
	});
});
