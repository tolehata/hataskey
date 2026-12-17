/* SPDX-License-Identifier: AGPL-3.0-only */
import fs from 'node:fs/promises';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, test, vi } from 'vitest';
import { compileTemplate, parse } from 'vue/compiler-sfc';
import { settingsControlSearchIndexV2 } from '../vite.config.js';
import { toSettingsControlCatalogItemsV2 } from '../src/utility/settings-control-search-v2.js';
import { buildSettingsCatalogV2, searchSettingsV2 } from '../src/utility/settings-search-v2.js';
import pluginCreateSettingsSearchIndexV2, {
	collectSettingsDescriptorReachabilityAuditV2,
	collectSettingsSearchDescriptorsV2,
	collectSettingsTransitiveControlAuditV2,
	injectSettingsSearchIdsV2,
	readSettingsRoutesV2,
} from './vite-plugin-create-settings-search-index-v2.js';

vi.mock('@@/js/locale.js', () => ({ locale: {} }));

const pageFile = 'src/pages/settings/external-account.vue';
const sourceFile = 'src/components/concrnt/ConcrntSettings.vue';
const misskeyFile = 'src/components/external-account/MisskeyConnection.vue';
const signinFile = 'src/components/external-account/SigninConnection.vue';
const pageRoute = '/settings/external-account';

function productionTarget(filePath: string) {
	const found = settingsControlSearchIndexV2.targetFilePaths.find(value => typeof value !== 'string' && value.filePath === filePath);
	if (found == null || typeof found === 'string') throw new Error(`Missing production settings search target: ${filePath}`);
	return found;
}
const rootId = 'settings.group.concrnt-connection-settings';
const signinRootId = 'settings.group.concrnt-signin-settings';
const misskeyRootId = 'settings.group.external-favorite-emoji-settings';

async function inventory(file: string) {
	const source = await fs.readFile(file, 'utf8');
	const routes = readSettingsRoutesV2(await fs.readFile('src/router.definition.ts', 'utf8'));
	const target = productionTarget(file);
	return { source, routes, target, descriptors: collectSettingsSearchDescriptorsV2(file, source, routes, target) };
}

