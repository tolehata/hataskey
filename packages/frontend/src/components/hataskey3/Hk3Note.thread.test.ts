/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import Hk3Note from './Hk3Note.vue';
import TimelinePane from '@/ui/chat/TimelinePane.vue';
import { chatSessionKey } from '@/ui/chat/keys.js';
import { createActivityLog } from '@/ui/chat/activity.js';
import type * as Misskey from 'cherrypick-js';
import { prefer } from '@/preferences.js';

const mocks = vi.hoisted(() => ({
	apiWithDialog: vi.fn(),
	emit: vi.fn(),
	post: vi.fn(),
	popupMenu: vi.fn(),
	api: vi.fn(),
	picker: vi.fn(),
	menu: vi.fn(),
}));

vi.mock('@/os.js', () => ({ registerPostFormInterceptor: vi.fn(), apiWithDialog: mocks.apiWithDialog, post: mocks.post, popupMenu: mocks.popupMenu }));
vi.mock('@/events.js', () => ({ useGlobalEvent: vi.fn(), globalEvents: { emit: mocks.emit } }));
vi.mock('@/i.js', () => ({ $i: { id: 'me', policies: { chatAvailability: 'available' } } }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {
	unrenote: 'Undo renote', cancel: 'Cancel', close: 'Close',
	renote: 'Renote', quote: 'Quote', more: 'More', reply: 'Reply',
	_visibility: { public: 'Public', home: 'Home', followers: 'Followers', specified: 'Direct' },
	_ffVisibility: { private: 'Private' },
	retry: 'Retry',
	like: 'Like', clip: 'Clip', details: 'Details',
	_hata: { _copyVisibility: { title: 'Copy visibility' }, _uiC: {
		seeReplies: 'Show replies', hideReplies: 'Hide replies', writeReply: 'Write reply', openConversation: 'Open conversation',
		dm: 'DM', earlier: 'Earlier',
	}, _hataskeyUi3: {
		conversation: 'Conversation', reply: 'Reply', addReaction: 'React', toggleContent: 'Toggle content',
		federateTitle: 'Federated', localOnlyTitle: 'Local only (this server)',
		unrenoteConfirm: 'Undo this renote?', unrenoteConfirmAction: 'Confirm undo',
		attachmentsOnly: 'Attachments only',
	} },
} } }));
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: new Map() }));
vi.mock('@/preferences.js', async () => {
	const { ref } = await import('vue');
	return { prefer: { s: { animation: false }, r: { disableNyaize: ref(false), 'postFormVisibilityBorder.enabled': ref(false), showCopyVisibilityButtonInNoteFooter: ref(false) } } };
});
vi.mock('@/utility/check-word-mute.js', () => ({ checkWordMute: () => false }));
vi.mock('@/composables/use-note-capture.js', () => ({
	noteEvents: { emit: vi.fn() },
	useNoteCapture: ({ note: captured }: { note: { reactions: Record<string, number>; reactionEmojis: Record<string, string> } }) => ({
		$note: { reactions: captured.reactions, reactionEmojis: captured.reactionEmojis, myReaction: null },
		subscribe: vi.fn(),
	}),
}));
vi.mock('@/utility/reaction-picker.js', () => ({ reactionPicker: { show: mocks.picker } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/utility/get-note-menu.js', () => ({ getNoteMenu: mocks.menu, getRenoteMenu: vi.fn(), getCopyNoteLinkMenu: vi.fn(), getAbuseNoteMenu: vi.fn() }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: vi.fn() }));
vi.mock('@/utility/sound.js', () => ({ playMisskeySfx: vi.fn() }));
vi.mock('@@/js/note.js', () => ({ notePage: (linked: { id: string }) => `/notes/${linked.id}` }));
vi.mock('@/filters/user.js', () => ({ userPage: (user: { id: string }) => `/users/${user.id}` }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkPoll.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkReactionIcon.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkReactionsViewer.reaction.vue', () => ({ default: {
	props: ['noteId', 'note', 'reaction', 'reactionEmojis', 'myReaction', 'count', 'isInitial', 'custom'],
	emits: ['activate'],
	template: '<button type="button" @click="$emit(\'activate\', $event)"><slot /></button>',
} }));
vi.mock('./use-hk3-reactions.js', async () => {
	const { computed } = await import('vue');
	return { useHk3Reactions: (_id: string, source: () => Record<string, number>) => computed(source) };
});
vi.mock('@/components/MkUtageStatus.vue', () => ({ default: { render: () => null } }));
vi.mock('./Hk3ConfirmBubble.vue', () => ({ default: { render: () => null } }));
vi.mock('./Hk3InstanceBadge.vue', () => ({ default: {
	props: ['host', 'instance'],
	template: '<span data-instance-badge>{{ instance?.name ?? host }}</span>',
} }));

vi.mock('@/stream.js', () => ({ useStream: () => ({}) }));
vi.mock('@/store.js', () => ({ store: { s: { tl: { filter: { withRenotes: true, withSensitive: true } } } } }));
vi.mock('@/utility/muted-users.js', async () => ({ isMutedUser: () => false, mutedUsersRevision: (await import('vue')).ref(0) }));
vi.mock('@/ui/chat/workspace.js', () => ({ label: () => 'test', motion: false }));
vi.mock('@/ui/chat/TimelineNotice.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkHatadyTimeline.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkTimelineNewNotesContent.vue', () => ({ default: { render: () => null } }));
vi.mock('./Hk3Composer.vue', () => ({ default: {
	props: ['threadReply'],
	template: '<div><span data-reply>{{ threadReply?.text }}</span><textarea /></div>',
} }));

type NoteFixture = {
	id: string;
	userId: string;
	user: { id: string; username: string; host: string | null; instance?: { name: string }; badgeRoles?: { name: string; iconUrl: string | null; displayOrder: number }[] };
	createdAt: string;
	text: string | null;
	cw: string | null;
	renoteId: string | null;
	renote?: NoteFixture;
	replyId?: string | null;
	reply?: NoteFixture;
	isHidden?: boolean;
	emojis?: Record<string, string>;
	fileIds: string[];
	files: never[];
	visibility: Misskey.entities.Note['visibility'];
	localOnly?: boolean;
	reactions: Record<string, number>;
	reactionEmojis: Record<string, string>;
	repliesCount: number;
	renoteCount: number;
};

function note(id: string, userId = 'me', text: string | null = 'body'): NoteFixture {
	return {
		id, userId, user: { id: userId, username: userId, host: null },
		createdAt: '2026-09-26T00:00:00.000Z', text, cw: null, renoteId: null,
		fileIds: [], files: [], visibility: 'public', reactions: {}, reactionEmojis: {},
		repliesCount: 0, renoteCount: 0,
	};
}

const cleanups: (() => void)[] = [];

async function settle() {
	await Promise.resolve();
	await nextTick();
	await nextTick();
}

function chatActions() {
	return {
		inThread: false,
		conversation: vi.fn(), message: vi.fn(), reaction: vi.fn(),
		filterReplies: (rows: Misskey.entities.Note[]) => rows.filter(r => r.userId !== 'muted'),
	};
}

function registerComponents(app: ReturnType<typeof createApp>) {
	app.component('MkA', { props: { to: String }, template: '<a :href="to"><slot /></a>' });
	app.component('MkAvatar', { props: ['user'], template: '<span :data-avatar-user="user.id" />' });
	app.component('MkUserName', { props: ['user', 'rich'], template: '<span :data-rich="rich">{{ user.username }}</span>' });
	for (const name of ['MkTime', 'MkLoading']) {
		app.component(name, { template: '<span><slot /></span>' });
	}
	app.component('Mfm', { props: ['text', 'nyaize', 'emojiUrls'], template: '<span data-mfm :data-nyaize="String(nyaize)" :data-emoji-urls="JSON.stringify(emojiUrls)">{{ text }}</span>' });
	app.directive('user-preview', {});
	app.directive('tooltip', {});
}

function mount(size: 'lg' | 'sm', instanceBadgePosition?: 'left' | 'right', remote = false, audience: { showAudienceIcons?: boolean; showLocalOnlyIcon?: boolean; note?: NoteFixture; chat?: ReturnType<typeof chatActions> } = {}) {
	const parent = audience.note ?? { ...note('parent', 'author'), repliesCount: 2 };
	if (remote) parent.user = { ...parent.user, host: 'remote.example', instance: { name: 'Remote Garden' } };
	const target = window.document.createElement('div');
	window.document.body.append(target);
	const app = createApp({ render: () => h(Hk3Note, { note: parent as unknown as Misskey.entities.Note, size, instanceBadgePosition, chat: audience.chat, showAudienceIcons: audience.showAudienceIcons, showLocalOnlyIcon: audience.showLocalOnlyIcon }) });
	registerComponents(app);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	return target;
}

function button(root: Element, label: string) {
	const found = root.querySelector<HTMLButtonElement>(`button[title="${label}"]`);
	expect(found).not.toBeNull();
	return found!;
}

beforeEach(() => {
	vi.clearAllMocks();
	prefer.r.disableNyaize.value = false;
	Object.assign(prefer.r, {
		showReplyButtonInNoteFooter: ref(true), showRenoteButtonInNoteFooter: ref(true), showQuoteButtonInNoteFooter: ref(true),
		showDoReactionButtonInNoteFooter: ref(true), showMoreButtonInNoteFooter: ref(true), renoteQuoteButtonSeparation: ref(true),
		showLikeButtonInNoteFooter: ref(false), showClipButtonInNoteFooter: ref(false), showNoteActionsOnlyHover: ref(false),
	});
	mocks.api.mockImplementation((endpoint: string) => Promise.resolve(endpoint === 'notes/replies'
		? [{ ...note('reply-b', 'b'), reactions: { '👍': 1 } }, note('reply-a', 'a')]
		: undefined));
	mocks.apiWithDialog.mockResolvedValue(undefined);
	mocks.popupMenu.mockResolvedValue(undefined);
	mocks.menu.mockReturnValue({ menu: [], cleanup: vi.fn() });
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.stubGlobal('requestAnimationFrame', () => 1);
	vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
	prefer.r.showCopyVisibilityButtonInNoteFooter.value = false;
	cleanups.splice(0).forEach(cleanup => cleanup());
	vi.unstubAllGlobals();
});

describe('UI C の会話', () => {
	it('切断中に編集された親を本文と返信先の両方に反映し、入力欄とほかのノートを作り直さない', async () => {
		const target = window.document.createElement('div');
		window.document.body.append(target);
		const log = createActivityLog();
		const offline = ref(false);
		const original = note('root', 'other', '変更前の本文');
		const reply = { ...note('child', 'me', '既存の返信'), replyId: 'root', reply: { ...original } };
		mocks.api.mockResolvedValueOnce(original).mockResolvedValueOnce([reply]);
		const app = createApp(TimelinePane, { item: { id: 'note:root', visible: true, pinned: false }, compact: true });
		app.provide(chatSessionKey, {
			log, offline, progress: ref(false), positions: new Map(), unread: new Map(), live: ref(true),
			notices: ref([]), pendingReply: ref(null),
		} as never);
		registerComponents(app);
		app.mount(target);
		cleanups.push(() => { app.unmount(); target.remove(); log.dispose(); });
		const body = () => target.querySelector('[data-chat-note=other]')?.textContent;
		await vi.waitFor(() => expect(body()).toContain('変更前の本文'));
		const otherRow = target.querySelector('[data-chat-note=mine]');
		expect(otherRow).not.toBeNull();
		expect(otherRow?.textContent).toContain('変更前の本文');
		const field = target.querySelector('textarea')!;
		field.value = '入力中の返信';
		field.focus();
		offline.value = true;
		await nextTick();
		mocks.api.mockResolvedValueOnce({ ...original, updatedAt: '2026-12-15T04:00:00Z', text: '編集後の本文' }).mockResolvedValueOnce([reply]);
		offline.value = false;
		await vi.waitFor(() => expect(body()).toContain('編集後の本文'));
		expect(target.querySelector('[data-reply]')?.textContent).toBe('編集後の本文');
		expect(target.querySelector('[data-chat-note=mine]')).toBe(otherRow);
		expect(otherRow?.textContent).toContain('編集後の本文');
		expect(otherRow?.textContent).not.toContain('変更前の本文');
		expect(window.document.activeElement).toBe(field);
		expect(field.value).toBe('入力中の返信');
	});

	it.each([
		['非表示', { isHidden: true }, '(Private)'],
		['親の編集でCWが付いた', {}, '内容の注意'],
		['埋め込みの方が新しい', { updatedAt: '2026-12-15T05:00:00Z' }, '埋め込みの本文'],
		['別の会話', { id: 'another' }, '埋め込みの本文'],
	] as const)('%s場合の返信元のプレビューを守る', (_, patch, expected) => {
		const parent = { ...note('root', 'other', '注意のある本文'), cw: '内容の注意', updatedAt: '2026-12-15T04:00:00Z' };
		const chat = { ...chatActions(), inThread: true, threadParent: parent };
		const reply = { ...note('root', 'other', '埋め込みの本文'), ...patch };
		const child = { ...note('child'), replyId: reply.id, reply };
		const target = mount('sm', undefined, false, { chat, note: child });
		expect(target.textContent).toContain(expected);
		expect(target.textContent).not.toContain('注意のある本文');
		if (expected !== '埋め込みの本文') expect(target.textContent).not.toContain('埋め込みの本文');
	});

	it('既存の返信をその場で開閉し、自分の書き込みは別の操作として扱う', async () => {
		const chat = chatActions();
		const target = mount('sm', undefined, false, { chat });
		expect(target.querySelector('[data-chat-note="other"] header [data-rich="true"]')).not.toBeNull();
		expect(button(target, 'Show replies').getAttribute('aria-expanded')).toBe('false');
		button(target, 'Show replies').click();
		await settle();
		expect(chat.conversation).not.toHaveBeenCalled();
		expect(target.querySelectorAll('[data-thread-reply=true]')).toHaveLength(2);
		expect(target.querySelector('[data-note-id="reply-b"] [data-avatar-user=b]')).not.toBeNull();
		Array.from(target.querySelectorAll('button')).find(b => b.textContent === 'Write reply')!.click();
		expect(chat.conversation).toHaveBeenCalledWith(expect.objectContaining({ id: 'parent' }), true);
		Array.from(target.querySelectorAll('button')).find(b => b.textContent === 'Open conversation')!.click();
		expect(chat.conversation).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'parent' }), false);
		button(target, 'Hide replies').click();
		await settle();
		expect(target.querySelector('[data-thread-reply]')).toBeNull();
		button(target, 'Show replies').click();
		await settle();
		expect(mocks.api).toHaveBeenCalledOnce();
	});
	it('失敗時に取得し直し、ミュートを反映しながら古い返信を開く', async () => {
		const chat = chatActions();
		const target = mount('sm', undefined, false, { chat });
		mocks.api.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(Array.from({ length: 10 }, (_, i) => note('r' + i, i === 9 ? 'muted' : 'friend')));
		button(target, 'Show replies').click();
		await settle();
		Array.from(target.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Retry')!.click();
		await settle();
		expect(target.querySelectorAll('[data-thread-reply]')).toHaveLength(9);
		Array.from(target.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Earlier')!.click();
		await settle();
		expect(mocks.api).toHaveBeenLastCalledWith('notes/replies', { noteId: 'parent', limit: 10, untilId: 'r9' });
		expect(target.querySelectorAll('[data-thread-reply]')).toHaveLength(11);
	});
	it('自分のノートは右寄せの対象になり、返信がなければすぐ書き込み先を選べる', () => {
		const chat = chatActions();
		const target = mount('sm', undefined, false, { note: note('mine'), chat });
		expect(target.querySelector('[data-chat-note="mine"] [data-avatar-user=me]')).not.toBeNull();
		button(target, 'Reply').click();
		expect(chat.conversation).toHaveBeenCalledWith(expect.objectContaining({ id: 'mine' }), true);
		expect(target.querySelector('[title="Copy"]')).toBeNull();
		expect(target.querySelector('[title="Copy visibility"]')).toBeNull();
	});
	it('公開範囲のコピーは有効なときだけ表示し、本文と宛先を渡さない', async () => {
		const target = mount('sm', undefined, false, { note: { ...note('direct'), visibility: 'specified', localOnly: true }, chat: chatActions() });
		expect(target.querySelector('[title="Renote"],[title="Quote"]')).toBeNull();
		prefer.r.showCopyVisibilityButtonInNoteFooter.value = true;
		await nextTick();
		button(target, 'Copy visibility').click();
		expect(mocks.post).toHaveBeenCalledExactlyOnceWith({ initialVisibility: 'specified', initialLocalOnly: true, visibilityCopy: true });
	});
	it('UI C の表示済みノートで公開範囲のコピーとクリップを続けて切り替えられる', async () => {
		const target = mount('sm', undefined, false, { note: note('one'), chat: chatActions() });
		prefer.r.showCopyVisibilityButtonInNoteFooter.value = true;
		await nextTick();
		button(target, 'Copy visibility');
		expect(target.querySelector('[title="Clip"]')).toBeNull();
		prefer.r.showClipButtonInNoteFooter.value = true;
		await nextTick();
		button(target, 'Clip');
		prefer.r.showClipButtonInNoteFooter.value = false;
		await nextTick();
		expect(target.querySelector('[title="Clip"]')).toBeNull();
		button(target, 'Copy visibility');
	});
	it('表示設定と引用の分離設定を UI C のアクションに反映する', () => {
		prefer.r.showReplyButtonInNoteFooter.value = false;
		prefer.r.showDoReactionButtonInNoteFooter.value = false;
		prefer.r.showMoreButtonInNoteFooter.value = false;
		prefer.r.showLikeButtonInNoteFooter.value = true;
		prefer.r.showClipButtonInNoteFooter.value = true;
		prefer.r.renoteQuoteButtonSeparation.value = false;
		prefer.r.showNoteActionsOnlyHover.value = true;
		const target = mount('sm', undefined, false, { note: note('one'), chat: chatActions() });
		for (const label of ['Reply', 'React', 'More', 'Quote']) expect(target.querySelector('button[title="' + label + '"]')).toBeNull();
		for (const label of ['Like', 'Clip', 'Renote']) expect(button(target, label).closest('[data-hover-only]')).not.toBeNull();
	});
	it('ノートにリアクションがあるときも非表示の追加ボタンを再表示しない', () => {
		prefer.r.showDoReactionButtonInNoteFooter.value = false;
		prefer.r.showRenoteButtonInNoteFooter.value = false;
		prefer.r.showQuoteButtonInNoteFooter.value = false;
		const target = mount('sm', undefined, false, { note: { ...note('one'), reactions: { '☀️': 1 } }, chat: chatActions() });
		for (const label of ['React', 'Renote', 'Quote']) expect(target.querySelector('button[title="' + label + '"]')).toBeNull();
	});
});

