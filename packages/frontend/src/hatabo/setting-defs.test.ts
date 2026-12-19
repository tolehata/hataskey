/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Locale } from '../../../../locales/index.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createAccountServer, createPreferFixture } from '@/settings/test-fixtures.js';
import type { PreferencesManager } from '@/preferences/manager.js';
import type { Effect, Intent, Mutation, Resolution, ResolveContext } from './types.js';

const holder = vi.hoisted(() => ({ prefer: null as unknown, server: null as unknown }));
vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', async importOriginal => ({ ...await importOriginal<object>(), hemisphere: 'N', versatileLang: 'ja-JP' }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), select: vi.fn(), popup: vi.fn(() => ({ dispose: vi.fn() })) }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all' } }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'me', username: 'me', createdAt: new Date().toISOString(), followingVisibility: 'public', policies: { canUseHatabo: true } } as Record<string, unknown>) }));
vi.mock('@/accounts.js', async () => {
	const { $i } = await import('@/i.js');
	return { updateCurrentAccount: (data: object) => { Object.assign($i!, data); } };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: (...args: [string, object]) => (holder.server as ReturnType<typeof createAccountServer>).api(args[0], args[1] as Record<string, unknown>) }));
vi.mock('@/utility/idb-proxy.js', () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => undefined) }));
vi.mock('@/utility/reload-suggest.js', () => ({ suggestReload: vi.fn() }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => (await import('@/settings/test-fixtures.js')).storeModule());
vi.mock('@/theme/theme-moved.js', async () => ({ themeMoved: (await import('vue')).ref(false) }));
vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});

const fixture = createPreferFixture();
const { parse, copy } = await import('./core.js');
const { resolveSetting } = await import('./setting-defs.js');
const { settingIntent } = await import('./ja/setting-intents.js');
const { needsReview } = await import('./execute.js');
const { settingDefs } = await import('@/settings/catalog.js');
const { createSettingChanger } = await import('@/settings/change.js');
const { staged } = await import('@/settings/staged.js');
const { themeMoved } = await import('@/theme/theme-moved.js');
const { store } = await import('@/store.js');
const { $i } = await import('@/i.js');

const server = createAccountServer();
holder.server = server;
let prefer: PreferencesManager;

function def(key: string) {
	return settingDefs.get(key)!;
}

function context(raw: string): ResolveContext {
	return { raw, turnId: 'id', now: new Date(), signal: new AbortController().signal, phase: vi.fn() };
}

// 振り分け（アプリの依頼に当たらなかったときだけ設定にする）は conversation.test.ts で確かめる
function intentOf(raw: string): Intent {
	return settingIntent(raw) ?? parse(raw)[0].intent;
}

async function ask(raw: string, host?: Parameters<typeof resolveSetting>[2]): Promise<Resolution> {
	const intent = intentOf(raw);
	expect(intent.kind, raw + ' · ' + JSON.stringify(intent)).toBe('setting');
	return resolveSetting(intent, context(raw), host);
}

function mutationOf(resolution: Resolution): Mutation {
	expect(resolution.type, JSON.stringify(resolution.answer)).toBe('mutation');
	return resolution as Mutation;
}

async function apply(raw: string, host?: Parameters<typeof resolveSetting>[2]): Promise<Effect> {
	return mutationOf(await ask(raw, host)).apply();
}

beforeEach(async () => {
	prefer = await fixture.boot();
	holder.prefer = prefer;
	themeMoved.value = false;
	await store.set('settingsRecent', []);
	server.reset({ followingVisibility: 'public' });
	Object.assign($i!, { followingVisibility: 'public' });
	staged.discard();
});

