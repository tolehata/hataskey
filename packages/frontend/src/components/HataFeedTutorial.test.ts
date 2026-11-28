/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { load } from 'js-yaml';

const fixtures = vi.hoisted(() => ({ api: vi.fn(), register: vi.fn() }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref } = await import('vue');
	return { useHataFeedScope: () => ({ theme: ref('day'), light: ref(true), attrs: ref({ 'data-hatady-theme': 'look', style: { '--hl-bg': '#F3F1EC' } }) }) };
});
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('paper') }));
vi.mock('@/utility/hatady-ui.js', () => ({ registerHatadySurface: fixtures.register }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixtures.api }));
vi.mock('@/components/MkModal.vue', async () => {
	const { defineComponent } = await import('vue');
	return { default: defineComponent({
		props: { preferType: String, anchorElement: Object }, emits: ['closed', 'esc', 'click'],
		setup(_, { expose, emit }) { expose({ close: () => emit('closed') }); },
		template: '<div data-modal @keydown.esc="$emit(\'esc\')"><div class="_modalBg" @click="$emit(\'click\')"/><div><slot/></div></div>',
	}) };
});
import HataFeedTutorial from './HataFeedTutorial.vue';
import HataFeedTutorialExample from './HataFeedTutorialExample.vue';
import { getHataFeedTutorialPages } from '@/utility/hatafeed-tutorial-content.js';
import type { HataFeedTutorialKind, HataFeedTutorialOptions } from '@/utility/hatafeed-tutorial-content.js';
import type { HataFeedGuideScene } from '@/utility/hatafeed-guide-samples.js';
import { prefer } from '@/preferences.js';

const SRC = process.cwd() + '/src/';
const GUIDE = SRC + 'components/hatafeed/guide/';
const CSS = readFileSync(GUIDE + 'hatafeed-guide.css', 'utf8');
const cleanups: (() => void)[] = [];
/** 窓の幅の出し分けを、テストから切り替える */
const media = { phone: false, reduced: false, listeners: new Set<(event: MediaQueryListEvent) => void>() };

async function settle() { for (let i = 0; i < 6; i++) { await Promise.resolve(); await nextTick(); } }

function setPhone(phone: boolean) {
	media.phone = phone;
	for (const listener of media.listeners) listener({ matches: phone } as MediaQueryListEvent);
}

async function mount(kind: HataFeedTutorialKind, options: HataFeedTutorialOptions = {}, cancelSignal?: AbortSignal) {
	const target = window.document.createElement('div'); window.document.body.append(target);
	const done = vi.fn(), closed = vi.fn();
	const app = createApp({ render: () => h(HataFeedTutorial, { kind, isStaff: options.isStaff, canManage: options.canManage, cancelSignal, onDone: done, onClosed: closed }) });
	app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); }); await settle();
	return { target, done, closed };
}

async function mountExample(initial: HataFeedGuideScene, options: { phone?: boolean; canManage?: boolean } = {}) {
	const scene = ref(initial), phone = ref(options.phone ?? false);
	const target = window.document.createElement('div'); window.document.body.append(target);
	const app = createApp({ render: () => h(HataFeedTutorialExample, { scene: scene.value, phone: phone.value, canManage: options.canManage }) });
	app.mount(target); cleanups.push(() => { app.unmount(); target.remove(); }); await settle();
	return { target, scene, phone, root: () => target.querySelector<HTMLElement>('.hfg-root')! };
}

function button(target: HTMLElement, selector: string): HTMLButtonElement {
	const result = target.querySelector<HTMLButtonElement>(selector);
	if (!result) throw new Error('Missing tutorial button ' + selector);
	return result;
}