describe('Hk3Note role badges', () => {
	it.each(['lg', 'sm'] as const)('shows the author roles in the note and expanded reply (%s)', async size => {
		const parent = note('parent', 'author');
		parent.repliesCount = 1;
		parent.user.badgeRoles = [
			{ name: 'Author role', iconUrl: '/author-role.png', displayOrder: 0 },
			{ name: 'No image', iconUrl: null, displayOrder: 1 },
		];
		const reply = note('reply', 'reply-author');
		reply.user.badgeRoles = [{ name: 'Reply role', iconUrl: '/reply-role.png', displayOrder: 0 }];
		mocks.api.mockResolvedValue([reply]);
		const target = mount(size, undefined, false, { note: parent });
		button(target, 'Conversation').click();
		await settle();
		const parentBadges = target.querySelectorAll<HTMLImageElement>('[data-note-id="parent"] > article header img[alt]');
		expect([...parentBadges].map(img => [img.getAttribute('src'), img.alt])).toEqual([['/author-role.png', 'Author role']]);
		const replyBadges = target.querySelectorAll<HTMLImageElement>('[data-note-id="reply"] > article header img[alt]');
		expect([...replyBadges].map(img => [img.getAttribute('src'), img.alt])).toEqual([['/reply-role.png', 'Reply role']]);
	});

	it('shows the original author role on a pure renote', () => {
		const original = note('original', 'original-author');
		original.user.badgeRoles = [{ name: 'Original role', iconUrl: '/original-role.png', displayOrder: 0 }];
		const renote = { ...note('renote', 'renoter', null), renoteId: original.id, renote: original };
		renote.user.badgeRoles = [{ name: 'Renoter role', iconUrl: '/renoter-role.png', displayOrder: 0 }];
		const target = mount('lg', undefined, false, { note: renote });
		const badges = target.querySelectorAll<HTMLImageElement>('[data-note-id="renote"] > article header img[alt]');
		expect([...badges].map(img => [img.getAttribute('src'), img.alt])).toEqual([['/original-role.png', 'Original role']]);
	});

	it.each([undefined, [], [{ name: 'No image', iconUrl: null, displayOrder: 0 }]])('leaves no role element when badgeRoles is %j', badgeRoles => {
		const plain = note('plain');
		plain.user.badgeRoles = badgeRoles;
		const target = mount('sm', undefined, false, { note: plain });
		const header = target.querySelector('[data-note-id="plain"] > article header')!;
		expect(header.querySelector('img')).toBeNull();
		expect(header.children).toHaveLength(3);
	});
});

