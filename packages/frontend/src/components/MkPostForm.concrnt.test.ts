/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import type { EffectScope } from 'vue';
import type { Ref } from 'vue';
import type { ConcrntCrosspostSource } from '@/utility/concrnt/crosspost.js';
import { i18n } from '@/i18n.js';

// 旗鯖fork: コンカレへの同時投稿。投稿フォームの切り替え（utility/concrnt/crosspost-form.ts）と、MkPostForm.vue のつなぎ方を試す。
const mocks = vi.hoisted(() => ({
	consent: { value: true },
	update: vi.fn(async () => {}),
	toast: vi.fn(),
	start: vi.fn(async () => 'sent' as const),
	popup: vi.fn(() => ({ dispose: vi.fn() })),
	refresh: vi.fn(async () => true),
	emojis: new Set<string>(),
}));

vi.mock('@/utility/concrnt/runtime.js', async () => {
	const { reactive } = await import('vue');
	return {
		concrntState: reactive({
			connection: { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' } as object | null, status: 'connected', profiles: [],
			settings: { enabled: true, profile: 'main', crosspostAlways: false },
		}),
		updateConcrntPreferences: mocks.update,
	};
});
vi.mock('@/utility/concrnt/consent.js', () => ({ hasConcrntConsent: () => mocks.consent.value }));
vi.mock('@/utility/concrnt/crosspost-queue.js', () => ({ startConcrntCrosspost: mocks.start }));
vi.mock('@/utility/concrnt/composer.js', async () => {
	const { reactive, ref } = await import('vue');
	return {
		concrntListState: reactive({ ready: true, loading: false, uri: '' }),
		concrntSelectedList: ref(undefined),
		refreshConcrntLists: mocks.refresh,
	};
});
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: { has: (name: string) => mocks.emojis.has(name) } }));
vi.mock('@/os.js', () => ({ popup: mocks.popup, toast: mocks.toast }));
vi.mock('@/components/concrnt/ConcrntDestinationPicker.vue', () => ({ default: { name: 'ConcrntDestinationPickerStub' } }));

const { useConcrntCrosspostForm } = await import('@/utility/concrnt/crosspost-form.js');
const runtime = await import('@/utility/concrnt/runtime.js');
const composer = await import('@/utility/concrnt/composer.js');
const copy = i18n.ts._hata._concrnt._crosspost;

const baseSource = (): ConcrntCrosspostSource => ({
	text: 'こんにちは', cw: null, visibility: 'public', localOnly: false, scheduledAt: null, scheduledDelete: false, replyId: null, renoteId: null, quoteId: null, channelId: null, hasPoll: false, files: [],
});
const note = { id: 'n1', createdAt: '2026-12-14T00:00:00.000Z' } as never;

const scopes: EffectScope[] = [];
afterEach(() => { scopes.splice(0).forEach(scope => scope.stop()); });

function setup(options: { source?: Ref<ConcrntCrosspostSource>; eligible?: Ref<boolean> } = {}) {
	const source = options.source ?? ref(baseSource());
	const eligible = options.eligible ?? ref(true);
	// コンポーネントの外で作るので、試しごとに scope を止める（残った watch が次の試しの状態に反応しないように）。
	const scope = effectScope();
	scopes.push(scope);
	const form = scope.run(() => useConcrntCrosspostForm({ source: () => source.value, eligible: () => eligible.value }))!;
	return { form, source, eligible };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.consent.value = true;
	mocks.emojis.clear();
	Object.assign(runtime.concrntState, { connection: { ccid: 'con1example', ckid: 'cck1example', domain: 'social.example' }, status: 'connected', profiles: [] });
	Object.assign(runtime.concrntState.settings, { enabled: true, profile: 'main', crosspostAlways: false });
	(composer.concrntSelectedList as Ref<unknown>).value = undefined;
});

describe('available', () => {
	test('is off when not connected, not consented, disabled, or not eligible (edit, external account)', () => {
		expect(setup().form.available.value).toBe(true);
		runtime.concrntState.connection = null;
		expect(setup().form.available.value).toBe(false);
		expect(setup().form.menuItems()).toEqual([]);
		runtime.concrntState.connection = { ccid: 'c', ckid: 'k', domain: 'd' };
		mocks.consent.value = false;
		const noConsent = setup();
		expect(noConsent.form.available.value).toBe(false);
		expect(noConsent.form.menuItems()).toEqual([]);
		mocks.consent.value = true;
		runtime.concrntState.settings.enabled = false;
		expect(setup().form.available.value).toBe(false);
		runtime.concrntState.settings.enabled = true;
		const { form } = setup({ eligible: ref(false) });
		form.crosspost.value = true;
		expect(form.on.value).toBe(false);
		expect(form.plan.value).toBeNull();
		expect(form.snapshot(baseSource())).toBeNull();
	});
});

