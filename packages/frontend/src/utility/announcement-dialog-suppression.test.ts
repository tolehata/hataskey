/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test } from 'vitest';
import mainBootSource from '../boot/main-boot.ts?raw';
import {
	announcementDialogsSuppressed,
	resetAnnouncementDialogSuppressionForTest,
	shouldPopCommonAnnouncementDialog,
	shouldSuppressAnnouncementDialogs,
	suppressCommonAnnouncements,
} from './announcement-dialog-suppression.js';

describe('共通のお知らせダイアログの抑止', () => {
	afterEach(resetAnnouncementDialogSuppressionForTest);

	test('札を取っている間は出さず、返したら出す', () => {
		const dialog = { display: 'dialog' };
		expect(shouldPopCommonAnnouncementDialog(dialog, 'default')).toBe(true);
		const release = suppressCommonAnnouncements();
		expect(shouldSuppressAnnouncementDialogs()).toBe(true);
		expect(announcementDialogsSuppressed.value).toBe(true);
		expect(shouldPopCommonAnnouncementDialog(dialog, 'default')).toBe(false);
		release();
		expect(shouldSuppressAnnouncementDialogs()).toBe(false);
		expect(shouldPopCommonAnnouncementDialog(dialog, 'default')).toBe(true);
		release();
		expect(shouldSuppressAnnouncementDialogs()).toBe(false);
	});

	test('出す条件の真理値表', () => {
		expect(shouldPopCommonAnnouncementDialog({ display: 'dialog' }, 'default')).toBe(true);
		expect(shouldPopCommonAnnouncementDialog({ display: 'dialog' }, null)).toBe(true);
		expect(shouldPopCommonAnnouncementDialog({ display: 'dialog' }, undefined)).toBe(true);
		expect(shouldPopCommonAnnouncementDialog({ display: 'dialog' }, 'virtual')).toBe(false);
		expect(shouldPopCommonAnnouncementDialog({ display: 'normal' }, 'default')).toBe(false);
		expect(shouldPopCommonAnnouncementDialog({ display: 'banner' }, 'default')).toBe(false);
		expect(shouldPopCommonAnnouncementDialog({ display: 'normal' }, 'virtual')).toBe(false);
	});
});

// main-boot は mount が重いので、2か所のダイアログ出し口が判定を通ることをソースで確かめる。
describe('main-boot のダイアログ出し口', () => {
	test('起動時の一括と announcementCreated の両方が shouldPopCommonAnnouncementDialog を通る', () => {
		expect(mainBootSource).toMatch(/import \{[^}]*shouldPopCommonAnnouncementDialog[^}]*\} from '@\/utility\/announcement-dialog-suppression\.js'/);
		expect(mainBootSource).toMatch(/\(\$i\.unreadAnnouncements \?\? \[\]\)\.filter\(x => shouldPopCommonAnnouncementDialog\(x, resolvedUiStyle\)\)/);
		const handler = mainBootSource.match(/function onAnnouncementCreated[\s\S]*?\n\t\t\}\n/)?.[0] ?? '';
		expect(handler).toMatch(/if \(shouldPopCommonAnnouncementDialog\(announcement, resolvedUiStyle\)\)/);
		// 古い、判定を通らない書き方が残っていない
		expect(mainBootSource).not.toMatch(/display === 'dialog'/);
	});
});
