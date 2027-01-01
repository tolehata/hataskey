/* SPDX-License-Identifier: AGPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { BAMBU_GUIDE_VERSION, getHataWhatsNewDisplayVersion, getHataWhatsNewStories, HATA_WHATS_NEW, LEGACY_WHATS_NEW } from './hata-whats-new.js';

const root = path.resolve(process.cwd(), '../..');
const ids = ['release-film', 'release-notes'];
describe('approved release stories', () => {
	test('the displayed-version gate stays aligned with the package and release metadata', () => {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
		expect(HATA_WHATS_NEW.version).toBe(pkg.version);
		expect(HATA_WHATS_NEW.version).toBe('2026.12.1-hata.14.2.4');
		const version = getHataWhatsNewDisplayVersion(pkg.version);
		expect(version).toBe('hata-14.2.4');
		expect(pkg.basedMisskeyVersion).toBe('2026.12.1');
		expect(HATA_WHATS_NEW.releaseNotes).toMatch(/#hata-1424$/);
		expect(fs.readFileSync(path.join(root, 'README.md'), 'utf8')).toContain('[hata-14.2.4](./HATA-CHANGELOG.md#hata-1424)');
		const changelog = fs.readFileSync(path.join(root, 'HATA-CHANGELOG.md'), 'utf8');
		expect(changelog.indexOf('## hata-14.1\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-14.1\n')).toBeLessThan(changelog.indexOf('## hata-14.0\n'));
		// 旗鯖fork(2026-11-28): hata-13.2 の内容は hata-14.0 にまとめてリリースする（13.2 の節は置かない）
		expect(changelog.indexOf('## hata-14.0\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-14.0\n')).toBeLessThan(changelog.indexOf('## hata-13.1\n'));
		expect(changelog.indexOf('## hata-13.1\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-13.1\n')).toBeLessThan(changelog.indexOf('## hata-13.0\n'));
		expect(changelog.indexOf('## hata-13.0\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-13.0\n')).toBeLessThan(changelog.indexOf('## hata-12.9\n'));
		expect(changelog.indexOf('## hata-12.9\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-12.9\n')).toBeLessThan(changelog.indexOf('## hata-12.8.2\n'));
		expect(changelog.indexOf('### HataIgo\n')).toBeGreaterThan(changelog.indexOf('## hata-12.9\n'));
		expect(changelog.indexOf('### HataIgo\n')).toBeLessThan(changelog.indexOf('## hata-12.8.2\n'));
		expect(changelog.indexOf('## hata-12.8.2\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-12.8.2\n')).toBeLessThan(changelog.indexOf('## hata-12.8.1\n'));
		expect(changelog.indexOf('## hata-12.8.1\n')).toBeGreaterThan(0);
		expect(changelog.indexOf('## hata-12.8.1\n')).toBeLessThan(changelog.indexOf('## hata-12.8\n'));
		expect(changelog.indexOf('## hata-12.8\n')).toBeLessThan(changelog.indexOf('## hata-12.7.2\n'));
		expect(changelog).not.toContain('（未リリース）');
		expect(changelog).toContain('https://github.com/misskey-dev/misskey/releases/tag/2026.10.0');
		expect(changelog).toContain('Hataskey UI Sをベータ公開');
		expect(changelog).toContain('レシピと料理記録');
		expect(changelog).toContain('1790035500000-hatask-recipes.js');
		// 公開中の版と案内の表示名を揃える。その上に置けるのは、次の版の節 1 つだけ。
		const versions = Array.from(changelog.matchAll(/^## (hata-[\d.]+(?:-[A-Za-z0-9-]+)?)$/gmu), match => match[1]);
		const current = versions.indexOf(version);
		expect([0, 1]).toContain(current);
		expect(versions.slice(current, current + 6)).toEqual([version, 'hata-14.2.3', 'hata-14.2.2', 'hata-14.2.1', BAMBU_GUIDE_VERSION, getHataWhatsNewDisplayVersion(LEGACY_WHATS_NEW.version)]);
		expect(getHataWhatsNewDisplayVersion('development')).toBe('development');
	});
	test('新機能を使う場面を、詳しい変更点より先に紹介する', () => {
		const changelog = fs.readFileSync(path.join(root, 'HATA-CHANGELOG.md'), 'utf8');
		const release = changelog.split('## hata-14.2-Bambu\n')[1].split('## hata-14.1\n')[0];
		for (const heading of ['### Hataskey UI V', '### Hataskey UI C', '### HATabo（ハタボ）', '#### Hatask Recap']) {
			const section = release.split(heading + '\n')[1]?.split('\n#')[0].trim();
			expect(section, heading).toMatch(/^[^#\s-].+\n\n- /u);
		}
	});
	test('the legacy notice opens on the release film and ends on the release notes', () => {
		const stories = getHataWhatsNewStories();
		expect(stories).toHaveLength(2);
		expect(stories.map(story => story.id)).toEqual(ids);
		expect(stories.map(story => story.cards.length)).toEqual([1, 1]);
		expect(stories[0].feature).toBe('release-film');
		// 「14.0」は映像の中だけ（旗茶くんの裁定）。モーダルの文字には版を出さない
		// 映像のページには小見出し（ラベル）を出さない（旗茶くんの指示）
		expect(stories[0].label).toBe('');
		expect(JSON.stringify(LEGACY_WHATS_NEW.groups)).not.toContain('14.0');
		expect(stories[0].title).toBe('Hataskeyで');
		expect(stories[0].rotating).toEqual(['読書を記録する', '作業を記録する', '毎日を見守る', 'あなたらしく過ごす']);
		expect(stories[1].feature).toBeUndefined();
		expect(stories[1].title).toBe('今回の更新は大量の改善や仕様変更を含んでいます。詳しい変更はリリースノートをご確認ください');
	});

	test('the legacy final page links to this fork’s release notes', () => {
		const cards = LEGACY_WHATS_NEW.groups.flatMap(group => group.cards);
		expect(cards.map(card => card.id)).toEqual(ids);
		expect(cards[1].link).toEqual({ label: 'リリースノートを開く', url: 'https://github.com/tolehata/hataskey/blob/master/HATA-CHANGELOG.md#hata-141' });
	});

	test('release copy contains no implementation paths or internal storage and API terminology', () => {
		const implementationTerms = /Registry|API|localStorage|packages\/|マイグレーション|\/home\//u;
		expect(implementationTerms.test('packages/frontend/API')).toBe(true);
		expect(implementationTerms.test(JSON.stringify(LEGACY_WHATS_NEW.groups))).toBe(false);
	});
});
