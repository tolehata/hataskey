/* SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/os.js', () => ({ popup: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/components/hataskey3/hk3-composer-menu.js', () => ({ captureHk3ComposerMenu: vi.fn() }));
vi.mock('@/utility/hatady.js', () => ({ HY_BANNER_PRESETS: [], hyBookmarkColor: () => '' }));
vi.mock('@/utility/hatady-ui.js', () => ({
	hatadyDuration: () => '30分', hatadyNotify: vi.fn(), HATADY_RECORD_TAGS: [], HATADY_ACTIVITY_CHOICES: [],
}));
vi.mock('@/utility/hatady-prefs.js', async () => ({
	hatadyTheme: (await import('vue')).ref('paper'), hatadyTzOffset: () => 540,
}));
vi.mock('@/i18n.js', async () => {
	const { createTestHataskI18n } = await import('@/utility/hatask-test-i18n.js');
	return { i18n: createTestHataskI18n() };
});
vi.mock('@/components/HyDialog.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({
		props: { title: String },
		setup(props, { slots }) { return () => render('section', { 'data-dialog': props.title }, slots.default?.()); },
	}) };
});
vi.mock('@/components/HatadyActivityCard.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ props: { activity: Object }, setup: props => () => render('div', { 'data-old-record': props.activity?.id }) }) };
});
vi.mock('@/components/hatady/HatadyLookActivityCard.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ props: { activity: Object, showAuthor: Boolean }, setup: props => () => render('div', { 'data-look-record': props.activity?.id, 'data-show-author': String(props.showAuthor) }) }) };
});
vi.mock('@/components/HatadyProfileDesign.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HyBookCover.vue', async () => {
	const { defineComponent, h: render } = await import('vue');
	return { default: defineComponent({ props: { title: String, width: Number }, setup: props => () => render('span', { 'data-cover': props.title, 'data-width': props.width }) }) };
});
vi.mock('@/components/HyMediaCover.vue', () => ({ default: { render: () => null } }));
import HatadyProfile from './HatadyProfile.vue';
import { HATA_GOES_THEME } from '@/utility/hatagoes-context.js';

const cleanups: Array<() => void> = [];
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); });

async function settle() {
	for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); }
}

const now = new Date().toISOString();

async function mount(look: boolean, design: Record<string, unknown> = {}, scheme?: 'light' | 'dark') {
	const profile = {
		user: { id: 'viewer', username: 'aoi', name: 'あおい', description: '数学と読書を少しずつ' }, isMe: true,
		activities: [{ id: 'a1', type: 'study', occurredAt: now, visibility: 'public', isMine: true, study: { id: 'l1', title: '回帰分析の例題' } }],
		books: [{ id: 'b1', title: 'やさしい統計入門', status: 'reading' }],
		followingCount: 12, followersCount: 18, totalSeconds: 3600, logCount: 4, recordedDays: 3,
		design,
	};
	fixture.api.mockReset().mockImplementation(async (endpoint: string) => endpoint === 'hata/hatady/users/show' ? profile : []);
	const host = window.document.createElement('div');
	const actions = window.document.createElement('div');
	window.document.body.append(host, actions);
	const app = createApp({ render: () => h(HatadyProfile, { inline: true, active: true, headerActionsTarget: actions, look }) });
	if (scheme) app.provide(HATA_GOES_THEME, { value: { className: 'hatady-scope', hatadyTheme: 'look', style: { 'color-scheme': scheme } } } as never);
	app.component('MkAvatar', { render: () => h('span', { 'data-avatar': '' }) });
	app.component('MkUserName', { props: ['user'], render(this: { user: { name: string } }) { return h('span', this.user.name); } });
	app.mount(host);
	cleanups.push(() => { app.unmount(); host.remove(); actions.remove(); });
	await settle();
	return { host, actions };
}

// 旗鯖fork(2026-11-27 段階8g-6): スマホの Hatady の じぶん（キャンバス HatadyMobile の me.open）。データと動きは今の「じぶん」のまま、見た目だけボードの形
describe('Hatady profile look (phone)', () => {
	test('marks the surface, shows the handle under the name and gives each section heading an icon box', async () => {
		const { host, actions } = await mount(true);
		const surface = host.querySelector<HTMLElement>('[data-hatady-theme]')!;
		expect(surface.hasAttribute('data-look')).toBe(true);
		const card = host.querySelector<HTMLElement>('header')!;
		expect(card.textContent).toContain('あおい');
		expect(card.querySelector('[data-handle]')?.textContent).toBe('@aoi');
		const headings = Array.from(host.querySelectorAll('section[data-section] > h3'));
		expect(headings.length).toBeGreaterThan(0);
		for (const heading of headings) expect(heading.querySelector('[data-section-icon]')).not.toBeNull();
		// デザインを編集は見出しの右の置き場（44px の丸にするための印）
		expect(actions.querySelector('button[data-look]')).not.toBeNull();
	});

	test('the recent records use the new activity card and the week keeps only the weekday, date and count', async () => {
		const { host } = await mount(true);
		expect(host.querySelector('[data-look-record="a1"]')).not.toBeNull();
		expect(host.querySelector('[data-old-record]')).toBeNull();
		expect(host.querySelector('[data-section="stats"] button i')).toBeNull();
		// 本の表紙は 320px の画面で3列に収まる幅
		expect(host.querySelector('[data-cover="やさしい統計入門"]')?.getAttribute('data-width')).toBe('80');
	});

	test('the profile design still colours the look (theme default is the Hatask accent)', async () => {
		const plain = await mount(true);
		expect(plain.host.querySelector<HTMLElement>('[data-hatady-theme]')!.getAttribute('style')).toContain('--profile-accent: var(--hl-accent)');
		cleanups.splice(0).forEach(cleanup => cleanup());
		const leaf = await mount(true, { palette: 'leaf' });
		expect(leaf.host.querySelector<HTMLElement>('[data-hatady-theme]')!.getAttribute('style')).toContain('--profile-accent: #326946');
		// 暗いテーマ（シェルの color-scheme）では、デザインの色も暗い背景向けの明るい版
		cleanups.splice(0).forEach(cleanup => cleanup());
		const dark = await mount(true, { palette: 'leaf' }, 'dark');
		expect(dark.host.querySelector<HTMLElement>('[data-hatady-theme]')!.getAttribute('style')).toContain('--profile-accent: #a9d8bd');
	});

	test('without look (PC and outside the shell) the profile stays as it is', async () => {
		const { host, actions } = await mount(false);
		expect(host.querySelector('[data-hatady-theme]')!.hasAttribute('data-look')).toBe(false);
		expect(host.querySelector('[data-handle]')).toBeNull();
		expect(host.querySelector('[data-section-icon]')).toBeNull();
		expect(host.querySelector('[data-old-record="a1"]')).not.toBeNull();
		expect(host.querySelector('[data-look-record]')).toBeNull();
		expect(host.querySelector('[data-cover="やさしい統計入門"]')?.getAttribute('data-width')).toBe('86');
		expect(actions.querySelector('button[data-look]')).toBeNull();
		expect(host.querySelector<HTMLElement>('[data-hatady-theme]')!.getAttribute('style')).toContain('--profile-accent: var(--hy-accent)');
	});

	// 2026-11-27 16:45 の実機（390px）：アイコンが名前の横ではなく、下の「もっと見る」の横（行の下端）に出た。
	// ボードどおり、アイコン（カバーに重なる）・名前とハンドル・編集を1行に、自己紹介はその下に全幅で（grid に組み直す）
	test('the name card puts the avatar beside the name (overlapping the cover) and the biography below at full width', () => {
		const source = readFileSync(resolve(process.cwd(), 'src/components/HatadyProfile.vue'), 'utf8');
		expect(source).toContain('.surface[data-look] .identityRow > div { display: contents; }');
		expect(source).toMatch(/\.surface\[data-look\] \.identityRow \{[^}]*display: grid;[^}]*grid-template-columns: 68px minmax\(0, 1fr\) auto;/u);
		expect(source).toMatch(/\.surface\[data-look\] \.profileAvatar \{[^}]*grid-row: 1 \/ span 2;[^}]*margin-top: -32px;/u);
		expect(source).toMatch(/\.surface\[data-look\] \.biography \{[^}]*grid-column: 1 \/ -1;/u);
		expect(source).not.toMatch(/\.surface\[data-look\] \.identityRow \{[^}]*align-items: flex-end;/u);
	});
});
