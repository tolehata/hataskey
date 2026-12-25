/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { shallowRef } from 'vue';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { scrollToVisibility, trackNoteAvatarScroll } from './scroll-to-visibility.js';
import { globalEvents } from '@/events.js';
import { prefer } from '@/preferences.js';

vi.mock('@/preferences.js', () => ({ prefer: { s: { displayHeaderNavBarWhenScroll: 'hideHeaderFloatBtn' } } }));

const html = window.document.documentElement;
const route = shallowRef<{ name?: string }>({ name: 'index' });

beforeEach(() => {
	prefer.s.displayHeaderNavBarWhenScroll = 'hideHeaderFloatBtn';
	route.value = { name: 'index' };
	globalEvents.emit('showEl', false);
	globalEvents.emit('showEl2', false);
});

describe('スクロールの向きの共有', () => {
	test('何度呼んでも購読は 1 回で、同じ値を返す', () => {
		const first = scrollToVisibility();
		const second = scrollToVisibility();
		expect(second.showEl).toBe(first.showEl);
		expect(globalEvents.listenerCount('showEl')).toBe(1);
		expect(globalEvents.listenerCount('showEl2')).toBe(1);
		globalEvents.emit('showEl', true);
		expect([first.showEl.value, first.showEl2.value]).toEqual([true, false]);
		globalEvents.emit('showEl2', true);
		expect(first.showEl2.value).toBe(true);
	});

	test('下へスクロール中だけ、ルートに応じた印を html に付ける', () => {
		trackNoteAvatarScroll(route);
		trackNoteAvatarScroll(route);
		expect(html.dataset.noteAvatarScroll).toBeUndefined();
		globalEvents.emit('showEl', true);
		expect(html.dataset.noteAvatarScroll).toBe('index');
		route.value = { name: 'user' };
		expect(html.dataset.noteAvatarScroll).toBe('tab');
		globalEvents.emit('showEl', false);
		expect(html.dataset.noteAvatarScroll).toBeUndefined();
	});

	test('ヘッダーを隠さない設定では印を付けない', () => {
		trackNoteAvatarScroll(route);
		prefer.s.displayHeaderNavBarWhenScroll = 'all';
		globalEvents.emit('showEl', true);
		expect(html.dataset.noteAvatarScroll).toBeUndefined();
	});

	test('ノートとアイコンは描画で showEl を読まず、位置の規則は useSticky より詳細度を上げない', () => {
		const note = readFileSync(`${process.cwd()}/src/components/MkNote.vue`, 'utf8');
		const avatar = readFileSync(`${process.cwd()}/src/components/global/MkAvatar.vue`, 'utf8');
		expect(note).not.toMatch(/\bshowEl\b/);
		expect(note).toContain(':global(:where(html[data-note-avatar-scroll=\'index\'])) .avatar:not(.avatarReplyTo)');
		expect(note).toContain(':global(:where(html[data-note-avatar-scroll=\'tab\'])) .avatar:not(.avatarReplyTo)');
		expect(avatar).not.toMatch(/showEl && !forceOpacity/);
	});
});
