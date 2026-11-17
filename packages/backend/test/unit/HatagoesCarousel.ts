/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import {
	defaultHatagoesCarousel, hatagoesCarouselProblem, HATAGOES_CAROUSEL_MAX_SLIDES, normalizeHatagoesCarousel,
	safeHatagoesCarouselUrl, visibleHatagoesCarousel,
} from '@/core/hatagoes-carousel.js';
import PublicShow, { meta as publicMeta } from '@/server/api/endpoints/hata/hatagoes/carousel/show.js';
import AdminShow, { meta as adminShowMeta } from '@/server/api/endpoints/admin/hatagoes/carousel/show.js';
import AdminUpdate, { meta as adminUpdateMeta } from '@/server/api/endpoints/admin/hatagoes/carousel/update.js';
import type { HatagoesCarouselConfig, HatagoesCarouselSlide } from '@/core/hatagoes-carousel.js';
import type { MetaService } from '@/core/MetaService.js';
import type { IdService } from '@/core/IdService.js';
import type { MiLocalUser } from '@/models/User.js';
import { HatagoesCarousel1794800217102 } from '../../migration/1794800217102-hatagoes-carousel.js';

const me = { id: 'admin', host: null } as MiLocalUser;
const slide = (fields: Partial<HatagoesCarouselSlide> = {}): HatagoesCarouselSlide => ({
	id: 'a', on: true, kind: 'info', kicker: 'INFORMATION', title: 'メンテナンスします。', button: 'くわしく', link: '/announcements',
	bg: 'solid', image: null, color: '#22304A', pos: 'left', blur: 0, start: null, end: null, audience: 'all', ...fields,
});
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
		const result = await new PublicShow(meta.service, ids).exec({}, { id: 'someone', host: null } as MiLocalUser, null, null);
		expect(ids.parse).toHaveBeenCalledWith('someone');
		expect(result.slides.map((s: { id: string }) => s.id)).toEqual(['shown']);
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
