/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 火から立ちのぼる投稿の取り込み（createCapsuleFeed）を、つないだ・閉じたチャンネルを記録する偽のストリームで確かめる。
// 偽のストリームは cherrypick-js の Stream と同じに、切れたら届かなくなり、開き直すとチャンネルをつなぎ直す（呼び手は何もしない）。
import { EventEmitter } from 'eventemitter3';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { createCapsuleFeed } from './capsule-feed.js';
import type * as Misskey from 'cherrypick-js';
import type { VCapsuleNote, VCapsuleTimeline } from '../world-types.js';

class FakeConnection extends EventEmitter<{ note: (n: Misskey.entities.Note) => void }> {
	public disposed = false;
	/** サーバーの側でつながっているか（切れたら false。開き直したらストリームがつなぎ直す） */
	public linked = true;
	constructor(private stream: FakeStream, public channel: string) {
		super();
	}
	public dispose(): void {
		this.disposed = true;
		this.removeAllListeners();
		this.stream.connections = this.stream.connections.filter(c => c !== this);
	}
}

class FakeStream extends EventEmitter<Misskey.StreamEvents> {
	public state: Misskey.IStream['state'] = 'connected';
	public connections: FakeConnection[] = [];
	/** つないだ順のチャンネル名（閉じても残る） */
	public opened: string[] = [];
	public useChannel(channel: string): FakeConnection {
		const c = new FakeConnection(this, channel);
		this.connections.push(c);
		this.opened.push(channel);
		return c;
	}
	/** いまつながっているチャンネル名 */
	public get live(): string[] {
		return this.connections.map(c => c.channel);
	}
	public drop(): void {
		this.state = 'reconnecting';
		for (const c of this.connections) c.linked = false;
		this.emit('_disconnected_');
	}
	public reopen(): void {
		this.state = 'connected';
		this.emit('_connected_');
		for (const c of this.connections) c.linked = true;
	}
	/** サーバーがそのチャンネルへ投稿を流す（切れていれば届かない） */
	public deliver(channel: string, note: Misskey.entities.Note): void {
		for (const c of [...this.connections]) if (c.channel === channel && c.linked) c.emit('note', note);
	}
}

const ME = { id: 'me', mutedWords: [] as Array<string | string[]>, hardMutedWords: [] as Array<string | string[]> };

function note(id: string, o: Record<string, unknown> = {}): Misskey.entities.Note {
	return { id, userId: `u-${id}`, user: { id: `u-${id}`, username: id }, text: `text ${id}`, cw: null, renoteId: null, replyId: null, fileIds: [], ...o } as unknown as Misskey.entities.Note;
}

const made: Array<{ dispose(): void }> = [];

function setup(o: { timeline?: VCapsuleTimeline; paused?: boolean; muted?: (id: string) => boolean; mutedWords?: Array<string | string[]>; hardMutedWords?: Array<string | string[]> } = {}) {
	const stream = new FakeStream();
	const timeline = ref<VCapsuleTimeline>(o.timeline ?? 'local');
	const paused = ref(o.paused ?? false);
	const got: VCapsuleNote[] = [];
	const raw: Misskey.entities.Note[] = [];
	const feed = createCapsuleFeed({
		stream: stream as unknown as Misskey.IStream,
		timeline,
		me: { ...ME, mutedWords: o.mutedWords ?? [], hardMutedWords: o.hardMutedWords ?? [] } as unknown as Misskey.entities.MeDetailed,
		paused,
		muted: o.muted ?? (() => false),
		onCapsule: (n, r) => { got.push(n); raw.push(r); },
	});
	made.push(feed);
	return { stream, timeline, paused, got, raw, feed };
}

afterEach(() => {
	for (const f of made.splice(0)) f.dispose();
});