describe('HATabo の設定の読み書き', () => {
	test('turns a switch on and off with before/after', async () => {
		await prefer.commit('simpleUi.glassEffect', false);
		const change = mutationOf(await ask(`${def('glass').label}をオンにして`));
		expect(change.kind).toBe('setting.configure');
		expect(change.answer.table?.rows).toEqual([[def('glass').label, copy.off, copy.on]]);
		const effect = await change.apply();
		expect(prefer.s['simpleUi.glassEffect']).toBe(true);
		expect(store.s.settingsRecent).toEqual(['glass']);
		const undo = mutationOf(await effect.undo!());
		expect(undo.confirm).toBe(true);
		await undo.apply();
		expect(prefer.s['simpleUi.glassEffect']).toBe(false);

		await apply(`${def('glass').label}をオンにして`);
		await apply(`${def('glass').label}をオフにして`);
		expect(prefer.s['simpleUi.glassEffect']).toBe(false);
		expect((await ask(`${def('glass').label}をオフにして`)).answer.text).toBe(copy.noChanges);
	});

	test('reads the current value without changing it', async () => {
		await prefer.commit('simpleUi.glassEffect', true);
		const answer = await ask(`${def('glass').label}は今どうなってる？`);
		expect(answer.type).toBe('result');
		expect(answer.answer.table?.rows).toEqual([[def('glass').label, copy.on]]);
		expect(prefer.s['simpleUi.glassEffect']).toBe(true);
	});

	test('selects a choice by its label', async () => {
		const font = def('font');
		const zen = font.options!.find(o => o.value === 'zen-kaku-antique')!;
		await apply(`${font.label}を${zen.label}にして`);
		expect(font.store!.get()).toBe('zen-kaku-antique');

		const unknown = await ask(`${font.label}を手書き風にして`);
		expect(unknown.type).toBe('result');
		expect(unknown.answer.text).toContain(font.options![0].label);
		expect(font.store!.get()).toBe('zen-kaku-antique');

		const volume = def('soundVol');
		await prefer.commit('sound.notUseSound', false);
		await prefer.commit('sound.masterVolume', 0.3);
		await apply(`${volume.label}を50%にして`);
		expect(prefer.s['sound.masterVolume']).toBe(0.5);
		const tooLoud = await ask(`${volume.label}を150%にして`);
		expect(tooLoud.type).toBe('result');
		expect(tooLoud.answer.text).toBe('0%から100%の間で指定してください。');
		expect(prefer.s['sound.masterVolume']).toBe(0.5);
	});

	test('ambiguous words ask instead of changing', async () => {
		const before = prefer.s['showReplyButtonInNoteFooter'];
		const question = await ask('ボタンをオフにして');
		expect(question.type).toBe('question');
		expect(question.answer.text).toBe(copy.settingWhich);
		if (question.type !== 'question') return;
		expect(question.choices!.length).toBeGreaterThan(1);
		expect(question.choices!.length).toBeLessThanOrEqual(5);
		expect(prefer.s['showReplyButtonInNoteFooter']).toBe(before);
		// 選んだ候補で、もう一度同じ向きに変える
		const reply = question.choices!.find(c => c.patch.key === 'btnReply');
		const picked = { ...intentOf('ボタンをオフにして'), ...(reply ?? question.choices![0]).patch };
		const change = mutationOf(await resolveSetting(picked, context('ボタンをオフにして')));
		await change.apply();
		expect(settingDefs.get(picked.key!)!.store!.get()).toBe(false);
	});

	test('inverted aliases flip the value', async () => {
		await prefer.commit('animation', true);
		await apply('動きを減らして');
		expect(prefer.s.animation).toBe(false);

		await prefer.commit('sound.notUseSound', false);
		await apply('音を消して');
		expect(prefer.s['sound.notUseSound']).toBe(true);
	});

	test('"…を止めて・切って・出して" with no alias search the name and keep the direction', async () => {
		const glass = def('glass');
		for (const verb of ['止めて', '切って', '消して']) {
			await prefer.commit('simpleUi.glassEffect', true);
			await apply(`${glass.label}を${verb}`);
			expect(prefer.s['simpleUi.glassEffect'], verb).toBe(false);
		}
		await apply(`${glass.label}を出して`);
		expect(prefer.s['simpleUi.glassEffect']).toBe(true);
	});

	test('federated items are staged, not sent', async () => {
		const vis = def('followingVis');
		const followers = vis.options!.find(o => o.value === 'followers')!;
		const raw = `${vis.label}を${followers.label}にして`;
		const link = await ask(raw);
		expect(link.type).toBe('result');
		expect(link.answer.text).toBe(copy.settingFederated);
		expect(link.answer.links?.[0].path).toBe('/settings/privacy/visibility?focusSetting=followingVis');

		const changer = createSettingChanger();
		const effect = await apply(raw, { changer, staged: true });
		// 帯にためただけなので、「編集しました」とは言わない
		expect(effect.answer.text).toBe('「反映」を押すまで、ほかのサーバーには送信されません。');
		expect(server.sent).toEqual([]);
		expect(changer.valueOf(vis)).toBe('followers');
		expect($i!.followingVisibility).toBe('public');
	});

	test('actions, text and caution', async () => {
		const name = await ask(`${def('name').label}をはたぼうにして`);
		expect(name.type).toBe('result');
		expect(name.answer.text).toBe(copy.settingOpenHere);
		expect(name.answer.links?.[0].path).toBe('/settings/account/profile?focusSetting=name');

		await prefer.commit('weatherEffect.enabled', false);
		const caution = mutationOf(await ask(`${def('weatherFx').label}をオンにして`));
		expect(caution.confirm).toBe(true);
		for (const line of def('weatherFx').caution!) expect(caution.answer.text).toContain(line);
		expect(needsReview(caution, 'auto')).toBe(true);

		// 押せない項目は変えず、理由を言う
		await prefer.commit('sound.notUseSound', true);
		const volume = await ask(`${def('soundVol').label}を30%にして`);
		expect(volume.type).toBe('result');
		expect(volume.answer.text).toBe(def('soundVol').reason?.() ?? copy.settingLocked);
		expect(prefer.s['sound.masterVolume']).not.toBe(0.3);
	});

	test('Misskey themes are refused after the move', async () => {
		themeMoved.value = true;
		const refused = await ask('Misskey のテーマにして');
		expect(refused.type).toBe('result');
		expect(refused.answer.text).toBe(copy.settingMisskeyTheme);
		expect(refused.answer.links?.map(l => l.path)).toEqual(['/settings/look/theme?open=themeInstall']);
	});

	test('auto mode does not ask for setting changes', async () => {
		await prefer.commit('simpleUi.glassEffect', false);
		const change = mutationOf(await ask(`${def('glass').label}をオンにして`));
		expect(needsReview(change, 'auto')).toBe(false);
		expect(needsReview(change, 'approval')).toBe(true);
	});

	test('the old display options still give the same answer', async () => {
		const pairs = [
			['返信ボタンを非表示にして', 'showReplyButtonInNoteFooter', 'btnReply', false],
			['無限スクロールをオンにして', 'enableInfiniteScroll', 'infinite', true],
			['ノート本文の余白を表示して', 'showGapBodyOfTheNote', 'bodyGap', true],
		] as const;
		for (const [raw, key, newKey, on] of pairs) {
			expect(parse(raw)[0].intent).toMatchObject({ kind: 'displayOption', key, on });
			await prefer.commit(key, !on);
			const change = mutationOf(await resolveSetting({ kind: 'setting', key: newKey, on }, context(raw)));
			await change.apply();
			expect(prefer.s[key], raw).toBe(on);
		}
	});
});