describe('Hk3Note quote previews', () => {
	it.each(['lg', 'sm'] as const)('links to the quoted note and shows its CW with its emoji map (%s)', size => {
		const original = { ...note('quoted', 'quoted-author', 'hidden body'), cw: 'CW :flower:', emojis: { flower: '/emoji/flower.png' } };
		const parent = { ...note('parent', 'author', 'my comment'), renoteId: original.id, renote: original };
		const target = mount(size, undefined, false, { note: parent });
		const preview = target.querySelector<HTMLAnchorElement>('a[href="/notes/quoted"]')!;
		expect(preview).not.toBeNull();
		expect(preview.textContent).toContain('CW :flower:');
		expect(preview.textContent).not.toContain('hidden body');
		expect(preview.querySelector('[data-mfm]')?.getAttribute('data-emoji-urls')).toBe(JSON.stringify(original.emojis));
		expect(preview.querySelector('svg')).not.toBeNull();
	});

	it.each(['lg', 'sm'] as const)('does not reveal a hidden quote and keeps the attachment fallback (%s)', size => {
		const hidden = { ...note('hidden', 'quoted-author', 'private body'), cw: 'private CW', isHidden: true };
		const parent = { ...note('parent', 'author', 'my comment'), renoteId: hidden.id, renote: hidden };
		const target = mount(size, undefined, false, { note: parent });
		const preview = target.querySelector<HTMLAnchorElement>('a[href="/notes/hidden"]')!;
		expect(preview.textContent).toContain('Private');
		expect(preview.textContent).not.toContain('private body');
		expect(preview.textContent).not.toContain('private CW');
		expect(preview.querySelector('[data-mfm]')).toBeNull();
		const attachment = { ...note('attachment', 'quoted-author', null) };
		const attachmentParent = { ...note('attachment-parent', 'author', 'my comment'), renoteId: attachment.id, renote: attachment };
		const attachmentTarget = mount(size, undefined, false, { note: attachmentParent });
		expect(attachmentTarget.querySelector('a[href="/notes/attachment"]')?.textContent).toContain('Attachments only');
	});
});

