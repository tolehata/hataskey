/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, describe, expect, test } from 'vitest';
import { forgetSent, rememberSent, sentHere } from './hatabo-visit.js';
import type { Line } from '@/hatabo/conversation.js';

function line(key: string, id?: string): Line {
	return { key, id, createdAt: '2026-12-20T00:00:00.000Z', message: key, answers: [] } as unknown as Line;
}

beforeEach(() => forgetSent());

describe('設定画面から送った HATabo の会話の控え', () => {
	test('送った直後は端末の鍵で、あとから付いたサーバーの id でも照らせる', () => {
		const sent = line('local-1');
		rememberSent(sent);
		expect(sentHere(sent)).toBe(true);
		sent.id = 'server-1';
		expect(sentHere(sent)).toBe(true);
		// 読み直した履歴の行は、別の物で鍵も違う
		expect(sentHere(line('server-1', 'server-1'))).toBe(true);
		expect(sentHere(line('other', 'server-2'))).toBe(false);
	});

	test('控えは新しい 50 件だけで、行そのものは持たない', () => {
		const lines = Array.from({ length: 60 }, (_, i) => line(`local-${i}`, `server-${i}`));
		for (const sent of lines) rememberSent(sent);
		expect(sentHere(line('local-9', 'x'))).toBe(false);
		expect(sentHere(line('local-10', 'x'))).toBe(true);
		expect(sentHere(line('local-59', 'x'))).toBe(true);
		// 控えたあとに行が変わっても、控えは変わらない（行を持たない）
		lines[59].key = 'changed';
		expect(sentHere(line('local-59', 'x'))).toBe(true);
	});
});