describe('menu', () => {
	test('has a divider, the cross-post switch, the destination row, and the always switch (ti-pin), in that order', () => {
		const { form } = setup();
		const items = form.menuItems() as unknown as Array<Record<string, unknown>>;
		expect(items.map(item => item.type)).toEqual(['divider', 'switch', 'button', 'switch']);
		expect(items[1]).toMatchObject({ text: 'コンカレントへ同時投稿', ref: form.crosspost });
		expect((items[2].text as { value: string }).value).toBe('投稿先：ホーム');
		expect(items[3]).toMatchObject({ text: '常に同時投稿する', icon: 'ti ti-pin' });
		expect((items[1].icon as string)).toMatch(/^ti ti-/);
	});

	test('the always switch saves crosspostAlways through the light preferences write', () => {
		const { form } = setup();
		const always = (form.menuItems() as Array<{ ref: Ref<boolean> }>)[3].ref;
		expect(always.value).toBe(false);
		always.value = true;
		expect(mocks.update).toHaveBeenCalledWith({ crosspostAlways: true });
		expect(mocks.toast).not.toHaveBeenCalled();
	});

	test('a failing save tells the user, and the switch keeps showing the stored value', async () => {
		mocks.update.mockRejectedValueOnce(new Error('busy'));
		const { form } = setup();
		const always = (form.menuItems() as Array<{ ref: Ref<boolean> }>)[3].ref;
		always.value = true;
		await vi.waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('設定を保存できませんでした'));
		expect(always.value).toBe(false);
	});

	test('reset (after a post) returns the switch and the target to the defaults', () => {
		runtime.concrntState.settings.crosspostAlways = true;
		const { form } = setup();
		form.toggle();
		form.chooseTarget({ profile: 'main', postHome: false, destinations: ['t9'] });
		expect(form.crosspost.value).toBe(false);
		form.reset();
		expect(form.crosspost.value).toBe(true);
		expect(form.target.value).toEqual({ profile: 'main', postHome: true, destinations: [] });
		// 選びを自分で変えた印も戻る（リストの既定に追従する）。
		(composer.concrntSelectedList as Ref<unknown>).value = { uri: 'l1', defaultPostHome: true, defaultPostTimelines: ['t1'] };
		(composer.concrntListState as { uri: string }).uri = 'l1';
		return nextTick().then(() => {
			expect(form.target.value.destinations).toEqual(['t1']);
			(composer.concrntListState as { uri: string }).uri = '';
		});
	});

	test('starts switched on when crosspostAlways is set, off otherwise', () => {
		expect(setup().form.crosspost.value).toBe(false);
		runtime.concrntState.settings.crosspostAlways = true;
		expect(setup().form.crosspost.value).toBe(true);
	});

	test('the destination row opens the picker with the form\'s own target; choosing changes the row', async () => {
		const { form } = setup();
		const row = (form.menuItems() as Array<{ action?: () => void; text: { value: string } }>)[2];
		row.action!();
		await vi.waitFor(() => expect(mocks.popup).toHaveBeenCalledTimes(1));
		const [, props, events] = mocks.popup.mock.calls[0] as unknown as [unknown, { modelValue: Ref<unknown> }, Record<string, (value: unknown) => void>];
		expect(props.modelValue).toBe(form.target);
		events['update:modelValue']({ profile: 'main', postHome: true, destinations: ['cckv://x/t1', 'cckv://x/t2'] });
		await nextTick();
		expect(form.target.value).toEqual({ profile: 'main', postHome: true, destinations: ['cckv://x/t1', 'cckv://x/t2'] });
		expect(row.text.value).toBe('投稿先：ホーム＋2件');
	});
});

describe('target', () => {
	test('follows the list open on CTL: its default profile, home, and timelines', () => {
		runtime.concrntState.profiles = [{ id: 'main', name: 'm', visibility: 'public' }, { id: 'club', name: 'c', visibility: 'public' }] as never;
		(composer.concrntSelectedList as Ref<unknown>).value = { uri: 'l1', defaultProfile: 'club', defaultPostHome: false, defaultPostTimelines: ['t1'] };
		expect(setup().form.target.value).toEqual({ profile: 'club', postHome: false, destinations: ['t1'] });
	});

	test('without a list it is the home of the settings profile', () => {
		runtime.concrntState.settings.profile = 'main';
		expect(setup().form.target.value).toEqual({ profile: 'main', postHome: true, destinations: [] });
	});

	test('a list default that is not one of the account\'s profiles falls back to the settings profile', () => {
		runtime.concrntState.profiles = [{ id: 'main', name: 'm', visibility: 'public' }] as never;
		(composer.concrntSelectedList as Ref<unknown>).value = { uri: 'l1', defaultProfile: 'gone', defaultPostHome: true, defaultPostTimelines: [] };
		expect(setup().form.target.value.profile).toBe('main');
	});
});

