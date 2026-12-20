/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, nextTick } from 'vue';
import { expect, onTestFinished, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
	me: null as { email: string | null; emailVerified: boolean } | null,
	enableEmail: true,
	/** この端末の自動バックアップ（有効か）と、案内を出すか */
	backupOn: { value: true },
	suggest: { value: false },
	enableAutoBackup: vi.fn(async () => undefined),
	set: vi.fn(),
	moved: { value: false },
	autoMoveEnabled: false,
	autoMoveFailed: { value: false },
	autoMovePending: { value: false },
	retryAutoMove: vi.fn(async () => false),
}));

vi.mock('@/i.js', () => ({ get $i() { return state.me; } }));
vi.mock('@/instance.js', () => ({ instance: { get enableEmail() { return state.enableEmail; } } }));
vi.mock('@/settings/catalog.js', () => ({ settingCategories: [] }));
vi.mock('@/preferences/utility.js', () => ({ enableAutoBackup: state.enableAutoBackup }));
vi.mock('@/store.js', async () => {
	const { ref } = await import('vue');
	state.backupOn = ref(true);
	state.suggest = ref(false);
	return {
		store: {
			r: { enablePreferencesAutoCloudBackup: state.backupOn, showPreferencesAutoCloudBackupSuggestion: state.suggest },
			set: (key: string, value: unknown) => {
				state.set(key, value);
				if (key === 'showPreferencesAutoCloudBackupSuggestion') state.suggest.value = value as boolean;
			},
		},
	};
});
vi.mock('@/theme/theme-moved.js', async () => {
	const { ref } = await import('vue');
	state.moved = ref(false);
	return { themeMoved: state.moved };
});
vi.mock('@/theme/theme-move-version.js', () => ({
	get THEME_AUTO_MOVE_ENABLED() { return state.autoMoveEnabled; },
	THEME_AUTO_MOVE_VERSION: '14.3',
}));
vi.mock('@/theme/theme-auto-move.js', async () => {
	const { ref } = await import('vue');
	state.autoMoveFailed = ref(false);
	state.autoMovePending = ref(false);
	return {
		themeAutoMoveFailed: state.autoMoveFailed,
		themeAutoMovePending: state.autoMovePending,
		retryAutoThemeMove: state.retryAutoMove,
	};
});
vi.mock('./HubHatabo.vue', () => ({ default: { render: () => null } }));
vi.mock('./HubHeading.vue', () => ({ default: { render: () => null } }));
vi.mock('./HubRecent.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: { home: Boolean }, emits: ['select'], render(this: { home?: boolean; $emit: (event: string, def: unknown) => void }) { return h('section', { 'data-hub-recent': '', 'data-home': String(this.home === true), onClick: () => this.$emit('select', { key: 'imgNewTab' }) }); } } };
});
vi.mock('./HubQuick.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: { short: Boolean, wide: Boolean }, render(this: { short?: boolean; wide?: boolean }) { return h('section', { 'data-hub-quick': '', 'data-short': String(this.short === true), 'data-wide': String(this.wide === true) }); } } };
});
vi.mock('./hub-route.js', () => ({ hubPath: (...parts: string[]) => parts.join('/') }));

const { default: HubHome } = await import('./HubHome.vue');

/** backup: on は有効、suggest は無効で案内を出す、skipped は無効でスキップ済み */
function mount(me: typeof state.me, enableEmail = true, backup: 'on' | 'suggest' | 'skipped' = 'on', moved = true) {
	Object.assign(state, { me, enableEmail });
	state.moved.value = moved;
	state.backupOn.value = backup === 'on';
	state.suggest.value = backup === 'suggest';
	const onGo = vi.fn();
	const root = window.document.createElement('div');
	const app = createApp(HubHome, { onGo });
	app.mount(root);
	onTestFinished(() => app.unmount());
	return {
		onGo,
		root,
		notice: root.querySelector<HTMLButtonElement>('[data-hub-notice]'),
		notices: () => root.querySelectorAll('[data-hub-notice]'),
	};
}

test.each([
	['未設定', { email: null, emailVerified: false }],
	['未確認', { email: 'a@example.test', emailVerified: false }],
])('メールアドレスが%sなら案内を出し、押すとメールアドレスのパネルへ移る', async (_name, me) => {
	const { notice, onGo } = mount(me);
	await new Promise(resolve => window.setTimeout(resolve, 3));
	notice!.click();
	expect(onGo.mock.calls).toEqual([['account/security/email']]);
});

