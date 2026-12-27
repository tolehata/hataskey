/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { entities } from 'misskey-js';

const mocks = vi.hoisted(() => ({ entry: undefined as { delta: Record<string, number> } | undefined }));
vi.mock('@/components/MkReactionsViewer.reaction.vue', () => ({ default: {
	props: ['reaction', 'count', 'myReaction'],
	render(this: { reaction: string; myReaction: string | null; count: number }) { return h('span', { 'data-reaction': this.reaction, 'data-mine': this.myReaction === this.reaction }, String(this.count)); },
} }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, showAvailableReactionsFirstInNote: false } } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: new Map() }));
vi.mock('@@/js/emojilist.js', () => ({ isSupportedEmoji: () => true }));
vi.mock('@/utility/emoji-mute.js', async () => {
	const { ref } = await import('vue');
	return { checkMuted: () => ref(false) };
});
vi.mock('@/utility/muted-users.js', async () => {
	const { ref } = await import('vue');
	return { fetchMutedUsers: vi.fn(), mutedUsersRevision: ref(0) };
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

import Viewer from './MkReactionsViewer.vue';
import { mutedReactionsRevision } from '@/utility/muted-reactions.js';

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); mocks.entry = undefined; });

describe('standard reaction viewer pending actor lookup', () => {
	test('does not re-render when another note\'s lookup finishes, and still applies its own result', async () => {
		const updated = vi.fn();
		mocks.entry = { delta: {} };
		const host = window.document.createElement('div');
		const app = createApp({ render: () => h(Viewer, { noteId: 'note', reactions: { '👍': 3, '🎉': 2 }, reactionEmojis: {}, myReaction: null, note: { id: 'note' } as entities.Note }) });
		app.mixin({ updated });
		app.mount(host); cleanups.push(() => app.unmount());
		const texts = () => [...host.querySelectorAll('[data-reaction]')].map(el => `${el.getAttribute('data-reaction')}${el.textContent}`);
		expect(texts()).toEqual(['👍3', '🎉2']);
		for (let i = 0; i < 5; i++) {
			mutedReactionsRevision.value++;
			await nextTick();
		}
		expect(updated).not.toHaveBeenCalled();
		mocks.entry = { delta: { '🎉': 2, '👍': 1 } };
		mutedReactionsRevision.value++;
		await nextTick();
		expect(texts()).toEqual(['👍2']);
		mocks.entry = { delta: {} };
		mutedReactionsRevision.value++;
		await nextTick();
		expect(texts()).toEqual(['👍3', '🎉2']);
	});

	test('reacts to myReaction alone and updates replacement and removal without revealing unknown actors', async () => {
		const props = ref({ noteId: 'note', reactions: { '👍': 3, '🎉': 2 }, reactionEmojis: {}, myReaction: null as string | null, note: { id: 'note' } as entities.Note });
		const host = window.document.createElement('div');
		const app = createApp({ render: () => h(Viewer, props.value) });
		app.mount(host); cleanups.push(() => app.unmount());
		expect(host.querySelectorAll('[data-reaction]')).toHaveLength(0);
		props.value.myReaction = '👍'; await nextTick();
		expect(host.querySelectorAll('[data-reaction]')).toHaveLength(1);
		expect(host.querySelector('[data-reaction="👍"]')?.textContent).toBe('1');
		props.value.myReaction = '🎉'; await nextTick();
		expect(host.querySelector('[data-reaction="👍"]')).toBeNull();
		expect(host.querySelector('[data-reaction="🎉"]')?.textContent).toBe('1');
		props.value.myReaction = null; await nextTick();
		expect(host.querySelectorAll('[data-reaction]')).toHaveLength(0);
	});
});
