/* SPDX-License-Identifier: AGPL-3.0-only */
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, test, vi } from 'vitest';
import { getHataskFlowerImageId, getHataskFlowerImageSource, HATASK_FLOWER_IMAGE_NAMES } from './hatask-flower-image.js';
import seasonalFlora from './hatask-seasonal-flora.json';
import { floraData, isRareHataskFlower, localizeFloraName } from './hatask-flora.js';

vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));

describe('Hatask generated flower image identity', () => {
	test('covers every current server species plus all seasonal festival flowers with distinct assets', () => {
		const catalog = readFileSync(`${process.cwd()}/../backend/src/misc/hatask-flower-catalog.ts`, 'utf8');
		const entries = [...catalog.matchAll(/\{ id: '([^']+)', season: '[^']+', emoji: '[^']+', name: '([^']+)'/gu)].map(match => [match[1], match[2]]);
		expect(entries).toHaveLength(204);
		expect(new Set(entries.map(([, name]) => name)).size).toBe(entries.length);
		expect(HATASK_FLOWER_IMAGE_NAMES).toMatchObject(Object.fromEntries([...entries, ['limited-evening-primrose', '月見草']]));
		const paths = entries.map(([speciesId]) => getHataskFlowerImageSource({ speciesId }));
		expect(paths).not.toContain(null);
		expect(new Set(paths).size).toBe(204);
		expect(seasonalFlora).toHaveLength(152);
		for (const item of seasonalFlora) {
			const { speciesId, name, emoji, rare } = item;
			const row = catalog.split('\n').find(line => line.includes(`id: '${speciesId}'`));
			expect(row).toContain(`emoji: '${emoji}', name: '${name}'`);
			expect(row).toContain(`rare: ${rare}`);
			expect(isRareHataskFlower({ speciesId, name: '思い出の花' })).toBe(rare);
			expect(localizeFloraName(name, 'en-US')).toBe(item.en);
			expect(localizeFloraName(name, 'zh-CN')).toBe(item.zh);
			expect(localizeFloraName(name, 'zh-TW')).toBe(item.zhTW);
			expect(localizeFloraName(`きらめく${name}`, 'en-US')).toContain(item.en);
		}
	});
	test('covers ordinary, rare and seasonal legacy flowers with one distinct asset per species', () => {
		const identities = floraData.map(flower => getHataskFlowerImageId(flower));
		expect(identities).not.toContain(null);
		expect(new Set(identities).size).toBe(floraData.length);
		for (const flower of floraData) {
			const expected = getHataskFlowerImageId(flower);
			expect(getHataskFlowerImageId({ name: flower.name })).toBe(expected);
			expect(getHataskFlowerImageId({ name: `きらめく${flower.name}`, emoji: flower.emoji })).toBe(expected);
			if (flower.speciesId) expect(getHataskFlowerImageId({ speciesId: flower.speciesId, name: '思い出の花' })).toBe(expected);
		}
	});
	test('resolves the migration legacy sentinel using the original name without guessing a renamed flower', () => {
		expect(getHataskFlowerImageId({ speciesId: 'legacy', name: 'ふわふわのバラ', emoji: '🌹' })).toBe('legacy-rose');
		expect(getHataskFlowerImageId({ speciesId: 'legacy', name: '水晶草', emoji: '🔮' })).toBe('legacy-crystal-grass');
		expect(getHataskFlowerImageId({ speciesId: 'legacy', name: '大切な記念日', emoji: '🌹' })).toBeNull();
	});
	test('ships every referenced image with its recorded hash and MIT license', () => {
		const root = `${process.cwd()}/assets/hatask/flowers`;
		const manifest = JSON.parse(readFileSync(`${root}/manifest.json`, 'utf8')) as {
			license: string; images: { id: string; file: string; sha256: string; bytes: number; small: { file: string; sha256: string; width: number; height: number; bytes: number } }[];
		};
		expect(manifest.license).toBe('MIT');
		expect(readFileSync(`${root}/LICENSE.txt`, 'utf8')).toContain('MIT License');
		expect(manifest.images.map(item => item.id).sort()).toEqual(Object.keys(HATASK_FLOWER_IMAGE_NAMES).sort());
		expect(new Set(manifest.images.map(item => item.sha256)).size).toBe(manifest.images.length);
		for (const item of manifest.images) {
			const source = getHataskFlowerImageSource({ speciesId: item.id });
			expect(source).toBe(`/client-assets/hatask/flowers/${item.file}`);
			const bytes = readFileSync(`${root}/${item.file}`);
			expect(bytes.length).toBe(item.bytes);
			expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
			expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
			expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.sha256);
			expect(getHataskFlowerImageSource({ speciesId: item.id }, 'small')).toBe(`/client-assets/hatask/flowers/${item.small.file}`);
			const small = readFileSync(`${root}/${item.small.file}`);
			expect(small.length).toBe(item.small.bytes);
			expect(small.toString('ascii', 8, 12)).toBe('WEBP');
			expect(createHash('sha256').update(small).digest('hex')).toBe(item.small.sha256);
			expect([item.small.width, item.small.height]).toEqual([256, 256]);
		}
		// 花を足したときに、小さい版の作り忘れ・消し忘れに気づけるようにする
		expect(readdirSync(`${root}/s`).sort()).toEqual(manifest.images.map(item => item.file).sort());
	});
	test('keeps species identity through nicknames and never maps an unsupported explicit identity by display name', () => {
		expect(getHataskFlowerImageSource({ speciesId: 'sp2', name: '思い出の花' })).toBe('/client-assets/hatask/flowers/sp2.webp');
		expect(getHataskFlowerImageSource({ speciesId: 'unknown', name: 'チューリップ' })).toBeNull();
		expect(getHataskFlowerImageSource({ speciesId: '../sp2' })).toBeNull();
	});
	test('recognizes canonical names and valid legacy generated names, but does not invent a species from an emoji', () => {
		expect(getHataskFlowerImageId({ name: '月見草' })).toBe('limited-evening-primrose');
		expect(getHataskFlowerImageId({ name: 'きらめくヒマワリ', emoji: '🌻' })).toBe('su1');
		expect(getHataskFlowerImageId({ name: 'トルコキキョウ', emoji: '💐' })).toBe('legacy-lisianthus');
		expect(getHataskFlowerImageId({ name: '知らない花', emoji: '🪷' })).toBeNull();
		expect(getHataskFlowerImageId({ emoji: '🪷' })).toBeNull();
	});
});
