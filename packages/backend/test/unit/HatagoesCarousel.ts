/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import {
	defaultHatagoesCarouselGreeting, defaultHatagoesCarouselSettings, defaultHatagoesSupportColumn, hatagoesCarouselNeedsSupporter, hatagoesCarouselProblem, HATAGOES_CAROUSEL_MAX_SLIDES, normalizeHatagoesCarousel,
	safeHatagoesCarouselUrl, visibleHatagoesCarousel,
} from '@/core/hatagoes-carousel.js';
import PublicShow, { meta as publicMeta } from '@/server/api/endpoints/hata/hatagoes/carousel/show.js';
import AdminShow, { meta as adminShowMeta } from '@/server/api/endpoints/admin/hatagoes/carousel/show.js';
import AdminUpdate, { meta as adminUpdateMeta } from '@/server/api/endpoints/admin/hatagoes/carousel/update.js';
import type { HatagoesCarouselConfig, HatagoesCarouselSlide } from '@/core/hatagoes-carousel.js';
import type { MetaService } from '@/core/MetaService.js';
import type { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';
import type { UsersRepository } from '@/models/_.js';
import { HatagoesCarousel1794800217102 } from '../../migration/1794800217102-hatagoes-carousel.js';

const me = { id: 'admin', host: null } as MiLocalUser;
const slide = (fields: Partial<HatagoesCarouselSlide> = {}): HatagoesCarouselSlide => ({
	id: 'a', on: true, kind: 'info', kicker: 'INFORMATION', title: 'メンテナンスします。', button: 'くわしく', link: '/announcements',
	bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: null, end: null, audience: 'all', userIds: [], ...fields,
});
/** 支援者の登録を引く先の代わり（supporters に入っている人だけが支援者） */
const usersRepository = (supporters: string[] = []) => {
	const findOne = vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, hataskSupporter: supporters.includes(where.id) }));
	return { findOne } as unknown as UsersRepository & { findOne: typeof findOne };
};
/** 何も保存していないときの設定 */
const defaultHatagoesCarousel = (): HatagoesCarouselConfig => ({ settings: defaultHatagoesCarouselSettings(), greeting: defaultHatagoesCarouselGreeting(), slides: [], apps: [], support: defaultHatagoesSupportColumn() });
const config = (slides: HatagoesCarouselSlide[] = [slide()]): HatagoesCarouselConfig => ({ ...defaultHatagoesCarousel(), slides });

function metaService(stored: unknown) {
	let value = stored;
	const update = vi.fn(async (data: { hatagoesCarousel?: unknown }) => { value = data.hatagoesCarousel; });
	return { service: { fetch: async () => ({ hatagoesCarousel: value }), update } as unknown as MetaService, update, stored: () => value };
}

