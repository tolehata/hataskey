/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// お知らせの流れ（useAnnouncementFlow。モック main.js の refreshAnnouncements・onRead・firstDialogIn・dialogOpen のつなぎ）を、
// 偽の useAnnouncements と偽の景色のコマで確かめる。
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ref } from 'vue';
import { createEmitter } from '../world-events.js';
import { FIRST_DIALOG_MS, useAnnouncementFlow } from './announcement-flow.js';
import type * as Misskey from 'cherrypick-js';
import type { VAnnouncements } from './announcements.js';
import type { VEmitter, VFrame, VWorldEvents } from '../world-types.js';
import { resetAnnouncementDialogSuppressionForTest, shouldSuppressAnnouncementDialogs } from '@/utility/announcement-dialog-suppression.js';

type Announcement = Misskey.entities.Announcement;

const ann = (id: string, display: 'dialog' | 'banner' | 'normal', createdAt: string, o: Partial<Announcement> = {}) =>
	({ id, title: `題 ${id}`, text: `本文 ${id}`, display, createdAt, imageUrl: null, icon: 'info', needConfirmationToRead: false, ...o }) as Announcement;

type FakeFeed = VAnnouncements & { markRead: ReturnType<typeof vi.fn<(id: string) => Promise<void>>> };

function fakeFeed(list: Announcement[]): FakeFeed {
	const unread = ref<Announcement[]>(list);
	return {
		unread,
		all: vi.fn(async () => []),
		markRead: vi.fn(async (id: string) => { unread.value = unread.value.filter(a => a.id !== id); }),
		dispose: vi.fn(),
	};
}

const frameOf = (dt: number, o: Partial<VFrame> = {}): VFrame => ({ dt, floor: 1, onFire: 1, dim: 0, day: 0, timeMoving: false, ride: { busy: false, slowNote: false, lintelY: 0, veil: 0 }, fire: null, ...o });

let world: { events: VEmitter<VWorldEvents> };
const toast = vi.fn();
const made: Array<{ dispose(): void }> = [];

function setup(list: Announcement[]) {
	const feed = fakeFeed(list);
	const flow = useAnnouncementFlow({ feed, world, toast });
	made.push(flow);
	return { feed, flow };
}

const frames = (ms: number, o: Partial<VFrame> = {}, dt = 100) => {
	for (let t = 0; t < ms; t += dt) world.events.emit('frame', frameOf(Math.min(dt, ms - t), o));
};

beforeEach(() => {
	world = { events: createEmitter<VWorldEvents>() };
	toast.mockReset();
	resetAnnouncementDialogSuppressionForTest();
});
afterEach(() => {
	for (const f of made.splice(0)) f.dispose();
	resetAnnouncementDialogSuppressionForTest();
});