describe('plan, notices and blocking', () => {
	test('no home and no timeline: blocked with no destination, and nothing is started', () => {
		const { form } = setup();
		form.crosspost.value = true;
		form.chooseTarget({ profile: 'main', postHome: false, destinations: [] });
		expect(form.noDestination.value).toBe(true);
		expect(form.blocked.value).toBe(true);
		expect(form.snapshot(baseSource())).toBeNull();
		expect(copy.noDestination).toBe('投稿先が選択されていません');
	});

	test('a content warning blocks the badge and gives the skip reason', async () => {
		const { form, source } = setup();
		form.crosspost.value = true;
		expect(form.blocked.value).toBe(false);
		source.value = { ...baseSource(), cw: 'ねむい' };
		await nextTick();
		expect(form.blocked.value).toBe(true);
		expect(form.plan.value).toEqual({ send: false, skip: 'cw' });
		expect(copy.skipped).toBe('このノートはコンカレントに同時投稿しません');
		expect(form.snapshot({ ...baseSource(), cw: 'ねむい' })).toBeNull();
	});

	test('offline when the connection is not established', () => {
		const { form } = setup();
		form.crosspost.value = true;
		expect(form.offline.value).toBe(false);
		runtime.concrntState.status = 'offline';
		expect(form.offline.value).toBe(true);
	});

	test('custom emoji are reported as a warning only when the name is a custom emoji', () => {
		mocks.emojis.add('hata_sunrise');
		const { form } = setup({ source: ref({ ...baseSource(), text: ':hata_sunrise: おはよう' }) });
		form.crosspost.value = true;
		expect(form.plan.value).toMatchObject({ send: true, warnings: [{ kind: 'customEmoji', example: ':hata_sunrise:' }] });
	});

	test('the destination list is loaded once the cross-post is switched on', async () => {
		(composer.concrntListState as { ready: boolean }).ready = false;
		const { form } = setup();
		expect(mocks.refresh).not.toHaveBeenCalled();
		form.crosspost.value = true;
		await nextTick();
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
		(composer.concrntListState as { ready: boolean }).ready = true;
	});
});

describe('start', () => {
	test('hands the created note, the plan and a copy of the target to the queue exactly once', () => {
		const { form } = setup();
		form.crosspost.value = true;
		form.chooseTarget({ profile: 'main', postHome: true, destinations: ['t1'] });
		const prepared = form.snapshot(baseSource())!;
		expect(prepared).not.toBeNull();
		form.start(note, prepared);
		expect(mocks.start).toHaveBeenCalledTimes(1);
		expect(mocks.start).toHaveBeenCalledWith(note, prepared.plan, { profile: 'main', postHome: true, destinations: ['t1'] });
		// 送ったあとに選びを変えても、送った中身は変わらない。
		form.chooseTarget({ profile: 'main', postHome: false, destinations: [] });
		expect(prepared.target).toEqual({ profile: 'main', postHome: true, destinations: ['t1'] });
	});

	test('a failing start never throws into the post flow', async () => {
		mocks.start.mockRejectedValueOnce(new Error('boom') as never);
		const { form } = setup();
		form.crosspost.value = true;
		const prepared = form.snapshot(baseSource())!;
		expect(() => form.start(note, prepared)).not.toThrow();
		await Promise.resolve();
	});

	test('nothing to start when the switch is off', () => {
		const { form } = setup();
		expect(form.snapshot(baseSource())).toBeNull();
	});
});