describe('HataGoes carousel settings', () => {
	test('an empty column reads as the defaults (greeting only)', () => {
		expect(normalizeHatagoesCarousel({})).toEqual(defaultHatagoesCarousel());
		expect(normalizeHatagoesCarousel(null)).toEqual(defaultHatagoesCarousel());
		expect(defaultHatagoesCarousel().greeting).toMatchObject({ bg: 'tree', blur: 14, mascot: true });
		expect(defaultHatagoesCarousel().settings).toMatchObject({ interval: 8, transition: 'slide', auto: true });
	});

	test('broken slides are dropped and values are clamped', () => {
		const result = normalizeHatagoesCarousel({
			settings: { interval: 99, transition: 'spin', auto: 'yes' },
			greeting: { blur: -3, image: 'javascript:alert(1)', mascot: false },
			slides: [
				{ ...slide(), id: 'ok', link: 'javascript:alert(1)', blur: 30, start: '2026-11-20T00:00:00+09:00', end: '2026-11-19T00:00:00Z' },
				{ ...slide(), id: 'ok' },
				{ ...slide(), id: 'no title', title: '   ' },
				{ ...slide(), id: '../bad' },
				'nonsense',
			],
		});
		expect(result.settings).toMatchObject({ interval: 20, transition: 'slide', auto: true });
		expect(result.greeting).toMatchObject({ blur: 0, image: null, mascot: false });
		expect(result.slides.map(s => s.id)).toEqual(['ok']);
		expect(result.slides[0]).toMatchObject({ link: '', blur: 24, start: '2026-11-19T15:00:00.000Z', end: null });
		const many = normalizeHatagoesCarousel({ slides: Array.from({ length: 15 }, (_, i) => slide({ id: `s${i}` })) });
		expect(many.slides).toHaveLength(HATAGOES_CAROUSEL_MAX_SLIDES);
	});

	test('links and images: in-app paths and http(s) only', () => {
		for (const ok of ['', '/announcements', 'https://example.invalid/a', 'http://localhost:3000/x']) expect(safeHatagoesCarouselUrl(ok)).toBe(true);
		for (const bad of ['javascript:alert(1)', '//evil.invalid/', '/\\evil', 'data:text/html,x', 'notes']) expect(safeHatagoesCarouselUrl(bad)).toBe(false);
	});

	test('the update check catches what the schema cannot', () => {
		expect(hatagoesCarouselProblem(config())).toBeNull();
		expect(hatagoesCarouselProblem(config([slide(), slide()]))).toMatch('duplicate');
		expect(hatagoesCarouselProblem(config([slide({ link: 'javascript:alert(1)' })]))).toMatch('unsafe');
		expect(hatagoesCarouselProblem({ ...config(), greeting: { ...config().greeting, image: '//evil.invalid/a.png' } })).toMatch('unsafe');
		expect(hatagoesCarouselProblem(config([slide({ title: ' ' })]))).toMatch('empty');
		expect(hatagoesCarouselProblem(config([slide({ start: 'tomorrow' })]))).toMatch('time');
		expect(hatagoesCarouselProblem(config([slide({ start: '2026-11-20T00:00:00.000Z', end: '2026-11-20T00:00:00.000Z' })]))).toMatch('end before start');
	});

	test('users only get slides that are on, in their period, and meant for them', () => {
		const now = new Date('2026-11-16T03:00:00.000Z');
		const oldUser = new Date('2026-01-01T00:00:00.000Z');
		const newUser = new Date('2026-11-01T00:00:00.000Z');
		const all = config([
			slide({ id: 'shown' }),
			slide({ id: 'draft', on: false }),
			slide({ id: 'later', start: '2026-11-16T03:00:01.000Z' }),
			slide({ id: 'started', start: '2026-11-16T03:00:00.000Z' }),
			slide({ id: 'ended', end: '2026-11-16T03:00:00.000Z' }),
			slide({ id: 'ending', end: '2026-11-16T03:00:01.000Z' }),
			slide({ id: 'welcome', audience: 'new' }),
		]);
		expect(visibleHatagoesCarousel(all, now, oldUser).slides.map(s => s.id)).toEqual(['shown', 'started', 'ending']);
		expect(visibleHatagoesCarousel(all, now, newUser).slides.map(s => s.id)).toEqual(['shown', 'started', 'ending', 'welcome']);
		expect(visibleHatagoesCarousel(all, now, newUser).slides[0]).not.toHaveProperty('on');
		expect(visibleHatagoesCarousel(all, now, newUser).slides[0]).not.toHaveProperty('audience');
	});

	// 旗鯖fork(2026-11-29 利用者の指示): 見せる人の出し分け（新規・支援者・選んだ人たち、それぞれ「だけ」と「以外」）
	test('audiences: new or not, supporter or not, chosen users only or everyone but them', () => {
		const now = new Date('2026-11-16T03:00:00.000Z');
		const oldUser = new Date('2026-01-01T00:00:00.000Z');
		const newUser = new Date('2026-11-01T00:00:00.000Z');
		const all = config([
			slide({ id: 'all' }),
			slide({ id: 'new', audience: 'new' }), slide({ id: 'notNew', audience: 'notNew' }),
			slide({ id: 'supporter', audience: 'supporter' }), slide({ id: 'notSupporter', audience: 'notSupporter' }),
			slide({ id: 'users', audience: 'users', userIds: ['aoi', 'nagisa'] }), slide({ id: 'notUsers', audience: 'notUsers', userIds: ['aoi', 'nagisa'] }),
			// 見せる人が「全員」なら、残っている人の一覧は使わない
			slide({ id: 'kept', audience: 'all', userIds: ['aoi'] }),
		]);
		const ids = (registeredAt: Date, id: string, isSupporter: boolean) => visibleHatagoesCarousel(all, now, registeredAt, { id, isSupporter }).slides.map(s => s.id);
		expect(ids(oldUser, 'minato', false)).toEqual(['all', 'notNew', 'notSupporter', 'notUsers', 'kept']);
		expect(ids(newUser, 'minato', false)).toEqual(['all', 'new', 'notSupporter', 'notUsers', 'kept']);
		expect(ids(oldUser, 'minato', true)).toEqual(['all', 'notNew', 'supporter', 'notUsers', 'kept']);
		expect(ids(oldUser, 'aoi', false)).toEqual(['all', 'notNew', 'notSupporter', 'users', 'kept']);
		expect(ids(newUser, 'nagisa', true)).toEqual(['all', 'new', 'supporter', 'users', 'kept']);
		// 選んだ人たちの一覧は、利用者には渡さない
		expect(visibleHatagoesCarousel(all, now, oldUser, { id: 'aoi', isSupporter: false }).slides.find(s => s.id === 'users')).not.toHaveProperty('userIds');
		expect(hatagoesCarouselNeedsSupporter(all)).toBe(true);
		expect(hatagoesCarouselNeedsSupporter(config([slide({ audience: 'new' }), slide({ id: 'b', audience: 'supporter', on: false })]))).toBe(false);
	});

	test('chosen users: old saved slides have none, broken or repeated ids are dropped, and "only these users" needs someone', () => {
		const stored = { ...slide(), id: 'old' } as Partial<HatagoesCarouselSlide>;
		delete stored.userIds;
		expect(normalizeHatagoesCarousel({ slides: [stored] }).slides[0]).toMatchObject({ audience: 'all', userIds: [] });
		const messy = normalizeHatagoesCarousel({ slides: [{ ...slide(), audience: 'notUsers', userIds: ['aoi', 'aoi', '../x', 5, 'nagisa', ...Array.from({ length: 60 }, (_, i) => `u${i}`)] }] });
		expect(messy.slides[0].userIds.slice(0, 3)).toEqual(['aoi', 'nagisa', 'u0']);
		expect(messy.slides[0].userIds).toHaveLength(50);
		expect(normalizeHatagoesCarousel({ slides: [{ ...slide(), audience: 'everyone' }] }).slides[0].audience).toBe('all');
		expect(hatagoesCarouselProblem(config([slide({ audience: 'users', userIds: [] })]))).toBe('no users: a');
		expect(hatagoesCarouselProblem(config([slide({ audience: 'users', userIds: ['aoi'] })]))).toBeNull();
		// 「選んだ人たち以外」で誰も選んでいないのは、全員に見せるのと同じなので止めない
		expect(hatagoesCarouselProblem(config([slide({ audience: 'notUsers', userIds: [] })]))).toBeNull();
	});
});