describe('createCapsuleFeed', () => {
	test.each([
		['home', 'homeTimeline'],
		['local', 'localTimeline'],
		['social', 'hybridTimeline'],
		['global', 'globalTimeline'],
	] as const)('connects the %s timeline to %s', (id, channel) => {
		const { stream } = setup({ timeline: id });
		expect(stream.live).toEqual([channel]);
	});

	test('switching the timeline closes the previous channel and connects the new one', () => {
		const { stream, timeline, got } = setup({ timeline: 'local' });
		timeline.value = 'global';
		expect(stream.live).toEqual(['globalTimeline']);
		expect(stream.opened).toEqual(['localTimeline', 'globalTimeline']);
		stream.deliver('globalTimeline', note('a'));
		expect(got.map(n => n.id)).toEqual(['a']);
	});

	test('dispose closes the channel and stops delivering', () => {
		const { stream, feed, got } = setup();
		const c = stream.connections[0];
		feed.dispose();
		expect(c.disposed).toBe(true);
		expect(stream.live).toEqual([]);
		c.emit('note', note('a'));
		expect(got).toEqual([]);
		feed.dispose();
	});

	test('an eligible note becomes a capsule note with the note id and text (never mine)', () => {
		const { stream, got, raw } = setup();
		const n = note('a', { text: 'こんにちは' });
		stream.deliver('localTimeline', n);
		expect(got).toEqual([{ id: 'a', text: 'こんにちは', mine: false, greeting: null }]);
		expect(raw[0]).toBe(n);
	});

	test('greetings in the text go to greeting', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a', { text: 'おはようございます' }));
		stream.deliver('localTimeline', note('b', { text: 'Good night everyone' }));
		stream.deliver('localTimeline', note('c', { text: 'ふつう' }));
		expect(got.map(n => n.greeting)).toEqual(['morning', 'night', null]);
	});

	test('a note with a content warning shows only the warning, not the hidden body', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a', { cw: 'ネタバレ', text: 'おはよう 犯人は' }));
		expect(got).toEqual([{ id: 'a', text: 'ネタバレ', mine: false, greeting: null }]);
	});

	test('a quote renote shows its own text; a plain renote and a reply are dropped', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('q', { renoteId: 'x', renote: note('x'), text: '引用' }));
		stream.deliver('localTimeline', note('r', { renoteId: 'x', renote: note('x'), text: null }));
		stream.deliver('localTimeline', note('p', { replyId: 'x', text: '返信' }));
		expect(got.map(n => n.id)).toEqual(['q']);
	});

	test('a note without any text (files only) is dropped', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a', { text: null, fileIds: ['f'] }));
		stream.deliver('localTimeline', note('b', { text: '   ' }));
		expect(got).toEqual([]);
	});

	test('own notes never reach onCapsule', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a', { userId: 'me', user: { id: 'me', username: 'me' } }));
		expect(got).toEqual([]);
	});

	test('notes from muted users are dropped (also a renote of a muted user), and the mute list is read live', () => {
		const muted = new Set<string>(['bad']);
		const { stream, got } = setup({ muted: id => muted.has(id) });
		stream.deliver('localTimeline', note('a', { userId: 'bad', user: { id: 'bad', username: 'bad' } }));
		stream.deliver('localTimeline', note('b', { renoteId: 'x', renote: note('x', { userId: 'bad' }), text: '引用' }));
		stream.deliver('localTimeline', note('c'));
		expect(got.map(n => n.id)).toEqual(['c']);
		muted.add('u-c2');
		stream.deliver('localTimeline', note('c2'));
		expect(got.map(n => n.id)).toEqual(['c']);
	});

	test('word-muted notes are dropped (plain, regex and AND groups, also the cw)', () => {
		const { stream, got } = setup({ mutedWords: [['わさび'], '/foo\\d+/i', ['りんご', 'みかん']] });
		stream.deliver('localTimeline', note('a', { text: 'わさびが好き' }));
		stream.deliver('localTimeline', note('b', { text: 'Foo123' }));
		stream.deliver('localTimeline', note('c', { text: 'りんごとみかん' }));
		stream.deliver('localTimeline', note('d', { cw: 'わさび', text: 'x' }));
		stream.deliver('localTimeline', note('e', { text: 'りんごだけ' }));
		expect(got.map(n => n.id)).toEqual(['e']);
	});

	test('hard-muted words drop a note (plain, quote renote source, cw)', () => {
		const { stream, got } = setup({ hardMutedWords: [['ひみつ']] });
		stream.deliver('localTimeline', note('a', { text: 'ひみつの話' }));
		stream.deliver('localTimeline', note('b', { renoteId: 'x', renote: note('x', { text: 'ひみつ' }), text: '引用' }));
		stream.deliver('localTimeline', note('c', { cw: 'ひみつ', text: 'x' }));
		stream.deliver('localTimeline', note('d', { text: 'ふつう' }));
		expect(got.map(n => n.id)).toEqual(['d']);
	});

	test('a quote renote whose only word-mute match is in the renote source is dropped', () => {
		const { stream, got } = setup({ mutedWords: [['わさび']] });
		stream.deliver('localTimeline', note('a', { renoteId: 'x', renote: note('x', { text: 'わさび' }), text: '引用' }));
		expect(got).toEqual([]);
	});

	test('an own renote is dropped', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a', { userId: 'me', user: { id: 'me', username: 'me' }, renoteId: 'x', renote: note('x'), text: '引用' }));
		expect(got).toEqual([]);
	});

	test('nothing is emitted while paused, and nothing is kept for later', () => {
		const { stream, paused, got } = setup({ paused: true });
		stream.deliver('localTimeline', note('a'));
		expect(got).toEqual([]);
		paused.value = false;
		expect(got).toEqual([]);
		stream.deliver('localTimeline', note('b'));
		expect(got.map(n => n.id)).toEqual(['b']);
	});

	test('keeps streaming after reconnect', () => {
		const { stream, got } = setup();
		stream.deliver('localTimeline', note('a'));
		stream.drop();
		stream.deliver('localTimeline', note('lost'));
		stream.reopen();
		stream.deliver('localTimeline', note('b'));
		expect(got.map(n => n.id)).toEqual(['a', 'b']);
		// 開き直しでチャンネルを開き直さない（つなぎ直しはストリームの仕事）
		expect(stream.opened).toEqual(['localTimeline']);
	});

	test('a timeline switch after a reconnect still connects the new channel', () => {
		const { stream, timeline, got } = setup();
		stream.drop();
		stream.reopen();
		timeline.value = 'home';
		stream.deliver('homeTimeline', note('a'));
		expect(stream.live).toEqual(['homeTimeline']);
		expect(got.map(n => n.id)).toEqual(['a']);
	});

	test('a note that throws in the callback does not break the next ones', () => {
		const stream = new FakeStream();
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const got: string[] = [];
		const feed = createCapsuleFeed({
			stream: stream as unknown as Misskey.IStream,
			timeline: ref<VCapsuleTimeline>('local'),
			me: ME as unknown as Misskey.entities.MeDetailed,
			paused: ref(false),
			muted: () => false,
			onCapsule: n => { got.push(n.id); if (n.id === 'a') throw new Error('x'); },
		});
		made.push(feed);
		stream.deliver('localTimeline', note('a'));
		stream.deliver('localTimeline', note('b'));
		expect(got).toEqual(['a', 'b']);
		spy.mockRestore();
	});
});
