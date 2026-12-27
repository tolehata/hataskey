/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from '../../../../locales/index.js';
import { createApp, h, KeepAlive, nextTick, ref } from 'vue';
import Hatabo from './hatabo.vue';
import AnswerCard from '@/hatabo/AnswerCard.vue';
import { setActiveUi } from '@/utility/active-ui.js';
import { chatSessionKey } from '@/ui/chat/keys.js';
import { DI } from '@/di.js';
import { copy } from '@/hatabo/core.js';
import { consentVersion } from '@/hatabo/conversation.js';
import { i18n } from '@/i18n.js';
import { welcomeBackSink } from '@/utility/welcome-back-display.js';

const { confirmOpen, alert, api, pickEmoji, clipboard, account, popup, popupMenu, navigate } = vi.hoisted(() => ({
	confirmOpen: vi.fn(), alert: vi.fn(), api: vi.fn(), popupMenu: vi.fn(), popup: vi.fn(() => ({ dispose: vi.fn() })), navigate: vi.fn(), pickEmoji: vi.fn(), clipboard: vi.fn(),
	account: { id: 'me', username: 'me', policies: { canUseHatabo: true, canAccessHataFeed: true } },
}));

vi.mock('@/i18n.js', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(readFileSync(resolve(process.cwd(), '../../locales/ja-JP.yml'), 'utf8')) as Locale, true) };
});
vi.mock('@/i.js', () => ({ $i: account, iAmAdmin: false }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api }));
vi.mock('@@/js/config.js', () => ({ host: 'hataskey.example', lang: 'ja-JP', ui: 'code', instanceName: 'Example' }));
vi.mock('@/os.js', () => ({ confirm: confirmOpen, alert, pickEmoji, popup, popupMenu }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: clipboard }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: navigate }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/components/MkNoteSimple.vue', () => ({ default: { render: () => null } }));
const leave = vi.hoisted(() => vi.fn((closed: () => void) => closed()));
vi.mock('@/components/MkModalWindow.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return { default: defineComponent({ emits: ['closed', 'close', 'esc'], setup(_props, { slots, emit, expose }) {
		expose({ close: () => leave(() => emit('closed')) });
		return () => h('dialog', { open: true, onCancel: () => emit('close') }, [slots.header?.(), slots.default?.()]);
	} }) };
});
vi.mock('@/ui/chat/workspace.js', async () => {
	const { ref } = await import('vue');
	return { themeVars: ref({}), motion: ref(true), workspace: ref({ showExamples: true }), loadTheme: vi.fn() };
});
vi.mock('@/preferences.js', () => ({ prefer: { s: { defaultNoteVisibility: 'home', defaultNoteLocalOnly: true } } }));
vi.mock('@/store.js', () => ({ store: { s: {} } }));
vi.mock('@/utility/hatagoes-navigation.js', async importOriginal => ({
	...await importOriginal<typeof import('@/utility/hatagoes-navigation.js')>(),
	hatagoesScreenPath: () => '/hatask',
}));
vi.mock('@/utility/hatask-recap-status.js', () => ({ hataskRecapScreenVisible: () => false }));
vi.mock('@/utility/hatask-flower-image.js', () => ({ getHataskFlowerImageSource: () => '' }));
vi.mock('@/utility/hataskey-timeline-availability.js', () => ({ isHataskeyTimelineAllowed: () => true }));
vi.mock('@/custom-emojis.js', () => ({ customEmojis: { value: [] }, fetchCustomEmojis: vi.fn() }));
vi.mock('@/utility/use-hatafeed-emoji-request.js', () => ({ isEmojiName: vi.fn() }));
vi.mock('@/hatabo/settings.js', () => ({}));

const sent = (path: string) => api.mock.calls.filter(([name]) => name === path).map(([, p]) => p);
let app: ReturnType<typeof createApp>;
let root: HTMLElement;
let agreed: boolean;
let legacy: boolean;
let mode: 'auto' | 'approval';

function findButton(label: string) {
	return Array.from(window.document.querySelectorAll('button')).find(b => b.getAttribute('aria-label') === label || b.textContent?.trim() === label);
}

function modeButton() {
	return root.querySelector<HTMLButtonElement>('button[aria-label^="' + copy.mode + '"]');
}

function input(text: string) {
	const field = root.querySelector<HTMLTextAreaElement>('textarea[aria-label]')!;
	field.value = text;
	field.dispatchEvent(new Event('input'));
	return field;
}

async function submit(text: string) {
	const field = input(text);
	await nextTick();
	field.form!.dispatchEvent(new Event('submit', { cancelable: true }));
	await nextTick();
}

function mountTestApp() {
	root = window.document.createElement('div');
	window.document.body.append(root);
	app.component('MkLoading', () => h('span'));
	app.component('Mfm', (props: { text?: string }) => h('span', props.text));
	app.component('MkAvatar', () => h('span'));
	app.component('MkUserName', () => h('strong', 'me'));
	app.component('MkA', () => h('a'));
	app.mount(root);
}

async function mount(accepted = true, outer?: 'code' | 'window', waitFor = accepted ? 'textarea' : 'dialog') {
	agreed = accepted;
	app = createApp(Hatabo);
	if (outer === 'code') app.provide(chatSessionKey, {} as never);
	if (outer === 'window') app.provide(DI.pageWindowClose, vi.fn());
	mountTestApp();
	await vi.waitFor(() => expect(window.document.querySelector(waitFor)).not.toBeNull(), { interval: 5 });
}

beforeEach(() => {
	vi.stubGlobal('crypto', webcrypto);
	pickEmoji.mockReset().mockResolvedValue(':hanamaru:');
	clipboard.mockReset();
	popup.mockClear();
	popupMenu.mockClear();
	navigate.mockReset();
	alert.mockReset();
	setActiveUi('simple');
	confirmOpen.mockReset().mockResolvedValue({ canceled: false });
	mode = 'auto';
	account.policies.canUseHatabo = true;
	let id = 0;
	legacy = false;
	api.mockReset().mockImplementation(async (path: string, data) => {
		switch (path) {
			case 'hata/consent/get': return { agreed, version: consentVersion };
			case 'hata/consent/update': agreed = true; return;
			case 'i/registry/get': return mode;
			case 'i/registry/get-detail': throw Object.assign(Error('missing'), { code: 'NO_SUCH_KEY' });
			case 'hata/hatabo/begin': return { id: String(++id), message: data.message, usage: {}, previous: [] };
			case 'hata/hatabo/finish': case 'i/registry/set': return;
			case 'hata/hatabo/history': return [];
			case 'hata/hatabo/receipt': return { granted: true };
			case 'notes/create': return { createdNote: { ...data, id: 'n1', userId: account.id, user: account } };
			case 'hatask/planner/get': return { version: 2, collections: Object.fromEntries(['events', 'todos', 'folders'].map(k => [k, { exists: legacy, value: [], revision: legacy ? 'v2' : null }])) };
			default: throw Error(path);
		}
	});
});
afterEach(() => {
	app?.unmount();
	root?.remove();
	vi.unstubAllGlobals();
});

