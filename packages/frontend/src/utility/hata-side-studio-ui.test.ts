/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string) => readFileSync(`${process.cwd()}/src/${path}`, 'utf8');
/** 編集画面の全部。ページは枠だけで、中身は components/hata-side-studio に分かれている */
const readStudio = () => [
	read('pages/hata-side-studio.vue'),
	...readdirSync(`${process.cwd()}/src/components/hata-side-studio`).sort().map(name => read(`components/hata-side-studio/${name}`)),
].join('\n');

describe('HataSideStudio UI integration', () => {
	test('ノートボタンの肉球アイコン・色・グラデーションをプレビューと実サイドメニューへ反映する', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		expect(studio).toContain('v-model="postButton.icon"');
		expect(studio).toContain("icon: 'ti ti-paw'");
		expect(studio).toContain('<StudioColors v-if="!studio.isUiS" :item="postButton"');
		expect(studio).toContain(':style="studio.postButtonStyle(profile.postButton)"');
		expect(simple.match(/:style="studioPostButtonStyle"/g)).toHaveLength(2);
		expect(simple.match(/:style="studioPostButtonStyle"[^>]*>\s*<i :class="composeIcon"/g)).toHaveLength(2);
		expect(simple).toContain("studioProfile.value.postButton.icon === 'paw' ? 'ti ti-paw' : 'ti ti-pencil'");
	});

	test('モバイルのHataskey UIドロワーにも固定のもっとメニューを表示する', () => {
		const simple = read('ui/simple.vue');
		expect(simple).toContain('data-hatasaba-mobile-more');
		expect(simple).toContain('@click="openMore($event, true)"');
		expect(simple).toContain("if (id === 'more' && ev && simpleDrawerShowing.value)");
		expect(simple).toContain('if (closeMobileDrawerAfter) simpleDrawerShowing.value = false;');
	});

	test('Hataskプレビューはローカル日付を使い、アーカイブ済みTodoを保留数から除外する', () => {
		const simple = read('ui/simple.vue');
		expect(simple).toContain("return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;");
		expect(simple).toContain('todos.filter(todo => todo.done !== true && todo.archivedAt == null)');
	});

	test('縮小サイドバーは専用ボタン配列だけを描画し、縦一列を固定する', () => {
		const simple = read('ui/simple.vue');
		const studio = readStudio();
		expect(simple).toContain('v-for="item in studioCollapsedButtons"');
		expect(simple).toContain('内幅48pxへ左右2pxずつ余白を残し');
		expect(simple).toContain('flex-direction:column');
		expect(simple).toContain('width:calc(100% - 4px)');
		expect(simple).toContain('max-width:44px');
		expect(simple).not.toMatch(/v-for="item in studioCollapsedButtons"[\s\S]{0,300}type === 'widget'/);
		expect(simple).toContain("item.type !== 'button' || item.borderVisible !== false");
		expect(studio).toContain("node.type !== 'button' || node.borderVisible !== false");
		expect(studio).toContain('copy.showBorder');
		expect(studio).toContain('copy.collapsedBorderHiddenDescription');
	});

	test('外部通知はStudioプロファイルの保存位置で描画し、未連携時だけ隠して未読を表示する', () => {
		const simple = read('ui/simple.vue');
		expect(simple).toContain("const isExternalLinked = computed(() => prefer.r['external.enabled'].value && prefer.r['external.token'].value != null);");
		expect(simple).toContain("if (menuId === 'externalNotifications') return isExternalLinked.value;");
		expect(simple).toContain("if (item.id === 'externalNotifications' && !isExternalLinked.value) continue;");
		expect(simple).toContain('externalNotifications: () => goToExternalNotifications()');
		expect(simple.match(/item\.menuId==='externalNotifications' && extNotifHasUnread/g)).toHaveLength(1);
		expect(simple.match(/child\.menuId==='externalNotifications' && extNotifHasUnread/g)).toHaveLength(2);
		expect(simple.match(/node\.menuId==='externalNotifications' && extNotifHasUnread/g)).toHaveLength(2);
		expect(simple).not.toContain("!studioCollapsedButtons.some(item => item.menuId === 'externalNotifications')");
		expect(simple).not.toContain("!studioExpandedMenuIds.has('externalNotifications')");
		expect(simple).not.toContain('const studioExpandedMenuIds');
		expect(simple).not.toContain('const extNotifItem');
		expect(simple).not.toContain('basic.items.splice(notifIdx2 + 1');
	});

	test('Hataskey UIの通知・外部通知・お知らせバッジをメニューボタンの縦中央へ揃える', () => {
		const simple = read('ui/simple.vue');
		for (const selector of ['.sbBadge', '.sbExtDot', '.sbDot', '.sbNotifDot']) {
			const block = simple.slice(simple.indexOf(`${selector} {`), simple.indexOf('}', simple.indexOf(`${selector} {`)));
			expect(block).toContain('top:50%');
			expect(block).toContain('transform:translateY(-50%)');
		}
	});

	test('外部通知とそれを含むグループは、確認ダイアログより前に削除を拒否する', () => {
		const studio = readStudio();
		const requestRemove = studio.slice(studio.indexOf('async function requestRemoveNode'), studio.indexOf('const usedMenuIds'));
		expect(studio).toContain('hataSideStudioNodeContainsRequiredMenu');
		expect(requestRemove).toContain('if (hataSideStudioNodeContainsRequiredMenu(node))');
		expect(requestRemove).toContain("os.toast(i18n.ts._hata._sidebarEditor.alwaysVisible, 'ti ti-lock')");
		expect(requestRemove.indexOf('hataSideStudioNodeContainsRequiredMenu(node)')).toBeLessThan(requestRemove.indexOf('askConfirm'));
		expect(requestRemove.indexOf('return;')).toBeLessThan(requestRemove.indexOf('askConfirm'));
	});

	test('編集画面は拡大と縮小の相互コピー、PC 3 列、削除モードを備える', () => {
		const studio = readStudio();
		expect(studio).toContain('copyLayout(\'expandedToCollapsed\')');
		expect(studio).toContain('copyLayout(\'collapsedToExpanded\')');
		expect(studio).toContain('grid-template-columns: 300px minmax(0, 1fr) 372px');
		expect(studio).toContain('deleteMode = !deleteMode');
		expect(studio).toContain('copy.saveChangesQuestion');
		expect(studio).toContain('src: url(\'/client-assets/Righteous-Regular.woff2\')');
		expect(studio).toContain('font-family: \'Righteous\'');
		expect(studio).toContain('instance.iconUrl');
		expect(studio).toContain('$i?.avatarUrl');
		expect(studio).toContain('copy.importCurrentOrder');
		expect(studio).toContain('<StudioPicker v-if="pick"');
		expect(studio).toContain('<StudioItemPanel');
	});

	test('項目の設定はグラデーション、グループ編集を実際の操作へ接続する', () => {
		const studio = readStudio();
		expect(studio).toContain('v-model="gradient.gradientEnabled"');
		expect(studio).toContain('copy.secondColor');
		expect(studio).toContain('copy.colorTransition');
		expect(studio).toContain(':style="{ background: gradientCss(gradient) }"');
		expect(studio).toContain('@update:modelValue="setLayout(node, $event)"');
		expect(studio).toContain('copy.grid');
		expect(studio).toContain('copy.mergeIntoAnotherGroup');
	});

	test('グループへのドラッグ、並び順の一覧、機能ラベルを省略しない', () => {
		const studio = readStudio();
		expect(studio).toContain('copy.dropButtonOrWidgetHere');
		expect(studio).toContain('studio.stepNode(entry.node.id, -1)');
		expect(studio).toContain("drag.grab($event, entry.node.id, 'list')");
		expect(studio).toContain(':data-studio-gap="entry.containerId"');
		expect(studio).toContain(':data-off="!drag.canDropInto(entry.containerId) || undefined"');
		expect(studio).toContain('onBlocked: warnLarge');
		for (const label of ['copy.widget', 'copy.group', 'copy.button']) expect(studio).toContain(`label: ${label} }`);
	});

	test('指のドラッグは座標から入れ先を判定し、長押しの前はスクロールに任せる', () => {
		const studio = readStudio();
		expect(studio).toContain('window.document.elementFromPoint(point.x, point.y)');
		expect(studio).toContain("addEventListener('touchmove', blockScroll, { passive: false })");
		expect(studio).toContain('distance > TOUCH_SLIP');
		expect(studio).toContain('window.setTimeout(() => {\n				void begin();');
		expect(studio).toContain('class="hst-trash hst-dropbar" data-studio-trash');
	});

	test('丸型を固定寸法へ収め、錠剤型を左右対称にする', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		expect(studio).toContain('.previewButton[data-shape="circle"] { width:44px');
		expect(studio).toContain('.previewButton[data-shape="pill"] { width:calc(100% - 8px);margin-inline:4px');
		expect(studio).toContain('.collapsedButton { position:relative;display:grid!important;place-items:center;align-self:center;flex:0 0 44px!important;width:44px!important;min-width:44px!important;max-width:44px!important;');
		expect(simple).toContain('.hssButton[data-hss-shape="circle"]');
		expect(simple).toContain('width:calc(100% - 4px);margin-inline:2px;border-radius:999px');
		expect(studio).toContain("{ value: 'pill', label: copy.capsule }");
	});

	test('枠線の四隅を選択枠や回転で切らず、回転時だけ必要な上下幅を予約する', () => {
		const studio = readStudio();
		expect(studio).toContain("'--hss-rotation-space': `${rotationSpace}px`");
		expect(studio).toContain('margin-block:var(--hss-rotation-space,0)');
		expect(studio).toContain('background-clip:padding-box');
		expect(studio).toContain('outline:2px solid var(--studioAccent)');
		expect(studio).not.toContain('box-shadow:inset 0 0 0 2px var(--studioAccent)');
	});

	test('全native widgetを実コンポーネントで描画し、サイズ別設定を編集できる', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		expect(studio).toContain('HATA_SIDE_WIDGET_REGISTRY');
		expect(studio).toContain('resolveDynamicComponent(`widget-${nativeKind}`)');
		expect(studio).toContain('node.sizeSettings[size.value].data');
		expect(studio).toContain('copy.widgetContent');
		expect(simple).toContain('studioWidgetComponent');
		expect(simple).toContain(':widget="studioWidgetModel(');
	});

	test('低コントラストのグループへ端末内判定の印と一括文字色変更を出す', () => {
		const studio = readStudio();
		expect(studio).toContain('inspectHataSideContrast');
		expect(studio).toContain('copy.lowContrastColors');
		expect(studio).toContain('applyGroupTextColor');
		expect(studio).toContain('for (const child of group.children) child.foreground = color');
	});

	test('確認・使い方はTeleportの窓で表示し、終了は設定へreplaceする', () => {
		const studio = readStudio();
		expect(studio).toContain('<Teleport to="body">');
		expect(studio.match(/<Teleport to="body">/g)).toHaveLength(1);
		expect(studio).toContain('<StudioGuide v-if="tutorialOpen"');
		expect(studio).toContain('<StudioWindow v-if="leaveConfirmOpen"');
		expect(studio).toContain('<StudioWindow v-if="dialog"');
		expect(studio).toContain('z-index: 3500000');
		expect(studio).toContain("claimAchievement('hataSideStudioPioneer')");
		expect(studio).toContain("studioRouter.replace('/settings/hata-custom')");
		expect(studio).not.toContain('modalBackdrop');
	});

	test('Hataskey UIデッキで内側の戻るボタンを隠し、Studioの窓と保存操作を前面で保つ', () => {
		const studio = readStudio();
		expect(studio).toContain("miLocalStorage.getItem('ui') === 'simple' && prefer.r['simpleUi.deckMode'].value === true");
		expect(studio).toContain('v-if="!isHatasabaDeckUi"');
		expect(studio).toContain("querySelector<HTMLElement>('input, select')");
		expect(studio).toContain('{{ hasChanges ? copy.save : copy.saved }}');
		expect(studio).not.toContain(':disabled="!hasChanges"');
		expect(studio).toContain('cloneHataSideStudioStore(hataSideStudioStore.value)');
	});

	test('ホバー操作、列崩れ防止、ドラッグ先削除、ワイド幅を実装する', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		expect(studio).toContain('canSetNodeSize');
		expect(studio).toContain('canSetRootColumns');
		expect(studio).toContain('canSetGroupColumns');
		expect(studio).toContain('canPlaceHataSideNode');
		expect(studio).toContain('data-studio-trash');
		expect(studio).toContain('copy.insertHere');
		expect(studio).toContain('opacity:0;visibility:hidden;pointer-events:none');
		expect(studio).toContain('[data-node-id]:hover > .dragHandle');
		expect(studio).toContain("profile.expanded.width === 'wide'");
		expect(simple).toContain("studioProfile.expanded.width === 'wide'");
		expect(simple).toContain('.sidebarWide');
	});

	test('ウィジェット補正をHataSideStudio内だけへ閉じ、専用の花・地震表示を使う', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		const flowers = read('components/HataSideStudioFlowers.vue');
		const earthquake = read('components/HataSideStudioEarthquake.vue');
		expect(studio).toContain('HataSideStudioFlowers');
		expect(studio).toContain('HataSideStudioEarthquake');
		expect(simple).toContain('data-hss-kind');
		expect(simple).toContain('onStudioWidgetWheel');
		expect(flowers).toContain('{{ flower.progress }}%');
		expect(flowers).toContain('{{ remainingText }}');
		expect(earthquake).toContain('MkEarthquakeTicker');
		expect(earthquake).not.toContain('v-for="quake');
		expect(simple).toContain('.hssWidget[data-hss-kind="postForm"]');
		expect(simple).toContain('font-variant-numeric:tabular-nums');
		expect(simple).toContain("if (widget.kind === 'serverMetric' && widget.size === 'small') data.view = 3");
		expect(simple).toContain('--hss-aichan-scale');
		expect(studio).toContain('height:350px!important');
		expect(earthquake).toContain('transform:none');
		expect(simple).toContain('[data-scroll-anchor]:nth-child(n+3)');
	});

	test('投稿フォームの下部ツール列は独立した横スクロール幅を持つ', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		for (const source of [studio, simple]) {
			expect(source).toContain('.mkw-post-form footer > div');
			expect(source).toContain('width:max-content!important');
			expect(source).toContain('flex:0 0 38px!important');
		}
		expect(studio).toContain('onPreviewPostFormWheel');
		expect(simple).toContain("closest?.('.mkw-post-form footer')");
	});

	test('モバイルもStudioプロファイルを描画し、Hataskとサーバーメニューに起動導線を持つ', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		const hatask = read('pages/hatask.vue');
		expect(simple).toContain('$style.hssMobileRoot');
		expect(simple).toContain('submitStudioMobileSearch');
		expect(simple).toContain('copy.openHataSideStudio');
		expect(hatask).toMatch(/label:\s*'HataSideStudio'/);
		expect(hatask).toContain("routeRouter.push('/hata-side-studio')");
		expect(hatask).toMatch(/label:\s*copy\.appWhatsNew/);
		expect(hatask).toContain("import('@/components/MkHataWhatsNew.vue')");
		expect(studio).not.toContain('端末内で編集');
		expect(studio).toContain('copy.exportImportSettings');
	});

	test('縮小プレビューのモード切替はChromeでも中央に収まる固定寸法を使う', () => {
		const studio = readStudio();
		expect(studio).toContain('.sidebarPreviewCollapsed .modeToggle { width:44px;margin-inline:auto;');
		expect(studio).toContain('.modeToggle button { display:grid;place-items:center;width:100%;min-width:0;');
	});

	test('小ウィジェットを切り抜かず内容高へ伸ばし、複数行型はサイズ別の完結件数に絞る', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		expect(simple).toContain('onStudioWidgetWheel(child.kind, $event)');
		expect(simple).toContain("if (kind !== 'postForm') return;");
		expect(simple).toMatch(/\.hssWidget \{[\s\S]*?height:auto;[\s\S]*?min-height:calc\(var\(--hss-widget-min-height, 72px\) \+ 10px\);/);
		expect(simple).toContain('.hssWidgetFrame { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-min-height,72px);box-sizing:border-box;overflow:visible;');
		expect(simple).toContain('.hssWidget[data-hss-kind="trends"][data-hss-size="small"] :global(.tags > div:nth-child(n+2))');
		expect(simple).toContain('.hssWidget[data-hss-kind="federation"][data-hss-size="large"] :global(.instances > .instance:nth-child(n+4))');
		expect(simple).toContain('.hssWidget[data-hss-kind="notifications"] :global(.mkw-notifications)');
		expect(simple).toContain('height:auto!important;min-height:var(--hss-widget-min-height,112px)!important;');
		expect(simple).toContain('.hssWidget[data-hss-kind="externalNotifications"][data-hss-size="small"]');
		expect(simple).toContain('.hssWidget[data-hss-kind="photos"][data-hss-size="small"]');
		expect(simple).toContain('.hssWidget[data-hss-kind="userList"][data-hss-size="small"]');
		expect(simple).toContain('.hssWidget[data-hss-kind="chat"][data-hss-size="small"]');
		expect(simple).toContain('.hssWidget[data-hss-kind="instanceCloud"] :global(.mkw-instance-cloud canvas)');
		expect(simple).not.toContain('.hssWidget[data-hss-size="small"] .hssWidgetFrame > * { max-height:100%;overflow:hidden!important; }');
		expect(studio).toContain('.nativeWidgetPreview { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-height,160px);');
		expect(studio).toContain('.nativeWidgetFrame { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-height,160px);box-sizing:border-box;overflow:visible;');
		expect(studio).toContain('copy.contentGrowsWithoutClipping');
		expect(studio).not.toContain('.nativeWidgetPreview[data-hss-size="small"] .nativeWidgetFrame > * { max-height:100%;overflow:hidden!important; }');
	});

	test('フロント画面へTabler Iconsのライセンス文を表示しない', () => {
		const studio = readStudio();
		expect(studio).not.toContain('Tabler Iconsは');
		expect(studio).not.toContain('$style.license');
	});

	test('もっと内の項目をStudioへ移し、保存中だけランチパッドから除外する', () => {
		const studio = readStudio();
		const launchPad = read('components/MkLaunchPad.vue');
		expect(studio).toContain('navbarItemDef');
		expect(studio).toContain('createHataSideStudioSourceCatalog');
		expect(launchPad).toContain('getActiveHataSideStudioMenuIds');
		expect(launchPad).toContain('hataSideStudioStore');
		expect(launchPad).toContain('hiddenFromLaunchPad');
		expect(launchPad).toContain('normalizeHataSideStudioMenuId');
	});

	test('合意済みモックの主要操作と実データプレビューを省略しない', () => {
		const studio = readStudio();
		const simple = read('ui/simple.vue');
		const hatask = read('pages/hatask.vue');
		const routes = read('router.definition.ts');
		expect(studio).toContain('studio.addButton(id)');
		expect(studio).toContain('studio.addWidget(id');
		expect(studio).toContain('studio.addGroup()');
		expect(studio).toContain('copy.copyOrder');
		expect(studio).toContain("studio.setEditMode(expanded ? 'collapsed' : 'expanded')");
		expect(studio).toContain('instance.name');
		expect(studio).toContain('instance.iconUrl');
		expect(studio).toContain('$i?.name');
		expect(studio).toContain('$i?.avatarUrl');
		expect(studio).toContain('copy.resetProfileQuestion');
		expect(studio).toContain('leaveConfirmOpen');
		expect(studio).not.toContain('この構成を試す');
		expect(simple).toContain("api('i/notifications', { limit: 1, markAsRead: false })");
		expect(simple).toContain("api('chat/history', { room: false, limit: 1 })");
		expect(simple).toContain("api('hata/hatady/stats', { tzOffset: hatadyTzOffset() })");
		expect(simple).toContain("api('hata/feedback/available', {})");
		expect(simple).toContain("targetPath: `/hatask?tab=${tabs[index] ?? 'home'}`");
		expect(routes).toMatch(/path: '\/hatask',[\s\S]{0,100}query: \{[\s\S]{0,50}tab: 'tab'/);
		expect(hatask).toContain("routeRouter.currentRef.value.props.get('tab')");
	});

	test('公開テーマの送受信処理は検証前の段階では実装しない', () => {
		const studio = readStudio();
		expect(studio).not.toContain('publishTheme');
		expect(studio).not.toContain('misskeyApi(\'hata/side-studio');
	});
});
