/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: CherryPick の「ノートのイベント」と「ユーザーグループ」は、画面・API・DB から機能ごと廃止した。
// upstream を取り込んだときに戻っていないことを、ソースで確かめる。
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { menuAliases } from '@/hatabo/ja/app-names.js';

const read = (path: string) => readFileSync(resolve(process.cwd(), 'src', path), 'utf8');

const exists = (path: string) => existsSync(resolve(process.cwd(), 'src', path));

/** navbar.ts の navbarItemDef の鍵 */
function navbarKeys(): string[] {
	const keys: string[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'navbarItemDef' && node.initializer && ts.isCallExpression(node.initializer)) {
			const definition = node.initializer.arguments[0];
			if (ts.isObjectLiteralExpression(definition)) {
				for (const property of definition.properties) if (property.name && ts.isIdentifier(property.name)) keys.push(property.name.text);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(ts.createSourceFile('navbar.ts', read('navbar.ts'), ts.ScriptTarget.Latest, true));
	return keys;
}

describe('ユーザーグループの入口', () => {
	it('ナビと HATabo の案内に無い', () => {
		const keys = navbarKeys();
		expect(keys).toContain('lists');
		expect(keys).not.toContain('groups');
		expect(Object.keys(menuAliases)).toContain('lists');
		expect(Object.keys(menuAliases)).not.toContain('groups');
	});

	it('ユーザーメニューから招待できない', () => {
		expect(read('utility/get-user-menu.ts')).not.toMatch(/users\/groups\/|inviteToGroup/);
	});

	it('ページと道が無い', () => {
		expect(read('router.definition.ts')).not.toContain('/my/groups');
		expect(exists('pages/my-groups')).toBe(false);
	});

	it('アンテナの対象と通知に無い', () => {
		expect(read('components/MkAntennaEditor.vue')).not.toMatch(/userGroup|'group'/);
		expect(read('components/MkNotification.vue')).not.toContain('groupInvited');
	});
});

describe('ノートのイベント', () => {
	it('表示と編集の部品が無い', () => {
		for (const path of ['components/MkEvent.vue', 'components/MkEventEditor.vue', 'pages/user/events.vue']) expect(exists(path), path).toBe(false);
	});

	it.each(['components/MkPostForm.vue', 'components/MkPostFormSimple.vue', 'components/hataskey3/Hk3Composer.vue'])('投稿欄（%s）は、イベントを持たず、送らない', path => {
		expect(read(path)).not.toMatch(/MkEventEditor|toggleEvent\(|initialEvent|event\.value|\bevent: /);
	});

	it.each(['components/MkNote.vue', 'components/MkNoteDetailed.vue', 'components/MkNoteSimple.vue', 'components/MkNoteSub.vue', 'components/MkNoteHistory.vue'])('ノート（%s）は、イベントを出さない', path => {
		expect(read(path)).not.toMatch(/MkEvent\b|[nN]ote\.event\b/);
	});
});
