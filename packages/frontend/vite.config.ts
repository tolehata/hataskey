import path from 'path';
import pluginReplace from '@rollup/plugin-replace';
import pluginVue from '@vitejs/plugin-vue';
import pluginGlsl from 'vite-plugin-glsl';
import { defineConfig } from 'vite';
import type { UserConfig } from 'vite';
import * as yaml from 'js-yaml';
import { promises as fsp } from 'fs';
import { execaSync } from 'execa';

import locales from '../../locales/index.js';
import meta from '../../package.json';
import packageInfo from './package.json' with { type: 'json' };
import pluginUnwindCssModuleClassName from './lib/rollup-plugin-unwind-css-module-class-name.js';
import pluginJson5 from './vite.json5.js';
import pluginCreateSearchIndex from './lib/vite-plugin-create-search-index.js';
import type { Options as SearchIndexOptions } from './lib/vite-plugin-create-search-index.js';
import pluginCreateSettingsSearchIndexV2, { type SettingsSearchIndexV2Options } from './lib/vite-plugin-create-settings-search-index-v2.js';
import pluginWatchLocales from './lib/vite-plugin-watch-locales.js';
import { postcssBackdropFilterOrder } from './lib/postcss-plugin-backdrop-filter-order.js';
import { pluginRemoveUnrefI18n } from '../frontend-builder/rollup-plugin-remove-unref-i18n.js';
import { pluginMarkI18n } from '../frontend-builder/rollup-plugin-mark-i18n.js';
import { Features } from 'lightningcss';

const url = process.env.NODE_ENV === 'development' ? yaml.load(await fsp.readFile('../../.config/default.yml', 'utf-8')).url : null;
const host = url ? (new URL(url)).hostname : undefined;

// Get local git commit hash
function getGitHash(): string {
	try {
		const result = execaSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(__dirname, '../..') });
		return result.stdout.trim();
	} catch (error) {
		console.warn('Failed to get git hash:', error);
		return 'unknown';
	}
}

const gitHash = getGitHash();

const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json', '.json5', '.svg', '.sass', '.scss', '.css', '.vue'];

/**
 * 検索インデックスの生成設定
 */
export const searchIndexes = [{
	targetFilePaths: ['src/pages/settings/*.vue'],
	mainVirtualModule: 'search-index:settings',
	modulesToHmrOnUpdate: ['src/pages/settings/index.vue'],
	verbose: process.env.FRONTEND_SEARCH_INDEX_VERBOSE === 'true',
}, {
	targetFilePaths: ['src/pages/admin/*.vue'],
	mainVirtualModule: 'search-index:admin',
	modulesToHmrOnUpdate: ['src/pages/admin/index.vue'],
	verbose: process.env.FRONTEND_SEARCH_INDEX_VERBOSE === 'true',
}] satisfies SearchIndexOptions[];

