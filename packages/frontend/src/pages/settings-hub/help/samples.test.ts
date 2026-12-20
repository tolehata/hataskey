/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h } from 'vue';
import { createPreferFixture } from '@/settings/test-fixtures.js';

// 見本は本物の部品で描く。外に出る物だけを代役にする（scenes.test.ts と同じ）
const holder = vi.hoisted(() => ({ prefer: null as unknown }));
const outside = vi.hoisted(() => ({ api: vi.fn(async () => []), apiGet: vi.fn(async () => []), stream: vi.fn(), fetch: vi.fn() }));

vi.mock('@@/js/config.js', () => ({ host: 'example.test', url: 'https://example.test', instanceName: 'Hataskey', version: 'test', lang: 'ja-JP', ui: 'simple', prefersReducedMotion: false }));
vi.mock('@/os.js', () => ({ waiting: () => () => {}, alert: vi.fn(), toast: vi.fn(), select: vi.fn(), popup: vi.fn(() => ({ dispose: () => {} })), popupMenu: vi.fn(), claimZIndex: () => 1000 }));
vi.mock('@/instance.js', () => ({ instance: { federation: 'all', iconUrl: null } }));
vi.mock('@/i.js', async () => {
	const $i = (await import('vue')).reactive({
		id: 'viewer', username: 'viewer', name: '見る人', host: null, mutedWords: [], hardMutedWords: [], policies: {},
		avatarId: 'a', avatarUrl: 'https://example.test/a.png', avatarBlurhash: null, avatarDecorations: [], isCat: false, isBot: false, onlineStatus: 'online',
	});
	return { $i, iAmAdmin: false, ensureSignin: () => $i, notesCount: 1, incNotesCount: () => {} };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: outside.api, misskeyApiGet: outside.apiGet }));
vi.mock('@/stream.js', () => ({ useStream: outside.stream }));
vi.mock('broadcast-channel', () => ({
	BroadcastChannel: class {
		addEventListener() {}
		postMessage() {}
	},
}));
vi.mock('@/preferences.js', () => ({ get prefer() { return holder.prefer; } }));
vi.mock('@/store.js', async () => {
	const { store } = await (await import('@/settings/test-fixtures.js')).storeModule();
	Object.assign(store.s, { realtimeMode: true, visibility: 'public', localOnly: false });
	return { store };
});
vi.mock('@/router.js', () => ({ mainRouter: { currentRoute: { value: { name: 'settings' } } }, useRouter: () => ({}) }));
vi.mock('@/components/MkStreamingNotesTimeline.vue', () => ({ default: {} }));

holder.prefer = await createPreferFixture().boot();
const { settingDefs } = await import('@/settings/catalog.js');
const preferences = await import('@/preferences.js');
const { i18n } = await import('@/i18n.js');
const { helpSamples } = await import('./samples.js');
const { withPreferenceOverride } = await import('./with-preference-override.js');
const { default: HelpSample } = await import('./HelpSample.vue');
// 先に読み込んでおき、どの試しでも同じ速さで出るようにする
await Promise.all([...Object.values(helpSamples).map(async source => source.load()), import('../sample-frame/mount-in-frame.js')]);

/** モックの 14 項目（設計書 4.4） */
const HELP_KEYS = ['separateQuote', 'btnDetail', 'btnSub', 'renoteVisOpt', 'hoverOnly', 'nickname', 'collapseLong', 'bubble', 'postDelay', 'emojiSuggest', 'localOnly', 'reactRemote', 'glass', 'msReplaceToast'];

const fixture = createPreferFixture();
let cleanups: (() => void)[] = [];