describe('HataGoes carousel API', () => {
	test('admin endpoints are admin-only; the home endpoint needs a sign-in', () => {
		for (const meta of [adminShowMeta, adminUpdateMeta]) expect(meta).toMatchObject({ requireCredential: true, requireAdmin: true, secure: true });
		expect(adminShowMeta.kind).toBe('read:admin:meta');
		expect(adminUpdateMeta.kind).toBe('write:admin:meta');
		expect(publicMeta).toMatchObject({ requireCredential: true, kind: 'read:account' });
		expect(publicMeta).not.toHaveProperty('requireAdmin');
	});

	test('update saves the whole config; an invalid one is refused and nothing is written', async () => {
		const meta = metaService({});
		await expect(new AdminUpdate(meta.service).exec({ config: config([slide(), slide()]) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_HATAGOES_CAROUSEL' });
		await expect(new AdminUpdate(meta.service).exec({ config: { ...config(), extra: true } }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(new AdminUpdate(meta.service).exec({ config: config([slide({ blur: 25 })]) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		expect(meta.update).not.toHaveBeenCalled();
		const saved = await new AdminUpdate(meta.service).exec({ config: config([slide({ start: '2026-11-20T09:00:00+09:00' })]) }, me, null, null);
		expect(meta.update).toHaveBeenCalledTimes(1);
		expect(saved.slides[0].start).toBe('2026-11-20T00:00:00.000Z');
		expect(meta.stored()).toEqual(saved);
		expect(await new AdminShow(meta.service).exec({}, me, null, null)).toEqual(saved);
	});

	test('the home endpoint hides drafts and uses the registration date from the user id', async () => {
		const meta = metaService(config([slide({ id: 'shown' }), slide({ id: 'draft', on: false }), slide({ id: 'welcome', audience: 'new' })]));
		const ids = { parse: vi.fn(() => ({ date: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })) } as unknown as IdService;
		const result = await new PublicShow(meta.service, ids, usersRepository()).exec({}, { id: 'someone', host: null } as MiLocalUser, null, null);
		expect(ids.parse).toHaveBeenCalledWith('someone');
		expect(result.slides.map((s: { id: string }) => s.id)).toEqual(['shown']);
	});

	// 旗鯖fork(2026-11-29): 支援者・選んだ人たちの出し分け。支援者かどうかは、その出し分けがあるときだけ、いまの登録を調べる
	test('the home endpoint looks up the supporter flag only when a slide needs it, and filters by the signed-in user', async () => {
		const ids = { parse: vi.fn(() => ({ date: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })) } as unknown as IdService;
		const slides = [slide({ id: 'thanks', audience: 'supporter' }), slide({ id: 'ask', audience: 'notSupporter' }), slide({ id: 'hidden', audience: 'notUsers', userIds: ['aoi'] })];
		const users = usersRepository(['aoi']);
		const show = (id: string) => new PublicShow(metaService(config(slides)).service, ids, users).exec({}, { id, host: null } as MiLocalUser, null, null);
		expect((await show('aoi')).slides.map((s: { id: string }) => s.id)).toEqual(['thanks']);
		expect((await show('minato')).slides.map((s: { id: string }) => s.id)).toEqual(['ask', 'hidden']);
		expect(users.findOne).toHaveBeenCalledTimes(2);
		expect((await show('aoi')).slides[0]).not.toHaveProperty('userIds');

		const plain = usersRepository();
		await new PublicShow(metaService(config([slide({ id: 'welcome', audience: 'new' })])).service, ids, plain).exec({}, { id: 'aoi', host: null } as MiLocalUser, null, null);
		expect(plain.findOne).not.toHaveBeenCalled();
	});

	test('update keeps the chosen users, treats a missing list as empty, and refuses "only these users" with nobody', async () => {
		const meta = metaService({});
		const saved = await new AdminUpdate(meta.service).exec({ config: config([slide({ audience: 'notUsers', userIds: ['aoi', 'nagisa'] })]) }, me, null, null);
		expect(saved.slides[0]).toMatchObject({ audience: 'notUsers', userIds: ['aoi', 'nagisa'] });
		const { userIds: _userIds, ...withoutUsers } = slide({ id: 'old' });
		const legacy = await new AdminUpdate(meta.service).exec({ config: { ...config(), slides: [withoutUsers] } }, me, null, null);
		expect(legacy.slides[0].userIds).toEqual([]);
		await expect(new AdminUpdate(meta.service).exec({ config: config([slide({ audience: 'users' })]) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_HATAGOES_CAROUSEL' });
		await expect(new AdminUpdate(meta.service).exec({ config: config([slide({ audience: 'notUsers', userIds: ['../x'] })]) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(new AdminUpdate(meta.service).exec({ config: config([slide({ audience: 'everyone' as never })]) }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
	});

	// 旗鯖fork: Hatask 統合の段階④。同じ列に、Apps タブのカルーセルと統合ホームの支援の欄を持つ（マイグレーションは足さない）。
	test('the Apps carousel keeps known apps in order and drops broken or unknown ones', () => {
		const normalized = normalizeHatagoesCarousel({
			apps: [
				{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん、みんなのレシピから。', color: 'green', shape: 'circle' },
				{ id: 'x', app: 'hatask.unknown', text: '知らないアプリ', color: 'green', shape: 'circle' },
				{ id: 'e', app: 'hatask.earthquake', text: '', color: 'red', shape: 'triangle' },
				{ id: 'r', app: 'hatask.todo', text: '同じ id', color: 'blue', shape: 'wave' },
				{ id: 'q', app: 'hatask.earthquake', text: 'x'.repeat(120), color: 'pink', shape: 'star' },
			],
		});
		expect(normalized.apps).toEqual([
			{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん、みんなのレシピから。', color: 'green', shape: 'circle' },
			{ id: 'q', app: 'hatask.earthquake', text: 'x'.repeat(80), color: 'green', shape: 'circle' },
		]);
		expect(normalizeHatagoesCarousel({ apps: Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, app: 'hatask.todo', text: 't', color: 'ink', shape: 'wave' })) }).apps).toHaveLength(10);
	});

	test('the support column keeps outside community links only and defaults to hidden', () => {
		expect(defaultHatagoesCarousel().support).toEqual({ visible: false, community: [], showStatus: true, benefitsButton: true });
		const normalized = normalizeHatagoesCarousel({
			support: {
				visible: true, showStatus: false, benefitsButton: false,
				community: [
					{ label: ' Discord ', url: 'https://discord.gg/abc' },
					{ label: 'お知らせ', url: '/announcements' },
					{ label: '', url: 'https://example.com/' },
					{ label: 'js', url: 'javascript:alert(1)' },
					{ label: 'FANBOX', url: 'https://example.fanbox.cc/' },
				],
			},
		});
		expect(normalized.support).toEqual({ visible: true, showStatus: false, benefitsButton: false, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }, { label: 'FANBOX', url: 'https://example.fanbox.cc/' }] });
		const problem = (support: Partial<HatagoesCarouselConfig['support']>) => hatagoesCarouselProblem({ ...config(), support: { ...defaultHatagoesCarousel().support, ...support } });
		expect(problem({ community: [{ label: 'Discord', url: 'https://discord.gg/abc' }] })).toBeNull();
		expect(problem({ community: [{ label: 'お知らせ', url: '/announcements' }] })).toBe('invalid community url');
		expect(problem({ community: [{ label: ' ', url: 'https://discord.gg/abc' }] })).toBe('empty community label');
		expect(problem({ community: [{ label: 'x', url: 'javascript:alert(1)' }] })).toBe('unsafe url');
		expect(hatagoesCarouselProblem({ ...config(), apps: [{ id: 'a', app: 'hatask.todo', text: ' ', color: 'ink', shape: 'wave' }] })).toBe('empty apps text: a');
	});

	test('an update without apps or support keeps the saved ones (the HataGoes carousel page does not send them)', async () => {
		const apps = [{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん。', color: 'green', shape: 'circle' }] as HatagoesCarouselConfig['apps'];
		const support = { visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }], showStatus: true, benefitsButton: true };
		const meta = metaService({ ...config(), apps, support });
		const { apps: _apps, support: _support, ...withoutExtras } = config([slide({ id: 'new' })]);
		const saved = await new AdminUpdate(meta.service).exec({ config: withoutExtras }, me, null, null);
		expect(saved.slides.map((s: { id: string }) => s.id)).toEqual(['new']);
		expect(saved.apps).toEqual(apps);
		expect(saved.support).toEqual(support);
		const cleared = await new AdminUpdate(meta.service).exec({ config: { ...withoutExtras, apps: [], support: { ...support, visible: false } } }, me, null, null);
		expect(cleared.apps).toEqual([]);
		expect(cleared.support.visible).toBe(false);
		await expect(new AdminUpdate(meta.service).exec({ config: { ...withoutExtras, apps: [{ ...apps[0], app: 'hatask.unknown' }] } }, me, null, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
	});

	test('the home endpoint returns the Apps carousel, and the support links only while the column is shown', async () => {
		const apps = [{ id: 'r', app: 'hatask.recipe', text: '今夜のごはん。', color: 'green', shape: 'circle' }];
		const ids = { parse: vi.fn(() => ({ date: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })) } as unknown as IdService;
		const someone = { id: 'someone', host: null } as MiLocalUser;
		const shown = await new PublicShow(metaService({ ...config(), apps, support: { visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }], showStatus: false, benefitsButton: true } }).service, ids, usersRepository()).exec({}, someone, null, null);
		expect(shown.apps).toEqual(apps);
		expect(shown.support).toEqual({ visible: true, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }], showStatus: false, benefitsButton: true });
		const hidden = await new PublicShow(metaService({ ...config(), support: { visible: false, community: [{ label: 'Discord', url: 'https://discord.gg/abc' }], showStatus: true, benefitsButton: true } }).service, ids, usersRepository()).exec({}, someone, null, null);
		expect(hidden.support).toEqual({ visible: false, community: [], showStatus: true, benefitsButton: true });
	});

	test('the migration adds one column and removes it again', async () => {
		const statements: string[] = [];
		const runner = { query: async (sql: string) => { statements.push(sql); } };
		await new HatagoesCarousel1794800217102().up(runner);
		await new HatagoesCarousel1794800217102().down(runner);
		expect(statements).toEqual([
			'ALTER TABLE "meta" ADD "hatagoesCarousel" jsonb NOT NULL DEFAULT \'{}\'',
			'ALTER TABLE "meta" DROP COLUMN "hatagoesCarousel"',
		]);
	});
});
