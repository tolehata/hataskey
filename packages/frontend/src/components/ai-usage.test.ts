// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { note } from 'cherrypick-js';
import type { entities } from 'cherrypick-js';
import { aiOffset, activeAiUsage, aiAttachments, resolveAiUpload, sourceAiFiles, sourceAiText } from './ai-usage.js';

describe('生成AIの使用表示', () => {
	it('本文の先頭、末尾、カーソル位置に挿入し、編集時は元の改行を復元する', () => {
		const text = '竹🌿\n林';
		for (const offset of [0, 1, 3, 4, undefined]) {
			const usage = { text: 'partial', offset } as const;
			const local = note.aiText(text, usage, false);
			expect(sourceAiText(local, usage)).toBe(text);
			expect(local.indexOf(note.aiLabel('partial'))).toBe(offset === 0 ? 0 : (offset ?? text.length) + 1);
		}
		expect(aiOffset('  ' + text, 4)).toBe(3);
	});
	it('添付の並びやアップロード完了順が変わっても選んだ画像にだけ付ける', () => {
		const file = new File([], 'leaf.png', { type: 'image/png' });
		const files = aiAttachments([], [{ id: 'a', file }, { id: 'b', file, caption: '葉' }]);
		const usage = activeAiUsage({ images: [{ fileId: files[1].id, scope: 'full' }] }, '', files);
		expect(resolveAiUpload(usage, 'a', 'first')).toBe(usage);
		const uploaded = resolveAiUpload(usage, 'b', 'second');
		expect(uploaded?.images).toEqual([{ fileId: 'second', scope: 'full' }]);
		expect(note.aiCaption(files[1].comment, 'second', uploaded, false)).toBe('葉\n[すべてに生成AIを使用]');
	});
	it('内側の追記を外しても連合先の本文・指定画像に必ず表示する', () => {
		const file = { id: 'image', type: 'image/png', comment: '竹の葉' } as entities.DriveFile;
		const usage = activeAiUsage({
			text: 'partial', append: false,
			images: [{ fileId: 'image', scope: 'full' }, { fileId: 'removed', scope: 'partial' }],
		}, '本文', [file]);
		expect(usage?.images).toHaveLength(1);
		expect(note.aiText('本文', usage, false)).toBe('本文');
		expect(note.aiText('本文', usage, true)).toBe('本文\n[一部に生成AIを使用]');
		expect(note.aiCaption(file.comment, file.id, usage, false)).toBe(file.comment);
		const comment = note.aiCaption(file.comment, file.id, usage, true);
		expect(comment).toBe('竹の葉\n[すべてに生成AIを使用]');
		expect(note.aiCaption(file.comment, 'other', usage, true)).toBe(file.comment);
		expect(sourceAiFiles([{ ...file, comment }], { ...usage, append: true })).toEqual([file]);
		expect(activeAiUsage(usage, '  ', [])).toBeNull();
	});
});