/** Source-level settings-control inventory for the redesigned settings search. */
export const settingsControlSearchIndexV2 = {
	targetFilePaths: [
		{
			filePath: 'src/components/MkNoteCharmSettings.vue',
			routeOverride: '/settings/note-charm',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		'src/pages/settings/*.vue',
		{
			// 旗鯖fork: 外部アカウント連携のページに並ぶ 2 枚のカード（Misskey とコンカレント）。
			filePath: 'src/components/external-account/MisskeyConnection.vue',
			routeOverride: '/settings/external-account',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			// 旗鯖fork: 外部アカウント連携の「ログイン」のタブ（コンカレントでのログインの連携）。
			filePath: 'src/components/external-account/SigninConnection.vue',
			routeOverride: '/settings/external-account',
			persistence: 'account',
			saveMode: 'immediate',
			availability: 'all',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/components/concrnt/ConcrntSettings.vue',
			routeOverride: '/settings/external-account',
			persistence: 'device',
			saveMode: 'immediate',
			availability: 'all',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			// The root settings notice owns the existing auto-backup enable action.
			// Its exact target overrides the page glob so the descriptor can retain
			// the device Pizzax evidence without inventing a child route.
			filePath: 'src/pages/settings/index.vue',
			routeOverride: '/settings',
			persistence: 'device',
			saveMode: 'immediate',
			owner: 'core',
			applicableUi: 'all',
		},
		{
			// The window is only a launcher; all searchable settings live in the
			// shared body used by both the popup and the permanent settings surface.
			filePath: 'src/components/HatasabaUi2SettingsBody.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'glassUi', popup: 'hatasaba-ui2' },
			owner: 'hatasaba',
			applicableUi: 'simple',
		},
		{
			// Permanent glassUi surface. Persistence is intentionally derived per
			// control because this source mixes device-local foldable layout and a
			// profile-synchronised branding choice.
			filePath: 'src/components/HatasabaUi2ImmediateSettings.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'hata-custom-category', category: 'glassUi' },
			saveMode: 'immediate',
			owner: 'hatasaba',
			applicableUi: 'simple',
		},
		{
			filePath: 'src/components/MkEarthquakeSettings.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'earthquake', popup: 'earthquake' },
			persistence: 'device',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			// Imported by notifications.vue. Search only focuses this existing
			// control; it must never invoke the browser permission or subscription
			// handler while navigating to the result.
			filePath: 'src/components/MkPushNotificationAllowButton.vue',
			routeOverride: '/settings/notifications',
			persistence: 'account',
			saveMode: 'immediate',
			availability: 'all',
			owner: 'core',
			applicableUi: 'all',
		},
		{
			filePath: 'src/components/MkUISetup.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'general', popup: 'ui-setup' },
			persistence: 'device',
			saveMode: 'reload',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/components/MkHataSettingsTransfer.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'general', popup: 'settings-transfer' },
			persistence: 'account',
			saveMode: 'buffered',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/pages/HataskSettings.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'hatask', popup: 'hatask' },
			persistence: 'account',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/components/HataFeedDisplaySettings.vue',
			routeOverride: '/settings/hatafeed',
			saveMode: 'immediate',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/components/HatadyDisplaySettings.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'hatady', popup: 'hatady' },
			persistence: 'device',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
		{
			filePath: 'src/pages/MkMascotSettings.vue',
			routeOverride: '/settings/hata-custom',
			activation: { kind: 'popup', category: 'mascot', popup: 'mascot' },
			persistence: 'device',
			owner: 'hatasaba',
			applicableUi: 'all',
		},
	],
	mainVirtualModule: 'search-index-v2:settings',
	routerDefinitionPath: 'src/router.definition.ts',
	// The shared UI2 body and immediate companion are independently inventoried:
	// 534 source descriptors plus three explicit shell actions. Mascot tail
	// choices share four dynamic groups, alongside two position presets. Concrnt keeps
	// its device settings independent from the external-account preferences.
	// HataFeed follows the Hatask theme and only
	// keeps a theme group that opens the Hatask settings. The permanent
	// UI2 root is a real focusable group for the former broad "UI" tab aliases;
	// eight static popup controls resolve through the audited `editor.copy`
	// proxy, while dynamic values/runtime collections use semantic groups.
	// 旗鯖fork(2026-11-18): Hatask の旧テーマ選択（矢印2・カード・ドット）と明暗スイッチ2つを撤去して 545 → 539。
	// 旗鯖fork(2026-11-20): 投稿前カウントダウン（しない・3・5・10秒の1つの選択肢）をベータから旧設定の投稿フォーム欄へ移して 539 → 540（新しい設定画面の分は端末設定の別枠で数える）。
	// 旗鯖fork(2026-11-25): HataFeed 専用のテーマの選択（カード・ドット）と若葉を撤去して 540 → 537（テーマの欄は Hatask の設定への入口として残る）。
	// 旗鯖fork(2026-11-27): Hatady の設定も同じ形に（専用テーマのカードと保存を撤去。設定の画面のグループは1つ）して 537 → 535。
	// 旗鯖fork(2026-11-28): マスコットの設定に吹き出しの形・見た目・目の追従・くっきり縁・投稿フォーム用の装飾を足して 540 → 560（増えた20件はすべて MkMascotSettings.vue）。
	// 旗鯖fork(2026-11-28): マスコットの瞳を増やせるように（瞳ごとの大きさのスライダー）して 560 → 561（MkMascotSettings.vue）。
	// 旗鯖fork(2026-11-28): マスコットの設定のプレビューに再生/一時停止のボタンを足して 561 → 562（MkMascotSettings.vue）。
	// 旗鯖fork(2026-11-29): 旗鯖カスタムの投稿フォーム欄に「投稿ボタンに文字を表示する」スイッチを足して 562 → 563（hata-custom.vue）。
	// 旗鯖fork(2026-12-08): UI の選択に Hataskey UI V のカードを足して 563 → 564（MkUISetup.vue）。
	// 旗鯖fork(2026-12-13): 上流 2026.11.1 の「URLプレビューを自動展開」を設定に足して 564 → 565（settings/preferences.vue）。
	// 旗鯖fork(2026-12-15): UI の選択に Hataskey UI C のカードを追加（MkUISetup.vue）。
	// 旗鯖fork(2026-12-17): 外部アカウント連携の「ログイン」のタブを足して 566 → 569（SigninConnection.vue。検索に載るのはタブの 1 件で、パスワードと確認コードの欄 2 件は載せない項目として数える）。
	// 旗鯖fork(2026-12-18): 連携を始める処理（localStorage への書き込みを含む）を utility/external-miauth.ts に移したので、MisskeyConnection.vue の「連携する」ボタンは、保存を変える操作として数えなくなり 569 → 568。
	// 旗鯖fork(2026-12-22): テーマ設定に「透き通るガラス」を追加して 568 → 569。
	// 旗鯖fork(2026-12-25): グループの廃止で、メールの「グループへの招待」のスイッチを外して 569 → 568（settings/email.vue）。
	expectedControlCount: 568,
	manualDescriptors: [
		{ stableId: 'settings.shell.clear-cache', route: '/settings', sourceFile: 'settings-shell', sourceLine: 0, component: 'SettingsShellAction', label: '', labelExpression: '${i18n.ts.clearCache}', labelI18nKeys: ['i18n.ts.clearCache'], preferenceKeys: [], legacyMarkerAncestorIds: [], conditions: [], searchable: true, destructive: true, persistence: 'device', saveMode: 'immediate', availability: 'all', owner: 'hatasaba', applicableUi: 'all', metadataEvidence: { persistence: '端末キャッシュを消去する既存shell操作', saveMode: '既存確認後に即時実行', availability: 'shell操作は端末幅を問わない', owner: 'settings shell', applicableUi: '全UIで表示するshell操作' }, relatedHostId: 'settings.shell.clear-cache' },
		{ stableId: 'settings.shell.logout', route: '/settings', sourceFile: 'settings-shell', sourceLine: 0, component: 'SettingsShellAction', label: '', labelExpression: '${i18n.ts.logout}', labelI18nKeys: ['i18n.ts.logout'], preferenceKeys: [], legacyMarkerAncestorIds: [], conditions: [], searchable: true, destructive: true, persistence: 'account', saveMode: 'immediate', availability: 'all', owner: 'hatasaba', applicableUi: 'all', metadataEvidence: { persistence: '現在のアカウントsessionを終了する既存shell操作', saveMode: '既存確認後に即時実行', availability: 'shell操作は端末幅を問わない', owner: 'settings shell', applicableUi: '全UIで表示するshell操作' }, relatedHostId: 'settings.shell.logout' },
		{ stableId: 'settings.shell.logout-all', route: '/settings', sourceFile: 'settings-shell', sourceLine: 0, component: 'SettingsShellAction', label: '', labelExpression: '${i18n.ts._hata._settingsRedesign.actions.logoutAll}', labelI18nKeys: ['i18n.ts._hata._settingsRedesign.actions.logoutAll'], preferenceKeys: [], legacyMarkerAncestorIds: [], conditions: [], searchable: true, destructive: true, persistence: 'account', saveMode: 'immediate', availability: 'all', owner: 'hatasaba', applicableUi: 'all', metadataEvidence: { persistence: '全端末sessionを終了する既存shell操作', saveMode: '既存確認後に即時実行', availability: 'shell操作は端末幅を問わない', owner: 'settings shell', applicableUi: '全UIで表示するshell操作' }, relatedHostId: 'settings.shell.logout-all' },
	],
	modulesToHmrOnUpdate: ['src/pages/settings-redesign/index.vue'],
} satisfies SettingsSearchIndexV2Options;