describe('Hk3Note reply previews', () => {
	it.each(['lg', 'sm'] as const)('links to the reply target and prioritizes its CW in %s', size => {
		const original = { ...note('reply-target', 'author', 'body should stay hidden'), cw: 'CW :flower:', emojis: { flower: '/emoji/flower.png' } };
		original.user.host = 'remote.example';
		const target = mount(size, undefined, false, { note: { ...note('reply'), replyId: original.id, reply: original } });
		const preview = target.querySelector<HTMLAnchorElement>('a[href="/notes/reply-target"]')!;
		expect(preview).not.toBeNull();
		expect(preview.textContent).toContain('Reply');
		expect(preview.textContent).toContain('author');
		expect(preview.textContent).toContain('@author@remote.example');
		expect(preview.textContent).toContain('CW :flower:');
		expect(preview.textContent).not.toContain('body should stay hidden');
		expect(preview.querySelector('[data-mfm]')?.getAttribute('data-emoji-urls')).toBe(JSON.stringify(original.emojis));
	});

	it('does not leak a hidden reply target', () => {
		const original = { ...note('hidden-target', 'author', 'private body'), cw: 'private CW', isHidden: true };
		const target = mount('sm', undefined, false, { note: { ...note('reply'), replyId: original.id, reply: original } });
		const preview = target.querySelector<HTMLAnchorElement>('a[href="/notes/hidden-target"]')!;
		expect(preview.textContent).toContain('Private');
		expect(preview.textContent).not.toContain('private body');
		expect(preview.textContent).not.toContain('private CW');
		expect(preview.querySelector('[data-mfm]')).toBeNull();
	});

	it('keeps a link and reply label when only replyId is available', () => {
		const target = mount('sm', undefined, false, { note: { ...note('reply'), replyId: 'missing-target' } });
		const preview = target.querySelector<HTMLAnchorElement>('a[href="/notes/missing-target"]')!;
		expect(preview).not.toBeNull();
		expect(preview.textContent).toContain('Reply');
		expect(preview.textContent).not.toContain('@');
	});
});