describe('HATaboのページでの操作', () => {
	it('起動時の挨拶は同意後に会話内に表示し、相談として送信しない', async () => {
		await mount(false);
		welcomeBackSink()!('おかえりなさい');
		await nextTick();
		expect(root.textContent).not.toContain('おかえりなさい');
		findButton(copy.agree)!.click();
		await vi.waitFor(() => expect(root.textContent).toContain('おかえりなさい'), { interval: 5 });
		expect(root.querySelector('article')).toBeNull();
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
	});
	it('右上のメニューから同意内容の3項目を再確認でき、再同意は発生しない', async () => {
		await mount();
		findButton(i18n.ts.options)!.click();
		const menu = popupMenu.mock.calls[0][0] as { text: string; action: () => void }[];
		menu.find(item => item.text === copy.consentDetails)!.action();
		await nextTick();
		const panel = window.document.querySelector('dialog')!;
		expect(panel.querySelectorAll('li')).toHaveLength(3);
		expect(panel.textContent).toContain(copy.reviewers);
		expect(panel.textContent).not.toContain(copy.agree);
		panel.querySelector('button')!.click();
		await nextTick();
		expect(window.document.querySelector('dialog')).toBeNull();
		expect(sent('hata/consent/update')).toHaveLength(0);
	});
	it('初回同意を3点で案内し、同意管理への記録前に入力できない', async () => {
		await mount(false);
		expect(Array.from(window.document.querySelectorAll('dialog li b')).map(t => t.textContent)).toEqual(['1', '2', '3']);
		expect(window.document.querySelector('dialog')?.textContent).toContain(copy.reviewers);
		expect(root.querySelector('textarea')).toBeNull();
		findButton(copy.agree)!.click();
		await vi.waitFor(() => expect(root.querySelector('textarea')).not.toBeNull(), { interval: 5 });
		expect(sent('hata/consent/update')).toEqual([{ type: 'hatabo', agree: true, version: consentVersion }]);
		expect(window.document.querySelector('dialog')).toBeNull();
		expect(root.textContent).toContain(copy.notAI);
		expect(root.textContent).toContain(copy.warning);
	});
	describe('ほかの画面へ移ったとき', () => {
		const shown = ref(true);
		const dialog = () => window.document.querySelector('dialog');

		async function mountKeptAlive(accepted: boolean) {
			agreed = accepted;
			shown.value = true;
			// eslint-disable-next-line vue/one-component-per-file -- KeepAlive で画面を離れて戻る動きを試す
			app = createApp({ render: () => h(KeepAlive, null, { default: () => shown.value ? h(Hatabo) : null }) });
			mountTestApp();
			await vi.waitFor(() => expect(window.document.querySelector(accepted ? 'textarea' : 'dialog')).not.toBeNull(), { interval: 5 });
		}

		async function show(value: boolean) {
			shown.value = value;
			await nextTick();
			await nextTick();
		}

		it('同意の窓を残さず、戻るともう一度出して、同意できる', async () => {
			await mountKeptAlive(false);
			await show(false);
			expect(dialog()).toBeNull();
			await show(true);
			expect(dialog()?.textContent).toContain(copy.agree);
			findButton(copy.agree)!.click();
			await vi.waitFor(() => expect(root.querySelector('textarea')).not.toBeNull(), { interval: 5 });
			expect(dialog()).toBeNull();
		});

		it('離れている間に同意の記録が済んだら、戻っても窓を出さない', async () => {
			await mountKeptAlive(false);
			const respond = api.getMockImplementation()!;
			let finish!: () => void;
			api.mockImplementation(async (path: string, data) => {
				if (path === 'hata/consent/update') await new Promise<void>(resolve => { finish = resolve; });
				return respond(path, data);
			});
			findButton(copy.agree)!.click();
			await vi.waitFor(() => expect(finish).toBeTypeOf('function'), { interval: 5 });
			await show(false);
			finish();
			await vi.waitFor(() => expect(agreed).toBe(true), { interval: 5 });
			await new Promise(resolve => window.setTimeout(resolve, 20));
			await show(true);
			await vi.waitFor(() => expect(root.querySelector('textarea')).not.toBeNull(), { interval: 5 });
			expect(dialog()).toBeNull();
		});

		it('同意が済んだあとに開いた窓は、離れると閉じたままにする', async () => {
			await mountKeptAlive(true);
			modeButton()!.click();
			await nextTick();
			expect(dialog()).not.toBeNull();
			await show(false);
			expect(dialog()).toBeNull();
			await show(true);
			expect(dialog()).toBeNull();
		});
	});
	it('送信ボタンを押し、randomUUID のない環境でも依頼と返答を表示する', async () => {
		await mount();
		vi.stubGlobal('crypto', { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) });
		const field = input('こんにちは');
		await nextTick();
		findButton(i18n.ts.send)!.click();
		await vi.waitFor(() => expect(sent('hata/hatabo/finish')).toHaveLength(1), { interval: 5 });
		expect(sent('hata/hatabo/begin')[0]).toMatchObject({ message: 'こんにちは', requestId: expect.stringMatching(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/) });
		expect(root.querySelector('article')!.textContent).toContain('こんにちは。');
		expect(field.value).toBe('');
	});
	it('送信準備に失敗した依頼は原文を残し、再試行で一度だけ送る', async () => {
		await mount();
		vi.stubGlobal('crypto', {});
		const field = input(' 何ができる？ ');
		await nextTick();
		findButton(i18n.ts.send)!.click();
		await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain(copy.failed), { interval: 5 });
		expect(field.value).toBe(' 何ができる？ ');
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
		vi.stubGlobal('crypto', webcrypto);
		findButton(i18n.ts.send)!.click();
		await vi.waitFor(() => expect(sent('hata/hatabo/finish')).toHaveLength(1), { interval: 5 });
		expect(field.value).toBe('');
		expect(root.querySelector('[role="alert"]')).toBeNull();
	});
	it('記録についてから設定の書き出し画面でHATaboを選べる', async () => {
		await mount();
		findButton(copy.about)!.click();
		await nextTick();
		findButton(copy.export)!.click();
		expect(popup).toHaveBeenCalledWith(expect.anything(), { focusHatabo: true }, expect.objectContaining({ closed: expect.any(Function) }));
	});
	it('動作モードを再取得するまでは再同意や自動での送信を許さない', async () => {
		mode = 'approval';
		const original = api.getMockImplementation()!;
		let offline = true;
		api.mockImplementation(async (path, data) => {
			if (offline && path === 'i/registry/get' && data.key === 'mode') throw new TypeError('offline');
			return original(path, data);
		});
		await mount(true, undefined, '[role=alert]');
		expect(root.querySelector('textarea')).toBeNull();
		expect(modeButton()).toBeNull();
		expect(findButton(copy.startButton)).toBeUndefined();
		offline = false;
		findButton(i18n.ts.retry)!.click();
		await vi.waitFor(() => expect(modeButton()?.getAttribute('aria-label')).toContain(copy.approval), { interval: 5 });
		expect(root.querySelector('textarea')).toBeTruthy();
		expect(sent('hata/consent/update')).toHaveLength(0);
	});

	it('モードのアイコンは選択中も同じで、右に印が付く', async () => {
		await mount();
		expect(modeButton()?.getAttribute('aria-label')).toContain(copy.auto);
		modeButton()!.click();
		await nextTick();
		const auto = window.document.querySelector('dialog [aria-pressed="true"]')!;
		expect(auto.querySelector('svg')!.innerHTML).toBe(modeButton()!.querySelector('svg')!.innerHTML);
		const approve = window.document.querySelector<HTMLButtonElement>('dialog [aria-pressed="false"]')!;
		const symbol = approve.querySelector('svg')!.innerHTML;
		approve.click();
		await vi.waitFor(() => expect(window.document.querySelector('dialog')).toBeNull(), { interval: 5 });
		expect(modeButton()!.querySelector('svg')!.innerHTML).toBe(symbol);
		expect(modeButton()?.getAttribute('aria-label')).toContain(copy.approval);
	});
	it.each([
		['Hatadyで@aliceのフォローを解除して', i18n.ts.unfollow],
		['Hatadyで@aliceをフォロワーから外して', i18n.ts._hata._hatady._userList.removeFollower],
		['絵文字「flower」の申請を取り消して', copy.withdraw],
	])('「%s」の確認ボタンと読み上げには実際の操作名を使う', async (message, label) => {
		const original = api.getMockImplementation()!;
		api.mockImplementation(async (path, data) => {
			if (path === 'hata/hatady/following/list') return [{ user: { username: 'alice', id: 'one' } }];
			if (path === 'hata/feedback/available') return { available: true, isStaff: false };
			if (path === 'hata/feedback/emoji-requests') return [{ name: 'flower', status: 'pending', id: 'two', requestedBy: { id: 'me' } }];
			return original(path, data);
		});
		await mount();
		await submit(message);
		await vi.waitFor(() => expect(root.querySelector('[role=group]') || sent('hata/hatabo/finish').length).toBeTruthy(), { interval: 5 });
		const panel = root.querySelector('[role=group]');
		expect(panel?.lastElementChild?.querySelector('button')?.textContent, root.textContent).toBe(label);
		expect(root.querySelector('[role=status][aria-atomic=true]')?.textContent).toContain(label);
		findButton(i18n.ts.cancel)!.click();
		await nextTick();
		expect(sent('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('日本語の未確定入力から確定・貼り付けまで例文を隠し、空にすると戻す', async () => {
		await mount();
		const field = root.querySelector('textarea')!;
		const prompt = () => field.parentElement!.querySelector('[data-motion]');
		expect(prompt()?.textContent).toContain(copy.sampleTask);
		field.dispatchEvent(new Event('compositionstart'));
		input('きょ');
		await nextTick();
		expect(prompt()).toBeNull();
		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
		field.value = '今日';
		field.dispatchEvent(new Event('compositionend'));
		await nextTick();
		expect(prompt()).toBeNull();
		expect(field.value).toBe('今日');
		expect(api.mock.calls.some(([name]) => name === 'hata/hatabo/begin')).toBe(false);
		input('');
		await nextTick();
		expect(prompt()).not.toBeNull();
		input('貼り付けた文章');
		await nextTick();
		expect(prompt()).toBeNull();
	});
	it('変換を取り消して空欄に戻したら例文を再表示する', async () => {
		await mount();
		const field = root.querySelector('textarea')!;
		field.dispatchEvent(new Event('compositionstart'));
		await nextTick();
		expect(field.parentElement!.querySelector('[data-motion]')).toBeNull();
		field.dispatchEvent(new Event('compositionend'));
		await nextTick();
		expect(field.parentElement!.querySelector('[data-motion]')).not.toBeNull();
	});
	it('閉じるアニメーションの途中で別の画面を開いても、前の終了通知で閉じない', async () => {
		await mount();
		let finish!: () => void;
		leave.mockImplementationOnce(done => { finish = done; });
		modeButton()!.click();
		await nextTick();
		window.document.querySelector('dialog')!.dispatchEvent(new Event('cancel'));
		findButton(copy.examples)!.click();
		await nextTick();
		finish();
		await nextTick();
		expect(window.document.querySelector('dialog')?.textContent).toContain(copy.sampleCalendar);
	});
	it('依頼の例は操作別のタイルから選び、送信前に入力を確認できる', async () => {
		await mount();
		findButton(copy.examples)!.click();
		await nextTick();
		const tiles = [...window.document.querySelectorAll('dialog button')];
		expect(tiles.length).toBeGreaterThan(10);
		const tile = tiles.find(item => item.textContent?.includes(copy.sampleCalendar)) as HTMLButtonElement;
		expect(tile.querySelector('i.ti-calendar-event')).not.toBeNull();
		expect(tile.querySelector('strong')?.textContent).toBe(copy.event);
		tile.click();
		await nextTick();
		expect(root.querySelector('textarea')?.value).toBe(copy.sampleCalendar);
		expect(root.querySelector('textarea + [data-motion]')).toBeNull();
		expect(api.mock.calls.some(([name]) => name === 'hata/hatabo/begin')).toBe(false);
	});
	it.each(['code', 'deck', 'window', 'simple'] as const)('%s では外側に閉じる操作があるときだけ終了ボタンを省く', async surface => {
		setActiveUi(surface === 'window' ? 'simple' : surface);
		await mount(true, surface === 'code' || surface === 'window' ? surface : undefined);
		expect(!!findButton(i18n.ts.close)).toBe(surface === 'simple');
	});

	it('確認中にHataFeedの利用権限を失ったら前のリンクから起動しない', async () => {
		let answer!: () => void;
		confirmOpen.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve({ canceled: false }); }));
		await mount();
		await submit('ロードマップを開く');
		await vi.waitFor(() => expect(confirmOpen).toHaveBeenCalledOnce(), { interval: 5 });
		account.policies.canAccessHataFeed = false;
		try {
			answer();
			await nextTick();
			expect(navigate).not.toHaveBeenCalled();
			findButton(confirmOpen.mock.calls[0][0].text)!.click();
			await nextTick();
			expect(alert).toHaveBeenCalledWith({ type: 'warning', text: copy.unavailable });
			expect(confirmOpen).toHaveBeenCalledTimes(1);
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			account.policies.canAccessHataFeed = true;
		}
	});

	it('起動確認中にページを離れたら、許可の返答が遅れても遷移しない', async () => {
		let answer!: () => void;
		confirmOpen.mockImplementationOnce(() => new Promise(resolve => { answer = () => resolve({ canceled: false }); }));
		await mount();
		await submit('カレンダーを開いて');
		await vi.waitFor(() => expect(confirmOpen).toHaveBeenCalledOnce(), { interval: 5 });
		app.unmount();
		answer();
		await nextTick();
		expect(navigate).not.toHaveBeenCalled();
	});

	it('確認前は入力画面も下書きも作らない。キャンセル後は同じボタンから再試行できる', async () => {
		const open = vi.fn();
		const preparePath = vi.fn(() => '/hatask');
		app = createApp(AnswerCard, { answer: {
			text: '', form: { label: 'Wizard', open }, links: [{ label: 'Agenda', preparePath }],
		} });
		mountTestApp();
		for (const label of ['Wizard', 'Agenda']) {
			confirmOpen.mockResolvedValueOnce({ canceled: true });
			findButton(label)!.click();
			await nextTick();
			await nextTick();
			expect(open).not.toHaveBeenCalled();
			expect(preparePath).not.toHaveBeenCalled();
		}
		findButton('Agenda')!.click();
		await nextTick();
		expect(preparePath).toHaveBeenCalledOnce();
		expect(navigate).toHaveBeenCalledWith('/hatask');
		await nextTick();
		findButton('Wizard')!.click();
		findButton('Wizard')!.click();
		await nextTick();
		expect(open).toHaveBeenCalledOnce();
		expect(confirmOpen).toHaveBeenCalledTimes(4);
	});

	it('アプリの表では名前から起動確認を開き、同じリンクを重ねて表示しない', async () => {
		const link = { label: 'HataSideStudio', path: '/hata-side-studio' };
		app = createApp(AnswerCard, { answer: {
			text: 'アプリ', table: { columns: ['名前', '説明'], rows: [[link.label, '配置を調整']] },
			links: [link, { label: '一覧', path: '/hatask' }], linkedRows: true,
		} });
		mountTestApp();
		expect(root.querySelectorAll('button')).toHaveLength(2);
		expect(findButton('一覧')).toBeDefined();
		const button = findButton(link.label)!;
		expect(button.closest('table')).not.toBeNull();
		confirmOpen.mockResolvedValueOnce({ canceled: true });
		button.click();
		await nextTick();
		expect(confirmOpen).toHaveBeenCalledOnce();
		expect(navigate).not.toHaveBeenCalled();
		button.click();
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(link.path), { interval: 5 });
		expect(confirmOpen).toHaveBeenCalledTimes(2);
	});

	it.each(['auto', 'approval'] as const)('%s でも起動の確認を取り消せる。回答から開き直すと再確認する', async selected => {
		mode = selected;
		confirmOpen.mockResolvedValueOnce({ canceled: true });
		await mount();
		await submit('カレンダーを開いて');
		await vi.waitFor(() => expect(confirmOpen).toHaveBeenCalledTimes(1), { interval: 5 });
		expect(navigate).not.toHaveBeenCalled();
		const label = confirmOpen.mock.calls[0][0].text;
		findButton(label)!.click();
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/hatask'), { interval: 5 });
		expect(confirmOpen).toHaveBeenCalledTimes(2);
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	it('画面を開く明示的な単独の依頼は送信の完了後に起動を確認し、一度だけ遷移する', async () => {
		await mount();
		await submit('カレンダーを開いて');
		await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/hatask'), { interval: 5 });
		expect(navigate).toHaveBeenCalledTimes(1);
	});
	it('未入力時だけ例を順に表示し、カスタム絵文字は選択範囲に挿入する', async () => {
		await mount();
		expect(root.querySelectorAll('form [data-motion="true"] span')).toHaveLength(6);
		const field = input('はなまる');
		field.setSelectionRange(1, 3);
		await nextTick();
		expect(root.querySelector('form [data-motion]')).toBeNull();
		findButton(i18n.ts.emoji)!.click();
		await vi.waitFor(() => expect(field.value).toBe('は:hanamaru:る'), { interval: 5 });
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
	});
	it('承認待ちを既存の読み上げ領域に伝え、実行ボタンへ直接フォーカスせず、実行後は依頼欄に戻す', async () => {
		await mount();
		const live = root.querySelector<HTMLElement>('[role=status][aria-live=polite][aria-atomic=true]')!;
		const field = root.querySelector('textarea')!;
		field.focus();
		await submit('今日はいい天気だね、と投稿');
		await vi.waitFor(() => expect(findButton(copy.approve)).toBeDefined(), { interval: 5 });
		expect(live.isConnected).toBe(true);
		expect(live.textContent).toContain(copy.review);
		expect(live.textContent).toContain(copy.postPreview);
		const approve = findButton(copy.approve)!;
		const group = approve.closest('[role=group]');
		expect(group?.getAttribute('aria-label')).toBe(copy.review);
		expect(window.document.activeElement).toBe(group);
		expect(sent('notes/create')).toHaveLength(0);
		approve.focus();
		approve.click();
		await vi.waitFor(() => expect(sent('hata/hatabo/finish')).toHaveLength(1), { interval: 5 });
		expect(sent('notes/create')).toHaveLength(1);
		expect(live.textContent).toBe('');
		expect(window.document.activeElement).toBe(field);
	});

	it('一括承認のスキップで次の確認に移り、キャンセル後は入力欄へ戻す', async () => {
		mode = 'approval';
		await mount();
		await submit('明日15時に「読書会」の予定を追加\n「買い物」のタスクを作成');
		await vi.waitFor(() => expect(findButton(copy.skip)).toBeDefined(), { interval: 5 });
		const skip = findButton(copy.skip)!;
		skip.focus();
		skip.click();
		await vi.waitFor(() => {
			expect(findButton(copy.skip)).toBeUndefined();
			expect(findButton(copy.approve)).toBeDefined();
		}, { interval: 5 });
		expect(window.document.activeElement).toBe(findButton(copy.approve)!.closest('[role=group]'));
		const cancel = findButton(i18n.ts.cancel)!;
		cancel.focus();
		cancel.click();
		await nextTick();
		expect(window.document.activeElement).toBe(root.querySelector('textarea'));
		expect(sent('hata/hatabo/receipt')).toHaveLength(0);
	});

	it('次の依頼の入力中に承認待ちになっても文字やフォーカスを奪わない', async () => {
		await mount();
		const field = input('今日はいい天気だね、と投稿');
		field.focus();
		await nextTick();
		field.form!.dispatchEvent(new Event('submit', { cancelable: true }));
		input('次の相談');
		await vi.waitFor(() => expect(findButton(copy.approve)).toBeDefined(), { interval: 5 });
		expect(field.value).toBe('次の相談');
		expect(window.document.activeElement).toBe(field);
		findButton(copy.stop)!.focus();
		findButton(copy.stop)!.click();
		await nextTick();
		expect(window.document.activeElement).toBe(field);
		expect(field.value).toBe('次の相談');
	});

	it('投稿の確認をキャンセルすると後続の予約も破棄する', async () => {
		await mount();
		await submit('今日はいい天気だね、と投稿');
		await vi.waitFor(() => expect(findButton(copy.approve)).toBeDefined(), { interval: 5 });
		expect(root.querySelector('article')!.textContent).toContain('今日はいい天気だね');
		await submit('「作らないで」のタスクを作成');
		expect(root.textContent).toContain('作らないで');
		root.querySelector('article')!.querySelectorAll('button').forEach(b => { if (b.textContent === i18n.ts.cancel) b.click(); });
		await vi.waitFor(() => expect(sent('hata/hatabo/finish')).toHaveLength(1), { interval: 5 });
		await nextTick();
		expect(sent('hata/hatabo/begin')).toHaveLength(1);
		expect(root.textContent).not.toContain('作らないで');
		expect(sent('notes/create')).toHaveLength(0);
	});
	it('既存データの移行が必要な場合はHataskを案内して書き込まない', async () => {
		legacy = true;
		await mount();
		await submit('急ぎでタスクを作成');
		await vi.waitFor(() => expect(root.textContent).toContain(copy.openPlanner), { interval: 5 });
		expect(sent('hatask/planner/commit')).toHaveLength(0);
	});
	it('補足欄と次の依頼を混同せず、入力中の変換確定で送信しない', async () => {
		await mount();
		const field = input('急ぎでタスクを作成');
		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
		await nextTick();
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
		await submit(field.value);
		await vi.waitFor(() => expect(root.querySelector('article form input')).not.toBeNull(), { interval: 5 });
		expect(root.querySelector('article form')!.textContent).toContain(copy.fillHere);
		expect(field.placeholder).toBe(copy.newInstead);
		await submit('ストップ');
		await vi.waitFor(() => expect(root.querySelector('article form')).toBeNull(), { interval: 5 });
		expect(sent('hatask/planner/commit')).toHaveLength(0);
	});
	it('機能一覧は会話内の表で返し、両方のコピーと自分の編集ができる', async () => {
		await mount();
		await submit('何ができる？');
		await vi.waitFor(() => expect(root.querySelector('article table')).not.toBeNull(), { interval: 5 });
		expect(window.document.querySelector('dialog')).toBeNull();
		const copies = Array.from(root.querySelectorAll<HTMLButtonElement>('article button')).filter(b => b.getAttribute('aria-label') === i18n.ts.copy);
		expect(copies).toHaveLength(2);
		for (const button of copies) button.click();
		expect(clipboard.mock.calls[0][0]).toBe('何ができる？');
		expect(clipboard.mock.calls[1][0]).toContain('Hatask');
		findButton(copy.editing)!.click();
		await nextTick();
		expect(root.querySelector('textarea')!.value).toBe('何ができる？');
	});
});