beforeEach(async () => {
	holder.prefer = await fixture.boot();
	vi.stubGlobal('fetch', outside.fetch);
	for (const mock of Object.values(outside)) mock.mockClear();
});
afterEach(() => {
	for (const cleanup of cleanups) cleanup();
	cleanups = [];
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

type Sentences = Record<string, string | undefined>;
const sentencesOf = (lang: string) => (load(readFileSync(`${process.cwd()}/../../locales/${lang}.yml`, 'utf8')) as { _hata: { _settingsHub: { _help: { _sentence?: Sentences } } } })._hata._settingsHub._help._sentence ?? {};

describe('定義', () => {
	test('every help has a sentence in four languages and a sample', () => {
		const withHelp = [...settingDefs.values()].filter(def => def.help != null);
		expect(withHelp.map(def => def.key).sort()).toEqual(expect.arrayContaining([...HELP_KEYS].sort()));
		const ja = sentencesOf('ja-JP');
		for (const def of withHelp) {
			expect(Object.hasOwn(helpSamples, def.help!.sample), def.key).toBe(true);
			expect(def.help!.sentence, def.key).toBe(ja[def.key]);
		}
		for (const [lang, end] of [['ja-JP', '。'], ['en-US', '.'], ['zh-CN', '。'], ['zh-TW', '。']] as const) {
			const sentences = sentencesOf(lang);
			for (const def of withHelp) {
				// 一言は説明の文なので、句点で閉じる
				expect(sentences[def.key]?.endsWith(end), `${lang} ${def.key}`).toBe(true);
			}
		}
	});

	test('postDelay names its sides after the choices', () => {
		const def = settingDefs.get('postDelay')!;
		expect(def.help!.labels).toEqual([def.options![0].label, def.options!.find(o => o.value === 5)!.label]);
	});
});

describe('withPreferenceOverride', () => {
	test('override restores the real value', () => {
		const prefer = preferences.prefer;
		const commit = vi.spyOn(prefer, 'commit');
		const before = prefer.s.collapseLongNoteContent;
		const seen = withPreferenceOverride({ collapseLongNoteContent: !before }, () => prefer.s.collapseLongNoteContent);
		expect(seen).toBe(!before);
		expect(prefer.s.collapseLongNoteContent).toBe(before);
		expect(prefer.r.collapseLongNoteContent.value).toBe(before);
		// 描いている途中で落ちても戻す
		expect(() => withPreferenceOverride({ collapseLongNoteContent: !before }, () => { throw new Error('x'); })).toThrow('x');
		expect(prefer.s.collapseLongNoteContent).toBe(before);
		expect(commit).not.toHaveBeenCalled();
	});
});

/** 見本を描いて、描き終わるのを待つ */
async function draw(id: string, on: boolean): Promise<HTMLElement> {
	const root = window.document.createElement('div');
	window.document.body.append(root);
	const app = createApp({ render: () => h(HelpSample, { id, on }) });
	app.mount(root);
	cleanups.push(() => {
		app.unmount();
		root.remove();
	});
	await vi.waitFor(() => expect(root.querySelector('[data-help-sample][data-ready]')).not.toBeNull(), { timeout: 3000 });
	await new Promise(resolve => window.setTimeout(resolve, 20));
	return root.querySelector<HTMLElement>('[data-help-sample]')!;
}

// 描くたびに変わる番号（aria の id など）は比べない
const shape = (el: HTMLElement) => el.innerHTML.replace(/\s(id|for|aria-labelledby|aria-describedby|aria-controls)="[^"]*"/g, '');

describe('見本', () => {
	test.each(HELP_KEYS)('off and on samples differ: %s', async key => {
		const prefer = preferences.prefer;
		const before = { ...prefer.s };
		const sample = settingDefs.get(key)!.help!.sample;
		const off = await draw(sample, false);
		const on = await draw(sample, true);
		expect(off.innerHTML).not.toBe('');
		expect(shape(off)).not.toBe(shape(on));
		// 見本は外に出ない。本当の値も変えない
		expect(outside.api).not.toHaveBeenCalled();
		for (const name of ['apiGet', 'stream', 'fetch'] as const) expect(outside[name], name).not.toHaveBeenCalled();
		expect({ ...prefer.s }).toEqual(before);
	});

	test('separateQuote adds the quote button', async () => {
		const count = (el: HTMLElement) => el.querySelectorAll('footer .ti-quote').length;
		expect(count(await draw('separateQuote', false))).toBe(0);
		expect(count(await draw('separateQuote', true))).toBe(1);
	});

	test('collapseLong folds the long note', async () => {
		const folded = (el: HTMLElement) => el.textContent!.includes(i18n.ts.showMore);
		expect(folded(await draw('collapseLong', false))).toBe(false);
		expect(folded(await draw('collapseLong', true))).toBe(true);
	});

	test('renoteVisOpt lists the visibilities in the real renote menu', async () => {
		const worlds = (el: HTMLElement) => el.querySelectorAll('.ti-world, .ti-home, .ti-lock').length;
		expect(worlds(await draw('renoteVisOpt', false))).toBe(0);
		expect(worlds(await draw('renoteVisOpt', true))).toBe(3);
	});

	test('samples are not reachable by keyboard or screen readers', async () => {
		const sample = await draw('separateQuote', true);
		expect(sample.hasAttribute('inert')).toBe(true);
	});
});
