/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { studioIntent } from './service-intents.js';
import { studio } from './side-studio.js';
import type { Answer, Intent, ResolveContext } from './types.js';
import { copy } from './core.js';
import { createDefaultProfile, HATA_SIDE_STUDIO_FORMAT_VERSION } from '@/utility/hata-side-studio.js';
import { miLocalStorage } from '@/local-storage.js';
import { setActiveUi } from '@/utility/active-ui.js';
import { i18n } from '@/i18n.js';

const { me } = vi.hoisted(() => ({ me: { id: 'me', policies: { canUseUiC: true } } }));
vi.mock('@/i.js', () => ({ $i: me }));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	return { i18n: { ts: load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) } };
});
vi.mock('@/ui/chat/workspace.js', async () => {
	const { ref } = await import('vue');
	const names: Record<string, string> = { home: 'ホーム', list: 'リスト', drive: 'ドライブ', search: '検索', note: '会話' };
	return {
		ensureWorkspace: vi.fn(), workspace: ref({}),
		timelineItems: ref([{ id: 'home' }, { id: 'list:a', name: '仕事' }]),
		menuItems: ref([{ id: 'search' }, { id: 'drive' }]),
		threadItems: ref([{ id: 'note:1', name: '読書会の相談' }]),
		label: (item: { id: string; name?: string }) => item.name || names[item.id.split(':')[0]],
	};
});

const ui = i18n.ts._hata._uiC;

async function say(raw: string): Promise<Answer> {
	const intent = studioIntent(raw);
	expect(intent?.kind, raw).toBe('sideStudio');
	return (await studio(intent as Intent, {} as ResolveContext)).answer;
}

beforeEach(() => {
	me.policies.canUseUiC = true;
	const profile = createDefaultProfile([], '通常UIの並び');
	miLocalStorage.setItem('hataSideStudio', JSON.stringify({ version: HATA_SIDE_STUDIO_FORMAT_VERSION, activeProfileId: profile.id, profiles: [profile] }));
});
afterEach(() => {
	setActiveUi(undefined);
	miLocalStorage.removeItem('hataSideStudio');
});

describe('UI C の HataSideStudio の並び', () => {
	it.each([['code', 'HataSideStudioの並びを見せて'], ['simple', 'UI CのHataSideStudioの並びを見せて']])('%s で「%s」と尋ねると UI C の左メニューを答える', async (active, raw) => {
		setActiveUi(active);
		const answer = await say(raw);
		expect(answer.text).toContain('Hataskey UI C');
		expect(answer.table?.rows).toEqual([
			[ui.timelines + ' · 1', 'ホーム'], [ui.timelines + ' · 2', '仕事 (リスト)'],
			[ui.features + ' · 1', '検索'], [ui.features + ' · 2', 'ドライブ'],
			[ui.threads + ' · 1', '読書会の相談'],
		]);
		// 会話やリストの名前は、サーバーに残す相談履歴に含めない。
		expect(answer.summary).toBe('HataSideStudio · Hataskey UI C');
	});

	it('項目の場所を答え、UI C にないプロファイルと縮小メニューはほかの UI の内容で答えない', async () => {
		setActiveUi('code');
		expect((await say('HataSideStudioでドライブはどこ？')).table?.rows).toEqual([[ui.features + ' · 2', 'ドライブ']]);
		for (const raw of ['HataSideStudioのプロファイル一覧', 'HataSideStudioの縮小メニューを見せて']) {
			const answer = await say(raw);
			expect(answer.table).toBeUndefined();
			expect(answer.text).toBe(copy.unsupported);
		}
	});

	it('ほかの UI を指定したときと、UI C 以外で開いているときはこれまでどおり答える', async () => {
		setActiveUi('code');
		expect((await say('Hataskey UIのHataSideStudioを見せて')).text).toContain('通常UIの並び');
		setActiveUi('simple');
		expect((await say('HataSideStudioを見せて')).text).toContain('通常UIの並び');
	});

	it('編集は UI C の並びを変えられる画面へ案内する', async () => {
		setActiveUi('code');
		expect(await say('HataSideStudioを編集したい')).toMatchObject({ autoOpen: true, links: [{ path: '/hata-side-studio' }] });
		setActiveUi('simple');
		expect(await say('UI CのHataSideStudioを編集したい')).toMatchObject({ autoOpen: true, links: [{ path: '/settings/ui/each?focusSetting=cProgress' }] });
		expect(await say('HataSideStudioを編集したい')).toMatchObject({ autoOpen: true, links: [{ path: '/hata-side-studio' }] });
	});

	it('ロールで UI C を使えないときは並びを見せない', async () => {
		me.policies.canUseUiC = false;
		const answer = await say('UI CのHataSideStudioの並びを見せて');
		expect(answer.text).toBe(ui.unavailable);
		expect(answer.table).toBeUndefined();
	});

	it.each(['UI CのHataSideStudioを削除して', 'HataSideStudioをUI Cに適用して', 'HataSideStudioをUI Cにコピーして見せて'])('「%s」は引き続き断る', raw => {
		expect(studioIntent(raw)?.kind).toBe('unsupported');
	});
});
