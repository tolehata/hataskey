/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HataLookTheme } from '@/utility/hata-look.js';

const fixture = vi.hoisted(() => ({
	stored: undefined as unknown,
	readFails: false,
	writes: [] as unknown[],
	branding: true,
	popupEvents: [] as Array<Record<string, (...args: unknown[]) => void>>,
	popupProps: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/os.js', async () => {
	const { ref: vueRef } = await import('vue');
	return {
		popups: vueRef([]),
		popup: vi.fn((_component: unknown, props: Record<string, unknown>, events: Record<string, (...args: unknown[]) => void>) => {
			fixture.popupProps.push(props);
			fixture.popupEvents.push(events);
			return { dispose: vi.fn() };
		}),
	};
});
vi.mock('@/utility/misskey-api.js', () => ({
	misskeyApi: vi.fn(async (endpoint: string, params: Record<string, unknown>) => {
		if (params.key === 'kyuNotice') return { shownAt: '2026-12-01', choice: 'yofukashi' };
		if (endpoint === 'i/registry/set') { fixture.writes.push(params.value); fixture.stored = params.value; return undefined; }
		if (fixture.readFails) throw new Error('offline');
		if (fixture.stored === undefined) throw Object.assign(new Error('missing'), { code: 'NO_SUCH_KEY' });
		return fixture.stored;
	}),
}));
vi.mock('@/utility/hatakyu-assets.js', () => ({ useHatakyuBranding: () => fixture.branding }));
const moved = vi.hoisted(() => ({ value: false }));
vi.mock('@/theme/theme-moved.js', () => ({ themeMoved: moved }));

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	vi.setSystemTime(new Date(2026, 11, 2, 9));
	fixture.stored = undefined;
	fixture.readFails = false;
	fixture.writes = [];
	fixture.branding = true;
	moved.value = false;
	fixture.popupEvents = [];
	fixture.popupProps = [];
	const { resetHatakyuLookNoticeSession } = await import('@/utility/hatakyu-look-notice.js');
	resetHatakyuLookNoticeSession();
});
afterEach(() => {
	// 待ち行列（hata-dialog-queue）は次のテストにも残るので、開いたままの窓を閉じておく
	for (const events of fixture.popupEvents) events.closed();
	vi.useRealTimers();
});

async function run(theme: HataLookTheme = 'night', stillOpen: () => boolean = () => true) {
	const { maybeShowHatakyuLookNotice } = await import('@/utility/hatakyu-look-notice.js');
	const apply = vi.fn(async () => undefined);
	const done = maybeShowHatakyuLookNotice({ stillOpen, current: () => theme, apply });
	await vi.advanceTimersByTimeAsync(1300);
	await done;
	await vi.advanceTimersByTimeAsync(0);
	return { apply };
}

// 旗鯖fork(2026-12-02 利用者の指示): 以前の Hatask V3 Akatsuki の紹介と同じく、Hatask を開いたときに1回だけ出す
describe('Hatask の新テーマのお知らせ', () => {
	test('まだ見ていない人には、出す前に印を残して1回だけ出す', async () => {
		const { apply } = await run('night');
		expect(fixture.popupEvents).toHaveLength(1);
		// 印は、ほかの窓が静かになるのを待ってから出す直前に残す
		expect(fixture.writes).toEqual([{ shownAt: new Date(2026, 11, 2, 9, 0, 1, 200).toISOString(), choice: null }]);
		expect(fixture.popupProps[0]).toEqual(expect.objectContaining({ initial: 'yofukashi', apply }));

		// 同じタブで開き直しても、もう出さない
		await run('night');
		expect(fixture.popupEvents).toHaveLength(1);
	});

	test('明るいテーマの人には昼の「らくがき」を選んでおく', async () => {
		await run('sakura');
		expect(fixture.popupProps[0]).toEqual(expect.objectContaining({ initial: 'rakugaki' }));
	});

	test('選んだ結果を印に書き直す', async () => {
		await run('day');
		fixture.popupEvents[0].done('rakugaki');
		fixture.popupEvents[0].closed();
		await vi.advanceTimersByTimeAsync(0);
		expect(fixture.stored).toEqual(expect.objectContaining({ choice: 'rakugaki' }));
	});

	test('一度見た人（ほかの端末を含む）には出さない', async () => {
		fixture.stored = { shownAt: '2026-12-01T00:00:00.000Z', choice: 'later' };
		await run();
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toHaveLength(0);
	});

	test('旧案内でハタキュを適用した人にも、季節テーマを紹介する', async () => {
		await run('yofukashi');
		expect(fixture.popupEvents).toHaveLength(1);
		fixture.popupEvents[0].done('holly');
		expect(fixture.stored).toEqual(expect.objectContaining({ choice: 'holly' }));
	});

	test.each(['holly', 'shogatsu'] as const)('季節テーマ %s を既に使っていたら案内済みにする', async theme => {
		await run(theme);
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.stored).toEqual(expect.objectContaining({ choice: 'already' }));
	});

	test('テーマを引き継いだ人には出さず、印も残さない', async () => {
		moved.value = true;
		await run('night');
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toEqual([]);
	});

	test('ハタキュ表示をオフにしている人には出さず、印も残さない', async () => {
		fixture.branding = false;
		await run();
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toHaveLength(0);
	});

	test('待っている間に Hatask を離れたら出さず、次に開いたときにもう一度判定する', async () => {
		await run('night', () => false);
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toHaveLength(0);
		await run('night');
		expect(fixture.popupEvents).toHaveLength(1);
	});

	test('待ち行列に入ったあとにテーマを引き継いだ場合も表示しない', async () => {
		const { holdHataDialogs, releaseHataDialogs } = await import('@/utility/hata-dialog-queue.js');
		holdHataDialogs();
		try {
			await run('day');
			moved.value = true;
		} finally {
			releaseHataDialogs();
		}
		await vi.advanceTimersByTimeAsync(0);
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toHaveLength(0);
	});

	test('印が読めなかった回は出さない', async () => {
		fixture.readFails = true;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		await run();
		expect(fixture.popupEvents).toHaveLength(0);
		expect(fixture.writes).toHaveLength(0);
		warn.mockRestore();
	});
});