/**
 * Misskeyのフロントエンドにバンドルせず、CDNなどから別途読み込むリソースを記述する。
 * CDNを使わずにバンドルしたい場合、以下の配列から該当要素を削除orコメントアウトすればOK
 */
const externalPackages = [
	// shiki（コードブロックのシンタックスハイライトで使用中）はテーマ・言語の定義の容量が大きいため、それらはCDNから読み込む
	{
		name: 'shiki',
		match: /^shiki\/(?<subPkg>(langs|themes))$/,
		path(id: string, pattern: RegExp): string {
			const match = pattern.exec(id)?.groups;
			return match
				? `https://esm.sh/shiki@${packageInfo.dependencies.shiki}/${match['subPkg']}`
				: id;
		},
	},
	// 旗鯖fork: 使う所が無くなった tinyld は、依存と一緒にここからも外した
];

export const hash = (str: string, seed = 0): number => {
	let h1 = 0xdeadbeef ^ seed,
		h2 = 0x41c6ce57 ^ seed;
	for (let i = 0, ch; i < str.length; i++) {
		ch = str.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}

	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

export const BASE62_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function toBase62(n: number): string {
	if (n === 0) {
		return '0';
	}
	let result = '';
	while (n > 0) {
		result = BASE62_DIGITS[n % BASE62_DIGITS.length] + result;
		n = Math.floor(n / BASE62_DIGITS.length);
	}

	return result;
}

export function getConfig(): UserConfig {
	const localesHash = toBase62(hash(JSON.stringify(locales)));

	return {
		base: '/vite/',

		// The console is shared with backend, so clearing the console will also clear the backend log.
		clearScreen: false,

		server: {
			// The backend allows access from any addresses, so vite also allows access from any addresses.
			host: '0.0.0.0',
			allowedHosts: host ? [host] : undefined,
			port: 5173,
			strictPort: true,
			hmr: {
				// バックエンド経由での起動時、Viteは5173経由でアセットを参照していると思い込んでいるが実際は3000から配信される
				// そのため、バックエンドのWSサーバーにHMRのWSリクエストが吸収されてしまい、正しくHMRが機能しない
				// クライアント側のWSポートをViteサーバーのポートに強制させることで、正しくHMRが機能するようになる
				clientPort: 5173,
			},
			headers: { // なんか効かない
				'X-Frame-Options': 'DENY',
			},
		},

		plugins: [
			pluginWatchLocales(),
			...searchIndexes.map(options => pluginCreateSearchIndex(options)),
			pluginCreateSettingsSearchIndexV2(settingsControlSearchIndexV2),
			pluginVue(),
			pluginRemoveUnrefI18n(),
			// 旗鯖fork: 圧縮の後でも訳を埋められるように、訳を引いている所に印を付ける
			pluginMarkI18n({ i18nModule: __dirname + '/src/i18n.ts' }),
			pluginUnwindCssModuleClassName(),
			pluginJson5(),
			pluginGlsl({ minify: true }),
			...process.env.NODE_ENV === 'production'
				? [
					pluginReplace({
						preventAssignment: true,
						values: {
							'isChromatic()': JSON.stringify(false),
						},
					}),
				]
				: [],
		],

		resolve: {
			extensions,
			alias: {
				// 旗鯖fork: @concrnt/client が使う署名の部品（@cosmjs/crypto）が、使わない libsodium（約 0.7MB）まで読み込むので外す
				'libsodium-wrappers-sumo': __dirname + '/src/utility/concrnt/libsodium-stub.ts',
				// 旗鯖fork: sanitize-html が、使わない style 属性の検査のために postcss まで読み込むので外す
				// （試しの中には本物を使うものがあるので、build のときだけ）
				...process.env.NODE_ENV === 'production' ? { 'postcss': __dirname + '/src/utility/postcss-stub.ts' } : {},
				'@/': __dirname + '/src/',
				'@@/': __dirname + '/../frontend-shared/',
				'/client-assets/': __dirname + '/assets/',
				'/static-assets/': __dirname + '/../backend/assets/',
				'/fluent-emojis/': __dirname + '/../../fluent-emojis/dist/',
				'/fluent-emoji/': __dirname + '/../../fluent-emojis/dist/',
			},
		},

		css: {
			// 旗鯖fork: build の圧縮（lightningcss）が backdrop-filter を落として -webkit- だけを残さないよう、
			// 同じ規則の -webkit-backdrop-filter を前に並べ替える（lib/postcss-plugin-backdrop-filter-order.ts）。
			postcss: {
				plugins: [postcssBackdropFilterOrder()],
			},
			lightningcss: {
				exclude: Features.LightDark,
			},
			modules: {
				generateScopedName(name, filename, _css): string {
					const id = (path.relative(__dirname, filename.split('?')[0]) + '-' + name).replace(/[\\\/\.\?&=]/g, '-').replace(/(src-|vue-)/g, '');
					if (process.env.NODE_ENV === 'production') {
						return 'x' + toBase62(hash(id));
					} else {
						return id;
					}
				},
			},
			preprocessorOptions: {
				scss: {
					api: 'modern-compiler',
				},
			},
		},

		define: {
			_VERSION_: JSON.stringify(meta.version),
			_BASEDMISSKEYVERSION_: JSON.stringify(meta.basedMisskeyVersion),
			_GIT_HASH_: JSON.stringify(gitHash),
			_LANGS_: JSON.stringify(Object.entries(locales).map(([k, v]) => [k, v._lang_])),
			_ENV_: JSON.stringify(process.env.NODE_ENV),
			_DEV_: process.env.NODE_ENV !== 'production',
			_PERF_PREFIX_: JSON.stringify('CherryPick:'),
			__VUE_OPTIONS_API__: true,
			__VUE_PROD_DEVTOOLS__: false,
		},

		build: {
			target: [
				'chrome130',
				'firefox132',
				'safari18.2',
			],
			manifest: 'manifest.json',
			rollupOptions: {
				input: {
					i18n: './src/i18n.ts',
					entry: './src/_boot_.ts',
				},
				external: externalPackages.map(p => p.match),
				preserveEntrySignatures: 'allow-extension',
				output: {
					/*
					旗鯖fork(G9): vite 8(rolldown) で manualChunks が廃止され codeSplitting.groups へ。
					⚠️G10でMkLightbox系(新ビューワー)へ移行しphotoswipeへの参照がsrc配下から0件になったため、
					photoswipe専用グループは削除して上流2026.7.0の形へ揃えた。
					*/
					codeSplitting: {
						groups: [{
							name: 'vue',
							// 旗鯖fork: vue そのものだけ。vuedraggable などの名前にも当たると、並べ替えの部品と Vue のコンパイラまで起動時に読まれる
							test: /node_modules[\\/]vue[\\/]dist[\\/]vue\.runtime\.esm-bundler/,
						}, {
							// split i18n related module to distinct module
							name: 'i18n',
							includeDependenciesRecursively: false,
							// 旗鯖fork: この名前のファイルだけ。hatask-phrases-i18n.ts などの大きな訳まで起動時に読まない
							test: /[\\/](?:i18n|locale)\.ts/,
						}],
					},
					entryFileNames: `scripts/${localesHash}-[hash:8].js`,
					chunkFileNames: `scripts/${localesHash}-[hash:8].js`,
					// 旗鯖fork: 訳は JS にだけ埋まるので、フォント・画像・CSS の名前には訳のハッシュを付けない。訳だけを変えた更新で取り直しにならない
					assetFileNames: 'assets/[hash:8][extname]',
					paths(id) {
						for (const p of externalPackages) {
							if (p.match.test(id)) {
								return p.path(id, p.match);
							}
						}

						return id;
					},
				},
			},
			cssCodeSplit: true,
			outDir: __dirname + '/../../built/_frontend_vite_',
			assetsDir: '.',
			emptyOutDir: false,
			sourcemap: process.env.NODE_ENV === 'development',
			reportCompressedSize: false,

			// https://vitejs.dev/guide/dep-pre-bundling.html#monorepos-and-linked-dependencies
			commonjsOptions: {
				include: [/misskey-js/, /misskey-reversi/, /misskey-bubble-game/, /node_modules/],
			},
		},

		worker: {
			format: 'es',
		},

		test: {
			environment: 'happy-dom',
			// 旗鯖fork: Node 22+ の実験的 webstorage getter が happy-dom の localStorage を
			// 覆い隠して読込時エラーになるのを防ぐ(詳細は test/vitest-setup.ts)。
			setupFiles: ['./test/vitest-setup.ts'],
			// 旗鯖fork: 言語データを1回だけ作ってテストへ渡す(詳細は test/vitest-global-setup.ts)。
			globalSetup: ['./test/vitest-global-setup.ts'],
			deps: {
				optimizer: {
					web: {
						include: [
							// XXX: misskey-dev/browser-image-resizer has no "type": "module"
							'browser-image-resizer',
						],
					},
				},
			},
			includeSource: ['src/**/*.ts'],
			// 旗鯖fork: test/e2e/*.spec.ts は Playwright 専用(`@playwright/test`前提)。
			// vitestのデフォルトincludeは*.spec.tsも拾ってしまうため明示的に除外する。
			exclude: ['**/node_modules/**', '**/dist/**', 'test/e2e/**'],
		},
	};
}

const config = defineConfig(({ command, mode }) => getConfig());

export default config;