beforeEach(() => {
	fixtures.api.mockReset().mockRejectedValue(new Error('No real requests from examples'));
	fixtures.register.mockReset().mockReturnValue(vi.fn());
	prefer.r.animation.value = false;
	media.phone = false; media.reduced = false; media.listeners.clear();
	vi.stubGlobal('matchMedia', (query: string) => ({
		get matches() { return query.includes('max-width') ? media.phone : query.includes('reduced-motion') ? media.reduced : false; },
		addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => { if (query === '(max-width: 732px)') media.listeners.add(listener); },
		removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => media.listeners.delete(listener),
	}));
});
afterEach(() => { cleanups.splice(0).forEach(close => close()); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('案内のページ', () => {
	const ids = (kind: HataFeedTutorialKind, options: HataFeedTutorialOptions = {}) => getHataFeedTutorialPages(kind, options).map(page => `${page.id}:${page.scene}`);

	test('新規向け・既存ユーザー向けの並び。モデレーターのページは設定の前に入る', () => {
		expect(ids('initial')).toEqual(['home:home', 'create:create', 'issues:find', 'emoji:request', 'news:news', 'settings:settings']);
		expect(ids('initial', { isStaff: true })).toEqual(['home:home', 'create:create', 'issues:find', 'emoji:request', 'news:news', 'admin:admin', 'settings:settings']);
		expect(ids('update')).toEqual(['design:design', 'home:home', 'nav:nav', 'issues:issues', 'emoji:own', 'settings:settings']);
		expect(ids('update', { isStaff: true })).toEqual(['design:design', 'home:home', 'nav:nav', 'issues:issues', 'emoji:own', 'admin:admin', 'settings:settings']);
	});

	test('カスタム絵文字の管理の権限がある人には、申請ではなく追加とポータルを案内する', () => {
		expect(ids('initial', { canManage: true })[3]).toBe('emoji:portal');
		expect(ids('update', { canManage: true })[4]).toBe('emoji:portal');
		// 権限が無いモデレーターは申請のまま
		expect(ids('initial', { isStaff: true })[3]).toBe('emoji:request');
		for (const kind of ['initial', 'update'] as const) for (const phone of [false, true]) {
			const manage = getHataFeedTutorialPages(kind, { canManage: true, phone }).flatMap(page => [page.title, page.description, page.note]).join('\n').replace('申請なしで', '');
			expect(manage).not.toContain('申請');
			expect(getHataFeedTutorialPages(kind, { phone }).map(page => page.description + page.note).join('\n')).toContain('申請');
		}
	});

	test('スマホでは、操作の場所が違う文だけが替わる', () => {
		const diff = (kind: HataFeedTutorialKind, options: HataFeedTutorialOptions = {}) => {
			const desk = getHataFeedTutorialPages(kind, options), phone = getHataFeedTutorialPages(kind, { ...options, phone: true });
			expect(phone.map(page => page.id)).toEqual(desk.map(page => page.id));
			return desk.flatMap((page, index) => (['title', 'description', 'note'] as const).filter(key => page[key] !== phone[index][key]).map(key => `${page.id}.${key}`));
		};
		expect(diff('initial')).toEqual(['home.note', 'create.note']);
		expect(diff('initial', { canManage: true })).toEqual(['home.note', 'create.note', 'emoji.note']);
		expect(diff('update')).toEqual(['home.title', 'home.description', 'home.note', 'nav.title', 'nav.description', 'issues.title', 'issues.description']);
		expect(diff('update', { canManage: true })).toEqual(['home.title', 'home.description', 'home.note', 'nav.title', 'nav.description', 'issues.title', 'issues.description', 'emoji.description']);
	});

	test('4言語とも同じ項目がそろっていて、空がない。画面の名前に v3 は出さない', () => {
		const keys = (value: unknown, path = ''): string[] => typeof value === 'object' && value != null ? Object.entries(value).flatMap(([key, child]) => keys(child, `${path}.${key}`)) : [path + (value === '' ? '（空）' : '')];
		const feed = (lang: string) => (load(readFileSync(`${process.cwd()}/../../locales/${lang}.yml`, 'utf8')) as { _hata: { _hatafeed: Record<string, unknown> } })._hata._hatafeed;
		const ja = feed('ja-JP');
		expect(keys(ja._tutorial).length).toBeGreaterThan(80);
		expect(keys({ a: '' })).toEqual(['.a（空）']);
		for (const lang of ['en-US', 'zh-CN', 'zh-TW']) expect([lang, keys(feed(lang)._tutorial)]).toEqual([lang, keys(ja._tutorial)]);
		for (const lang of ['ja-JP', 'en-US', 'zh-CN', 'zh-TW']) {
			const { _tutorial, ...rest } = feed(lang);
			expect(JSON.stringify(_tutorial)).toContain('HataFeed v3');
			expect(JSON.stringify(rest)).not.toContain('v3');
			expect('_tutorialExample' in rest).toBe(false);
		}
	});
});

describe('案内の窓', () => {
	test.each((['initial', 'update'] as const).flatMap(kind => [false, true].flatMap(isStaff => [false, true].flatMap(canManage => [false, true].map(phone => ({ kind, isStaff, canManage, phone }))))))('$kind モデレーター=$isStaff 管理=$canManage スマホ=$phone：全部のページを出し、最後で完了する', async ({ kind, isStaff, canManage, phone }) => {
		media.phone = phone;
		const { target, done, closed } = await mount(kind, { isStaff, canManage });
		const pages = getHataFeedTutorialPages(kind, { isStaff, canManage, phone });
		const title = kind === 'initial' ? 'HataFeed v3 の使い方' : '新しくなった HataFeed v3';
		expect(target.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe(title);
		expect(target.querySelector('.head h2')?.textContent).toBe(title);
		for (const [index, page] of pages.entries()) {
			expect(target.querySelector('.page')?.getAttribute('data-page')).toBe(page.id);
			expect(target.querySelector('.copy h3')?.textContent).toBe(page.title);
			expect(target.querySelector('figure')?.getAttribute('aria-label')).toBe(page.figure);
			expect(target.querySelector('figcaption')).toBeNull();
			const example = target.querySelector('.hfg-root');
			expect(example?.getAttribute('aria-hidden')).toBe('true');
			expect([example?.getAttribute('data-scene'), example?.getAttribute('data-phone')]).toEqual([page.scene, String(phone)]);
			expect(example?.querySelector(phone ? '.hfg-sp' : '.hfg-pc')?.textContent?.trim()).toBeTruthy();
			expect(example?.querySelector('button,input,select,textarea,a[href],form,[tabindex]')).toBeNull();
			expect(target.querySelector('.steps [aria-current="step"]')?.textContent?.trim()).toBe(String(index + 1));
			expect(done).not.toHaveBeenCalled();
			const label = button(target, '.actions .hy-primary').textContent?.trim();
			expect(label).toBe(index < pages.length - 1 ? '次へ' : kind === 'initial' ? 'HataFeed を使う' : 'HataFeed v3 を使う');
			button(target, '.actions .hy-primary').click(); await settle();
		}
		expect(done).toHaveBeenCalledOnce(); expect(closed).toHaveBeenCalledOnce();
		expect(fixtures.api).not.toHaveBeenCalled();
	});

	test('題の中のアプリの名前だけ Righteous にする', async () => {
		const { target } = await mount('update');
		const names = (selector: string) => [...target.querySelectorAll(selector + ' .hfg-name')].map(el => el.textContent);
		expect(names('.head h2')).toEqual(['HataFeed v3']);
		expect(names('.copy h3')).toEqual(['HataFeed']);
		button(target, '.steps button:nth-child(2)').click(); await settle();
		expect(names('.copy h3')).toEqual([]);
		button(target, '.steps button:last-child').click(); await settle();
		expect(names('.copy h3')).toEqual(['Hatask']);
		expect(CSS).toMatch(/\.hfg-name \{ font-family: 'Righteous'/u);
	});

	test('窓の幅が変わると、同じページのまま PC の絵・文とスマホの絵・文が入れ替わる', async () => {
		const { target } = await mount('update');
		button(target, '.steps button:nth-child(3)').click(); await settle();
		expect(target.querySelector('.copy h3')?.textContent).toBe('移動も作成も、\nひとつのナビで');
		setPhone(true); await settle();
		expect(target.querySelector('.page')?.getAttribute('data-page')).toBe('nav');
		expect(target.querySelector('.copy h3')?.textContent).toBe('移動は下のナビ、\n作成は「＋」');
		expect(target.querySelector('.hfg-sp')).not.toBeNull();
		setPhone(false); await settle();
		expect(target.querySelector('.hfg-sp')).toBeNull();
		expect(media.listeners.size).toBe(1);
		cleanups.splice(0).forEach(close => close());
		expect(media.listeners.size).toBe(0);
	});

	test('絵は自分で決めた幅のまま、枠に合わせて縮める', async () => {
		// Synthetic dimensions verify the fit algorithm, not device rendering.
		const frames = new Map<number, FrameRequestCallback>(); let frameId = 0;
		vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId; });
		vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
		const { target } = await mount('update');
		const page = target.querySelector<HTMLElement>('.page')!;
		const preview = target.querySelector<HTMLElement>('.preview')!;
		const scene = target.querySelector<HTMLElement>('.previewScene')!;
		const stage = target.querySelector<HTMLElement>('.previewStage')!;
		const copy = target.querySelector<HTMLElement>('.copy')!;
		expect(scene.getAttribute('data-fit')).toBe('content');
		const dimensions = { pageHeight: 500, width: 640, height: 600, stageWidth: 430, stageHeight: 448 };
		Object.defineProperties(scene, { offsetWidth: { get: () => dimensions.width }, offsetHeight: { get: () => dimensions.height } });
		Object.defineProperties(stage, { clientWidth: { get: () => dimensions.stageWidth }, clientHeight: { get: () => dimensions.stageHeight } });
		Object.defineProperty(page, 'clientHeight', { get: () => dimensions.pageHeight });
		Object.defineProperty(copy, 'offsetHeight', { get: () => 160 });

		async function fit() {
			window.dispatchEvent(new Event('resize'));
			const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(0)); await settle();
		}

		await fit();
		expect(Number(scene.style.getPropertyValue('--preview-scale'))).toBe(430 / 640);
		expect(preview.style.getPropertyValue('--preview-height')).toBe('');
		// スマホ：文の残りの高さに収める
		Object.assign(dimensions, { pageHeight: 700, width: 300, height: 560, stageWidth: 350 });
		page.style.setProperty('--preview-stacked', '1'); page.style.rowGap = '12px'; await fit();
		expect(Number(scene.style.getPropertyValue('--preview-scale'))).toBe((700 - 160 - 12) / 560);
		expect(preview.style.getPropertyValue('--preview-height')).toBe('528px');
		dimensions.pageHeight = 900; await fit();
		expect(Number(scene.style.getPropertyValue('--preview-scale'))).toBe(1);
	});

	test.each(['skip', 'close', 'escape', 'cancel'] as const)('%s closes without marking an unread guide completed', async action => {
		const cancellation = new AbortController();
		const { target, done, closed } = await mount('initial', {}, cancellation.signal);
		if (action === 'skip') button(target, '.actions .hy-secondary').click();
		if (action === 'close') button(target, '[aria-label="閉じる"]').click();
		if (action === 'escape') target.querySelector('[data-modal]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		if (action === 'cancel') cancellation.abort();
		await settle(); expect(done).not.toHaveBeenCalled(); expect(closed).toHaveBeenCalledOnce();
	});

	test('back and page buttons preserve focus and the guide follows the Hatask theme instead of Hatady', async () => {
		const { target } = await mount('update');
		expect(target.querySelector('[role="dialog"]')?.getAttribute('data-hatady-theme')).toBe('look');
		expect(target.querySelector<HTMLElement>('[data-modal]')?.style.getPropertyValue('--hl-bg')).toBe('#F3F1EC');
		button(target, '.steps button:nth-child(3)').click(); await settle();
		expect(target.querySelector('.page')?.getAttribute('data-page')).toBe('nav');
		button(target, '.actions .hy-secondary').click(); await settle();
		expect(target.querySelector('.page')?.getAttribute('data-page')).toBe('home');
		expect(window.document.activeElement).toBe(target.querySelector('.copy h3'));
	});

	test('the shared shell keeps the panel centered and fitted; the detector rejects a removed centering rule', () => {
		// Source layout contracts only; browser geometry is not measured here.
		const shell = readFileSync(SRC + 'components/HyTutorial.vue', 'utf8');
		const validate = (source: string) => {
			const panel = source.match(/\.tutorial :deep\(\[role='dialog'\]\)\s*\{([^}]+)\}/u)?.[1] ?? '';
			return /margin:\s*auto/u.test(panel) && /box-sizing:\s*border-box/u.test(panel) && /max-width:\s*100%/u.test(panel) && /max-height:\s*100%/u.test(panel);
		};
		expect(validate(shell.replace('margin: auto;', 'margin: 0;'))).toBe(false);
		expect(validate(shell)).toBe(true);
		expect(shell).toContain('height: min(700px, 100%)');
		expect(shell).toContain('stage.clientWidth / width, availableHeight / height');
		expect(shell).toContain("!reducedMotion.matches && prefer.r.animation.value");
		expect(shell).toMatch(/\.copy h3\s*\{[^}]*white-space: pre-line/u);
		// 絵の幅を中身で決めるのは、頼んだ案内（HataFeed）だけ。ほかの案内は今までどおり
		expect(shell).toMatch(/\.previewScene\s*\{[^}]*width: max\(100%, 260px\)/u);
		expect(shell).toMatch(/\.previewScene\[data-fit='content'\]\s*\{\s*width: max-content;/u);
		expect(shell).toContain("previewFit: 'stage' }");
		expect(readFileSync(SRC + 'components/HatadyTutorial.vue', 'utf8')).not.toContain('previewFit');
	});
});

describe('見本の絵', () => {
	const text = (root: HTMLElement) => root.textContent ?? '';

	test('＋メニューと「やれること」は、権限のある人には追加とポータル、ほかの人には申請', async () => {
		for (const phone of [false, true]) {
			const user = await mountExample('create', { phone }), manager = await mountExample('create', { phone, canManage: true });
			const tiles = (root: HTMLElement) => [...root.querySelectorAll('.hfg-ct small')].map(el => el.textContent);
			expect(tiles(user.root())).toEqual(['不具合を報告', '機能要望を送信', '取り入れ要望を送信', '絵文字を申請', '申請した絵文字', 'ロードマップ']);
			expect(tiles(manager.root())).toEqual(['不具合を報告', '機能要望を送信', '取り入れ要望を送信', '絵文字を追加', 'カスタム絵文字', 'ロードマップ']);
		}
		const can = async (canManage: boolean) => [...(await mountExample('home', { canManage })).root().querySelectorAll('.hfg-can')].map(el => el.textContent);
		expect((await can(false)).slice(2, 4)).toEqual(['EMOJI REQUEST絵文字申請', 'MY EMOJI申請した絵文字']);
		expect((await can(true)).slice(2, 4)).toEqual(['ADD EMOJI絵文字を追加', 'CUSTOM EMOJIカスタム絵文字']);
	});

	test.each([
		['home', ['対応が必要', 'アクティビティ'], ['アクションが必要です', 'やったこと']],
		['create', ['作成', '他のアプリ'], ['作成', '他のアプリ']],
		['nav', ['作成', '他のアプリ'], ['作成', '他のアプリ']],
		['find', ['週で見たい', 'すべて 2'], ['週で見たい', 'すべて 2']],
		['issues', ['すべて 7', '対応予定', 'わたしも週で見たいです'], ['#147', '対応予定', 'わたしも週で見たいです']],
		['request', ['絵文字を申請', '最終確認', '自分で描いたもの'], ['絵文字を申請', '最終確認', '自分で描いたもの']],
		['own', ['修正して再申請', 'リジェクト'], ['修正して再申請', 'リジェクト']],
		['portal', ['ポータル', '絵文字を追加', 'カテゴリ'], ['Emoji Portal', '絵文字を追加', 'きもち']],
		['news', ['通知', 'ロードマップ', 'ベータ'], ['通知', 'ロードマップ']],
		['admin', ['審査', '承認して次へ'], ['Review', '承認']],
		['settings', ['HataFeed の設定', '桜', '新しいところ'], ['HataFeed の設定', '桜', '新しいところ']],
	] as const)('%s の絵', async (scene, desk, phone) => {
		const one = await mountExample(scene), two = await mountExample(scene, { phone: true });
		for (const word of desk) expect(text(one.root())).toContain(word);
		for (const word of phone) expect(text(two.root())).toContain(word);
		expect([one.root().querySelectorAll('.hfg-pc').length, one.root().querySelectorAll('.hfg-sp').length]).toEqual([1, 0]);
		expect([two.root().querySelectorAll('.hfg-pc').length, two.root().querySelectorAll('.hfg-sp').length]).toEqual([0, 1]);
		// ＋メニューの見出しは本物と同じ「作成」（2026-11-26 利用者の指示で「Create」から置き換え）
		if (scene === 'create' || scene === 'nav') for (const view of [one, two]) expect(view.root().querySelector('.hfg-mt')?.textContent).toBe('作成');
	});

	test('見出しで選んでいるタブ。ナビの絵はどれも選ばず、順に開く', async () => {
		const { scene, root } = await mountExample('home');
		const selected = () => [...root().querySelectorAll('.hfg-tab[data-on]')].map(el => el.textContent);
		const all: Record<string, string[]> = { home: ['ホーム'], create: ['ホーム'], settings: ['ホーム'], find: ['イシュー'], issues: ['イシュー'], news: ['ロードマップ'], request: ['絵文字'], own: ['絵文字'], portal: ['絵文字'], admin: ['絵文字'], nav: [] };
		for (const [name, tabs] of Object.entries(all)) { scene.value = name as HataFeedGuideScene; await settle(); expect([name, selected()]).toEqual([name, tabs]); }
		expect(root().querySelector('.hfg-cap')?.getAttribute('data-cycle')).toBe('true');
	});

	test('全体のデザインは、PC ではスマホと並べ、スマホでは1台だけ', async () => {
		const { phone, root } = await mountExample('design');
		expect([root().querySelectorAll('.hfg-hpc .hfg-pc').length, root().querySelectorAll('.hfg-hsp .hfg-sp').length, root().querySelectorAll('.hfg-herosp').length]).toEqual([1, 1, 0]);
		expect(root().querySelector('.hfg-word')?.textContent).toBe('HataFeedv3');
		phone.value = true; await settle();
		expect([root().querySelectorAll('.hfg-hpc').length, root().querySelectorAll('.hfg-hsp .hfg-sp').length, root().querySelectorAll('.hfg-herosp').length]).toEqual([0, 1, 1]);
	});

	test('テーマは2.6秒ごとに移り変わり、ほかの絵では動かさない', async () => {
		vi.useFakeTimers(); prefer.r.animation.value = true;
		const { scene, root } = await mountExample('design');
		const name = () => root().querySelector('.hfg-dots')?.textContent;
		const bg = () => root().querySelector<HTMLElement>('.hfg-hero')!.style.getPropertyValue('--hl-bg');
		expect([name(), bg()]).toEqual(['桜', '#FBF1F3']);
		const seen: (string | null | undefined)[] = [];
		for (let i = 0; i < 7; i++) { await vi.advanceTimersByTimeAsync(2600); await settle(); seen.push(name()); }
		expect(seen).toEqual(['夜', 'ソーダ', '苔', 'ラテ', 'ネオン', '陽だまり', '桜']);
		await vi.advanceTimersByTimeAsync(2600); await settle();
		expect(bg()).toBe('#0E1117');
		scene.value = 'home'; await settle();
		expect(vi.getTimerCount()).toBe(0);
		scene.value = 'settings'; await settle();
		expect(root().querySelector('.hfg-th b')?.textContent).toBe('桜');
		await vi.advanceTimersByTimeAsync(2600); await settle();
		expect(root().querySelector('.hfg-th b')?.textContent).toBe('夜');
		expect(root().querySelector<HTMLElement>('.hfg-pc')!.style.getPropertyValue('--hl-bg')).toBe('#0E1117');
	});

	test('動きを減らす設定では止まった絵になる', async () => {
		vi.useFakeTimers(); prefer.r.animation.value = true;
		const { root } = await mountExample('design');
		expect([root().getAttribute('data-motion'), vi.getTimerCount()]).toEqual(['true', 1]);
		prefer.r.animation.value = false; await settle();
		expect([root().getAttribute('data-motion'), vi.getTimerCount()]).toEqual(['false', 0]);
		media.reduced = true; prefer.r.animation.value = true;
		const other = await mountExample('design');
		expect(other.root().getAttribute('data-motion')).toBe('false');
		// 動きは .hfg-root[data-motion='true'] の中だけ（写しの絵を止める指定は除く）
		const moving = (css: string) => css.split('\n').filter(line => /\banimation(-delay)?:/u.test(line) && !line.startsWith('@keyframes') && !line.startsWith('[data-leaving]') && !line.startsWith(".hfg-root[data-motion='true'] "));
		expect(moving(CSS + "\n.hfg-x { animation: hfgRise 1s; }")).toHaveLength(1);
		expect(moving(CSS)).toEqual([]);
	});

	test('ページを送るとき、去る側の写しの絵は動き直さない', () => {
		expect(CSS).toMatch(/\[data-leaving\] \.hfg-root,\n\[data-leaving\] \.hfg-root \* \{ animation: none !important; transition: none !important; \}/u);
		expect(readFileSync(SRC + 'components/HyTutorial.vue', 'utf8')).toContain("setAttribute('data-leaving'");
	});

	test('使うクラスと、決めたクラスが一致する。動きの名前もそろっている', () => {
		const files = [...readdirSync(GUIDE).filter(name => name.endsWith('.vue')).map(name => GUIDE + name), SRC + 'components/HataFeedTutorialExample.vue'];
		const used = new Set(files.flatMap(file => readFileSync(file, 'utf8').match(/\bhfg-[a-z0-9]+/gu) ?? []));
		// --hfg-latin は変数
		const defined = new Set([...CSS.replace(/--hfg-[a-z]+/gu, '').matchAll(/\.(hfg-[a-z0-9]+)/gu)].map(match => match[1]));
		const missing = (names: Set<string>) => [...names].filter(name => !defined.has(name));
		expect(files.length).toBeGreaterThan(20);
		expect(missing(new Set([...used, 'hfg-nothing']))).toEqual(['hfg-nothing']);
		expect(missing(used)).toEqual([]);
		expect([...defined].filter(name => !used.has(name))).toEqual([]);
		const frames = new Set([...CSS.matchAll(/@keyframes (\w+)/gu)].map(match => match[1]));
		const played = new Set([...CSS.matchAll(/animation: (hfg\w+)/gu)].map(match => match[1]));
		expect([...played].filter(name => !frames.has(name))).toEqual([]);
		expect([...frames].filter(name => !played.has(name))).toEqual([]);
	});

	test('色は Hatask のテーマ（--hl-*）。見本の名前に「旗茶」を使わない', () => {
		// 決まった色は、絵文字の見本（明るい背景・暗い背景）・人の絵の字・削除の赤・影だけ
		const colors = [...CSS.matchAll(/#[0-9A-Fa-f]{3,8}\b/gu)].map(match => match[0]);
		expect([...new Set(colors)].sort()).toEqual(['#12151B', '#14201A', '#D8475E', '#fff']);
		const samples = readFileSync(SRC + 'utility/hatafeed-guide-samples.ts', 'utf8');
		const names = (source: string) => source.replace(/^\/\/.*$/gmu, '').includes('旗茶');
		expect(names(samples + "\nconst who = '旗茶';")).toBe(true);
		for (const file of [SRC + 'utility/hatafeed-guide-samples.ts', ...readdirSync(GUIDE).map(name => GUIDE + name)]) expect([file, names(readFileSync(file, 'utf8'))]).toEqual([file, false]);
	});
});