test('確認済みのアドレスがあるか、メールを使えないサーバーなら、案内を出さない', () => {
	expect(mount({ email: 'a@example.test', emailVerified: true }).notice).toBeNull();
	expect(mount({ email: null, emailVerified: false }, false).notice).toBeNull();
});

test('メールが無く、自動バックアップも無効なら、案内の帯が 2 つ並ぶ。スキップすると 1 つになり、この端末では戻らない', async () => {
	const { notices, root } = mount({ email: null, emailVerified: false }, true, 'suggest');
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['email', 'backup']);
	root.querySelector<HTMLButtonElement>('[data-backup-skip]')!.click();
	await nextTick();
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['email']);
	expect(state.set).toHaveBeenCalledWith('showPreferencesAutoCloudBackupSuggestion', false);
});

test('自動バックアップの案内の「有効にする」は、名前を確かめてオンにする処理を呼ぶ。有効か、スキップ済みなら出さない', () => {
	const { root } = mount({ email: 'a@example.test', emailVerified: true }, true, 'suggest');
	root.querySelector<HTMLButtonElement>('[data-backup-enable]')!.click();
	expect(state.enableAutoBackup).toHaveBeenCalledOnce();
	expect(mount({ email: 'a@example.test', emailVerified: true }).notices()).toHaveLength(0);
	expect(mount({ email: 'a@example.test', emailVerified: true }, true, 'skipped').notices()).toHaveLength(0);
});

test('theme notice follows the mock: a filled calendar tile, a heading, an icon-only fold, and check or cross marks', async () => {
	const { root } = mount({ email: 'a@example.test', emailVerified: true }, true, 'on', false);
	const notice = root.querySelector<HTMLElement>('[data-hub-notice="theme"]')!;
	expect(notice.querySelector('[data-notice-icon] .ti-calendar-event')).not.toBeNull();
	expect(notice.querySelector('h2')!.textContent).toBe('テーマの統合がまもなく実施されます');
	const fold = notice.querySelector<HTMLButtonElement>('[data-notice-fold]')!;
	expect(fold.textContent!.trim()).toBe('');
	expect(fold.getAttribute('aria-label')).toBe('小さく表示');
	expect(fold.querySelector('i')!.className).toBe('ti ti-chevron-up');
	const items = [...notice.querySelectorAll<HTMLElement>('[data-move-compare] li')];
	expect(items.map(li => [li.firstElementChild!.className, li.dataset.kept])).toEqual([
		['ti ti-check', 'true'], ['ti ti-check', 'true'], ['ti ti-check', 'true'],
		['ti ti-check', 'true'], ['ti ti-x', 'false'], ['ti ti-x', 'false'],
	]);
	// 引き継がれるかは、印のほかに読み上げの字でも伝える
	expect(items[4].textContent).toContain('追加したテーマ');
	expect(items[4].textContent).toContain('引き継がれません');
	fold.click();
	await nextTick();
	expect(fold.getAttribute('aria-label')).toBe('詳細を表示');
	// 小さくしたことは端末に残るので、次の試しのために戻す
	window.localStorage.removeItem('themeMoveNoticeFolded');
});

test('the two plans stay side by side on a phone too, as in the mock', async () => {
	const { readFileSync } = await import('node:fs');
	const { resolve } = await import('node:path');
	const source = readFileSync(resolve(process.cwd(), 'src/pages/settings-hub/HubHome.vue'), 'utf8');
	expect(source).not.toMatch(/\.compare \{\s*grid-template-columns: minmax\(0, 1fr\);/);
});

test('theme notice until moved', async () => {
	const me = { email: 'a@example.test', emailVerified: true };
	const { notices, root, onGo } = mount(me, true, 'on', false);
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['theme']);
	const notice = root.querySelector<HTMLElement>('[data-hub-notice="theme"]')!;
	expect(notice.textContent).toContain('テーマの統合がまもなく実施されます');
	expect(notice.textContent).toContain('バージョン 14.3 で自動的に統合される予定です。');
	// 詳しくは、今すぐと 14.3 の自動統合で、何が引き継がれるかを比べる
	expect(notice.querySelectorAll('[data-move-compare] > section')).toHaveLength(2);
	notice.querySelector<HTMLButtonElement>('[data-move-begin]')!.click();
	expect(onGo.mock.calls).toEqual([['look/theme/themeMove']]);
	// 小さくしたまま、この端末に残る。消すことはできない
	const fold = notice.querySelector<HTMLButtonElement>('[data-notice-fold]')!;
	expect(fold.getAttribute('aria-expanded')).toBe('true');
	fold.click();
	await nextTick();
	expect(fold.getAttribute('aria-expanded')).toBe('false');
	expect(notice.querySelector('[data-move-compare]')).toBeNull();
	expect(mount(me, true, 'on', false).root.querySelector('[data-hub-notice="theme"] [data-move-compare]')).toBeNull();
	window.localStorage.clear();
	state.moved.value = true;
	await nextTick();
	expect(root.querySelector('[data-hub-notice="theme"]')).toBeNull();
	expect(mount(null, true, 'on', false).notices()).toHaveLength(0);
});

