/* SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import type { HataGoesBridge } from '@/utility/hatagoes-context.js';

const fixture = vi.hoisted(() => ({ api: vi.fn(), popup: vi.fn(), changed: vi.fn(), reload: vi.fn(async () => {}), staff: true, projects: [] as Record<string, unknown>[] }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn(), pushByPath: vi.fn(), replace: vi.fn(), replaceByPath: vi.fn() }) }));
vi.mock('@/utility/hatafeed-tutorial-launcher.js', () => ({ showHataFeedTutorial: vi.fn(async () => vi.fn()) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: { id: 'viewer' }, iAmModerator: false }));
vi.mock('@/preferences.js', async () => ({ prefer: { r: { animation: (await import('vue')).ref(false) } } }));
vi.mock('@/utility/hatafeed-scope.js', async () => {
	const { ref: r } = await import('vue');
	return { useHataFeedScope: () => ({ theme: r('day'), light: r(true), attrs: r({ 'data-hatady-theme': 'look', style: {} }) }) };
});
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: fixture.api }));
vi.mock('@/os.js', () => ({ popup: vi.fn(), popupMenu: vi.fn(), toast: vi.fn(), alert: vi.fn() }));
vi.mock('@/utility/hatagoes-popup.js', () => ({ useHataGoesPopup: () => fixture.popup }));
vi.mock('@/utility/hatafeed.js', async () => ({ hataFeedUnreadCount: (await import('vue')).ref(0), creatableCategoryKeys: [] }));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/components/HataFeedRoadmapWizard.vue', () => ({ default: { name: 'HataFeedRoadmapWizard', template: '<div/>' } }));
for (const name of ['HataFeedLookHome', 'HataFeedLookIssues', 'HataFeedLookIssueDetail', 'HataFeedLookBeta', 'HataFeedIssueAdmin', 'HataFeedEmojiDesk', 'HataFeedEmojiRequestDialog', 'HataFeedEmojiChangeDialog']) vi.doMock(`@/components/hatafeed/${name}.vue`, () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/hatafeed/HataFeedLookRoadmap.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return { default: defineComponent({ props: ['projectId', 'canAdd'], emits: ['add'], setup: (props, { emit, expose }) => { expose({ reload: fixture.reload }); return () => hh('div', { 'data-roadmap': props.projectId ?? '', 'data-can-add': String(props.canAdd) }, [hh('button', { onClick: () => emit('add') })]); } }) };
});
vi.mock('@/components/hatafeed/HataFeedMobile.vue', async () => {
	const { defineComponent, h: hh } = await import('vue');
	return { default: defineComponent({ props: ['projectId', 'panel', 'canAddRoadmap'], emits: ['addRoadmap'], setup: (props, { emit, expose }) => { expose({ reload: fixture.reload }); return () => hh('div', { 'data-roadmap': props.panel === 'roadmap' ? props.projectId ?? '' : undefined, 'data-can-add': String(props.canAddRoadmap) }, [hh('button', { onClick: () => emit('addRoadmap') })]); } }) };
});
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeedProjectId, hataFeedTab } from '@/utility/hatafeed-ui.js';

const cleanups: (() => void)[] = [];

beforeEach(() => {
	fixture.staff = true;
	fixture.projects = [{ id: 'project-one', name: 'プロジェクト', isOfficial: false }];
	hataFeedProjectId.value = null;
	hataFeedTab.value = 'home';
	fixture.popup.mockReset().mockImplementation(() => ({ dispose: vi.fn() }));
	fixture.changed.mockReset();
	fixture.reload.mockReset().mockResolvedValue(undefined);
	fixture.api.mockReset().mockImplementation(async (endpoint: string) => {
		if (endpoint.endsWith('/available')) return { available: true, isStaff: fixture.staff };
		if (endpoint.endsWith('/projects')) return fixture.projects;
		if (endpoint.endsWith('/notifications')) return { unreadCount: 0 };
		if (endpoint.endsWith('/emoji-quota')) return { limit: 5, remaining: 5 };
		return [];
	});
	vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); vi.unstubAllGlobals(); hataFeedProjectId.value = null; hataFeedTab.value = 'home'; });

async function settle() { for (let i = 0; i < 16; i++) { await Promise.resolve(); await nextTick(); } }

async function mount(wide: boolean) {
	const { default: HataFeed } = await import('./hatafeed.vue');
	const target = window.document.createElement('div');
	window.document.body.append(target);
	let bridge: HataGoesBridge | undefined;
	const app = createApp({ render: () => h(HataFeed, { embedded: true, paneActive: true, requestedTab: 'roadmap' }) });
	app.provide(HATA_GOES_HOST, { active: ref(true), newLook: ref('night'), wide: ref(wide), windowed: ref(false), changed: fixture.changed, register: (_app: string, value: HataGoesBridge) => { bridge = value; return () => {}; } } as never);
	app.mount(target);
	cleanups.push(() => { app.unmount(); target.remove(); });
	await vi.waitFor(() => expect(target.querySelector('[data-roadmap]')).not.toBeNull());
	await settle();
	return { target, roadmap: () => target.querySelector<HTMLElement>('[data-roadmap]')!, bridge: () => bridge! };
}

describe('HataFeed のロードマップの「予定を追加」', () => {
	test.each([true, false])('PC %s：何度でも開けて、足したあとは読み直し、ホームにも知らせる', async wide => {
		const { roadmap } = await mount(wide);
		expect([roadmap().dataset.roadmap, roadmap().dataset.canAdd]).toEqual(['project-one', 'true']);
		for (let number = 1; number <= 2; number++) {
			roadmap().querySelector('button')!.click();
			await vi.waitFor(() => expect(fixture.popup).toHaveBeenCalledTimes(number));
			const [component, props, events] = fixture.popup.mock.calls[number - 1];
			expect(component.name).toBe('HataFeedRoadmapWizard');
			expect(props).toEqual({ projectId: 'project-one', isInitialProject: false });
			expect([fixture.changed.mock.calls.length, fixture.reload.mock.calls.length]).toEqual([number - 1, number - 1]);
			events.done();
			events.closed();
			await settle();
			expect([fixture.changed.mock.calls.length, fixture.reload.mock.calls.length]).toEqual([number, number]);
			expect(fixture.popup.mock.results[number - 1].value.dispose).toHaveBeenCalledOnce();
		}
	});

	test('＋メニューからも開く', async () => {
		const { bridge } = await mount(true);
		await bridge().create!('addRoadmap');
		expect(fixture.popup.mock.calls[0][0].name).toBe('HataFeedRoadmapWizard');
	});

	test.each([
		{ name: 'モデレーターでない人', staff: false, projects: 1 },
		{ name: 'プロジェクトが無いとき', staff: true, projects: 0 },
	])('$name は追加できない', async ({ staff, projects }) => {
		fixture.staff = staff;
		if (projects === 0) fixture.projects = [];
		const { roadmap, bridge } = await mount(true);
		expect(roadmap().dataset.canAdd).toBe('false');
		roadmap().querySelector('button')!.click();
		await bridge().create!('addRoadmap');
		await settle();
		expect(fixture.popup).not.toHaveBeenCalled();
	});
});