describe('MkPostForm.vue wiring', () => {
	const vue = readFileSync(resolve(process.cwd(), 'src/components/MkPostForm.vue'), 'utf8');
	const post = vue.slice(vue.indexOf('async function post('), vue.indexOf('function announcePosted('));

	test('every changed place carries the fork comment', () => {
		expect(vue.match(/旗鯖fork: コンカレへの同時投稿/g)!.length).toBeGreaterThanOrEqual(8);
	});

	test('the menu adds the items after the delivery target control', () => {
		const delivery = vue.indexOf('toggleDeliveryTargets();');
		const items = vue.indexOf('concrntCrosspost.menuItems(', delivery);
		const autoRenote = vue.indexOf("text: i18n.ts._autoRenote.set", delivery);
		expect(items).toBeGreaterThan(delivery);
		expect(items).toBeLessThan(autoRenote);
	});

	test('the badge sits right after the visibility button, only while on, and toggles on click, opens the picker on long press and context menu', () => {
		const visibility = vue.indexOf('data-concrnt-crosspost-badge');
		const federation = vue.indexOf('i18n.ts._visibility.disableFederation');
		expect(vue.indexOf("$style.visibility]\" disabled")).toBeLessThan(visibility);
		expect(visibility).toBeLessThan(federation);
		expect(vue).toContain('v-if="concrntCrosspost.on.value" ref="concrntBadgeButton"');
		expect(vue).toContain('@contextmenu.prevent="concrntCrosspost.openPicker(concrntBadgeButton)"');
		expect(vue).toContain('usePostLongPress(anchor => { concrntCrosspost.openPicker(anchor); }, { markTip: false })');
		expect(vue).toContain('concrntCrosspost.toggle()');
		expect(vue).toContain(':data-blocked="concrntCrosspost.blocked.value || undefined"');
	});

	test('the CTL badge long press does not mark the submit button tip as seen', async () => {
		expect(vue).toContain('{ markTip: false }');
		vi.useFakeTimers();
		const tip = await import('@/utility/hata-post-submit.js');
		const press = (markTip?: boolean) => {
			const opened = vi.fn();
			const handlers = tip.usePostLongPress(opened, markTip === undefined ? {} : { markTip });
			handlers.onPointerDown({ button: 0, clientX: 1, clientY: 1, currentTarget: window.document.createElement('button') } as unknown as PointerEvent);
			vi.advanceTimersByTime(tip.POST_LONG_PRESS_MS + 10);
			expect(opened).toHaveBeenCalledTimes(1);
		};
		tip.postLongPressTipSeen.value = false;
		press(false);
		expect(tip.postLongPressTipSeen.value).toBe(false);
		press(); // 投稿ボタンの長押しは、これまでどおり案内を閉じる
		expect(tip.postLongPressTipSeen.value).toBe(true);
		vi.useRealTimers();
	});

	test('clear() resets the cross-post state', () => {
		expect(vue.slice(vue.indexOf('function clear('), vue.indexOf('function onKeydown'))).toContain('concrntCrosspost.reset()');
	});

	test('the notice sits under the text', () => {
		expect(vue.indexOf('<ConcrntCrosspostNotice')).toBeGreaterThan(vue.indexOf('<MkEmojiWordSuggestHost'));
		expect(vue.indexOf('<ConcrntCrosspostNotice')).toBeLessThan(vue.indexOf('<XPostFormAttaches'));
	});

	test('a scheduled deletion is passed to the plan, both while typing and from the final post data', () => {
		expect(vue).toContain('scheduledDelete: scheduledDeleteAt.value != null,');
		expect(post).toContain('scheduledDelete: !!(postData.scheduledDelete?.deleteAt || postData.scheduledDelete?.deleteAfter),');
	});

	test('it is not for edits, external accounts, other accounts, or mock forms', () => {
		expect(vue).toContain('eligible: () => !props.updateMode && !props.mock && !useExternalAccount.value && postAccount.value == null');
		expect(post).toContain('const submittedCrosspost = props.updateMode ? null :');
	});

	test('an edit of a note that has a copy says the Concrnt post is not edited (one lookup, only when editing)', () => {
		expect(vue).toContain('<p v-if="concrntEditNotice"');
		expect(vue).toContain('i18n.ts._hata._concrnt._copyDelete.editNotice');
		expect(vue).toContain("if (props.updateMode && props.initialNote && !props.mock) {");
		expect(vue).toContain('module.findConcrntCopy(editingNoteId)');
		expect(vue.indexOf('data-concrnt-edit-notice')).toBeGreaterThan(vue.indexOf('<MkEmojiWordSuggestHost'));
		expect(vue.indexOf('data-concrnt-edit-notice')).toBeLessThan(vue.indexOf('<XPostFormAttaches'));
		expect(i18n.ts._hata._concrnt._copyDelete.editNotice).toBe('コンカレントに同時投稿した投稿は編集されません');
	});

	test('the plan is fixed from the final post data before sending, and started once after notes/create succeeds', () => {
		const snapshot = post.indexOf('concrntCrosspost.snapshot(');
		const request = post.indexOf("misskeyApi('notes/create'");
		const start = post.indexOf('concrntCrosspost.start(createdNote, submittedCrosspost)');
		expect(snapshot).toBeGreaterThan(post.indexOf('postData = await interruptor.handler'));
		expect(snapshot).toBeLessThan(request);
		expect(start).toBeGreaterThan(request);
		expect(post.match(/concrntCrosspost\.start\(/g)!.length).toBe(1);
		// 作れたノートがあるときだけ。投稿の完了の知らせ（announcePosted）を待たせない・止めない。
		expect(post).toContain('if (createdNote && submittedCrosspost) concrntCrosspost.start(createdNote, submittedCrosspost);');
		expect(post.indexOf('await concrntCrosspost')).toBe(-1);
		expect(start).toBeLessThan(post.indexOf('announcePosted(createdNote)'));
		// トーストは待ちの仕組みが出すので、フォームでは出さない。
		expect(post).not.toMatch(/toast\([^)]*crosspost/i);
	});
});