test('案内の帯は、メール・自動バックアップ・テーマの統合の 3 つまで', () => {
	const { notices } = mount({ email: null, emailVerified: false }, true, 'suggest', false);
	expect([...notices()].map(el => (el as HTMLElement).dataset.hubNotice)).toEqual(['email', 'backup', 'theme']);
});

test('自動統合が有効なとき、失敗した人にだけ失敗案内と再試行を出し、比較表や未来形は出さない', async () => {
	state.autoMoveEnabled = true;
	state.autoMoveFailed.value = false;
	state.retryAutoMove.mockClear();
	const me = { email: 'a@example.test', emailVerified: true };

	// 実行中・保留中（失敗していない）は何も出さない
	const pending = mount(me, true, 'on', false);
	expect(pending.root.querySelector('[data-hub-notice="theme"]')).toBeNull();
	expect(pending.root.querySelector('[data-hub-notice="theme-failed"]')).toBeNull();

	// 失敗時だけ失敗案内と「もう一度試す」「手動で引き継ぐ」を出す
	state.autoMoveFailed.value = true;
	const failed = mount(me, true, 'on', false);
	const notice = failed.root.querySelector<HTMLElement>('[data-hub-notice="theme-failed"]')!;
	const quick = failed.root.querySelector<HTMLElement>('[data-hub-quick]')!;
	expect(notice).not.toBeNull();
	expect(notice.parentElement).toBe(quick.parentElement);
	expect(quick.dataset.wide).toBe('false');
	expect(notice.textContent).toContain('テーマの自動統合を完了できませんでした');
	expect(notice.querySelector('[data-move-compare]')).toBeNull();
	notice.querySelector<HTMLButtonElement>('[data-auto-move-retry]')!.click();
	expect(state.retryAutoMove).toHaveBeenCalledOnce();
	notice.querySelector<HTMLButtonElement>('[data-auto-move-manual]')!.click();
	expect(failed.onGo.mock.calls).toEqual([['look/theme/themeMove']]);

	state.autoMoveEnabled = false;
	state.autoMoveFailed.value = false;
});

test('quick toggles sit under the notices and above the categories, four on a phone', () => {
	const { root } = mount({ email: null, emailVerified: false }, true, 'suggest');
	const order = [...root.querySelectorAll('[data-hub-notice], [data-hub-quick]')].map(el => (el as HTMLElement).dataset.hubNotice ?? 'quick');
	expect(order).toEqual(['email', 'backup', 'quick']);
	expect(root.querySelector<HTMLElement>('[data-hub-quick]')!.dataset.short).toBe('true');
});

test('recent settings sit beside the quick toggles and open the item', () => {
	const onSelect = vi.fn();
	const root = window.document.createElement('div');
	const app = createApp(HubHome, { onSelect });
	app.mount(root);
	onTestFinished(() => app.unmount());
	const recent = root.querySelector<HTMLElement>('[data-hub-recent]')!;
	expect(recent.dataset.home).toBe('true');
	expect(recent.parentElement).toBe(root.querySelector('[data-hub-quick]')!.parentElement);
	recent.click();
	expect(onSelect.mock.calls).toEqual([[{ key: 'imgNewTab' }]]);
});

test('theme notice sits beside the quick toggles, and quick toggles fill the row once moved', async () => {
	const me = { email: 'a@example.test', emailVerified: true };
	const { root } = mount(me, true, 'on', false);
	const theme = root.querySelector<HTMLElement>('[data-hub-notice="theme"]')!;
	const quick = root.querySelector<HTMLElement>('[data-hub-quick]')!;
	expect(theme.parentElement).toBe(quick.parentElement);
	expect(quick.dataset.wide).toBe('false');
	state.moved.value = true;
	await nextTick();
	expect(root.querySelector('[data-hub-notice="theme"]')).toBeNull();
	expect(quick.dataset.wide).toBe('true');
	expect(mount(null, true, 'on', false).root.querySelector<HTMLElement>('[data-hub-quick]')!.dataset.wide).toBe('true');
});