describe('Hk3Note expanded replies', () => {
	it('does not repeat the reply preview inside the expanded child', async () => {
		const parent = { ...note('parent', 'author'), repliesCount: 1 };
		mocks.api.mockResolvedValueOnce([{ ...note('child'), replyId: parent.id, reply: parent }]);
		const target = mount('sm', undefined, false, { note: parent });
		button(target, 'Conversation').click();
		await settle();
		expect(target.querySelector('[data-note-id="child"] a[href="/notes/parent"]')).toBeNull();
	});

	it.each([
		['lg', 'left'], ['sm', 'left'], ['sm', undefined],
	] as const)('keeps the server badge placement for notes and replies (%s, %s)', async (size, position) => {
		const remoteReply = note('remote-reply');
		remoteReply.user = { ...remoteReply.user, host: 'remote.example', instance: { name: 'Remote Garden' } };
		mocks.api.mockResolvedValue([remoteReply]);
		const target = mount(size, position, true);
		button(target, 'Conversation').click();
		await settle();
		const badges = [...target.querySelectorAll('[data-instance-badge]')];
		expect(badges).toHaveLength(2);
		for (const badge of badges) {
			expect(badge.getAttribute('data-position')).toBe(position ?? 'right');
			expect(badge.textContent).toBe('Remote Garden');
		}
	});

	it.each(['lg', 'sm'] as const)('targets each reply independently in %s', async size => {
		const target = mount(size);
		button(target, 'Conversation').click();
		await settle();
		expect(mocks.api).toHaveBeenCalledWith('notes/replies', { noteId: 'parent', limit: 10 });
		for (const id of ['reply-a', 'reply-b']) {
			const child = target.querySelector<HTMLElement>(`[data-note-id="${id}"]`)!;
			expect(child).not.toBeNull();
			button(child, 'Reply').focus();
			await settle();
			button(child, 'Reply').click();
			expect(mocks.post.mock.lastCall?.[0].reply.id).toBe(id);
			button(child, 'More').click();
			expect(mocks.menu.mock.lastCall?.[0].note.id).toBe(id);
			await settle();
			button(child, 'React').click();
			expect(mocks.picker.mock.lastCall?.[1].id).toBe(id);
			await mocks.picker.mock.lastCall?.[2]('❤️');
			await settle();
			expect(mocks.apiWithDialog).toHaveBeenLastCalledWith('notes/reactions/create', { noteId: id, reaction: '❤️' }, undefined, undefined, { showSuccess: false });
		}
		const chip = target.querySelector<HTMLButtonElement>('[data-note-id="reply-b"] button[data-reaction="👍"]')!;
		chip.click();
		await settle();
		expect(mocks.apiWithDialog).toHaveBeenLastCalledWith('notes/reactions/create', { noteId: 'reply-b', reaction: '👍' }, undefined, undefined, { showSuccess: false });
		expect(mocks.apiWithDialog).toHaveBeenCalledTimes(3);
		expect(target.querySelector('a button')).toBeNull();
		expect(mocks.post.mock.calls.every(([options]) => options.reply.id !== 'parent')).toBe(true);
	});
});

