/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { collectSettingsSearchDescriptorsV2, collectSettingsDescriptorReachabilityAuditV2, collectSettingsInteractiveInventoryV2, readSettingsRoutesV2 } from './vite-plugin-create-settings-search-index-v2.js';

describe('UI切り替えの設定検索', () => {
	const sourceFile = 'src/components/MkUISetup.vue';
	const source = fs.readFileSync(sourceFile, 'utf8');
	const routes = readSettingsRoutesV2(fs.readFileSync('src/router.definition.ts', 'utf8'));

	test('通常・非推奨の5つのUIを検索対象として保持する', () => {
		const inventory = collectSettingsInteractiveInventoryV2(sourceFile, source);
		expect(inventory.filter(item => item.classification === 'user-facing-setting').map(item => item.actionExpression)).toEqual([
			// Hataskey UI V は、切り替える前に最初の読み込みが長いことを知らせる（askNotice）
			"choose('simple')", "choose('hataskey3')", "askNotice('virtual')", "askDeprecated('default')", "askDeprecated('deck')",
		]);
		const controls = collectSettingsSearchDescriptorsV2(sourceFile, source, routes, {
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'general', popup: 'ui-setup' },
		});
		expect(controls).toHaveLength(5);
		expect(controls.every(control => control.persistence === 'device' && control.saveMode === 'reload')).toBe(true);
		// Hataskey UI V のカードもほかの UI と同じ行き先（UI の選択の窓）と保存先（端末の ui）を持つ
		expect(controls.find(control => control.label === 'Hataskey UI V')).toMatchObject({
			route: '/settings/hata-custom', activation: { kind: 'popup', popup: 'ui-setup' }, storageRefs: [{ kind: 'local', key: 'ui' }], searchable: true, destructive: false,
		});
		expect(collectSettingsDescriptorReachabilityAuditV2(controls)).toHaveLength(5);
	});

	test('確認・戻る・閉じるを独立した設定として索引に追加しない', () => {
		const inventory = collectSettingsInteractiveInventoryV2(sourceFile, source);
		for (const handler of ['submitDeprecated', 'backFromConfirm', 'close']) {
			expect(inventory.find(item => item.actionExpression === handler)?.searchableControl).toBe(false);
		}
	});
});
