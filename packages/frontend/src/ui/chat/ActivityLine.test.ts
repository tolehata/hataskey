/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import ActivityLine from './ActivityLine.vue';
import { advance, createActivityLog, startActivity } from './activity.js';

vi.mock('@/i18n.js', () => ({ i18n: { ts: { _hata: { _uiC: { offline: '再接続を待っています', slow: '時間がかかっています', seconds: '秒' } } } } }));
afterEach(() => vi.useRealTimers());

it('自動読み取りだけが消え、自分の操作と失敗は画面を閉じるまで残る', () => {
	vi.useFakeTimers();
	const log = createActivityLog();
	const auto = log.begin('home', 'read', '読み取り中', true);
	const manual = log.begin('local', 'write', '書き込み中');
	const failed = log.begin('local', 'upload', '送信中');
	log.complete(auto, '完了');
	log.complete(manual, '投稿しました');
	log.complete(failed, '失敗', 'failed');
	vi.advanceTimersByTime(2000);
	expect(log.entries.map(row => row.id)).toEqual([manual.id, failed.id]);
	log.dispose();
	expect(log.entries).toHaveLength(0);
});

it('自動の読み取りと成功はライブ通知せず、手動の読み取りは通知する', async () => {
	const log = createActivityLog();
	vi.useFakeTimers();
	const row = ref(log.begin('home', 'read', '読み取り中', true));
	const el = window.document.createElement('div');
	const app = createApp({ render: () => h(ActivityLine, { row: row.value }) });
	app.mount(el);
	try {
		expect(el.querySelector('[role=status]')).toBeNull();
		log.complete(row.value, '取得完了');
		await nextTick();
		await vi.advanceTimersByTimeAsync(460);
		expect(el.textContent).toContain('取得完了');
		expect(el.querySelector('[role=status]')).toBeNull();
		row.value = log.begin('home', 'read', '過去のノートを読み取り中');
		await nextTick();
		expect(el.querySelector('[role=status]')?.textContent).toContain('過去のノート');
	} finally {
		app.unmount();
		log.dispose();
	}
});

it('実測時間、遅延、オフライン、再開に応じた表示と折りたたみ', async () => {
	vi.useFakeTimers();
	const row = startActivity('home', 'read', '読み取り中');
	const offline = ref(false);
	const el = window.document.createElement('div');
	const app = createApp({ render: () => h(ActivityLine, { row, offline: offline.value }) });
	app.mount(el);
	try {
		const status = () => el.querySelector('[role=status]')!.textContent;
		await vi.advanceTimersByTimeAsync(1200);
		expect(status()).toBe('読み取り中');
		expect(el.textContent).toContain('1.2秒');
		await vi.advanceTimersByTimeAsync(3600);
		expect(status()).toContain('時間がかかっています');
		offline.value = true;
		await nextTick();
		expect(status()).toContain('再接続');
		offline.value = false;
		advance(row, 'write', '書き込み中');
		await nextTick();
		expect(status()).toBe('書き込み中');
		await vi.advanceTimersByTimeAsync(600);
		createActivityLog().complete(row, '保存しました');
		await nextTick();
		const summary = el.querySelector('button')!;
		expect(summary.getAttribute('aria-label')).toBe('保存しました');
		expect(el.querySelector('[id="' + summary.getAttribute('aria-describedby') + '"]')?.textContent).toBe('5.4秒');
		expect(summary.getAttribute('aria-expanded')).toBe('false');
		summary.click();
		await nextTick();
		expect(summary.getAttribute('aria-expanded')).toBe('true');
		expect(row.steps.map(s => s.text)).toEqual(['読み取り中', '書き込み中']);
		expect(el.textContent).toContain('5.4秒');
	} finally {
		app.unmount();
	}
});

it('即時応答でも書き込んだ段階を見せ、完了時間は水増ししない', async () => {
	vi.useFakeTimers();
	const log = createActivityLog();
	const row = log.begin('home', 'read', '読み取り中');
	const el = window.document.createElement('div');
	const app = createApp({ render: () => h(ActivityLine, { row }) });
	app.mount(el);
	try {
		await vi.advanceTimersByTimeAsync(30);
		advance(row, 'write', '書き込み中');
		await vi.advanceTimersByTimeAsync(30);
		log.complete(row, '保存しました');
		await nextTick();
		expect(el.querySelector('[role=status]')!.textContent).toBe('書き込み中');
		expect(row.elapsed).toBe(60);
		expect(row.state).toBe('done');
		await vi.advanceTimersByTimeAsync(500);
		expect(el.querySelector('[role=status]')!.textContent).toBe('保存しました');
		expect(row.elapsed).toBe(60);
	} finally {
		app.unmount();
	}
});