describe('useAnnouncementFlow', () => {
	test('作っている間は共通のお知らせダイアログを止める札を持ち、dispose で返す（何度呼んでも 1 回）', () => {
		const { flow } = setup([]);
		expect(shouldSuppressAnnouncementDialogs()).toBe(true);
		flow.dispose();
		flow.dispose();
		expect(shouldSuppressAnnouncementDialogs()).toBe(false);
	});

	test('帯に出すのは未読のうち display が banner か normal のもの（新しい順。dialog は出さない）。既読にしたら外れる', async () => {
		const { feed, flow } = setup([
			ann('b-old', 'banner', '2026-12-02T03:30:00.000Z'),
			ann('d1', 'dialog', '2026-12-01T00:00:00.000Z'),
			ann('n1', 'normal', '2026-12-03T00:00:00.000Z'),
			ann('b-new', 'banner', '2026-12-03T09:00:00.000Z'),
		]);
		expect(flow.banners.value.map(a => a.id)).toEqual(['b-new', 'n1', 'b-old']);
		await feed.markRead('b-new');
		expect(flow.banners.value.map(a => a.id)).toEqual(['n1', 'b-old']);
		feed.unread.value = [];
		expect(flow.banners.value).toEqual([]);
	});

	test('表示が「通常」（normal）の未読だけでも帯に出し、段を出したくなる。ダイアログの列には入らない。帯から開いて既読にしたら外れる', async () => {
		const n = ann('n1', 'normal', '2026-12-03T00:00:00.000Z');
		const { feed, flow } = setup([n]);
		expect(flow.banners.value).toEqual([n]);
		// 起動のときに未読のダイアログはないので、待たない（案内を止めない）
		expect(flow.blocking.value).toBe(false);
		frames(16);
		expect(flow.annWanted.value).toBe(true);
		frames(FIRST_DIALOG_MS + 100);
		expect(flow.current.value).toBeNull();
		// 帯を押して開いたダイアログのチェックで既読にする
		flow.open(n);
		await expect(flow.confirm(n)).resolves.toBe(true);
		expect(feed.markRead).toHaveBeenCalledWith('n1');
		expect(flow.banners.value).toEqual([]);
		frames(16);
		expect(flow.annWanted.value).toBe(false);
	});

	test('表示が「通常」の未読も、ほかの所で全部既読にしたら（readAllAnnouncements で空になる）帯から外れる', () => {
		const { feed, flow } = setup([ann('n1', 'normal', '2026-12-03T00:00:00.000Z'), ann('n2', 'normal', '2026-12-04T00:00:00.000Z')]);
		expect(flow.banners.value.map(a => a.id)).toEqual(['n2', 'n1']);
		feed.unread.value = [];
		expect(flow.banners.value).toEqual([]);
		frames(16);
		expect(flow.annWanted.value).toBe(false);
	});

	test('帯の段は、帯があり、焚き火のページにいて（onFire ≧ 0.5）、ダイアログの薄暗さが 0.5 未満の間だけ出したい', () => {
		const { feed, flow } = setup([ann('b1', 'banner', '2026-12-03T09:00:00.000Z')]);
		expect(flow.annWanted.value).toBe(false);
		frames(16, { onFire: 1, dim: 0 });
		expect(flow.annWanted.value).toBe(true);
		frames(16, { onFire: 0.4, dim: 0 });
		expect(flow.annWanted.value).toBe(false);
		frames(16, { onFire: 1, dim: 0.6 });
		expect(flow.annWanted.value).toBe(false);
		frames(16, { onFire: 1, dim: 0.2 });
		expect(flow.annWanted.value).toBe(true);
		feed.unread.value = [];
		frames(16);
		expect(flow.annWanted.value).toBe(false);
	});

	test('未読のダイアログがあれば、景色のコマで 4.5 秒数えてから古い順に 1 つ開く。待つ間は案内を止める', () => {
		const { flow } = setup([
			ann('d-new', 'dialog', '2026-12-05T00:00:00.000Z'),
			ann('d-old', 'dialog', '2026-12-01T00:00:00.000Z'),
		]);
		expect(FIRST_DIALOG_MS).toBe(4500);
		expect(flow.blocking.value).toBe(true);
		frames(4400);
		expect(flow.current.value).toBeNull();
		expect(flow.blocking.value).toBe(true);
		frames(100);
		expect(flow.current.value?.announcement.id).toBe('d-old');
		expect(flow.dialogOpen.value).toBe(true);
		expect(flow.blocking.value).toBe(true);
	});

	test('起動のときに未読のダイアログがなければ待たない。開いている間に届いたダイアログは列に入り、次のコマで開く', () => {
		const { feed, flow } = setup([ann('b1', 'banner', '2026-12-03T09:00:00.000Z')]);
		expect(flow.blocking.value).toBe(false);
		frames(1000);
		expect(flow.current.value).toBeNull();
		feed.unread.value = [...feed.unread.value, ann('d1', 'dialog', '2026-12-06T00:00:00.000Z')];
		frames(16);
		expect(flow.current.value?.announcement.id).toBe('d1');
	});

	test('チェックで閉じ始めたら（closing）案内を止めるのをやめ、消え終わったら（done）列の次を開く', async () => {
		const { feed, flow } = setup([
			ann('d1', 'dialog', '2026-12-01T00:00:00.000Z'),
			ann('d2', 'dialog', '2026-12-02T00:00:00.000Z'),
		]);
		frames(FIRST_DIALOG_MS);
		const first = flow.current.value!;
		expect(first.announcement.id).toBe('d1');
		await expect(flow.confirm(first.announcement)).resolves.toBe(true);
		flow.closing(first.serial);
		expect(flow.dialogOpen.value).toBe(false);
		expect(flow.blocking.value).toBe(false);
		// 消え終わるまでは次を開かない
		frames(500);
		expect(flow.current.value).toBe(first);
		flow.done(first.serial);
		expect(flow.current.value).toBeNull();
		frames(16);
		expect(flow.current.value?.announcement.id).toBe('d2');
		expect(feed.markRead).toHaveBeenCalledWith('d1');
	});

	test('open は今のダイアログを替えて新しい番号で開く（同じお知らせでも開き直す）。古い番号の closing・done は無視する', () => {
		const b = ann('b1', 'banner', '2026-12-03T09:00:00.000Z');
		const { flow } = setup([b]);
		flow.open(b);
		const one = flow.current.value!;
		expect(one.announcement).toBe(b);
		flow.open(b);
		const two = flow.current.value!;
		expect(two.serial).not.toBe(one.serial);
		flow.closing(one.serial);
		flow.done(one.serial);
		expect(flow.current.value).toBe(two);
		expect(flow.dialogOpen.value).toBe(true);
	});

	test('confirm：未読なら markRead。既読の確認が要るものは「既読にしました」、ほかは「お知らせを閉じました」', async () => {
		const must = ann('d1', 'dialog', '2026-12-01T00:00:00.000Z', { needConfirmationToRead: true });
		const plain = ann('b1', 'banner', '2026-12-03T09:00:00.000Z');
		const { feed, flow } = setup([must, plain]);
		await expect(flow.confirm(must)).resolves.toBe(true);
		expect(toast).toHaveBeenLastCalledWith('既読にしました');
		await expect(flow.confirm(plain)).resolves.toBe(true);
		expect(toast).toHaveBeenLastCalledWith('お知らせを閉じました');
		expect(feed.markRead.mock.calls.map(c => c[0])).toEqual(['d1', 'b1']);
	});

	test('confirm：既読のお知らせ（一覧から開いたもの）は markRead を呼ばずに閉じる', async () => {
		const { feed, flow } = setup([]);
		await expect(flow.confirm(ann('old', 'normal', '2026-11-01T00:00:00.000Z'))).resolves.toBe(true);
		expect(feed.markRead).not.toHaveBeenCalled();
		expect(toast).toHaveBeenLastCalledWith('お知らせを閉じました');
	});

	test('confirm：markRead が失敗したら「既読にできませんでした」と知らせて false。未読のまま', async () => {
		const d = ann('d1', 'dialog', '2026-12-01T00:00:00.000Z');
		const { feed, flow } = setup([d]);
		feed.markRead.mockRejectedValueOnce(new Error('x'));
		await expect(flow.confirm(d)).resolves.toBe(false);
		expect(toast).toHaveBeenCalledExactlyOnceWith('既読にできませんでした');
		expect(feed.unread.value.map(a => a.id)).toEqual(['d1']);
	});

	test('dispose のあとはコマを聞かない（ダイアログを開かない）', () => {
		const { flow } = setup([ann('d1', 'dialog', '2026-12-01T00:00:00.000Z')]);
		flow.dispose();
		frames(FIRST_DIALOG_MS + 100);
		expect(flow.current.value).toBeNull();
	});

	test('お知らせの受け口がない（ログインしていない）ときは何も出さない', () => {
		const flow = useAnnouncementFlow({ feed: null, world, toast });
		made.push(flow);
		frames(FIRST_DIALOG_MS + 100);
		expect(flow.banners.value).toEqual([]);
		expect(flow.current.value).toBeNull();
		expect(flow.blocking.value).toBe(false);
	});
});
