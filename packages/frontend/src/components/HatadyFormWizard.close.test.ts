/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, toHandlers } from 'vue';
import HatadyActivityRecordChooser from './HatadyActivityRecordChooser.vue';
import * as os from '@/os.js';
import { focusTrap } from '@/utility/focus-trap.js';

const fixture = vi.hoisted(() => ({ animation: false, sessionKind: '', storage: new Map<string, string>() }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/i.js', () => ({ $i: { id: 'draft-owner' } }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: {
	getItemAsJson: (key: string) => JSON.parse(fixture.storage.get(key) ?? 'null'),
	setItemAsJson: (key: string, value: unknown) => { fixture.storage.set(key, JSON.stringify(value)); },
} }));
vi.mock('cherrypick-js', () => ({}));
vi.mock('@/components/MkPostFormDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkWaitingDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkPageWindow.vue', () => ({ default: {} }));
vi.mock('@/components/MkToast.vue', () => ({ default: {} }));
vi.mock('@/components/MkDialog.vue', () => ({ default: {} }));
vi.mock('@/components/MkPopupMenu.vue', () => ({ default: {} }));
vi.mock('@/components/MkContextMenu.vue', () => ({ default: {} }));
vi.mock('@/components/hataskey3/hk3-composer-menu.js', () => ({ captureHk3ComposerMenu: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: vi.fn() }));
vi.mock('@/utility/show-moved-dialog.js', () => ({ showMovedDialog: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { get animation() { return fixture.animation; }, useBlurEffectForModal: false } } }));
vi.mock('@/utility/touch.js', () => ({ isTouchUsing: false }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('@/utility/viewport-inset.js', () => ({ getViewportTopInset: () => 0 }));
vi.mock('@/utility/hatady-prefs.js', async () => ({ hatadyTheme: (await import('vue')).ref('light'), hatadyTzOffset: () => 0 }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: vi.fn() }) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async (endpoint: string) => endpoint === 'hata/hatady/media/works/list' && fixture.sessionKind ? [{ id: 'stored-work', kind: fixture.sessionKind, title: '登録済みの作品', status: 'in_progress', visibility: 'private' }] : []) }));
vi.mock('@/utility/hatady-subjects.js', async () => ({ hySubjects: (await import('vue')).ref([{ name: '読書' }]), loadHySubjects: vi.fn(async () => []), saveHySubject: vi.fn(async () => {}) }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => vi.fn() }));
vi.mock('@/utility/hatask-flower-v2.js', () => ({ refreshHataskFlowerStateAfterUpdate: vi.fn(), hataskDropRewardMessage: vi.fn() }));
vi.mock('@/utility/hataskey-notification-toast.js', () => ({ enqueuePageStatusToast: vi.fn() }));
vi.mock('@/components/HatadyImageAttachments.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkMediaList.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HyMediaCover.vue', () => ({ default: { render: () => null } }));

const cleanup: Array<() => void> = [];

async function settle() { await nextTick(); await Promise.resolve(); await nextTick(); }

function inert(element: HTMLElement): boolean { return element.inert || !!element.parentElement && inert(element.parentElement); }