describe('external connection settings search contracts', () => {
	test('registers the independent settings component with its actual device contract', async () => {
		expect(productionTarget(sourceFile)).toMatchObject({ routeOverride: pageRoute, persistence: 'device', saveMode: 'immediate', availability: 'all', owner: 'hatasaba', applicableUi: 'all' });
		expect(productionTarget(misskeyFile)).toMatchObject({ routeOverride: pageRoute, owner: 'hatasaba', applicableUi: 'all' });
		const audit = await collectSettingsTransitiveControlAuditV2(process.cwd(), [pageFile, sourceFile, misskeyFile, signinFile]);
		expect(audit.find(entry => entry.sourceFile === sourceFile)?.disposition).toBe('registered-target');
		expect(audit.find(entry => entry.sourceFile === misskeyFile)?.disposition).toBe('registered-target');
		await expect(collectSettingsTransitiveControlAuditV2(process.cwd(), [pageFile, misskeyFile, signinFile]))
			.rejects.toThrow(`unregistered transitive setting control: ${sourceFile}`);
		await expect(collectSettingsTransitiveControlAuditV2(process.cwd(), [pageFile, sourceFile, signinFile]))
			.rejects.toThrow(`unregistered transitive setting control: ${misskeyFile}`);
		expect(productionTarget(signinFile)).toMatchObject({ routeOverride: pageRoute, persistence: 'account', owner: 'hatasaba', applicableUi: 'all' });
	});

	test('keeps authentication drafts out of search while preserving the saved setting controls', async () => {
		const { descriptors } = await inventory(sourceFile);
		const drafts = descriptors.filter(entry => ['domainDraft', 'secretDraft', 'saveDraft'].includes(entry.modelExpression ?? ''));
		expect(drafts).toHaveLength(4);
		expect(drafts.every(entry => !entry.searchable && entry.intentionallyExcluded && entry.exclusionReason)).toBe(true);
		const saved = descriptors.filter(entry => entry.searchable && !entry.isGroup);
		expect(saved, JSON.stringify(descriptors.map(entry => ({ label: entry.labelExpression ?? entry.label, searchable: entry.searchable, reason: entry.exclusionReason, storage: entry.storageRefs })))).toHaveLength(6);
		expect(new Set(saved.flatMap(entry => entry.storageRefs?.flatMap(ref => ref.kind === 'indexeddb' ? ref.fields : []) ?? [])))
			.toEqual(new Set(['settings.enabled', 'settings.save', 'settings.profile', 'settings.notifications', 'settings.popups']));
		for (const descriptor of saved) {
			expect(descriptor).toMatchObject({ persistence: 'device', owner: 'hatasaba', applicableUi: 'all', route: pageRoute });
			expect(descriptor.semanticGroupId ?? descriptor.sourceSemanticGroupId).toBe('settings.semantic.feature.concrnt-linking');
			expect(descriptor.storageRefs).toEqual([expect.objectContaining({ kind: 'indexeddb', database: 'HataskeyConcrnt', store: 'private', key: '${encodeURIComponent(owner)}:connection' })]);
		}
		const storage = await fs.readFile('src/utility/concrnt/storage.ts', 'utf8');
		expect(storage).toContain("createStore('HataskeyConcrnt', 'private')");
		expect(storage).toContain('`${this.prefix(owner)}connection`');
		expect(storage).toContain('`${encodeURIComponent(owner)}:`');
		expect(await fs.readFile('src/utility/concrnt/runtime.ts', 'utf8')).toContain("getConcrntStorage().saveConnection(account, next.save === 'device' ? value : null, next)");
	});

	test('focuses the always-mounted settings host without activating a wizard or hidden capsule', async () => {
		const { source, routes, target, descriptors } = await inventory(sourceFile);
		const root = descriptors.find(entry => entry.stableId === rootId);
		expect(root).toMatchObject({ isGroup: true, searchable: true, conditions: [] });
		const saved = descriptors.filter(entry => entry.searchable && !entry.isGroup);
		for (const descriptor of saved) {
			expect(descriptor.conditions.length).toBeGreaterThan(0);
			expect(descriptor).toMatchObject({ focusId: rootId, focusHostConditions: [], unmet: [{ kind: 'runtime-data', id: 'concrnt-account-and-section', behavior: 'explain' }] });
			expect(descriptor.activation).toBeUndefined();
		}
		expect(collectSettingsDescriptorReachabilityAuditV2(descriptors).filter(entry => entry.disposition === 'parent-static-group')).toHaveLength(6);
		const injected = injectSettingsSearchIdsV2(sourceFile, source, routes, target).code;
		expect(injected.match(/<div[^>]*data-settings-search-id="settings\.group\.concrnt-connection-settings"/gu)).toHaveLength(1);
		const parsed = parse(injected);
		expect(parsed.errors).toEqual([]);
		expect(compileTemplate({ source: parsed.descriptor.template?.content ?? '', filename: sourceFile, id: 'concrnt-search-contract' }).errors).toEqual([]);
	});

	test('keeps the password and the code out of search, and finds the sign-in tab by its root', async () => {
		const { source, routes, target, descriptors } = await inventory(signinFile);
		const drafts = descriptors.filter(entry => ['passwordDraft', 'codeDraft'].includes(entry.modelExpression ?? ''));
		expect(drafts).toHaveLength(2);
		expect(drafts.every(entry => !entry.searchable && entry.intentionallyExcluded && entry.exclusionReason)).toBe(true);
		expect(descriptors.filter(entry => entry.searchable).map(entry => entry.stableId)).toEqual([signinRootId]);
		expect(descriptors.find(entry => entry.stableId === signinRootId)).toMatchObject({ isGroup: true, conditions: [], persistence: 'account', route: pageRoute, sourceFile: signinFile,
			// サーバーが許可していなければカードは出ないので、検索から来た人に理由を知らせる。
			unmet: [{ kind: 'policy', id: 'concrnt-signin', behavior: 'explain' }] });
		const injected = injectSettingsSearchIdsV2(signinFile, source, routes, target).code;
		expect(injected.match(/<div[^>]*data-settings-search-id="settings\.group\.concrnt-signin-settings"/gu)).toHaveLength(1);
		expect(compileTemplate({ source: parse(injected).descriptor.template?.content ?? '', filename: signinFile, id: 'concrnt-signin-search-contract' }).errors).toEqual([]);
		expect(() => collectSettingsDescriptorReachabilityAuditV2(descriptors)).not.toThrow();
	});

	test('keeps the existing external switches on exact preference keys without borrowing the consent API', async () => {
		const { source, routes, target, descriptors } = await inventory(misskeyFile);
		for (const key of ['external.enabled', 'external.enableOHTL', 'external.enableOLTL', 'external.disableNotificationToast']) {
			const descriptor = descriptors.find(entry => entry.searchable && !entry.isGroup && entry.storageRefs?.some(ref => ref.kind === 'pref' && ref.key === key));
			expect(descriptor, key).toBeDefined();
			expect(descriptor?.storageRefs).toEqual([{ kind: 'pref', key }]);
			expect(descriptor?.preferenceKeys).toEqual([key]);
			expect(descriptor?.persistence).toBe('profile');
			expect(descriptor).toMatchObject({ route: pageRoute, focusId: misskeyRootId, focusHostConditions: [], unmet: [{ kind: 'preference', id: 'external-account-link', behavior: 'explain' }] });
		}
		expect(descriptors.filter(entry => entry.searchable && !entry.isGroup)).toHaveLength(4);
		// お気に入り絵文字は実行時の一覧なので、常にある根をまとめの行き先にする。
		const root = descriptors.find(entry => entry.stableId === misskeyRootId);
		expect(root).toMatchObject({ isGroup: true, searchable: true, conditions: [], persistence: 'profile', storageRefs: [{ kind: 'pref', key: 'external.favoriteEmojis' }] });
		expect(injectSettingsSearchIdsV2(misskeyFile, source, routes, target).code.match(/<div[^>]*data-settings-search-id="settings\.group\.external-favorite-emoji-settings"/gu)).toHaveLength(1);
		expect(descriptors.find(entry => entry.modelExpression === 'selectedHost')).toMatchObject({ searchable: false, intentionallyExcluded: true });
		expect(() => collectSettingsDescriptorReachabilityAuditV2(descriptors)).not.toThrow();
	});

	test.each([
		// [言語, 今までの名前, 今の名前, 画面のスイッチの字]
		['ja-JP', '外部アカウント連携を有効にする', 'Misskey 連携を利用する', 'この連携を利用する'],
		['en-US', 'Enable external account integration', 'Use Misskey integration', 'Use this connection'],
		['zh-CN', '启用外部账户连接', '使用 Misskey 联动', '使用此联动'],
		['zh-TW', '啟用外部帳戶連接', '使用 Misskey 聯動', '使用此聯動'],
	])('finds the Misskey switch by its former name, its service and its on-screen text (%s)', async (language, former, label, onScreen) => {
		const translations = loadYaml(await fs.readFile(`../../locales/${language}.yml`, 'utf8')) as Record<string, unknown>;
		const { descriptors } = await inventory(misskeyFile);
		const catalog = buildSettingsCatalogV2([], toSettingsControlCatalogItemsV2(descriptors, translations));
		for (const query of [former, label, onScreen, 'Misskey']) {
			const { results } = searchSettingsV2(catalog, query, { includeSuggestions: false });
			expect(results.find(result => result.preferenceKeys.includes('external.enabled') && !result.isGroup), query).toMatchObject({ label, route: pageRoute });
		}
	});

	// 連携先のページの項目は、名前や別名に「通知」「タイムライン」などの語があっても、どれも「データ・連携」に入れる。
	test.each(['ja-JP', 'en-US', 'zh-CN', 'zh-TW'])('files every entry of the page under data and connections (%s)', async language => {
		const translations = loadYaml(await fs.readFile(`../../locales/${language}.yml`, 'utf8')) as Record<string, unknown>;
		const [misskey, concrnt, signin] = await Promise.all([inventory(misskeyFile), inventory(sourceFile), inventory(signinFile)]);
		const catalog = buildSettingsCatalogV2([
			{ id: 'page', path: pageRoute, label: '外部アカウント連携', keywords: ['external', 'ohtl', 'oltl', 'timeline', 'concrnt', 'コンカレント'], texts: [], icon: 'ti ti-link' },
		], toSettingsControlCatalogItemsV2([...misskey.descriptors, ...concrnt.descriptors, ...signin.descriptors], translations));
		expect(catalog.byLegacyId.get('page')?.categoryId).toBe('data-connect');
		expect(catalog.byStableId.get(rootId)?.categoryId).toBe('data-connect');
		expect(catalog.byStableId.get(signinRootId)?.categoryId).toBe('data-connect');
		expect(catalog.descriptors.find(item => item.preferenceKeys.includes('external.enabled') && !item.isGroup)?.categoryId).toBe('data-connect');
		const onPage = catalog.descriptors.filter(item => item.route === pageRoute);
		expect(onPage.length).toBeGreaterThan(10);
		expect(onPage.filter(item => item.categoryId !== 'data-connect').map(item => `${item.label}: ${item.categoryId}`)).toEqual([]);
	});

	test('generates the production index with count, storage and reachability audits enabled', async () => {
		const plugin = pluginCreateSettingsSearchIndexV2(settingsControlSearchIndexV2);
		if (typeof plugin.load !== 'function') throw new Error('Missing settings search loader');
		const result = await plugin.load.call({} as never, '\0search-index-v2:settings');
		expect(typeof result).toBe('string');
		expect(result).toContain(rootId);
	});
});