describe('Hk3Note audience icons', () => {
	it.each(['lg', 'sm'] as const)('renders every scope and federation state under the main avatar (%s)', size => {
		for (const [visibility, label, icon] of [
			['public', 'Public', 'globe'], ['home', 'Home', 'house'],
			['followers', 'Followers', 'lock'], ['specified', 'Direct', 'mail'],
		] as const) {
			for (const localOnly of [false, true]) {
				const target = mount(size, undefined, false, {
					showAudienceIcons: true, note: { ...note('audience', 'author'), visibility, localOnly },
				});
				const row = target.querySelector('[data-audience-icons]')!;
				expect(row).not.toBeNull();
				expect(row.previousElementSibling?.getAttribute('data-avatar-user')).toBe('author');
				expect(row.querySelectorAll('[role="img"]')).toHaveLength(2);
				expect(row.textContent).toBe('');
				expect(row.querySelector('button, a, [tabindex]')).toBeNull();
				const federation = row.querySelector('[data-local-only]')!;
				const federationLabel = localOnly ? 'Local only (this server)' : 'Federated';
				expect(federation.getAttribute('title')).toBe(federationLabel);
				expect(federation.getAttribute('aria-label')).toBe(federationLabel);
				expect(federation.querySelector('svg[class*="lucide-rocket"]')).not.toBeNull();
				expect(federation.querySelector('line') !== null).toBe(localOnly);
				const scope = row.querySelector('[data-visibility]')!;
				expect(scope.getAttribute('data-visibility')).toBe(visibility);
				expect(scope.getAttribute('title')).toBe(label);
				expect(scope.getAttribute('aria-label')).toBe(label);
				expect(scope.querySelector(`svg[class*="lucide-${icon}"]`)).not.toBeNull();
				for (const svg of row.querySelectorAll('svg')) {
					expect(svg.getAttribute('width')).toBe('16');
					expect(svg.getAttribute('aria-hidden')).toBe('true');
				}
				expect(target.querySelector('header svg')).toBeNull();
			}
		}
	});

	it.each(['lg', 'sm'] as const)('shows only local-only marks while retaining scope headers (%s)', async size => {
		mocks.api.mockResolvedValue([
			{ ...note('local-reply', 'reply-author'), visibility: 'specified', localOnly: true },
			{ ...note('federated-reply'), localOnly: false },
		]);
		const target = mount(size, undefined, false, {
			showLocalOnlyIcon: true,
			note: { ...note('local-parent'), visibility: 'home', localOnly: true, repliesCount: 2 },
		});
		button(target, 'Conversation').click();
		await settle();
		const rows = [...target.querySelectorAll('[data-audience-icons]')];
		expect(rows).toHaveLength(2);
		for (const row of rows) {
			expect(row.querySelectorAll('[role="img"]')).toHaveLength(1);
			expect(row.querySelector('[data-local-only="true"] line')).not.toBeNull();
			expect(row.querySelector('[data-visibility]')).toBeNull();
			expect(row.previousElementSibling?.hasAttribute('data-avatar-user')).toBe(true);
		}
		const child = target.querySelector('[data-note-id="local-reply"]')!;
		const replyRow = child.previousElementSibling!.querySelector('[data-audience-icons][data-tiny]')!;
		expect(replyRow).not.toBeNull();
		for (const svg of replyRow.querySelectorAll('svg')) expect(svg.getAttribute('width')).toBe('13');
		expect(child.querySelector('[data-audience-icons]')).toBeNull();
		expect(child.querySelector('header svg[class*="lucide-mail"]')).not.toBeNull();
		expect(target.querySelector('[data-note-id="local-parent"] > article header svg[class*="lucide-house"]')).not.toBeNull();
		expect(target.querySelector('header svg[class*="lucide-globe-lock"]')).toBeNull();
		const federatedChild = target.querySelector('[data-note-id="federated-reply"]')!;
		expect(federatedChild.previousElementSibling!.querySelector('[data-audience-icons]')).toBeNull();
	});

	it.each([false, true])('uses the original federation state for the local-only renote row (%s)', localOnly => {
		const original = { ...note('original', 'original-author'), visibility: 'followers' as const, localOnly };
		const renote = { ...note('renote', 'renoter', null), localOnly: !localOnly, renoteId: original.id, renote: original };
		const target = mount('lg', undefined, false, { showLocalOnlyIcon: true, note: renote });
		const row = target.querySelector('[data-audience-icons]');
		expect(row !== null).toBe(localOnly);
		if (row) expect(row.previousElementSibling?.getAttribute('data-avatar-user')).toBe('original-author');
		expect(target.querySelector('header svg[class*="lucide-lock"]')).not.toBeNull();
		expect(target.querySelector('header svg[class*="lucide-globe-lock"]')).toBeNull();
	});

	it('uses the original note and author for a pure renote', () => {
		const original = { ...note('original', 'original-author'), visibility: 'followers' as const, localOnly: true };
		const renote = { ...note('renote', 'renoter', null), renoteId: original.id, renote: original };
		const target = mount('lg', undefined, false, { showAudienceIcons: true, note: renote });
		const row = target.querySelector('[data-audience-icons]')!;
		expect(row.previousElementSibling?.getAttribute('data-avatar-user')).toBe('original-author');
		expect(row.querySelector('[data-visibility="followers"]')).not.toBeNull();
		expect(row.querySelector('[data-local-only="true"]')).not.toBeNull();
		expect(target.querySelector('header svg')).toBeNull();
	});

	it.each(['lg', 'sm'] as const)('keeps deck/default note headers without audience rows (%s)', async size => {
		const target = mount(size, undefined, false, {
			note: { ...note('default'), visibility: 'home', localOnly: true, repliesCount: 1 },
		});
		button(target, 'Conversation').click();
		await settle();
		expect(target.querySelector('[data-audience-icons]')).toBeNull();
		expect(target.querySelector('[data-note-id="default"] > article header')?.querySelectorAll('svg')).toHaveLength(2);
	});

	it.each(['lg', 'sm'] as const)('renders tiny reply icons by the external avatar and removes duplicate headers (%s)', async size => {
		mocks.api.mockResolvedValue([{ ...note('private-reply', 'reply-author'), visibility: 'specified', localOnly: true }]);
		const target = mount(size, undefined, false, { showAudienceIcons: true });
		button(target, 'Conversation').click();
		await settle();
		const child = target.querySelector('[data-note-id="private-reply"]')!;
		const avatarCol = child.previousElementSibling!;
		expect(avatarCol.querySelector('[data-avatar-user="reply-author"]')).not.toBeNull();
		const row = avatarCol.querySelector('[data-audience-icons][data-tiny]')!;
		expect(row).not.toBeNull();
		expect(row.querySelector('[data-visibility="specified"]')).not.toBeNull();
		expect(row.querySelector('[data-local-only="true"]')).not.toBeNull();
		for (const svg of row.querySelectorAll('svg')) expect(svg.getAttribute('width')).toBe('13');
		expect(child.querySelector('[data-audience-icons], header svg')).toBeNull();
		expect(target.querySelectorAll('[data-audience-icons]')).toHaveLength(2);
	});
});

