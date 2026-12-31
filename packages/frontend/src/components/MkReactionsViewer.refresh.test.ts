/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { entities } from 'misskey-js';

const mocks = vi.hoisted(() => ({ popup: vi.fn(), entry: { delta: {} } as { delta: Record<string, number> } | undefined }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), misskeyApiGet: vi.fn() }));
vi.mock('@/os.js', () => ({ popup: mocks.popup, popupMenu: vi.fn(), confirm: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: true, reactionsDisplaySize: 'medium', showAvailableReactionsFirstInNote: false } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@@/js/emojilist.js', () => ({ getUnicodeEmojiOrNull: () => null, isSupportedEmoji: () => true }));
vi.mock('@/custom-emojis.js', async () => {
	const { ref } = await import('vue');
	return { customEmojis: ref([]), customEmojisMap: new Map() };
});
vi.mock('@/utility/haptic.js', () => ({ haptic: vi.fn() }));
vi.mock('@/utility/sound.js', () => ({ playMisskeySfx: vi.fn() }));
vi.mock('@/composables/use-note-capture.js', () => ({ noteEvents: { emit: vi.fn() } }));
vi.mock('@/composables/use-tooltip.js', () => ({ useTooltip: vi.fn() }));
vi.mock('@/utility/emoji-mute.js', async () => {
	const { ref } = await import('vue');
	return { mute: vi.fn(), unmute: vi.fn(), checkMuted: () => ref(false) };
});
vi.mock('@/utility/emoji-palette.js', () => ({ addToEmojiPalette: vi.fn() }));
vi.mock('@/utility/hidden-reactions.js', () => ({ hideReaction: vi.fn(), unhideReaction: vi.fn(), isReactionHidden: () => false }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/muted-users.js', async () => {
	const { ref } = await import('vue');
	return { fetchMutedUsers: vi.fn(), isMutedUser: () => false, mutedUsersRevision: ref(0) };
});
vi.mock('@/utility/muted-reactions.js', async () => {
	const { ref } = await import('vue');
	return { getMutedReactions: () => mocks.entry, requestMutedReactions: vi.fn(), mutedReactionsRevision: ref(0) };
});
vi.mock('@/utility/hatasaba-device-prefs.js', async () => {
	const { ref } = await import('vue');
	return { hideMutedReactionsLocal: ref(true) };
});
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _reactionVisibility: { hideMutedAgain: 'hide', mutedCount: '{count}' } } } } }));
vi.mock('./MkCustomEmojiDetailedDialog.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkReactionsViewer.details.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkReactionEffect.vue', () => ({ default: { name: 'ReactionEffect', render: () => null } }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: { render: () => h('i') } }));

import Viewer from './MkReactionsViewer.vue';
import { mutedReactionsRevision } from '@/utility/muted-reactions.js';

const cleanups: (() => void)[] = [];
beforeEach(() => { mocks.popup.mockReset().mockReturnValue({ dispose: vi.fn() }); mocks.entry = { delta: {} }; });
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

function mount(reactions: Record<string, number>, myReaction: string | null = null) {
	const props = ref({ noteId: 'note', reactions, reactionEmojis: {}, myReaction, note: { id: 'note', user: { host: null } } as entities.Note, refreshRevision: 0 });
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Viewer, props.value) });
	app.directive('ripple', {});
	app.mount(host);
	cleanups.push(() => app.unmount());
	return { props, count: (reaction: string) => host.textContent?.includes(reaction) ?? false };
}

const settle = async () => { for (let i = 0; i < 4; i++) await nextTick(); };
const played = () => mocks.popup.mock.calls.map(call => (call[1] as { reaction: string }).reaction);

describe('リアクションの演出', () => {
	test('取り直しで増えた件数・現れた種類では出さず、そのあとに付いた分では出す', async () => {
		const { props, count } = mount({ '👍': 1 });
		expect(played()).toEqual([]);
		Object.assign(props.value, { reactions: { '👍': 4, '🎉': 2 }, refreshRevision: 1 });
		await settle();
		expect(count('4')).toBe(true);
		expect(played()).toEqual([]);

		props.value.reactions = { '👍': 5, '🎉': 2 };
		await settle();
		props.value.reactions = { '👍': 5, '🎉': 2, '❤': 1 };
		await settle();
		expect(played()).toEqual(['👍', '❤']);
	});

	test('件数が変わらない取り直しのあとも、次に付いた分では出す', async () => {
		const { props } = mount({ '👍': 1 });
		props.value.refreshRevision = 1;
		await settle();
		props.value.reactions = { '👍': 2 };
		await settle();
		expect(played()).toEqual(['👍']);
	});

	test('ミュートした人の分を調べ終えてから件数が出るときも、取り直しの分では出さない', async () => {
		const { props, count } = mount({ '👍': 1 });
		mocks.entry = undefined;
		Object.assign(props.value, { reactions: { '👍': 4, '🎉': 2 }, refreshRevision: 1 });
		await settle();
		expect(count('4')).toBe(false);
		mocks.entry = { delta: { '🎉': 1 } };
		mutedReactionsRevision.value++;
		await settle();
		expect(count('4')).toBe(true);
		expect(played()).toEqual([]);

		props.value.reactions = { '👍': 5, '🎉': 2 };
		await settle();
		expect(played()).toEqual(['👍']);
	});

	test('自分の分だけを先に出し、調べ終えてから全体の件数にするときも、開いただけでは出さない', async () => {
		mocks.entry = undefined;
		const { count } = mount({ '👍': 4 }, '👍');
		await settle();
		expect(count('1')).toBe(true);
		mocks.entry = { delta: {} };
		mutedReactionsRevision.value++;
		await settle();
		expect(count('4')).toBe(true);
		expect(played()).toEqual([]);
	});
});