beforeEach(() => {
	fixture.storage.clear(); fixture.animation = false; fixture.sessionKind = ''; os.popups.value = [];
	vi.useFakeTimers();
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(async () => { cleanup.splice(0).reverse().forEach(fn => fn()); await settle(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function mount(kind: 'study' | 'exercise' | 'work' | 'movie' | 'game' = 'study', animation = false, session = false) {
	fixture.animation = animation;
	fixture.sessionKind = session ? kind : '';
	const page = window.document.createElement('main'); page.innerHTML = '<button>背景操作</button>';
	const host = window.document.createElement('div'); window.document.body.append(page, host);
	// Keep the real popup disposal timer and the common.vue fragment layout.
	const closed = vi.fn(() => dispose());
	const { dispose } = os.popup(HatadyActivityRecordChooser, { initialKind: kind, variant: 'ui' }, { closed });
	const app = createApp({ render: () => os.popups.value.map(popup => h(popup.component, { ...popup.props, ...toHandlers(popup.events), key: popup.id })) });
	app.directive('hotkey', {}); app.mount(host);
	const roots = new Set<HTMLElement>();
	const capture = () => { for (const content of host.querySelectorAll<HTMLElement>('[data-modal-content]')) roots.add(content.parentElement!); };
	cleanup.push(() => { capture(); for (const root of roots) { if (!root.isConnected) host.append(root); focusTrap(root).release(); } app.unmount(); host.remove(); page.remove(); });
	await settle(); await vi.advanceTimersByTimeAsync(300); capture();
	if (kind === 'movie' || kind === 'game') {
		const add = [...host.querySelectorAll('button')].find(button => button.textContent?.includes(session ? '登録済みの作品' : '作品を登録'))!;
		expect(add).not.toBeUndefined(); add.click(); await settle();
		if (session && kind === 'game') {
			host.querySelector<HTMLButtonElement>('[data-embedded="true"] footer .hy-primary')!.click();
			await settle();
		}
		if (!session) expect(host.querySelector('input[name="creator"]')).not.toBeNull();
	}
	return { host, page, closed, capture };
}

async function openPrompt(view: Awaited<ReturnType<typeof mount>>, waitForEnter = true, goBack = false) {
	const input = view.host.querySelector<HTMLInputElement | HTMLTextAreaElement>('input[name="title"], textarea[name="note"]')!;
	input.value = '途中の読書'; input.dispatchEvent(new Event('input', { bubbles: true })); await settle();
	const close = view.host.querySelector<HTMLButtonElement>(`[data-embedded="true"] button[aria-label="${goBack ? '戻る' : '閉じる'}"]`)!;
	expect(close).not.toBeNull(); close.click(); await settle(); if (waitForEnter) await vi.advanceTimersByTimeAsync(300); view.capture();
	expect(view.host.querySelectorAll('[role="dialog"]')).toHaveLength(2);
}

const kinds = ['study', 'exercise', 'work', 'movie', 'game'] as const;

describe('timeline record wizard draft close', () => {
	test.each(['study', 'exercise', 'work', 'movie', 'game'] as const)('discarding %s closes its outer chooser and restores the page without motion', async kind => {
		const view = await mount(kind);
		expect(inert(view.page)).toBe(true);
		await openPrompt(view);
		const discard = [...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '下書きを破棄して閉じる')!;
		expect(discard).not.toBeUndefined(); expect(inert(discard)).toBe(false); discard.click(); await settle(); await vi.advanceTimersByTimeAsync(300);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(view.host.querySelector('[role="dialog"]')).toBeNull();
		expect(inert(view.page)).toBe(false);
	});

	test.each(['study', 'exercise', 'work', 'movie', 'game'] as const)('discarding %s during the prompt entry animation releases both dialogs', async kind => {
		const view = await mount(kind, true);
		await openPrompt(view, false);
		const discard = [...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '下書きを破棄して閉じる')!;
		expect(inert(discard)).toBe(false); discard.click(); await settle(); await vi.advanceTimersByTimeAsync(500);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(view.host.querySelector('[role="dialog"]')).toBeNull();
		expect(inert(view.page)).toBe(false);
	});

	test.each(kinds.flatMap(kind => [false, true].map(animation => ({ kind, animation }))))('animation $animation $kind: returning to editing keeps the timeline blocked and the editor interactive until discard closes it', async ({ kind, animation }) => {
		const view = await mount(kind, animation);
		await openPrompt(view);
		[...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '編集に戻る')!.click(); await settle();
		expect(inert(view.page)).toBe(true);
		expect(inert(view.host.querySelector<HTMLInputElement>('input[name="title"]')!)).toBe(false);
		await openPrompt(view);
		[...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '下書きを破棄して閉じる')!.click(); await settle(); await vi.advanceTimersByTimeAsync(300);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(inert(view.page)).toBe(false);
	});

	test.each(kinds.flatMap(kind => [false, true].map(animation => ({ kind, animation }))))('animation $animation $kind: discarding after the first-page back button keeps the category chooser interactive', async ({ kind, animation }) => {
		const view = await mount(kind, animation);
		await openPrompt(view, true, true);
		[...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '下書きを破棄して閉じる')!.click(); await settle(); await vi.advanceTimersByTimeAsync(300);
		expect(view.closed).not.toHaveBeenCalled();
		const chooser = view.host.querySelector<HTMLElement>('[role="dialog"]')!;
		expect(inert(chooser)).toBe(false);
		expect(inert(view.page)).toBe(true);
	});
	test.each([false, true])('animation %s: saving a draft closes both dialogs and keeps the saved content', async animation => {
		const view = await mount('study', animation);
		await openPrompt(view);
		[...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '端末に下書きを保存して閉じる')!.click();
		await settle(); await vi.advanceTimersByTimeAsync(500);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(os.popups.value).toHaveLength(0);
		expect(inert(view.page)).toBe(false);
		const drafts = JSON.parse(fixture.storage.get('hataFormDrafts:draft-owner')!);
		expect(Object.values<{ data: { title: string } }>(drafts).map(draft => draft.data.title)).toEqual(['途中の読書']);
	});

	test.each((['movie', 'game'] as const).flatMap(kind => [false, true].map(animation => ({ kind, animation }))))('animation $animation: discarding an existing $kind session closes the chooser', async ({ kind, animation }) => {
		const view = await mount(kind, animation, true);
		await openPrompt(view);
		const discard = [...view.host.querySelectorAll('button')].find(button => button.textContent?.trim() === '下書きを破棄して閉じる')!;
		expect(inert(discard)).toBe(false);
		discard.click(); await settle(); await vi.advanceTimersByTimeAsync(500);
		expect(view.closed).toHaveBeenCalledOnce();
		expect(os.popups.value).toHaveLength(0);
		expect(inert(view.page)).toBe(false);
	});
});