describe('UI S text menu state', () => {
	it('shows escaped source beside MFM, closes it and reuses persistent menu refs', async () => {
		const raw = '<script>alert(1)</script> **source**';
		const target = mount('sm', undefined, false, { note: { ...note('source', 'author'), text: raw } });
		button(target, 'More').click();
		const first = mocks.menu.mock.lastCall![0];
		first.viewTextSource.value = true;
		first.noNyaize.value = true;
		await settle();
		const source = target.querySelector('[data-note-text-source]')!;
		expect(source.querySelector('pre')?.textContent).toBe(raw);
		expect(source.querySelector('script')).toBeNull();
		expect(source.closest('p')).toBeNull();
		expect(target.querySelector('[data-mfm]')?.textContent).toBe(raw);
		expect(target.querySelector('[data-mfm]')?.getAttribute('data-nyaize')).toBe('false');
		button(target, 'More').click();
		const second = mocks.menu.mock.lastCall![0];
		expect(second.viewTextSource).toBe(first.viewTextSource);
		expect(second.noNyaize).toBe(first.noNyaize);
		source.querySelector<HTMLButtonElement>('button')!.click();
		await settle();
		expect(target.querySelector('[data-note-text-source]')).toBeNull();
		expect(first.viewTextSource.value).toBe(false);
	});
	it('updates CW/body nyaize from menu and global preference without revealing a closed CW', async () => {
		const target = mount('lg', undefined, false, { note: { ...note('cw', 'author'), cw: 'CW text', text: 'private body' } });
		target.querySelector('[data-note-id="cw"]')!.dispatchEvent(new MouseEvent('mouseenter'));
		await settle();
		button(target, 'More').click();
		const state = mocks.menu.mock.lastCall![0];
		state.viewTextSource.value = true;
		state.noNyaize.value = true;
		await settle();
		expect(target.querySelector('[data-note-text-source]')).toBeNull();
		expect(target.querySelectorAll('[data-mfm]')).toHaveLength(1);
		expect(target.querySelector('[data-mfm]')?.getAttribute('data-nyaize')).toBe('false');
		button(target, 'Toggle content').click();
		await settle();
		expect(target.querySelectorAll('[data-mfm]')).toHaveLength(2);
		expect([...target.querySelectorAll('[data-mfm]')].every(element => element.getAttribute('data-nyaize') === 'false')).toBe(true);
		state.noNyaize.value = false;
		await settle();
		expect([...target.querySelectorAll('[data-mfm]')].every(element => element.getAttribute('data-nyaize') === 'respect')).toBe(true);
		prefer.r.disableNyaize.value = true;
		await settle();
		expect([...target.querySelectorAll('[data-mfm]')].every(element => element.getAttribute('data-nyaize') === 'false')).toBe(true);
		prefer.r.disableNyaize.value = false;
		await settle();
		expect([...target.querySelectorAll('[data-mfm]')].every(element => element.getAttribute('data-nyaize') === 'respect')).toBe(true);
	});
});