describe('新しい依頼の例と回答の表示', () => {
	it('ヘルプの記録例はフォームに入れるだけで、ユーザーが送信するまで新たな依頼を開始しない', async () => {
		await mount();
		await submit('お気に入りで何ができる？');
		await vi.waitFor(() => expect(findButton(copy.sampleNewFolder)).toBeDefined());
		expect(root.querySelector('dialog')).toBeNull();
		await vi.waitFor(() => expect(findButton(copy.sampleNewFolder)?.disabled).toBe(false));
		findButton(copy.sampleNewFolder)!.click();
		await nextTick();
		expect(root.querySelector('textarea')?.value).toBe(copy.sampleNewFolder);
		expect(sent('hata/hatabo/begin')).toHaveLength(1);
		expect(sent('notes/favorites/folders/create')).toHaveLength(0);
	});

	it('例文を選んでも書きかけを消す前に確認し、キャンセル後も送信しない', async () => {
		await mount();
		await submit('お気に入りで何ができる？');
		await vi.waitFor(() => expect(findButton(copy.sampleNewFolder)?.disabled).toBe(false));
		const input = root.querySelector('textarea')!;
		input.value = '送る前のメモ';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await nextTick();
		confirmOpen.mockResolvedValueOnce({ canceled: true });
		findButton(copy.sampleNewFolder)!.click();
		await nextTick();
		expect(confirmOpen).toHaveBeenCalledOnce();
		expect(input.value).toBe('送る前のメモ');
		findButton(copy.sampleNewFolder)!.click();
		await vi.waitFor(() => expect(input.value).toBe(copy.sampleNewFolder));
		expect(sent('hata/hatabo/begin')).toHaveLength(1);
	});

	it('例文の確認中に入力が変わっていたら古い確認結果で上書きしない', async () => {
		await mount();
		await submit('お気に入りで何ができる？');
		await vi.waitFor(() => expect(findButton(copy.sampleNewFolder)?.disabled).toBe(false));
		const input = root.querySelector('textarea')!;
		const typeText = (text: string) => {
			input.value = text;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		};
		typeText('下書き');
		let allow!: () => void;
		confirmOpen.mockImplementationOnce(() => new Promise(resolve => { allow = () => resolve({ canceled: false }); }));
		findButton(copy.sampleNewFolder)!.click();
		expect(confirmOpen).toHaveBeenCalledOnce();
		typeText('下書きの続き');
		allow();
		await nextTick();
		await nextTick();
		expect(input.value).toBe('下書きの続き');
	});

	it('横断検索をタップで絞り込める。後から前の回答のボタンを押しても別の検索や下書きに影響しない', async () => {
		const fallback = api.getMockImplementation()!;
		api.mockImplementation(async (path, data) => {
			if (path === 'hata/hatagoes/search') return {
				items: [{ id: 'book:b1', targetId: 'b1', app: 'hatady', kind: 'book', title: data.query, url: '/hatady?tab=collection' }],
				counts: { hatady: 1, hatask: 2, hatafeed: 0 }, total: 3, hasMore: false,
			};
			return await fallback(path, data);
		});
		await mount();
		const filters = () => [...root.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].filter(t => t.textContent?.includes('Hatady'));
		await submit('「春」を全アプリで探して');
		await vi.waitFor(() => expect(filters()[0]?.disabled).toBe(false));
		const button = filters()[0];
		expect(button.getAttribute('aria-pressed')).toBe('false');
		await submit('「夏」を全アプリで探して');
		await vi.waitFor(() => expect(filters()[1]?.disabled).toBe(false));
		const draft = root.querySelector('textarea')!;
		draft.value = '秋の予定';
		draft.dispatchEvent(new window.Event('input'));
		button.click();
		await vi.waitFor(() => expect(sent('hata/hatagoes/search')).toHaveLength(3));
		await vi.waitFor(() => expect(filters()[2]?.getAttribute('aria-pressed')).toBe('true'));
		expect(sent('hata/hatagoes/search')[2]).toMatchObject({ app: 'hatady', query: '春', offset: 0 });
		expect(draft.value).toBe('秋の予定');
		expect(sent('hata/hatabo/receipt')).toHaveLength(0);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('別の検索の後でも、回答内の次ページボタンは元の検索条件だけを使う', async () => {
		const fallback = api.getMockImplementation()!;
		api.mockImplementation(async (path, data) => {
			if (path === 'hata/feedback/available') return { available: true };
			if (path === 'hata/feedback/issues') return [1, 2, 3].slice(data.offset || 0).map(n => ({
				id: 'i' + n, number: n, title: 'タイトル' + n, description: '', category: 'bug', priority: 'normal', status: 'open',
			}));
			return await fallback(path, data);
		});
		await mount();
		await submit('イシューから「Android」を2件ずつ古い順に検索して');
		await vi.waitFor(() => expect(findButton('次のページ')?.disabled).toBe(false));
		const button = findButton('次のページ')!;
		await submit('イシューから「iOS」を検索して');
		await vi.waitFor(() => expect(sent('hata/feedback/issues')).toHaveLength(2));
		await vi.waitFor(() => expect(button.disabled).toBe(false));
		button.click();
		await vi.waitFor(() => expect(sent('hata/feedback/issues')).toHaveLength(3));
		expect(sent('hata/feedback/issues')[2]).toMatchObject({ query: 'Android', limit: 3, sort: 'old', offset: 2 });
		expect(sent('hata/hatabo/receipt')).toHaveLength(0);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('依頼の例のタイルから集計や空き時間の文を選べる', async () => {
		await mount();
		findButton(copy.examples)!.click();
		await nextTick();
		const dialog = window.document.querySelector('dialog')!;
		expect(dialog.textContent).toContain(copy.sampleSubjects);
		expect(dialog.textContent).toContain(copy.sampleIssueSort);
		const examples = [...dialog.querySelectorAll('button')];
		examples.find(button => button.textContent?.includes(copy.sampleFree))!.click();
		await nextTick();
		expect(root.querySelector('textarea')?.value).toBe(copy.sampleFree);
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
	});

	it('アプリを名前で探して起動例を入力できる。送信も起動も本人の操作を待つ', async () => {
		account.policies.canAccessHataFeed = false;
		try {
			await mount();
			findButton(copy.examples)!.click();
			await nextTick();
			const dialog = window.document.querySelector('dialog')!;
			const input = dialog.querySelector<HTMLInputElement>('input[type="search"]')!;
			const examples = async (query: string) => {
				input.value = query;
				input.dispatchEvent(new Event('input'));
				await nextTick();
				return [...dialog.querySelectorAll('button')];
			};
			expect(await examples('モデレーション')).toHaveLength(0);
			expect(await examples('HATAlyze')).toHaveLength(0);
			expect(await examples('ロードマップ')).toHaveLength(0);
			expect(await examples('Recap')).toHaveLength(0);
			expect((await examples('カレンダー')).filter(t => t.textContent?.includes('カレンダーを開いて'))).toHaveLength(1);
			const tile = (await examples('りばーし')).find(t => t.textContent?.includes('リバーシを開く'));
			expect(tile).toBeDefined();
			tile!.click();
			await nextTick();
			expect(root.querySelector('textarea')?.value).toBe('リバーシを開く');
			expect(sent('hata/hatabo/begin')).toHaveLength(0);
			expect(confirmOpen).not.toHaveBeenCalled();
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			account.policies.canAccessHataFeed = true;
		}
	});

	it('依頼の例をアプリ・操作で絞り込める。権限外は候補に出さず、検索しても送信しない', async () => {
		await mount();
		findButton(copy.examples)!.click();
		await nextTick();
		const dialog = window.document.querySelector('dialog')!;
		const input = dialog.querySelector<HTMLInputElement>('input[type="search"]')!;
		expect(input?.getAttribute('aria-label')).toBeTruthy();
		const search = async (value: string) => {
			input.value = value;
			input.dispatchEvent(new window.Event('input'));
			await nextTick();
			return dialog.textContent!;
		};
		expect(await search('はたでぃ　学習')).toContain(copy.sampleStudy);
		expect(await search('ＨＡＴＡＳＫ')).toContain(copy.sampleFree);
		expect(await search('マスコット')).not.toContain('マスコットの表示設定を見せて');
		expect(dialog.querySelector('[role="status"]')?.textContent).toContain(copy.noMatch);
		expect(await search('チャンネル')).toContain('フォロー中のチャンネルを見せて');
		expect(await search('はたごーず')).toContain('「資料」を全アプリで探して');
		expect(await search('どらいぶ　画像')).toContain(copy.noMatch);
		expect(await search('ドライブ　フォルダ')).toContain(copy.noMatch);
		expect(await search('どらいぶ　空き容量')).toContain(copy.sampleDriveUsage);
		const tile = [...dialog.querySelectorAll('button')].find(button => button.textContent?.includes(copy.sampleDriveUsage));
		expect(tile).toBeDefined();
		tile!.click();
		await nextTick();
		expect(root.querySelector('textarea')?.value).toBe(copy.sampleDriveUsage);
		expect(sent('hata/hatabo/begin')).toHaveLength(0);
		findButton(copy.examples)!.click();
		await nextTick();
		expect(window.document.querySelector<HTMLInputElement>('dialog input[type="search"]')?.value).toBe('');
	});

	it('集計表の棒は数字に比例し、読み上げの対象は数字だけにする', async () => {
		const table = { columns: ['教科', '分'], rows: [['数学', 20], ['英語', 10], ['理科', 0]], barColumn: 1 };
		app = createApp({ render: () => h(AnswerCard, { answer: { text: '集計', table } }) });
		mountTestApp();
		const bars = [...root.querySelectorAll<HTMLElement>('tbody td [aria-hidden="true"]')];
		expect(bars.map(t => t.style.width)).toEqual(['100%', '50%', '0%']);
		expect(root.querySelector('tbody')?.textContent).toContain('英語10');
		expect(root.querySelectorAll('th[scope=col]')).toHaveLength(2);
	});
});

describe('履歴消去と送信待ち', () => {
	async function clearHistory() {
		findButton(i18n.ts.options)!.click();
		await nextTick();
		const menu = popupMenu.mock.calls.at(-1)![0] as { text: string; action: () => Promise<void> }[];
		await menu.find(item => item.text === copy.clear)!.action();
		await nextTick();
	}

	it.each(['成功', '取り消し', '通信失敗'])('名前を補う前の履歴消去が%sしたとき、予約を勝手に送らない', async outcome => {
		const original = api.getMockImplementation()!;
		let resume!: () => void;
		const pending = new Promise<void>(resolve => { resume = resolve; });
		api.mockImplementation(async (path: string, data: Record<string, unknown>) => {
			if (path === 'hata/hatabo/begin' && data.message === 'タスクを2件作成') await pending;
			if (path === 'hata/hatabo/clear') {
				if (outcome === '通信失敗') throw new TypeError('offline');
				return;
			}
			return original(path, data);
		});
		await mount();
		await submit('タスクを2件作成');
		await submit('「予約中の買い物」をタスクに追加');
		resume();
		await vi.waitFor(() => expect(root.querySelector('article textarea')).not.toBeNull(), { interval: 5 });
		expect(root.textContent).toContain('予約中の買い物');
		if (outcome === '取り消し') confirmOpen.mockResolvedValueOnce({ canceled: true });
		await clearHistory();
		expect(sent('hata/hatabo/clear')).toHaveLength(outcome === '取り消し' ? 0 : 1);
		expect(sent('hata/hatabo/begin')).toHaveLength(1);
		expect(sent('hatask/planner/commit')).toHaveLength(0);
		expect(root.textContent!.includes('予約中の買い物')).toBe(outcome !== '成功');
		expect(!!root.querySelector('article textarea')).toBe(outcome !== '成功');
		expect(!!root.querySelector('[role="alert"]')).toBe(outcome === '通信失敗');
	});

	it('失敗した履歴消去を再実行でき、古いエラー、編集文と送信先のIDを残さない', async () => {
		const original = api.getMockImplementation()!;
		let failed = false;
		api.mockImplementation(async (path: string, data: Record<string, unknown>) => {
			if (path !== 'hata/hatabo/clear') return original(path, data);
			if (!failed) {
				failed = true;
				throw new TypeError('offline');
			}
		});
		await mount();
		await submit('こんにちは');
		await vi.waitFor(() => expect(findButton(copy.editing)).toBeDefined(), { interval: 5 });
		findButton(copy.editing)!.click();
		await nextTick();
		const field = root.querySelector<HTMLTextAreaElement>('textarea[aria-label]')!;
		await clearHistory();
		expect(root.querySelector('[role="alert"]')).not.toBeNull();
		expect(field.value).toBe('こんにちは');
		await clearHistory();
		expect(root.querySelector('[role="alert"]')).toBeNull();
		expect(root.querySelector('article')).toBeNull();
		expect(field.value).toBe('');
		await submit('こんばんは');
		expect(sent('hata/hatabo/begin')).toHaveLength(2);
		expect(sent('hata/hatabo/begin')[1].editId).toBeUndefined();
	});
});

describe('補足と編集の再試行', () => {
	const names = '料理\n洗濯';
	const follow = () => root.querySelector<HTMLTextAreaElement>('article textarea');
	const quiet = () => vi.waitFor(() => expect(findButton(copy.stop)).toBeUndefined(), { interval: 5 });
	const edits = () => Array.from(root.querySelectorAll<HTMLButtonElement>('article button')).filter(b => b.getAttribute('aria-label') === copy.editing);

	async function fillNames() {
		await mount();
		await submit('タスクを2件作成');
		await vi.waitFor(() => expect(follow()).not.toBeNull(), { interval: 5 });
		const field = follow()!;
		field.value = names;
		field.dispatchEvent(new Event('input'));
		await nextTick();
		return field;
	}

	function loseFirstBegin(field: 'editId' | 'replyId') {
		const original = api.getMockImplementation()!;
		let failed = false;
		api.mockImplementation(async (path: string, data: Record<string, unknown>) => {
			if (!failed && path === 'hata/hatabo/begin' && data[field]) {
				failed = true;
				throw new TypeError('offline');
			}
			return original(path, data);
		});
	}

	it('受付で失敗した編集の鉛筆ボタンから、元の依頼を編集し直す', async () => {
		loseFirstBegin('editId');
		await mount();
		await submit('こんにちは');
		await quiet();
		edits()[0].click();
		await nextTick();
		await submit('こんばんは');
		await quiet();
		edits().at(-1)!.click();
		await nextTick();
		const field = root.querySelector<HTMLTextAreaElement>('textarea[aria-label]')!;
		expect(field.value).toBe('こんばんは');
		await submit(field.value);
		await quiet();
		expect(sent('hata/hatabo/begin').slice(1)).toMatchObject([{ editId: '1' }, { editId: '1' }]);
	});

	it.each([true, false])('受付に失敗した行の鉛筆から同じ内容を再送したときだけ受付番号を再利用する（同じ内容 %s）', async same => {
		await mount();
		api.mockRejectedValueOnce(new TypeError('offline'));
		await submit('こんにちは');
		await quiet();
		edits()[0].click();
		await nextTick();
		await submit(same ? 'こんにちは' : 'こんばんは');
		await quiet();
		const calls = sent('hata/hatabo/begin');
		expect(calls).toHaveLength(2);
		expect(calls[1].requestId === calls[0].requestId).toBe(same);
		expect(calls[1].editId).toBeUndefined();
		expect(calls[1].replyId).toBeUndefined();
		await submit('こんにちは');
		await quiet();
		expect(sent('hata/hatabo/begin')[2].requestId).not.toBe(calls[1].requestId);
	});

	it('補足の受付に失敗したときは同じ補足欄でのみ再送できる', async () => {
		loseFirstBegin('replyId');
		const field = await fillNames();
		field.form!.dispatchEvent(new Event('submit', { cancelable: true }));
		await nextTick();
		await quiet();
		expect(follow()?.value).toBe(names);
		await vi.waitFor(() => expect(root.textContent).toContain(copy.awaiting), { interval: 10, timeout: 1500 });
		expect(edits()).toHaveLength(1);
		expect(sent('hatask/planner/commit')).toHaveLength(0);
		follow()!.form!.dispatchEvent(new Event('submit', { cancelable: true }));
		await nextTick();
		await quiet();
		const begins = sent('hata/hatabo/begin');
		expect(begins).toHaveLength(3);
		expect(begins[2]).toMatchObject({ replyId: '1', message: names, requestId: begins[1].requestId });
		expect(follow()).toBeNull();
		expect(root.textContent).not.toContain(copy.awaiting);
	});

	it.each(['キャンセル', '別の依頼'])('補足を%sで終えたら古い質問の待機表示を消す', async step => {
		const field = await fillNames();
		await vi.waitFor(() => expect(root.textContent).toContain(copy.awaiting), { interval: 10, timeout: 1500 });
		if (step === 'キャンセル') {
			field.form!.querySelector<HTMLButtonElement>('button[type=button]')!.click();
			await nextTick();
		} else await submit('こんにちは');
		await quiet();
		expect(follow()).toBeNull();
		expect(root.textContent).not.toContain(copy.awaiting);
		expect(sent('hatask/planner/commit')).toHaveLength(0);
	});

	it.each(['自動', '承認', '次の入力中', 'キャンセル'])('補足をキーボードで送った後の操作先を保つ（%s）', async state => {
		if (state === '承認' || state === '次の入力中') mode = 'approval';
		const field = await fillNames();
		const composer = root.querySelector<HTMLTextAreaElement>('textarea[aria-label]')!;
		field.focus();
		if (state === 'キャンセル') {
			field.form!.querySelector<HTMLButtonElement>('button[type=button]')!.click();
		} else {
			field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
		}
		if (state === '次の入力中') input('次の相談').focus();
		await nextTick();
		if (mode === 'approval') {
			await vi.waitFor(() => expect(findButton(copy.approve)).toBeDefined(), { interval: 5 });
			expect(root.querySelector('[role=status][aria-live=polite][aria-atomic=true]')!.textContent).toContain(copy.review);
			if (state === '承認') expect(window.document.activeElement).toBe(findButton(copy.approve)!.closest('[role=group]'));
			else {
				expect(window.document.activeElement).toBe(composer);
				expect(composer.value).toBe('次の相談');
			}
			findButton(i18n.ts.cancel)!.click();
		}
		await quiet();
		expect(follow()).toBeNull();
		expect(window.document.activeElement).toBe(composer);
	});

	it.each([false, true])('補足の受付に失敗したら元の欄に戻り、訂正後もキーボードで続けられる（次の入力中 %s）', async typing => {
		loseFirstBegin('replyId');
		const field = await fillNames();
		const composer = root.querySelector<HTMLTextAreaElement>('textarea[aria-label]')!;
		const enter = () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
		field.focus();
		enter();
		if (typing) input('次の相談').focus();
		await nextTick();
		await quiet();
		expect(follow()?.value).toBe(names);
		expect(window.document.activeElement).toBe(typing ? composer : field);
		if (typing) {
			expect(composer.value).toBe('次の相談');
			return;
		}
		field.value = '料理\n買い物';
		field.dispatchEvent(new Event('input'));
		await nextTick();
		enter();
		await nextTick();
		await quiet();
		expect(follow()).toBeNull();
		expect(window.document.activeElement).toBe(composer);
	});

	it.each([false, true])('補足の送信中に別のボタンへ移動したらフォーカスを奪わない（通信失敗 %s）', async offline => {
		if (offline) loseFirstBegin('replyId');
		const field = await fillNames();
		const other = findButton(i18n.ts.emoji)!;
		field.focus();
		field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
		other.focus();
		await nextTick();
		await quiet();
		expect(!!follow()).toBe(offline);
		expect(window.document.activeElement).toBe(other);
	});

	it('補足をキーボードでスキップした後は次の依頼を入力できる', async () => {
		await mount();
		await submit('タスクを2件作成\nこんにちは');
		await vi.waitFor(() => expect(findButton(copy.skip)).toBeDefined(), { interval: 5 });
		const skip = findButton(copy.skip)!;
		skip.focus();
		skip.click();
		await nextTick();
		await quiet();
		expect(sent('hatask/planner/commit')).toHaveLength(0);
		expect(follow()).toBeNull();
		expect(window.document.activeElement).toBe(root.querySelector('textarea[aria-label]'));
	});

	it.each(['isComposing', 'keyCode', 'compositionstart'])('変換中の Ctrl+Enter で補足を送らず、確定後は送信する %s', async event => {
		const field = await fillNames();
		const key = { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true };
		field.focus();
		if (event === 'compositionstart') field.dispatchEvent(new Event('compositionstart', { bubbles: true }));
		field.dispatchEvent(new KeyboardEvent('keydown', { ...key, isComposing: event === 'isComposing', keyCode: event === 'keyCode' ? 229 : 13 }));
		await nextTick();
		expect(sent('hata/hatabo/begin')).toHaveLength(1);
		expect(window.document.activeElement).toBe(field);
		if (event === 'compositionstart') field.dispatchEvent(new Event('compositionend', { bubbles: true }));
		field.dispatchEvent(new KeyboardEvent('keydown', key));
		await nextTick();
		await quiet();
		expect(sent('hata/hatabo/begin').slice(1)).toMatchObject([{ replyId: '1', message: names }]);
	});
});
