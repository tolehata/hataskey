<!--
SPDX-FileCopyrightText: Tolehata
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="timelineCollapseRoot" :class="[$style.root, { [$style.desktopLayout]: isDesktop }]" :style="{ '--simple-announcements-height': `${announcementsHeight}px`, '--note-charm-rail-width': `${CHARM_RAIL_WIDTH}px` }" :data-hata-foldable="isFoldableWide ? 'true' : undefined" :data-bambu="glassSky ? (glassEffect ? 'glass' : 'solid') : undefined" :data-shared-glass="desktopGlassBg ? 'true' : undefined" :data-note-charm-lane="noteCharmShellAvailable && isNoteCharmLanePage && isDesktop && !deckActive ? 'on' : undefined">
	<HataBambuSky v-if="glassSky" :class="$style.bambuSky" :time="glassSky"/>
	<!-- PCの通常TLでは左右も同じ背景画像を共有し、列の境界で切り抜き位置を変えない。 -->
	<div v-if="!glassSky && desktopGlassBg && $i?.bannerUrl" :class="$style.desktopBanner" aria-hidden="true">
		<img :src="$i.bannerUrl" :class="$style.timelineBannerImg" alt=""/>
	</div>
	<!-- PC/タブレット: オリジナル左サイドバー (上部メニューモード時は隠す) -->
	<nav v-if="isDesktop && !topNavActive" :class="[$style.sidebar, { [$style.sidebarSolid]: !glassEffect, [$style.sidebarWide]: !sidebarFolded && studioProfile.expanded.width === 'wide', [$style.sidebarDeckFolded]: deckActive || sidebarCollapsed }]">
		<!-- バナーすりガラス背景 -->
		<div v-if="!glassSky && glassEffect && !desktopGlassBg" :class="$style.sidebarBanner">
			<img v-if="$i?.bannerUrl" :src="$i.bannerUrl" :class="$style.sidebarBannerImg"/>
		</div>
		<div :class="$style.sidebarInner">
			<!-- ロゴ & インスタンス名 & TL設定 (上部固定) -->
			<div data-hata-collapse-part :class="$style.sbLogoRow">
				<div :class="$style.sbLogo" @click="openInstanceMenuMobile">
					<img v-if="instanceIconUrl" :src="instanceIconUrl" :class="$style.sbLogoImg"/>
					<div :class="$style.sbLogoWrap">
						<span :class="$style.sbLogoSub">{{ copy.hereIs }}</span>
						<span :class="$style.sbLogoText">{{ instanceNameStr }}</span>
					</div>
				</div>
				<!-- 旗鯖fork(タスク6): 拡大表示時のみ、TL設定ボタンと縮小ボタンを表示。デッキ時(強制縮小)は出さない。 -->
				<button v-if="!sidebarCollapsed && !deckActive" v-tooltip="copy.timelineSettings" :class="$style.sbLogoAction" @click.stop="openTlOptions"><i class="ti ti-adjustments"></i></button>
				<button v-if="!sidebarCollapsed && !deckActive" v-tooltip="copy.collapseMenu" :class="$style.sbLogoAction" @click.stop="toggleSidebarCollapse"><i class="ti ti-chevron-left"></i></button>
			</div>
			<!-- 旗鯖fork(タスク6): 縮小表示時、サーバーアイコンの下に拡大ボタン[＞]を表示。デッキ時は出さない。 -->
			<button v-if="sidebarCollapsed && !deckActive" v-tooltip="copy.expandMenu" data-hata-collapse-part :class="$style.sbExpandBtn" @click.stop="toggleSidebarCollapse"><i class="ti ti-chevron-right"></i></button>

			<!-- 旗鯖fork: メニュー群はこのスクロール領域に閉じ込め、下部の投稿/アカウントは
                 固定する。メニューが増えてもノート/アカウントがスクロールで隠れない。 -->
			<div :class="[$style.sbScrollWrap, { [$style.fadeTop]: sbFadeTop, [$style.fadeBottom]: sbFadeBottom }]">
				<div ref="sbScrollEl" data-hata-collapse-group :class="$style.sbScroll" @scroll="onSbScroll" @pointerdown="preloadMenuPage">
					<!-- ナビ項目（prefer同期の並び順） -->
					<div :class="[$style.sbNav, $style.hssRoot]" :data-hss-mode="sidebarFolded ? 'collapsed' : 'expanded'" :style="{ '--hss-normal-columns': String(studioProfile.expanded.columns) }">
						<!-- HataSideStudio: 縮小表示は専用順序のボタンだけを必ず縦一列で描画する。
						     グループ/ウィジェットは縮小側の型に存在しないため、CSS崩れではなく構造上表示されない。 -->
						<template v-if="sidebarFolded">
							<button v-for="item in studioCollapsedButtons" v-show="studioMenuItemAvailable(item.menuId)" :key="item.id" v-tooltip.right="studioButtonLabel(item)" :class="[$style.sbItem, $style.hssCollapsedItem, { [$style.sbActive]: sidebarItemActive(item.menuId) }]" :data-menu-id="item.menuId" :data-hss-shape="item.shape" :style="studioItemStyle(item)" @click="studioItemClick(item, $event)">
								<HataAppNavIcon v-if="hataAppForMenuIcon(item.menuId, item.icon)" :app="hataAppForMenuIcon(item.menuId, item.icon)!" :size="item.size === 'small' ? 20 : 22" :monochrome="footerIsDark && item.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(item), $style.sbIcon]"></i>
								<template v-if="item.menuId==='notifications' && hasUnreadNotif">
									<span v-if="showUnreadNotifCount && unreadNotifCount > 0" :class="$style.sbBadge">{{ unreadNotifCount > 99 ? '99+' : unreadNotifCount }}</span>
									<span v-else :class="$style.sbNotifDot"></span>
								</template>
								<span v-if="item.menuId==='announcements' && hasUnreadAnnouncements" :class="$style.sbDot"></span>
								<span v-if="item.menuId==='chat' && hasUnreadChat" :class="$style.sbNotifDot"></span>
								<span v-if="item.menuId==='externalNotifications' && extNotifHasUnread" :class="$style.sbExtDot"></span>
							</button>
						</template>
						<template v-else>
							<template v-for="node in studioExpandedNodes" :key="node.id">
								<div v-if="node.type === 'group'" :class="$style.hssGroup" :data-hss-masonry="node.masonry ? 'on' : 'off'" :style="studioGroupStyle(node)">
									<div v-if="node.showName" :class="$style.hssGroupTitle">{{ getHataSideStudioGroupDisplayName(node.name) }}</div>
									<div :class="$style.hssGroupGrid" :data-hss-columns="node.columns" :style="{ '--hss-columns': String(node.columns) }">
										<template v-for="child in node.children" :key="child.id">
											<div v-if="child.type === 'button'" v-show="studioMenuItemAvailable(child.menuId)" :class="$style.hssItemSlot" :data-hss-shape="child.shape" :data-hss-size="child.size" :style="studioItemStyle(child)">
												<form v-if="isStudioSearchButton(child)" :class="[$style.sbItem, $style.hssButton, $style.hssSearchButton]" :data-hss-shape="child.shape" :data-hss-size="child.size" role="search" @submit.prevent="submitStudioSearch">
													<HataAppNavIcon v-if="hataAppForMenuIcon(child.menuId, child.icon)" :app="hataAppForMenuIcon(child.menuId, child.icon)!" :size="child.size === 'small' ? 20 : 22" :monochrome="footerIsDark && child.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(child), $style.sbIcon]"></i>
													<input name="query" type="search" :placeholder="copy.searchPlaceholder" :aria-label="copy.searchQuery" @click.stop>
													<button type="submit" :aria-label="copy.searchSubmit" @click.stop><i class="ti ti-arrow-right"></i></button>
												</form>
								<button v-else v-tooltip.right="!child.showLabel ? studioButtonLabel(child) : null" :class="[$style.sbItem, $style.hssButton, { [$style.sbActive]: sidebarItemActive(child.menuId) }]" :data-hss-shape="child.shape" :data-hss-size="child.size" :data-menu-id="child.menuId" type="button" @click="studioItemClick(child, $event)">
													<HataAppNavIcon v-if="hataAppForMenuIcon(child.menuId, child.icon)" :app="hataAppForMenuIcon(child.menuId, child.icon)!" :size="child.size === 'small' ? 20 : 22" :monochrome="footerIsDark && child.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(child), $style.sbIcon]"></i><HataAppWordmark v-if="child.showLabel && hataAppForMenuLabel(child.menuId, studioButtonLabel(child), child.icon)" :app="hataAppForMenuLabel(child.menuId, studioButtonLabel(child), child.icon)!" :class="$style.sbLabel" :onDark="footerIsDark" :inheritColor="sidebarItemActive(child.menuId)"/><span v-else-if="child.showLabel" :class="$style.sbLabel">{{ studioButtonLabel(child) }}</span><span v-if="child.size === 'large'" :class="$style.hssButtonLines"><span v-for="line in studioButtonLines(child.menuId)" :key="line">{{ line }}</span></span>
													<template v-if="child.menuId==='notifications' && hasUnreadNotif"><span v-if="showUnreadNotifCount && unreadNotifCount > 0" :class="$style.sbBadge">{{ unreadNotifCount > 99 ? '99+' : unreadNotifCount }}</span><span v-else :class="$style.sbNotifDot"></span></template>
													<span v-if="child.menuId==='announcements' && hasUnreadAnnouncements" :class="$style.sbDot"></span><span v-if="child.menuId==='chat' && hasUnreadChat" :class="$style.sbNotifDot"></span><span v-if="child.menuId==='externalNotifications' && extNotifHasUnread" :class="$style.sbExtDot"></span>
												</button>
												<div v-if="child.size === 'large' && studioButtonSignals(child.menuId).length" :class="$style.hssButtonSignals"><button v-for="signal in studioButtonSignals(child.menuId)" :key="signal.label" type="button" @click.stop="openStudioButtonSignal(signal)">{{ signal.label }}</button></div>
											</div>
											<div v-else :class="$style.hssWidget" :data-hss-kind="child.kind" :data-hss-content="studioWidgetContent(child)" :data-hss-shape="child.shape" :data-hss-size="child.size" :style="studioItemStyle(child)">
												<div :class="$style.hssWidgetFrame" @wheel="onStudioWidgetWheel(child.kind, $event)">
													<HataSideStudioFlowers v-if="child.kind === 'hataskFlowers' || child.kind === 'flowers'" :size="child.size"/>
													<HataSideStudioEarthquake v-else-if="child.kind === 'earthquake'" :size="child.size"/>
													<component :is="studioWidgetComponent(child)" v-else-if="studioWidgetComponent(child)" :key="studioWidgetRenderKey(child)" :widget="studioWidgetModel(child)" @updateProps="updateStudioWidgetProps(child.id, $event)"/>
													<button v-else type="button" :class="$style.hssWidgetFallback" @click="studioWidgetClick(child.kind)"><i :class="studioWidgetIcon(child.kind)"></i><span><b>{{ studioWidgetValue(child.kind) }}</b><small v-if="studioWidgetContent(child) !== 'compact'">{{ studioWidgetLabel(child) }}</small><small v-if="studioWidgetContent(child) === 'detail'">{{ studioWidgetDetail(child.kind) }}</small></span></button>
												</div>
											</div>
										</template>
									</div>
								</div>
								<div v-else-if="node.type === 'button'" v-show="studioMenuItemAvailable(node.menuId)" :class="$style.hssItemSlot" :data-hss-shape="node.shape" :data-hss-size="node.size" :style="studioItemStyle(node)">
									<form v-if="isStudioSearchButton(node)" :class="[$style.sbItem, $style.hssButton, $style.hssSearchButton]" :data-hss-shape="node.shape" :data-hss-size="node.size" role="search" @submit.prevent="submitStudioSearch">
										<HataAppNavIcon v-if="hataAppForMenuIcon(node.menuId, node.icon)" :app="hataAppForMenuIcon(node.menuId, node.icon)!" :size="node.size === 'small' ? 20 : 22" :monochrome="footerIsDark && node.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(node), $style.sbIcon]"></i><input name="query" type="search" :placeholder="copy.searchPlaceholder" :aria-label="copy.searchQuery" @click.stop><button type="submit" :aria-label="copy.searchSubmit" @click.stop><i class="ti ti-arrow-right"></i></button>
									</form>
									<template v-else>
										<button v-tooltip.right="!node.showLabel ? studioButtonLabel(node) : null" :class="[$style.sbItem, $style.hssButton, { [$style.sbActive]: sidebarItemActive(node.menuId) }]" :data-hss-shape="node.shape" :data-hss-size="node.size" :data-menu-id="node.menuId" type="button" @click="studioItemClick(node, $event)"><HataAppNavIcon v-if="hataAppForMenuIcon(node.menuId, node.icon)" :app="hataAppForMenuIcon(node.menuId, node.icon)!" :size="node.size === 'small' ? 20 : 22" :monochrome="footerIsDark && node.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(node), $style.sbIcon]"></i><HataAppWordmark v-if="node.showLabel && hataAppForMenuLabel(node.menuId, studioButtonLabel(node), node.icon)" :app="hataAppForMenuLabel(node.menuId, studioButtonLabel(node), node.icon)!" :class="$style.sbLabel" :onDark="footerIsDark" :inheritColor="sidebarItemActive(node.menuId)"/><span v-else-if="node.showLabel" :class="$style.sbLabel">{{ studioButtonLabel(node) }}</span><span v-if="node.size === 'large'" :class="$style.hssButtonLines"><span v-for="line in studioButtonLines(node.menuId)" :key="line">{{ line }}</span></span><span v-if="node.menuId==='externalNotifications' && extNotifHasUnread" :class="$style.sbExtDot"></span></button>
										<div v-if="node.size === 'large' && studioButtonSignals(node.menuId).length" :class="$style.hssButtonSignals"><button v-for="signal in studioButtonSignals(node.menuId)" :key="signal.label" type="button" @click.stop="openStudioButtonSignal(signal)">{{ signal.label }}</button></div>
									</template>
								</div>
								<div v-else :class="$style.hssWidget" :data-hss-kind="node.kind" :data-hss-content="studioWidgetContent(node)" :data-hss-shape="node.shape" :data-hss-size="node.size" :style="studioItemStyle(node)">
									<div :class="$style.hssWidgetFrame" @wheel="onStudioWidgetWheel(node.kind, $event)">
										<HataSideStudioFlowers v-if="node.kind === 'hataskFlowers' || node.kind === 'flowers'" :size="node.size"/>
										<HataSideStudioEarthquake v-else-if="node.kind === 'earthquake'" :size="node.size"/>
										<component :is="studioWidgetComponent(node)" v-else-if="studioWidgetComponent(node)" :key="studioWidgetRenderKey(node)" :widget="studioWidgetModel(node)" @updateProps="updateStudioWidgetProps(node.id, $event)"/>
										<button v-else type="button" :class="$style.hssWidgetFallback" @click="studioWidgetClick(node.kind)"><i :class="studioWidgetIcon(node.kind)"></i><span><b>{{ studioWidgetValue(node.kind) }}</b><small v-if="studioWidgetContent(node) !== 'compact'">{{ studioWidgetLabel(node) }}</small><small v-if="studioWidgetContent(node) === 'detail'">{{ studioWidgetDetail(node.kind) }}</small></span></button>
									</div>
								</div>
							</template>
						</template>
						<!-- 旗鯖fork: かつてここに「リロード」をハードコード表示していたが、
                     ユーザーが設定UIから非表示・並び替えできるよう、通常の sidebar 項目として
                     def.ts と sidebarItemClick map に統合した (v5 マイグレで既存ユーザーにも追加)。 -->
					</div>

					<div :class="$style.sbDivider"></div>

					<!-- 設定 & リアルタイムモード -->
					<div :class="$style.sbNav">
						<button v-tooltip.right="sidebarFolded ? copy.more : null" :class="$style.sbItem" @click="openMore($event)">
							<i class="ti ti-dots" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.more }}</span>
						</button>
						<button v-tooltip.right="sidebarFolded ? copy.settings : null" :class="$style.sbItem" data-preload-page="/settings" @click="goToSettings">
							<i class="ti ti-settings" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.settings }}</span>
						</button>
						<button v-tooltip.right="sidebarFolded ? copy.realtime : null" :class="[$style.sbItem, { [$style.sbActive]: isRealtimeMode }]" @click="toggleRealtimeMode">
							<i :class="[isRealtimeMode ? 'ti ti-bolt' : 'ti ti-bolt-off', $style.sbIcon]"></i>
							<span :class="$style.sbLabel">{{ copy.realtime }}</span>
							<span :class="[$style.sbOnOff, { [$style.sbOnOffOn]: isRealtimeMode }]">{{ isRealtimeMode ? copy.on : copy.off }}</span>
						</button>
					</div>

					<!-- 管理者/モデレーター用 -->
					<template v-if="$i && ($i.isAdmin || $i.isModerator)">
						<div :class="$style.sbDivider"></div>
						<div :class="$style.sbNav">
							<button v-tooltip.right="sidebarFolded ? copy.controlPanel : null" :class="[$style.sbItem, { [$style.sbActive]: isAdminPage }]" data-preload-page="/admin" @click="goToAdmin">
								<i class="ti ti-dashboard" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.controlPanel }}</span>
							</button>
						</div>
					</template>
				</div>
			</div>

			<!-- 下部: 投稿 + アカウント (固定) -->
			<div data-hata-collapse-group :class="$style.sbBottom">
				<!-- 旗鯖fork: Hataskey UIデッキUI使用中は、ノートボタンの上にリロードボタンを固定表示 -->
				<button v-if="deckActive" ref="sbReloadBtnEl" v-tooltip.right="sidebarFolded ? copy.reload : null" :class="$style.sbReloadBtn" @click="reloadPage($event)">
					<i class="ti ti-refresh"></i>
				</button>
				<button v-tooltip.right="sidebarFolded ? composeLabel : null" :aria-label="composeLabel" :class="$style.sbPostBtn" :style="studioPostButtonStyle" data-cy-open-post-form @click="playSimpleNavMotion($event, 'post'); onPostClick()">
					<i :class="composeIcon"></i>
				</button>
				<!-- 旗鯖fork: デッキモード切替トグル (アカウント表示の上) -->
				<div :class="$style.sbModeToggle">
					<button v-tooltip="copy.standardView" :class="[$style.sbModeBtn, { [$style.sbModeActive]: !deckMode }]" @click="setDeckMode(false)">
						<i class="ti ti-device-mobile"></i>
					</button>
					<button v-tooltip="copy.deckView" :class="[$style.sbModeBtn, { [$style.sbModeActive]: deckMode }]" @pointerenter="preloadDeck" @pointerdown="preloadDeck" @click="setDeckMode(true)">
						<i class="ti ti-layout-columns"></i>
					</button>
				</div>
				<div :class="$style.sbBottomRow">
					<button v-tooltip.right="sidebarFolded ? copy.account : null" :class="$style.sbAccount" @click="openAccountMenu">
						<img v-if="$i?.avatarUrl" :src="$i.avatarUrl" :class="$style.sbAvatarImg"/>
						<span :class="$style.sbUsername">@{{ $i?.username }}</span>
					</button>
				</div>
			</div>
		</div>
	</nav>

	<div :class="$style.mainColumn">
		<!-- 同じ背景画像で、ノート列と外側のチャーム領域を覆う。スクロール領域の外に置く。 -->
		<div v-if="!glassSky && timelineGlassBg && !desktopGlassBg && $i?.bannerUrl" :class="$style.timelineBanner">
			<img :src="$i.bannerUrl" :class="$style.timelineBannerImg"/>
		</div>
		<div :class="$style.mainColumnInner">
			<div v-if="$i" ref="announcementsEl" :class="$style.announcementsBanner">
				<XAnnouncements/>
			</div>
			<!-- 旗鯖fork: 上部メニューモードのナビバー(横並びピル型/常時固定)。デッキ併用時はこの下にデッキツールバーが来る。 -->
			<nav v-if="topNavActive" data-htk-weather-footer data-hata-collapse-group :class="[$style.topNav, { [$style.topNavSolid]: !glassEffect }]" @pointerdown="preloadMenuPage">
				<button v-tooltip="instance.name ?? copy.instance" :class="$style.topNavLogo" @click="playSimpleNavMotion($event, 'layout'); openInstanceMenuMobile($event)">
					<img v-if="instance.iconUrl" :src="instance.iconUrl" :class="$style.topNavLogoImg"/>
					<i v-else class="ti ti-server"></i>
				</button>
				<button v-tooltip="isRealtimeMode ? copy.realtimeOn : copy.realtimeOff" :class="[$style.topNavItem, { [$style.topNavItemActive]: isRealtimeMode }]" @click="playSimpleNavMotion($event, 'realtime'); toggleRealtimeMode()">
					<i :class="isRealtimeMode ? 'ti ti-bolt' : 'ti ti-bolt-off'"></i><span>{{ copy.realtime }}</span>
				</button>
				<div :class="$style.topNavDivider"></div>
				<div :class="$style.topNavScroll" @wheel.prevent="onTopNavWheel">
					<template v-for="grp in sidebarGroups" :key="grp.key">
						<button v-for="item in grp.items" :key="item.id" v-tooltip="simpleMenuDisplayLabel(item.id, item.label)" :class="[$style.topNavItem, { [$style.topNavItemActive]: sidebarItemActive(item.id) }]" :data-preload-menu="item.id" @click="sidebarItemClick(item.id, $event)">
							<HataAppNavIcon v-if="hataAppForMenuIcon(item.id, item.icon)" :app="hataAppForMenuIcon(item.id, item.icon)!" :size="20" :monochrome="footerIsDark"/><i v-else :class="item.icon"></i><HataAppWordmark v-if="hataAppForMenuLabel(item.id, simpleMenuDisplayLabel(item.id, item.label), item.icon)" :app="hataAppForMenuLabel(item.id, simpleMenuDisplayLabel(item.id, item.label), item.icon)!" :onDark="footerIsDark" :inheritColor="sidebarItemActive(item.id)"/><span v-else>{{ simpleMenuDisplayLabel(item.id, item.label) }}</span>
							<span v-if="item.id==='notifications' && hasUnreadNotif" :class="$style.topNavDot"></span>
							<span v-if="item.id==='announcements' && hasUnreadAnnouncements" :class="$style.topNavDot"></span>
							<span v-if="item.id==='chat' && hasUnreadChat" :class="$style.topNavDot"></span>
							<span v-if="item.id==='externalNotifications' && extNotifHasUnread" :class="$style.topNavDotBlue"></span>
						</button>
					</template>
					<!-- 旗鯖fork: かつて「もっと」の右にリロードボタンをハードコード表示していたが、
                     sidebar 項目化したため上の v-for に統合済み(reload を非表示にしてれば出ない)。 -->
					<button v-if="$i && ($i.isAdmin || $i.isModerator)" v-tooltip="copy.controlPanel" :class="[$style.topNavItem, { [$style.topNavItemActive]: isAdminPage }]" data-preload-page="/admin" @click="playSimpleNavMotion($event, 'admin'); goToAdmin()"><i class="ti ti-dashboard"></i><span>{{ copy.adminShort }}</span></button>
				</div>
				<div :class="$style.topNavDivider"></div>
				<button v-if="deckActive" v-tooltip="copy.deckSettings" :class="$style.topNavItem" @click="playSimpleNavMotion($event, 'deck'); globalEvents.emit('toggleDeckToolbar')"><i class="ti ti-layout-board"></i><span>{{ copy.deckShort }}</span></button>
				<button v-tooltip="copy.settings" :class="$style.topNavItem" data-preload-page="/settings" @click="playSimpleNavMotion($event, 'settings'); goToSettings()"><i class="ti ti-settings"></i><span>{{ copy.settings }}</span></button>
				<button v-tooltip="composeLabel" :aria-label="composeLabel" :class="$style.topNavPost" data-cy-open-post-form @click="playSimpleNavMotion($event, 'post'); onPostClick()"><i :class="composeIcon"></i><span>{{ composeLabel }}</span></button>
				<button :class="$style.topNavAvatar" @click="openAccountMenu"><MkAvatar v-if="$i" :user="$i" :class="$style.topNavAvatarImg"/></button>
			</nav>
			<!-- Top pill navbar (timeline tabs) - scroll reactive -->
			<div
				v-show="nativeNavbarVisible || mobileToastVisible || punchVisible || connectionBarLingering" ref="topBarEl" data-hata-collapse-group
				:inert="navbarSearchOpen" :data-toast-motion="prefer.r.animation.value" :data-hidden="topBarHidden"
				:data-notification-only="mobileNotificationOnly && !punchVisible"
				:class="[$style.topBar, footerIsDark ? $style.topBarDark : $style.topBarLight]"
			>
				<div ref="topNavStackEl" :class="$style.topNavStack" :data-navbar-notice="navbarNotificationKind" :data-notification-sizing="navbarNotificationSizing" :data-pull-active="pullRefresh.active.value" :data-pull-phase="pullRefresh.state.value.phase" :data-pull-motion="newNotesMotionEnabled" :style="[navbarNotificationWidthStyle, pullRefresh.style.value, navbarPullFrameStyle]">
					<div ref="notificationOutlineEl" :class="$style.topPillFrame">
						<div v-if="navbarNotificationShowing" ref="notificationBloomEl" :class="$style.notificationBloom" :data-leaving="navbarNotificationLeaving" aria-hidden="true">
							<HataNavbarNotificationRing :target="notificationBloomEl" :source="navbarNotificationRingSource" :motion="newNotesMotionEnabled"/>
						</div>
						<MkConnectionOutline v-if="connectionNavbarOwned" :target="notificationOutlineEl" :radius="24" :suspended="navbarNotificationShowing"/>
						<HataNavbarBusyRing v-if="nativeNavbarVisible" :target="notificationOutlineEl" :motion="newNotesMotionEnabled" @visibleChange="navbarLoadingVisible = $event"/>
						<div ref="navbarPullPillEl" :class="$style.topPill" :data-connection="connectionStripOpen" :data-notification="navbarNotificationShowing" :data-new-notes="navbarNewNotesShown">
							<div :class="$style.navbarPullContent" :inert="pullRefresh.state.value.height > 8" :aria-hidden="pullRefresh.state.value.height > 8">
								<div ref="notificationTargetEl" :class="$style.notificationViewport" :data-mobile="!isDesktop" :style="{ height: `${navbarNotificationShowing ? navbarNotificationHeight : 0}px` }"></div>
								<div v-show="!mobileNotificationOnly || punchVisible" :class="$style.topPillNav" :data-concrnt-row="concrntRowShown">
									<MkMascotRestoreButton :class="$style.navbarMascot" :active="nativeNavbarVisible && !isDesktop"/>
									<div :class="$style.topPillTabs">
										<template v-for="item in highlightTopTabs" :key="item.id">
											<button v-if="item.id === 'highlights'" :ref="setHighlightsButton" type="button" :class="$style.topTabBtn" data-top-tab="highlights" :data-highlights-active="highlightsOpen" :aria-pressed="highlightsOpen" :aria-label="item.label" :title="item.label" @pointerdown="prepareHighlights()" @click="playNavbarIconMotion($event, 'highlights', highlightsOpen); toggleHighlights()">
												<i :class="item.icon" aria-hidden="true"></i>
												<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="highlightsOpen" :class="$style.topTabReveal"><span :class="$style.topTabLabel">{{ item.label }}</span></span></Transition>
											</button>
											<button v-else :class="$style.topTabBtn" :data-top-tab="item.id" :data-timeline-active="!highlightsOpen && !isCollectionTimelinePage && tab === item.id" :aria-pressed="!highlightsOpen && !isCollectionTimelinePage && tab === item.id" @click="playNavbarIconMotion($event, item.id, !highlightsOpen && !isCollectionTimelinePage && tab === item.id); switchTab(item.id as TabType)">
												<i :class="item.icon"></i>
												<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="!highlightsOpen && !isCollectionTimelinePage && tab === item.id" :class="$style.topTabReveal"><span :class="$style.topTabLabel">{{ simpleMenuDisplayLabel(item.id, item.label) }}</span></span></Transition>
											</button>
										</template>
										<!-- 旗鯖fork: 外部アカウント連携のタブ（外部ホーム・外部ローカル・CTL）を前後の区切り線でまとめる。 -->
										<div v-if="showOHTL || showOLTL || showCTL" :class="$style.topTabDivider" data-external-tabs-start></div>
										<button v-if="showOHTL" :class="[$style.topTabBtn, $style.topTabExt]" data-top-tab="ohtl" :data-timeline-active="!highlightsOpen && !isCollectionTimelinePage && tab === 'ohtl'" :aria-pressed="!highlightsOpen && !isCollectionTimelinePage && tab === 'ohtl'" @click="playNavbarIconMotion($event, 'timeline:external-home', !highlightsOpen && !isCollectionTimelinePage && tab === 'ohtl'); switchTab('ohtl')">
											<i class="ti ti-home"></i>
											<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="!highlightsOpen && !isCollectionTimelinePage && tab === 'ohtl'" :class="$style.topTabReveal"><span :class="$style.topTabLabel">{{ copy.externalHome }}</span></span></Transition>
										</button>
										<button v-if="showOLTL" :class="[$style.topTabBtn, $style.topTabExt]" data-top-tab="oltl" :data-timeline-active="!highlightsOpen && !isCollectionTimelinePage && tab === 'oltl'" :aria-pressed="!highlightsOpen && !isCollectionTimelinePage && tab === 'oltl'" @click="playNavbarIconMotion($event, 'timeline:external-local', !highlightsOpen && !isCollectionTimelinePage && tab === 'oltl'); switchTab('oltl')">
											<i class="ti ti-planet"></i>
											<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="!highlightsOpen && !isCollectionTimelinePage && tab === 'oltl'" :class="$style.topTabReveal"><span :class="$style.topTabLabel">{{ copy.externalLocal }}</span></span></Transition>
										</button>
										<button v-if="showCTL" type="button" :class="[$style.topTabBtn, $style.topTabExt]" data-top-tab="ctl" :data-concrnt-active="!highlightsOpen && !isCollectionTimelinePage && isConcrntTab" :aria-pressed="!highlightsOpen && !isCollectionTimelinePage && isConcrntTab" :aria-label="i18n.ts._hata._concrnt.ctlLabel" @click="playNavbarIconMotion($event, 'timeline:concrnt', !highlightsOpen && !isCollectionTimelinePage && isConcrntTab); switchTab('ctl')">
											<!-- 旗鯖fork: 新着の受信をつなぎ直している・取りに行きに落ちている間だけ、印の右下に小さな点（つながっている間は何も出さない） -->
											<span :class="$style.concrntMark"><i class="concrnt-icon" aria-hidden="true"></i><span v-if="concrntRealtimeDegraded" :class="$style.concrntRealtimeDot" :title="i18n.ts._hata._concrnt._ctlRow.reconnecting" data-concrnt-realtime></span></span><Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="!highlightsOpen && !isCollectionTimelinePage && isConcrntTab" :class="$style.topTabReveal"><span :class="$style.topTabLabel">CTL</span></span></Transition>
										</button>
										<div :class="$style.topTabDivider"></div>
										<div :class="$style.listTabPill" data-top-tab="list">
											<button :class="[$style.topTabBtn, { [$style.topTabActive]: isListTimelinePage }]" @click="playNavbarIconMotion($event, 'list', isListTimelinePage); openPreferredList()">
												<i class="ti ti-list"></i>
												<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="isListTimelinePage" :class="$style.topTabReveal"><span :class="$style.topTabCopy"><span :class="$style.topTabLabel">{{ copy.list }}</span><span :class="$style.topTabName">{{ activeListName }}</span></span></span></Transition>
											</button>
											<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave">
												<span v-if="isListTimelinePage" :class="$style.listTabTools">
													<button v-tooltip="copy.switchList" :class="$style.listSelectBtn" :aria-label="copy.switchList" @click="playNavbarIconMotion($event, 'list', null); toggleTimelinePicker('list')">
														<i class="ti ti-selector"></i>
													</button>
													<button v-tooltip="copy.configureList" :class="$style.listSelectBtn" :aria-label="copy.configureList" @click="playNavbarIconMotion($event, 'settings', null); openActiveCollectionSettings('list')"><i class="ti ti-settings"></i></button>
												</span>
											</Transition>
										</div>
										<button :class="[$style.topTabBtn, { [$style.topTabActive]: isChannelPage }]" data-top-tab="channel" @click="playNavbarIconMotion($event, 'channel', isChannelPage); goToChannels()">
											<i class="ti ti-device-tv"></i>
											<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="isChannelPage" :class="$style.topTabReveal"><span :class="$style.topTabLabel">{{ copy.channel }}</span></span></Transition>
										</button>
										<div :class="$style.listTabPill" data-top-tab="antenna">
											<button :class="[$style.topTabBtn, { [$style.topTabActive]: isAntennaTimelinePage }]" @click="playNavbarIconMotion($event, 'antenna', isAntennaTimelinePage); openPreferredAntenna()">
												<i class="ti ti-antenna"></i>
												<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave"><span v-if="isAntennaTimelinePage" :class="$style.topTabReveal"><span :class="$style.topTabCopy"><span :class="$style.topTabLabel">{{ copy.antenna }}</span><span :class="$style.topTabName">{{ activeAntennaName }}</span></span></span></Transition>
											</button>
											<Transition :css="false" @enter="topTabReveal.onEnter" @leave="topTabReveal.onLeave">
												<span v-if="isAntennaTimelinePage" :class="$style.listTabTools">
													<button v-tooltip="copy.switchAntenna" :class="$style.listSelectBtn" :aria-label="copy.switchAntenna" @click="playNavbarIconMotion($event, 'antenna', null); toggleTimelinePicker('antenna')"><i class="ti ti-selector"></i></button>
													<button v-tooltip="copy.configureAntenna" :class="$style.listSelectBtn" :aria-label="copy.configureAntenna" @click="playNavbarIconMotion($event, 'settings', null); openActiveCollectionSettings('antenna')"><i class="ti ti-settings"></i></button>
												</span>
											</Transition>
										</div>
										<!-- 旗鯖fork: 選んだタブの下に敷くピルは 1 つだけにし、タブを替えたら前のタブから滑らせる（hata-top-tab-motion.ts）。名前の出入りは幅ごと伸び縮みさせる -->
										<span ref="topTabIndicatorEl" :class="$style.topTabIndicator" :data-variant="topTabIndicatorVariant" data-visible="false" aria-hidden="true"></span>
									</div>
									<!-- 旗鯖fork: CTL を開いている間だけ、タブの下に 2 段目（コンカレのリストと、探す・絵文字パック・リストを編集・送信履歴のカプセル）を折り返して出す -->
									<ConcrntCtlRow v-if="concrntRowShown" :class="$style.concrntRow" :lists="concrntListState.items" :pins="concrntPinState.items" :selected="concrntRowSelected" :fresh="concrntFreshLists" :pendingCount="concrntPendingCount" :openPanel="concrntPanel" :community="concrntCommunityTab" @select="selectConcrntRowList" @toggle="toggleConcrntPanel"/>
								</div>
								<!-- 旗鯖fork(2026-12-09): 切断の帯はタブの隣に固定する（PC はタブの下、スマホはタブの上）。通知は帯をはさんでタブと反対の側に出る -->
								<MkConnectionStrip v-if="connectionNavbarOwned" ref="connectionStripEl" :place="isDesktop ? 'navbar' : 'navbarMobile'" :focusFallback="connectionStripFocusFallback" :data-mobile="!isDesktop" :class="$style.connectionStrip"/>
								<HataNavbarNewNotes ref="navbarNewNotesEl" :source="navbarNewNotesSource" :motion="newNotesMotionEnabled" :compact="!isDesktop" @show="showNavbarNewNotes"/>
							</div>
							<div :class="$style.navbarPullPrompt" role="status" aria-atomic="true">
								<i class="ti ti-refresh" :class="$style.navbarPullSymbol" aria-hidden="true"></i>
								<span>{{ navbarPullPrompt }}</span>
							</div>
						</div>
					</div>
					<!-- 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUI*): Hatady のタブのときは、タブのピルの下に絞り込みの2段目をくっつける -->
					<!-- 旗鯖fork: 2 段目の「リストを編集」の板。ピルの右の端（カプセルの下）に重ねる。直す・新しいリストの窓（ConcrntListEditDialog）は板が開く -->
					<ConcrntListEditor v-if="concrntRowShown && !mobileNotificationOnly && concrntPanel === 'lists'" :class="$style.concrntPanel" :lists="concrntListState.items" :pins="concrntPinState.items" @open="openConcrntRowList" @close="concrntPanel = null"/>
					<!-- 旗鯖fork: 2 段目の「絵文字パック」の板。リストの板と同じ所に重ねる（concrntPanel が 1 つなので同時には出ない） -->
					<ConcrntEmojiPackPanel v-if="concrntRowShown && !mobileNotificationOnly && concrntPanel === 'emoji'" :class="$style.concrntPanel" @closed="concrntPanel = null"/>
					<HatadyTimelineFilterBar v-if="hatadyBarShown" :filter="hatadyFilter" variant="ui" layout="row" :labels="isDesktop ? 'full' : 'short'" :tone="footerIsDark ? 'dark' : 'light'" :class="$style.hatadyBar"/>
					<div v-if="timelinePickerKind && !mobileNotificationOnly" :class="$style.timelinePicker" :aria-label="timelinePickerKind === 'list' ? copy.selectList : copy.selectAntenna">
						<div v-if="timelinePickerItems.length === 0" :class="$style.timelinePickerEmpty">
							<span>{{ timelinePickerKind === 'list' ? copy.noLists : copy.noAntennas }}</span>
							<button :class="$style.timelinePickerOptions" @click="playSimpleNavMotion($event, 'settings'); openEmptyCollectionOptions()">
								<i class="ti ti-settings"></i><span>{{ copy.options }}</span>
							</button>
						</div>
						<button v-for="item in timelinePickerItems" :key="item.id" :class="[$style.timelinePickerItem, { [$style.timelinePickerItemActive]: item.id === activeCollectionId }]" @click="playSimpleNavMotion($event, timelinePickerKind === 'list' ? 'list' : 'antenna'); selectTimelineCollection(item.id)">
							<i :class="timelinePickerKind === 'list' ? 'ti ti-list' : 'ti ti-antenna'"></i><span>{{ item.name }}</span>
						</button>
					</div>
				</div>
			</div>
			<!-- 旗鯖fork(2026-12-09): スマホのタイムライン以外の画面では、帯の入ったピルが見出しの上に浮く。帯が出ている間だけ同じ高さの場所を空け、戻るボタンや見出しを覆わない -->
			<div :class="$style.connectionPageInset" :style="{ height: `${connectionPageInset}px` }" :data-motion="connectionMotion" aria-hidden="true"></div>
			<!-- Page view header -->
			<header v-show="isPageView && !isCollectionTimelinePage && ((showPageHeader && !isSettingsPage) || mobileMascotRestore)" :inert="navbarSearchOpen" data-hata-collapse-group :class="$style.pageHeader">
				<MkMascotRestoreButton :active="isPageView && !isCollectionTimelinePage && !isDesktop"/>
				<button :class="$style.pageBackBtn" @click="goBack"><i class="ti ti-chevron-left"></i></button>
				<div :class="$style.pageTitle">{{ pageMetadata?.title ?? '' }}</div>
				<div :class="$style.pageHeaderSpacer" :data-mascot="mobileMascotRestore ? true : undefined"></div>
			</header>

			<div ref="contentEl" :inert="navbarSearchOpen" data-timeline-tab-gestures :class="$style.content" @scroll="onContentScroll" @wheel="onContentWheel">
				<div v-show="!isPageView && !deckActive" style="height: 100%;">
					<div v-if="showFixedPostForm" v-show="!isExternalTab && !isHatadyTab && !isConcrntTab && !highlightsOpen" :inert="isExternalTab || isHatadyTab || isConcrntTab || highlightsOpen" :class="$style.fixedFormHost"><MkPostForm :class="$style.fixedPostForm" class="_panel" fixed acceptVisibilityCopy :autofocus="false"/></div>
					<!-- 旗鯖fork: タブを替えたら、前の TL と次の TL を並べて一緒に横へ滑らせる（hata-timeline-switch-motion.ts）。列からはみ出た分は、この枠が隠す -->
					<div :class="$style.timelineStage">
					<Transition :css="false" @beforeLeave="prepareTimelineLeave" @leave="timelineSwitchMotion.onLeave" @enter="timelineSwitchMotion.onEnter">
						<div :key="tab + String(withRenotes) + String(withSensitive) + String(onlyFiles)" data-hata-collapse-items :data-hatady-bar="hatadyBarShown ? 'on' : undefined" :class="[$style.timelineContainer, { [$style.timelineContainerWithFixedForm]: showFixedPostForm && !isExternalTab && !isHatadyTab && !highlightsOpen, [$style.timelineContainerConcrntHidden]: isConcrntTab }]" :style="{ '--timeline-slide-direction': timelineSlideDirection }" :data-timeline-motion="newNotesMotionEnabled" :data-glass-bg="timelineGlassCards ? 'on' : undefined" @touchstart.passive="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchCancel">
							<div v-show="!highlightsOpen" ref="highlightNativeView" :inert="highlightViewTarget != null" data-highlight-native-view>
								<div v-if="highlightHistory || highlightLoading || highlightError" ref="highlightNavigationBar" tabindex="-1" data-highlight-navigation-controls :class="$style.highlightNavigation" :data-motion="newNotesMotionEnabled">
									<span role="status" aria-live="polite">{{ highlightError || (highlightLoading || highlightTravel === 'moving' ? i18n.ts._hata._highlights.travelling : '') }}</span>
									<button v-if="highlightTravel === 'moving' || highlightTravel === 'paused'" type="button" class="_button" :aria-label="highlightTravel === 'moving' ? i18n.ts._hata._highlights.pause : i18n.ts._hata._highlights.resume" @click="highlightTravel === 'moving' ? highlightNavigation.pause() : highlightNavigation.resume()"><i :class="highlightTravel === 'moving' ? 'ti ti-player-pause' : 'ti ti-player-play'" aria-hidden="true"></i></button>
									<button type="button" class="_button" @click="returnToLatest"><i class="ti ti-arrow-up" aria-hidden="true"></i> {{ i18n.ts._hata._highlights.latest }}</button>
								</div>
							<KeepAlive>
								<MkStreamingNotesTimeline v-if="tab === 'mixed'" key="mixed" ref="nativeTimeline" :updatesPaused="highlightsOpen || highlightLoading" newNotesNavbarKey="main:mixed" src="global" :withRenotes="withRenotes" :withSensitive="withSensitive" :onlyFiles="onlyFiles" :glassBg="timelineGlassCards" :coveredByPage="timelineCovered" @historyChange="onHighlightHistoryChange"/>
								<MkStreamingNotesTimeline v-else-if="tab === 'local'" key="local" ref="nativeTimeline" :updatesPaused="punchBusy || highlightsOpen || highlightLoading" newNotesNavbarKey="main:local" src="local" :withRenotes="withRenotes" :withSensitive="withSensitive" :onlyFiles="onlyFiles" :glassBg="timelineGlassCards" :coveredByPage="timelineCovered" @historyChange="onHighlightHistoryChange"/>
								<MkStreamingNotesTimeline v-else-if="tab === 'social'" key="social" ref="nativeTimeline" :updatesPaused="highlightsOpen || highlightLoading" newNotesNavbarKey="main:social" src="social" :withRenotes="withRenotes" :withSensitive="withSensitive" :onlyFiles="onlyFiles" :glassBg="timelineGlassCards" :coveredByPage="timelineCovered" @historyChange="onHighlightHistoryChange"/>
								<MkStreamingNotesTimeline v-else-if="tab === 'following'" key="following" ref="nativeTimeline" :updatesPaused="highlightsOpen || highlightLoading" newNotesNavbarKey="main:following" src="home" :withRenotes="withRenotes" :withSensitive="withSensitive" :onlyFiles="onlyFiles" :glassBg="timelineGlassCards" :coveredByPage="timelineCovered" @historyChange="onHighlightHistoryChange"/>
								<!-- 旗鯖fork: トレンドタイムライン (TTL) -->
								<MkTrendingTimeline v-else-if="tab === 'trending'" key="trending" newNotesNavbarKey="main:trending" :glassBg="timelineGlassCards"/>
								<MkHatadyTimeline v-else-if="tab === 'hatady'" ref="hatadyTimeline" key="hatady" variant="ui" :filter="hatadyFilter" :active="!isPageView && !deckActive && isHatadyTab" newNotesNavbarKey="main:hatady"/>
								<MkExternalTimeline v-else-if="tab === 'ohtl' && externalHost && externalToken" key="ohtl" newNotesNavbarKey="main:ohtl" src="ohtl" :host="externalHost" :token="externalToken" :sound="true" :simpleUi="true" :hataskeyUi="true" :glassBg="timelineGlassCards"/>
								<MkExternalTimeline v-else-if="tab === 'oltl' && externalHost && externalToken" key="oltl" newNotesNavbarKey="main:oltl" src="oltl" :host="externalHost" :token="externalToken" :sound="true" :simpleUi="true" :hataskeyUi="true" :glassBg="timelineGlassCards"/>
							</KeepAlive>
							</div>
							<div v-if="highlightsMounted && highlightSource" v-show="highlightsOpen" ref="highlightsView" tabindex="-1" :inert="highlightViewTarget != null" :aria-busy="highlightLoading" @vue:mounted="onHighlightsMounted">
								<div v-if="highlightError || highlightLoading" :class="$style.highlightError" role="status">{{ highlightError || i18n.ts._hata._highlights.travelling }}</div>
								<MkTimelineHighlights :src="highlightSource" :withRenotes="withRenotes" :withSensitive="withSensitive" :onlyFiles="onlyFiles" :glassBg="timelineGlassCards" :scrollInset="getHighlightScrollInset" :scrollInsetTarget="topNavStackEl" :active="highlightsOpen && !isPageView && !deckActive" @navigate="navigateHighlight" @invalidate="invalidateHighlightRequest"/>
							</div>
						</div>
					</Transition>
					<!-- 旗鯖fork: CTL の新着も、ほかの TL と同じナビバーの新着の帯に出す（newNotesNavbarKey） -->
					<!-- 旗鯖fork: 2 段目が出ている間は TL の始まりを 2 段の高さの分だけ下げ、リスト選びと道具の列はナビバーに任せる -->
					<!-- 旗鯖fork: 2 段目の「探す」は CTL の TL の場所に出す（設計書 6.10）。開いている間 TL は隠して止め、閉じると開く前のリスト・コミュニティに戻る -->
					<!-- 旗鯖fork: CTL は入れ物を使い回して v-show で出し入れするので、別の Transition で同じように滑らせる -->
					<Transition :css="false" @leave="timelineSwitchMotion.onLeave" @enter="timelineSwitchMotion.onEnter">
					<div v-if="concrntMounted" v-show="isConcrntTab" :class="[$style.timelineContainer, { [$style.timelineContainerConcrntRow]: concrntRowShown }]" @touchstart.passive="onTouchStart" @touchmove="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchCancel">
						<ConcrntExplore v-if="concrntRowShown && concrntPanel === 'explore'" :key="concrntExploreKey" :initialTarget="concrntExploreOpening?.target" :initialFilters="concrntExploreOpening?.filters" :filterLabels="concrntExploreOpening?.labels" @close="concrntPanel = null" @openCommunity="openConcrntCommunity" @editLists="openConcrntListEditor"/>
						<ConcrntTimeline v-show="concrntPanel !== 'explore'" ref="concrntTimeline" embedded hataskeyUi listsInNavbar newNotesNavbarKey="main:ctl" :glassBg="timelineGlassCards" :active="isConcrntTab && !isPageView && !deckActive && concrntPanel !== 'explore'" :communityUri="concrntCommunity?.uri" :communityHit="concrntCommunity?.hit" @communitySearch="searchInConcrntCommunity" @editLists="openConcrntListEditor"/>
					</div>
					</Transition>
					</div>
				</div>
				<!-- 旗鯖fork: デッキモード (デスクトップのみ)。背景にヘッダー画像のぼかしを敷く(無効化可) -->
				<div v-if="deckActive" data-hata-collapse-items :class="$style.deckArea">
					<div v-if="!glassSky && glassEffect && !deckNoBannerBg && $i?.bannerUrl" :class="$style.deckBanner">
						<img :src="$i.bannerUrl" :class="$style.deckBannerImg"/>
					</div>
					<HatasabaDeck :class="$style.deckAreaInner"/>
				</div>
				<div v-show="isPageView" data-hata-collapse-part :class="[$style.pageContainer, { [$style.collectionPageContainer]: isCollectionTimelinePage }]"><RouterView :substitute="homeRouteSubstitute"/></div>
			</div>

			<div v-if="navbarSearchOpen" :class="$style.navbarSearchScrim" data-navbar-search-scrim @pointerdown.stop.prevent @click.stop.prevent="closeNavbarSearch()" @touchmove.prevent @wheel.prevent></div>
			<!-- 通常TL: ナビバー（モバイルのみ） -->
			<div v-show="!isDesktop && !isHataskPage && !isHataGoesPage && !isExternalTab && !isChannelDetailPage && (!isPageView || bottomNavHasPage)" data-htk-weather-footer data-hata-collapse-group :data-search-open="navbarSearchOpen" :data-search-motion="newNotesMotionEnabled" :style="{ '--navbar-search-keyboard-inset': `${navbarSearchOpen ? navbarSearchKeyboardInset : 0}px` }" :class="[$style.bottomBar, $style.bottomSearchBar, footerIsDark ? $style.bottomBarDark : $style.bottomBarLight, { [$style.bottomBarHidden]: bottomBarHidden }]">
				<!-- ナビの部屋（≡・仕切り・設定で選ぶボタン）。投稿の丸がある間は、右端を丸に合わせてえぐる。影は祖先の filter にせず、兄弟の SVG で描く（すりガラスのぼかしを止めないため） -->
				<div :class="$style.navDock" :data-dock-bite="navbarDockBite">
					<svg v-if="navbarDockPath" :class="$style.navDockShadow" aria-hidden="true"><path :d="navbarDockPath"/></svg>
					<div ref="navbarSearchShell" :class="[$style.navPill, $style.searchPill]" :style="navbarDockPath ? { clipPath: `path('${navbarDockPath}')` } : undefined" :data-search-open="navbarSearchOpen" :role="navbarSearchOpen ? 'dialog' : undefined" :aria-modal="navbarSearchOpen ? true : undefined" :aria-label="navbarSearchOpen ? i18n.ts.search : undefined" @keydown="onNavbarSearchKeydown">
						<svg v-if="navbarDockPath" :class="$style.navDockEdge" aria-hidden="true"><path :d="navbarDockPath"/></svg>
						<div :class="$style.navbarSearchBody" :style="{ height: `${navbarSearchOpen ? Math.min(navbarSearchHeight, navbarSearchMaxHeight) : 0}px` }" :inert="!navbarSearchOpen" :aria-hidden="!navbarSearchOpen">
							<MkMobileNavbarSearch v-if="navbarSearchMounted" ref="navbarSearchContent" :active="navbarSearchOpen" :maxHeight="navbarSearchMaxHeight" :motion="newNotesMotionEnabled" @height="updateNavbarSearchHeight" @close="closeNavbarSearch()"/>
						</div>
						<div :class="$style.bottomNavRow">
							<button v-if="!isDesktop" :class="[$style.navBtn, $style.navMenu]" :inert="navbarSearchOpen" :aria-label="i18n.ts.menu" @click="playNavbarIconMotion($event, 'layout', null); simpleDrawerShowing = true"><i class="ti ti-menu-2"></i></button>
							<span v-if="visibleBottomNav.length > 0" :class="$style.navDivider" aria-hidden="true"></span>
							<template v-for="item in visibleBottomNav" :key="item.id">
								<button v-if="item.id==='search'" :ref="setNavbarSearchTrigger" :class="[$style.navBtn, { [$style.navActive]: navbarSearchOpen || isSearchPage }]" data-bottom-nav="search" :aria-label="navbarSearchOpen ? i18n.ts.close : i18n.ts.search" :aria-expanded="navbarSearchOpen" aria-haspopup="dialog" data-navbar-search-toggle @pointerdown="prepareNavbarSearch()" @click="toggleNavbarSearch"><span :class="$style.navbarSearchIcons" :data-open="navbarSearchOpen"><i class="ti ti-search" :class="$style.navbarSearchIcon" aria-hidden="true"></i><i class="ti ti-x" :class="$style.navbarSearchCloseIcon" aria-hidden="true"></i></span></button>
								<button v-else-if="item.id==='home'" :disabled="navbarSearchOpen" :class="[$style.navBtn, { [$style.navActive]: isHomeTL }]" data-bottom-nav="home" :aria-label="i18n.ts.home" @click="playNavbarIconMotion($event, 'home', isHomeTL); goHome()"><i class="ti ti-home"></i></button>
								<button v-else-if="item.id==='notifications'" :disabled="navbarSearchOpen" :class="[$style.navBtn, { [$style.navActive]: isNotifPage }]" data-bottom-nav="notifications" :aria-label="i18n.ts.notifications" @pointerdown="preloadPage('/my/notifications')" @click="playNavbarIconMotion($event, 'notifications', isNotifPage); goToNotifications()">
									<i class="ti ti-bell"></i>
									<template v-if="hasUnreadNotif">
										<span v-if="showUnreadNotifCount && unreadNotifCount > 0" :class="$style.badgeCount">{{ unreadNotifCount > 99 ? '99+' : unreadNotifCount }}</span>
										<span v-else :class="$style.badge"></span>
									</template>
								</button>
								<button v-else-if="item.id==='hatagoes'" :disabled="navbarSearchOpen" aria-label="Hatask" :class="[$style.navBtn, { [$style.navActive]: isHataGoesPage && !isHataFeedPage }]" data-bottom-nav="hatagoes" @pointerdown="preloadPage('/hatagoes')" @click="playNavbarIconMotion($event, 'hatagoes', isHataGoesPage && !isHataFeedPage); goToHataGoes()"><HataAppNavIcon app="hatagoes" :size="22"/></button>
								<button v-else-if="item.id==='hatafeed'" :disabled="navbarSearchOpen" :class="[$style.navBtn, { [$style.navActive]: isHataFeedPage }]" data-bottom-nav="hatafeed" @pointerdown="preloadPage('/hatafeed')" @click="playNavbarIconMotion($event, 'hatafeed', isHataFeedPage); goToHataFeed()"><HataAppNavIcon app="hatafeed" :size="22" :monochrome="footerIsDark"/></button>
								<button v-else-if="item.id==='widgets'" :disabled="navbarSearchOpen" :class="$style.navBtn" @click="playNavbarIconMotion($event, 'widgets', null); widgetsShowing = true"><i class="ti ti-apps"></i></button>
							</template>
							<!-- 旗鯖fork: 選んだボタンの下の丸は 1 つだけにし、ボタンを替えたら前のボタンから滑らせる（use-hata-nav-indicator.ts） -->
							<span ref="bottomNavIndicatorEl" :class="$style.bottomNavIndicator" data-visible="false" aria-hidden="true"></span>
						</div>
					</div>
				</div>
				<button v-if="bottomNavHasPost" :class="$style.navPost" :inert="navbarSearchOpen" :aria-label="composeLabel" data-cy-open-post-form @click="playNavbarIconMotion($event, 'post', null); onPostClick()"><i :class="composeIcon"></i></button>
			</div>

			<!-- 外部TL: 投稿 & 通知ボタン（モバイルのみ） -->
			<div v-show="!isDesktop && isExternalTab && !isPageView" data-htk-weather-footer data-hata-collapse-group :class="[$style.bottomBar, footerIsDark ? $style.bottomBarDark : $style.bottomBarLight, { [$style.bottomBarHidden]: externalBarHidden }]">
				<!-- 通常 TL と同じ形：≡・仕切り・外部通知のナビの部屋に、ノートを書く丸をかみ合わせる -->
				<div :class="$style.navDock" data-dock-bite="true">
					<svg v-if="externalDockPath" :class="$style.navDockShadow" aria-hidden="true"><path :d="externalDockPath"/></svg>
					<div ref="externalNavPillEl" :class="$style.navPill" :style="externalDockPath ? { clipPath: `path('${externalDockPath}')` } : undefined">
						<svg v-if="externalDockPath" :class="$style.navDockEdge" aria-hidden="true"><path :d="externalDockPath"/></svg>
						<div :class="$style.bottomNavRow">
							<button v-if="!isDesktop" :class="[$style.navBtn, $style.navMenu]" :aria-label="i18n.ts.menu" @click="playNavbarIconMotion($event, 'layout', null); simpleDrawerShowing = true"><i class="ti ti-menu-2"></i></button>
							<span v-if="isExternalLinked" :class="$style.navDivider" aria-hidden="true"></span>
							<!-- 旗鯖fork: 外部通知ボタン (連携ON時のみ)。新着がある場合は青ドット表示。押下で専用ページへ遷移しバッジ強制解除。 -->
							<button v-if="isExternalLinked" :class="$style.navBtn" :aria-label="i18n.ts.notifications" @pointerdown="preloadPage('/my/external-notifications')" @click="playNavbarIconMotion($event, 'externalNotifications', false); goToExternalNotifications()">
								<i class="ti ti-bell"></i>
								<span v-if="extNotifHasUnread" :class="$style.extDot"></span>
							</button>
						</div>
					</div>
				</div>
				<button :class="$style.navPost" :aria-label="i18n.ts.note" @click="playNavbarIconMotion($event, 'post', null); onExtPostClick()"><i class="ti ti-pencil"></i></button>
			</div>
		</div>
	</div>

	<!-- モバイル: オリジナルドロワーメニュー -->
	<Teleport to="body">
		<Transition name="simple-drawer-bg">
			<div v-if="simpleDrawerShowing" :class="$style.drawerBg" @click="simpleDrawerShowing = false"></div>
		</Transition>
		<Transition name="simple-drawer">
			<nav v-if="simpleDrawerShowing" data-hata-collapse-teleport :class="[$style.drawerNav, { [$style.drawerNavSolid]: !glassEffect }]">
				<!-- ヘッダー背景（すりガラス） -->
				<div v-if="glassEffect && !glassSky" :class="$style.drawerBanner">
					<img v-if="$i?.bannerUrl" :src="$i.bannerUrl" :class="$style.drawerBannerImg"/>
				</div>
				<div :class="$style.sidebarInner">
					<div :class="$style.sbLogoRow">
						<div :class="$style.sbLogo" @click="openInstanceMenuMobile">
							<img v-if="instanceIconUrl" :src="instanceIconUrl" :class="$style.sbLogoImg"/>
							<div :class="$style.sbLogoWrap">
								<span :class="$style.sbLogoSub">{{ copy.hereIs }}</span>
								<span :class="$style.sbLogoText">{{ instanceNameStr }}</span>
							</div>
						</div>
						<button :class="$style.sbLogoAction" @click="openTlOptions"><i class="ti ti-adjustments"></i></button>
					</div>
					<!-- 旗鯖fork: メニュー群をスクロール領域に、下部の投稿/アカウントを固定 -->
					<div :class="$style.sbScroll" @pointerdown="preloadMenuPage">
						<!-- モバイルもHataSideStudioの拡大プロファイルを正本として描画する。 -->
						<div :class="[$style.sbNav, $style.hssRoot, $style.hssMobileRoot]" data-hss-mode="expanded" :style="{ '--hss-normal-columns': String(studioProfile.expanded.columns) }">
							<template v-for="node in studioExpandedNodes" :key="node.id">
								<div v-if="node.type === 'group'" :class="$style.hssGroup" :data-hss-masonry="node.masonry ? 'on' : 'off'" :style="studioGroupStyle(node)">
									<div v-if="node.showName" :class="$style.hssGroupTitle">{{ getHataSideStudioGroupDisplayName(node.name) }}</div>
									<div :class="$style.hssGroupGrid" :data-hss-columns="node.columns" :style="{ '--hss-columns': String(node.columns) }">
										<template v-for="child in node.children" :key="child.id">
											<div v-if="child.type === 'button'" v-show="studioMenuItemAvailable(child.menuId)" :class="$style.hssItemSlot" :data-hss-shape="child.shape" :data-hss-size="child.size" :style="studioItemStyle(child)">
												<form v-if="isStudioSearchButton(child)" :class="[$style.sbItem, $style.hssButton, $style.hssSearchButton]" :data-hss-shape="child.shape" :data-hss-size="child.size" role="search" @submit.prevent="submitStudioMobileSearch"><HataAppNavIcon v-if="hataAppForMenuIcon(child.menuId, child.icon)" :app="hataAppForMenuIcon(child.menuId, child.icon)!" :size="child.size === 'small' ? 20 : 22" :monochrome="footerIsDark && child.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(child), $style.sbIcon]"></i><input name="query" type="search" :placeholder="copy.searchPlaceholder" :aria-label="copy.searchQuery" @click.stop><button type="submit" :aria-label="copy.searchSubmit" @click.stop><i class="ti ti-arrow-right"></i></button></form>
												<button v-else v-tooltip.right="!child.showLabel ? studioButtonLabel(child) : null" :class="[$style.sbItem, $style.hssButton, { [$style.sbActive]: sidebarItemActive(child.menuId) }]" :data-hss-shape="child.shape" :data-hss-size="child.size" :data-menu-id="child.menuId" type="button" @click="studioItemClick(child, $event)"><HataAppNavIcon v-if="hataAppForMenuIcon(child.menuId, child.icon)" :app="hataAppForMenuIcon(child.menuId, child.icon)!" :size="child.size === 'small' ? 20 : 22" :monochrome="footerIsDark && child.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(child), $style.sbIcon]"></i><HataAppWordmark v-if="child.showLabel && hataAppForMenuLabel(child.menuId, studioButtonLabel(child), child.icon)" :app="hataAppForMenuLabel(child.menuId, studioButtonLabel(child), child.icon)!" :class="$style.sbLabel" :onDark="footerIsDark" :inheritColor="sidebarItemActive(child.menuId)"/><span v-else-if="child.showLabel" :class="$style.sbLabel">{{ studioButtonLabel(child) }}</span><span v-if="child.size === 'large'" :class="$style.hssButtonLines"><span v-for="line in studioButtonLines(child.menuId)" :key="line">{{ line }}</span></span><template v-if="child.menuId==='notifications' && hasUnreadNotif"><span v-if="showUnreadNotifCount && unreadNotifCount > 0" :class="$style.sbBadge">{{ unreadNotifCount > 99 ? '99+' : unreadNotifCount }}</span><span v-else :class="$style.sbNotifDot"></span></template><span v-if="child.menuId==='announcements' && hasUnreadAnnouncements" :class="$style.sbDot"></span><span v-if="child.menuId==='chat' && hasUnreadChat" :class="$style.sbNotifDot"></span><span v-if="child.menuId==='externalNotifications' && extNotifHasUnread" :class="$style.sbExtDot"></span></button>
											</div>
											<div v-else :class="$style.hssWidget" :data-hss-kind="child.kind" :data-hss-content="studioWidgetContent(child)" :data-hss-shape="child.shape" :data-hss-size="child.size" :style="studioItemStyle(child)"><div :class="$style.hssWidgetFrame" @wheel="onStudioWidgetWheel(child.kind, $event)"><HataSideStudioFlowers v-if="child.kind === 'hataskFlowers' || child.kind === 'flowers'" :size="child.size"/><HataSideStudioEarthquake v-else-if="child.kind === 'earthquake'" :size="child.size"/><component :is="studioWidgetComponent(child)" v-else-if="studioWidgetComponent(child)" :key="studioWidgetRenderKey(child)" :widget="studioWidgetModel(child)" @updateProps="updateStudioWidgetProps(child.id, $event)"/><button v-else type="button" :class="$style.hssWidgetFallback" @click="studioWidgetClick(child.kind)"><i :class="studioWidgetIcon(child.kind)"></i><span><b>{{ studioWidgetValue(child.kind) }}</b><small>{{ studioWidgetLabel(child) }}</small></span></button></div></div>
										</template>
									</div>
								</div>
								<div v-else-if="node.type === 'button'" v-show="studioMenuItemAvailable(node.menuId)" :class="$style.hssItemSlot" :data-hss-shape="node.shape" :data-hss-size="node.size" :style="studioItemStyle(node)">
									<form v-if="isStudioSearchButton(node)" :class="[$style.sbItem, $style.hssButton, $style.hssSearchButton]" :data-hss-shape="node.shape" :data-hss-size="node.size" role="search" @submit.prevent="submitStudioMobileSearch"><HataAppNavIcon v-if="hataAppForMenuIcon(node.menuId, node.icon)" :app="hataAppForMenuIcon(node.menuId, node.icon)!" :size="node.size === 'small' ? 20 : 22" :monochrome="footerIsDark && node.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(node), $style.sbIcon]"></i><input name="query" type="search" :placeholder="copy.searchPlaceholder" :aria-label="copy.searchQuery" @click.stop><button type="submit" :aria-label="copy.searchSubmit" @click.stop><i class="ti ti-arrow-right"></i></button></form>
									<button v-else v-tooltip.right="!node.showLabel ? studioButtonLabel(node) : null" :class="[$style.sbItem, $style.hssButton, { [$style.sbActive]: sidebarItemActive(node.menuId) }]" :data-hss-shape="node.shape" :data-hss-size="node.size" :data-menu-id="node.menuId" type="button" @click="studioItemClick(node, $event)"><HataAppNavIcon v-if="hataAppForMenuIcon(node.menuId, node.icon)" :app="hataAppForMenuIcon(node.menuId, node.icon)!" :size="node.size === 'small' ? 20 : 22" :monochrome="footerIsDark && node.menuId !== 'hatagoes'" :class="$style.sbIcon"/><i v-else :class="[studioIcon(node), $style.sbIcon]"></i><HataAppWordmark v-if="node.showLabel && hataAppForMenuLabel(node.menuId, studioButtonLabel(node), node.icon)" :app="hataAppForMenuLabel(node.menuId, studioButtonLabel(node), node.icon)!" :class="$style.sbLabel" :onDark="footerIsDark" :inheritColor="sidebarItemActive(node.menuId)"/><span v-else-if="node.showLabel" :class="$style.sbLabel">{{ studioButtonLabel(node) }}</span><span v-if="node.size === 'large'" :class="$style.hssButtonLines"><span v-for="line in studioButtonLines(node.menuId)" :key="line">{{ line }}</span></span><span v-if="node.menuId==='externalNotifications' && extNotifHasUnread" :class="$style.sbExtDot"></span></button>
								</div>
								<div v-else :class="$style.hssWidget" :data-hss-kind="node.kind" :data-hss-content="studioWidgetContent(node)" :data-hss-shape="node.shape" :data-hss-size="node.size" :style="studioItemStyle(node)"><div :class="$style.hssWidgetFrame" @wheel="onStudioWidgetWheel(node.kind, $event)"><HataSideStudioFlowers v-if="node.kind === 'hataskFlowers' || node.kind === 'flowers'" :size="node.size"/><HataSideStudioEarthquake v-else-if="node.kind === 'earthquake'" :size="node.size"/><component :is="studioWidgetComponent(node)" v-else-if="studioWidgetComponent(node)" :key="studioWidgetRenderKey(node)" :widget="studioWidgetModel(node)" @updateProps="updateStudioWidgetProps(node.id, $event)"/><button v-else type="button" :class="$style.hssWidgetFallback" @click="studioWidgetClick(node.kind)"><i :class="studioWidgetIcon(node.kind)"></i><span><b>{{ studioWidgetValue(node.kind) }}</b><small>{{ studioWidgetLabel(node) }}</small></span></button></div></div>
							</template>
						</div>
						<div :class="$style.sbDivider"></div>
						<div :class="$style.sbNav">
							<button data-hatasaba-mobile-more type="button" :class="$style.sbItem" @click="openMore($event, true)">
								<i class="ti ti-dots" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.more }}</span>
							</button>
							<button :class="$style.sbItem" data-preload-page="/settings" @click="goToSettings(); simpleDrawerShowing = false">
								<i class="ti ti-settings" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.settings }}</span>
							</button>
							<button :class="[$style.sbItem, { [$style.sbActive]: isRealtimeMode }]" @click="toggleRealtimeMode">
								<i :class="[isRealtimeMode ? 'ti ti-bolt' : 'ti ti-bolt-off', $style.sbIcon]"></i>
								<span :class="$style.sbLabel">{{ copy.realtime }}</span>
								<span :class="[$style.sbToggle, { [$style.sbToggleOn]: isRealtimeMode }]"></span>
							</button>
						</div>
						<template v-if="$i && ($i.isAdmin || $i.isModerator)">
							<div :class="$style.sbDivider"></div>
							<div :class="$style.sbNav">
								<button :class="[$style.sbItem, { [$style.sbActive]: isAdminPage }]" data-preload-page="/admin" @click="goToAdmin(); simpleDrawerShowing = false">
									<i class="ti ti-dashboard" :class="$style.sbIcon"></i><span :class="$style.sbLabel">{{ copy.controlPanel }}</span>
								</button>
							</div>
						</template>
					</div>
					<div :class="$style.sbBottom">
						<button :class="$style.sbPostBtn" :style="studioPostButtonStyle" :aria-label="composeLabel" @click="playSimpleNavMotion($event, 'post'); onPostClick(); simpleDrawerShowing = false">
							<i :class="composeIcon"></i><span>{{ composeLabel }}</span>
						</button>
						<div :class="$style.sbBottomRow">
							<button :class="$style.sbAccount" @click="openAccountMenu">
								<img v-if="$i?.avatarUrl" :src="$i.avatarUrl" :class="$style.sbAvatarImg"/>
								<span :class="$style.sbUsername">@{{ $i?.username }}</span>
							</button>
						</div>
					</div>
				</div>
			</nav>
		</Transition>
	</Teleport>

	<!-- PC/タブレット: 右ウィジェットバー -->
	<!-- 旗鯖fork: 折りたたみ端末の広い面でも、このバーだけPCと同じ構成・同じ表示で常時出す。
	     ⚠️isDesktop は広げない(下部ナビ等までPC化して「モバイル表示のまま」が崩れるため)。 -->
	<div v-if="(isDesktop || isFoldableWide) && !deckActive" :inert="navbarSearchOpen" data-note-charm-exclusion data-hata-collapse-part :class="[$style.desktopWidgets, { [$style.desktopWidgetsSolid]: !glassEffect }]" :data-collapsed="rightWidgetsCollapsed" :data-motion="prefer.r.animation.value" :data-widget-border="showWidgetBorder ? 'on' : 'off'">
		<div v-if="!glassSky && glassEffect && !desktopGlassBg" :class="$style.desktopWidgetsBanner">
			<img v-if="$i?.bannerUrl" :src="$i.bannerUrl" :class="$style.desktopWidgetsBannerImg"/>
		</div>
		<div :class="$style.desktopWidgetsInner">
			<XWidgets collapsible :collapsed="rightWidgetsCollapsed" @toggleCollapse="rightWidgetsCollapsed = !rightWidgetsCollapsed"/>
		</div>
	</div>

	<XCommon v-model:widgetsShowing="widgetsShowing" :loadingIntegrated="nativeNavbarVisible && !!notificationOutlineEl"/>
	<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 伸び縮みするバーが無い画面では、切断を右下のカードで出す -->
	<MkConnectionCard v-if="connectionCardOwned" :remnantTarget="sbReloadBtnEl"/>
</div>
</template>

<script lang="ts" setup>
import { ref, computed, provide, onMounted, onUnmounted, nextTick, defineAsyncComponent, watch } from 'vue';
import type * as Misskey from 'cherrypick-js';
import { noteCharmDeckActiveKey, useNoteCharmAvailability } from '@/composables/use-note-charm-context.js';
import { CHARM_RAIL_WIDTH } from '@/utility/note-charm-physics.js';
import { isNoteCharmLanePath } from '@/utility/note-charm-lane-routes.js';
import { instanceName, isSafeMode } from '@@/js/config.js';
import { createVisibilityAwareInterval } from '@@/js/interval.js';
import HataBambuSky from '@/components/HataBambuSky.vue';
import { activeBambuSky } from '@/theme/bambu-theme.js';
import HomeRouteStub from './_common_/home-route-stub.vue'; // 旗鯖fork
import XCommon from './_common_/common.vue';
import HataNavbarNewNotes from '@/components/HataNavbarNewNotes.vue';
import HataNavbarBusyRing from '@/components/HataNavbarBusyRing.vue';
import MkConnectionStrip from '@/components/MkConnectionStrip.vue';
import MkConnectionOutline from '@/components/MkConnectionOutline.vue';
import MkConnectionCard from '@/components/MkConnectionCard.vue';
import { connectionStatus, firstFocusableIn, useConnectionClosing, useConnectionHost, useConnectionInset, useConnectionMotion } from '@/utility/connection-status.js';
import { createHataskeyNotificationToasts, getToastDuration, hataskeyNotificationToastsKey, NOTIFICATION_TOAST_DURATION } from '@/utility/hataskey-notification-toast.js';
import type { HataskeyNavbarNotice } from '@/utility/hataskey-notification-toast.js';
import HataNavbarNotificationRing from '@/components/HataNavbarNotificationRing.vue';
import { attachNavbarPullGesture, createNavbarPullRefresh, navbarPullRefreshKey, notificationNavbarPullKey } from '@/utility/navbar-pull-refresh.js';
import { concrntState } from '@/utility/concrnt/runtime.js';
// 旗鯖fork: 同時投稿・写しの削除の待ちの数（ナビバーの送信履歴の札）
import { concrntQueueBadgeCount } from '@/utility/concrnt/crosspost-queue.js';
// 旗鯖fork: CTL の 2 段目（リストのタブ・ピン・送信履歴）
import { concrntExploreHost, concrntExploreRequest, concrntListState, concrntPinState, openConcrntHistory, refreshConcrntLists, refreshConcrntPins, selectConcrntList } from '@/utility/concrnt/composer.js';
import type { ConcrntExploreOpening } from '@/utility/concrnt/composer.js';
import type { ConcrntCommunityHit, ConcrntSearchFilter } from '@/utility/concrnt/explore.js';
import type { ConcrntCtlPanel } from '@/utility/concrnt/types.js';
import { concrntPagePostContextKey, interceptConcrntPostRequest } from '@/utility/concrnt/post-interceptor.js';
import { useHataskeyNavbarNotices } from '@/composables/use-hataskey-navbar-notices.js';
import { attachIOSViewportRecovery } from '@/utility/ios-viewport-recovery.js';
import type MkMobileNavbarSearchComponent from '@/components/MkMobileNavbarSearch.vue';
import MkMascotRestoreButton from '@/components/MkMascotRestoreButton.vue';
import { mobileMascotRestore } from '@/utility/mascot-restore.js';
import { notificationToastsSuppressed } from '@/utility/notification-toast-suppression.js';
import { createHataskeyTimelineNewNotes, hataskeyTimelineNewNotesKey, useRetainedHataskeyTimelineNewNotes } from '@/utility/hataskey-timeline-new-notes.js';
import type { PageMetadata } from '@/page.js';
import type { TimelineCollectionKind } from '@/utility/hatasaba-navigation.js';
import type { HataSideButton, HataSideGroup, HataSideWidget, HataSideWidgetKind } from '@/utility/hata-side-studio.js';
import { globalEvents } from '@/events.js';
import MkStreamingNotesTimeline from '@/components/MkStreamingNotesTimeline.vue';
import { resolveHighlightSource, resolveHighlightTab } from '@/utility/timeline-highlight-tabs.js';
import { createTimelineHighlightTabMotion } from '@/utility/timeline-highlight-tab-motion.js';
import { createTimelineHighlightNavigation } from '@/utility/timeline-highlight-navigation.js';
import type { TimelineHighlightNavigationState } from '@/utility/timeline-highlight-navigation.js';
import { SIDEBAR_ICON_OVERRIDES } from '@/utility/sidebar-icon-overrides.js';
import { normalizeHatagoesSidebar } from '@/utility/hatagoes-sidebar.js';
import { useHatagoesBarCollapse } from '@/utility/hatagoes-bar-collapse.js';
import { hatagoesCurrentApp } from '@/utility/hatagoes-navigation.js';
import HataAppNavIcon from '@/components/HataAppNavIcon.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import { hataAppForMenuIcon, hataAppForMenuLabel } from '@/utility/hata-app-brand.js';
import { navbarItemDef } from '@/navbar.js';
import { getHataSideWidgetDisplayLabel, HATA_SIDE_WIDGET_REGISTRY } from '@/utility/hata-side-studio-widgets.js';
import { useFoldableScrollAnchor, useFoldableWide } from '@/utility/hata-foldable.js';
// 旗鯖fork: トレンドタイムライン (TTL)
import MkTrendingTimeline from '@/components/MkTrendingTimeline.vue';
import type MkHatadyTimelineComponent from '@/components/MkHatadyTimeline.vue';
import { createHatadyTimelineFilter } from '@/utility/hatady-timeline-filter.js';
import { openHatadyRecord } from '@/utility/hatady-record-launcher.js';
import { acceptNotificationUnreadState } from '@/utility/notification-unread-state.js';
import { refreshNotificationUnreadState } from '@/utility/notification-unread-sync.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { mainRouter } from '@/router.js';
import { DI } from '@/di.js';
import * as os from '@/os.js';
import { useStream } from '@/stream.js';
import { $i } from '@/i.js';
import { positionExtraTabs } from '@/utility/hataskey-timeline-order.js';
import { normalizeTopNavIcons } from '@/utility/timeline-icons.js';
import { isHataskeyTimelineAllowed } from '@/utility/hataskey-timeline-availability.js';
import { antennasCache, userListsCache } from '@/cache.js';
import { createTimelineTabGestures, TIMELINE_TAB_DRAG_MAX } from '@/utility/timeline-tab-gestures.js';
import { deckIgnoreWidth, glassUiLocal, tabSwipeEnabled, rightWidgetsCollapsed as savedRightWidgetsCollapsed, setRightWidgetsCollapsed } from '@/utility/hatasaba-device-prefs.js';
import { hatadyTzOffset } from '@/utility/hatady-prefs.js';
import { prefer } from '@/preferences.js';
import { cleanupStaleUiElements } from '@/utility/ui-cleanup.js';
import { clearCache } from '@/utility/clear-cache.js';
import { playHataIconMotion, playHataNavigationMotion } from '@/utility/hata-icon-motion.js';
import { createHataTopTabRevealHooks } from '@/utility/hata-top-tab-motion.js';
import { playHataNavbarIconMotion } from '@/utility/hata-navbar-icon-motion.js';
import { useHataNavIndicator } from '@/composables/use-hata-nav-indicator.js';
import { createHataTimelineSwitchMotion } from '@/utility/hata-timeline-switch-motion.js';
import { createHataTimelineCollapseEffect } from '@/utility/hata-timeline-collapse-effect.js';
import { createTimelineReadingPlace } from '@/utility/timeline-reading-place.js';
import { preloadPage, schedulePagePreload } from '@/utility/page-preload.js';
import { runWhenIdle } from '@/utility/run-when-idle.js';
import { getAccountMenu, updateCurrentAccount } from '@/accounts.js';
import { instance } from '@/instance.js';
import { store } from '@/store.js';
import { deepMerge } from '@/utility/merge.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
import { openInstanceMenu, showLoginBonusIfNeeded } from '@/ui/_common_/common.js';
import { miLocalStorage } from '@/local-storage.js';
import { getPreferredTimelinePath, getVisibleBottomNav, isAntennaTimelinePath, isListTimelinePath } from '@/utility/hatasaba-navigation.js';
import { useHataNavbarDockShape } from '@/composables/use-hata-navbar-dock-shape.js';
import {
	applyHataSideStudioStore, cloneHataSideStudioStore, ensureHataSideStudioInitialized,
	getActiveHataSideProfile, getHataSideStudioGroupDisplayName, getHataSideStudioMenuDisplayLabel, gradientCss, hataSideStudioStore,
} from '@/utility/hata-side-studio.js';

const XWidgets = defineAsyncComponent(() => import('./_common_/widgets.vue'));
const XAnnouncements = defineAsyncComponent(() => import('./_common_/announcements.vue'));
const loadDeck = () => import('./_common_/hatasaba-deck.vue');
const HatasabaDeck = defineAsyncComponent(loadDeck);
// 旗鯖fork: 起動してすぐには使わない部品は、分けて読む。読む関数を先に呼んでおけば、使うときには待たない（warmUp）
const loadNavbarSearch = () => import('@/components/MkMobileNavbarSearch.vue');
const MkMobileNavbarSearch = defineAsyncComponent(loadNavbarSearch);
const loadTimelineHighlights = () => import('@/components/MkTimelineHighlights.vue');
const MkTimelineHighlights = defineAsyncComponent(loadTimelineHighlights);
const loadExternalTimeline = () => import('@/components/MkExternalTimeline.vue');
const MkExternalTimeline = defineAsyncComponent(loadExternalTimeline);
const loadHatadyTimeline = () => import('@/components/MkHatadyTimeline.vue');
const MkHatadyTimeline = defineAsyncComponent(loadHatadyTimeline);
const loadHatadyFilterBar = () => import('@/components/hatady/HatadyTimelineFilterBar.vue');
const HatadyTimelineFilterBar = defineAsyncComponent(loadHatadyFilterBar);
const loadStudioFlowers = () => import('@/components/HataSideStudioFlowers.vue');
const HataSideStudioFlowers = defineAsyncComponent(loadStudioFlowers);
const loadStudioEarthquake = () => import('@/components/HataSideStudioEarthquake.vue');
const HataSideStudioEarthquake = defineAsyncComponent(loadStudioEarthquake);
// 旗鯖fork: 「タイムライン上部に投稿フォームを表示する」設定で使用
const MkPostForm = defineAsyncComponent(() => import('@/components/MkPostForm.vue'));
const ConcrntTimeline = defineAsyncComponent(() => import('@/components/concrnt/ConcrntTimeline.vue'));
const ConcrntCtlRow = defineAsyncComponent(() => import('@/components/concrnt/ConcrntCtlRow.vue'));
const ConcrntListEditor = defineAsyncComponent(() => import('@/components/concrnt/ConcrntListEditor.vue'));
// 旗鯖fork: 2 段目の「絵文字パック」の板（設計書 6.3）
const ConcrntEmojiPackPanel = defineAsyncComponent(() => import('@/components/concrnt/ConcrntEmojiPackPanel.vue'));
// 旗鯖fork: 2 段目の「探す」（設計書 6.10）
const ConcrntExplore = defineAsyncComponent(() => import('@/components/concrnt/ConcrntExplore.vue'));

// 旗鯖fork: 先に読むだけなので、失敗しても何もしない（本当に使うときに、もう一度読む）
function warmUp(...loaders: (() => Promise<unknown>)[]) {
	for (const load of loaders) void load().catch(() => {});
}

function preloadDeck() {
	warmUp(loadDeck);
}

const copy = i18n.ts._hata._hatasabaUi._simple;
const copyx = i18n.tsx._hata._hatasabaUi._simple;
const simpleNumberFormatter = new Intl.NumberFormat(versatileLang);
const simpleClockFormatter = new Intl.DateTimeFormat(versatileLang, { hour: '2-digit', minute: '2-digit' });
const simpleShortDateFormatter = new Intl.DateTimeFormat(versatileLang, { month: 'short', day: 'numeric', weekday: 'short' });

const SIMPLE_MENU_STORAGE_LABELS: Readonly<Record<string, string>> = {
	following: 'ホーム',
	home: 'ホーム',
	local: 'ローカル',
	social: 'ソーシャル',
	mixed: 'グローバル',
	trending: 'トレンド',
	timeline: 'タイムライン',
	search: '検索',
	notifications: '通知',
	chat: 'メッセージ',
	announcements: 'お知らせ',
	drive: 'ドライブ',
	favorites: 'お気に入り',
	hatask: 'Hatask',
	hatafeed: 'HataFeed',
	hatady: 'Hatady',
	earthquake: '地震・津波情報',
	uiSetup: 'UI切り替え',
	explore: 'みつける',
	followRequests: 'フォロー申請',
	channels: 'チャンネル',
	more: 'もっと',
	reload: 'リロード',
	cacheClear: 'キャッシュをクリア',
	externalNotifications: '外部通知',
};

function simpleMenuDisplayLabel(id: string, storedLabel?: string): string {
	const canonical = SIMPLE_MENU_STORAGE_LABELS[id];
	const fallback = typeof storedLabel === 'string' && storedLabel.length > 0 ? storedLabel : canonical ?? id;
	if (id === 'earthquake' || canonical == null) return fallback;
	if (typeof storedLabel === 'string' && storedLabel.length > 0 && storedLabel !== canonical) return storedLabel;
	return (copy.menuLabels as Record<string, string>)[id] ?? getHataSideStudioMenuDisplayLabel(id, fallback);
}

function studioButtonLabel(item: HataSideButton): string {
	return simpleMenuDisplayLabel(item.menuId, getHataSideStudioMenuDisplayLabel(item.menuId, item.label));
}

function studioWidgetLabel(item: HataSideWidget): string {
	return getHataSideWidgetDisplayLabel(item.kind, item.label);
}

provide(DI.router, mainRouter);

const pageMetadata = ref<null | PageMetadata>(null);
provideMetadataReceiver((metadataGetter) => {
	const info = metadataGetter();
	pageMetadata.value = info;
	if (pageMetadata.value) {
		const isRoot = mainRouter.currentRoute.value.name === 'index';
		if (isRoot && pageMetadata.value.title === instanceName) {
			window.document.title = pageMetadata.value.title;
		} else {
			window.document.title = `${pageMetadata.value.title} | ${instanceName}`;
		}
	}
});
provideReactiveMetadata(pageMetadata);

const navbarSearchOpen = ref(false);
const navbarSearchShell = ref<HTMLElement | null>(null);
const navbarSearchTrigger = ref<HTMLButtonElement | null>(null);
const navbarSearchContent = ref<InstanceType<typeof MkMobileNavbarSearchComponent> | null>(null);
// 旗鯖fork: 検索の中身は手すきに 1 度だけ作り、あとは隠して残す。作ってあれば、押したその場でフォーカスできる（iPhone のキーボードはその場でないと出ない）
const navbarSearchMounted = ref(false);
const navbarSearchHeight = ref(59);
const navbarSearchViewportHeight = ref(window.visualViewport?.height ?? window.innerHeight);
const navbarSearchKeyboardInset = ref(0);
const navbarSearchMaxHeight = computed(() => Math.max(0, navbarSearchViewportHeight.value - 150));
let navbarSearchFocusVersion = 0;
/** 開いたときに中身がまだ届いていなければ、届いてから呼ぶ */
let focusNavbarSearchOnArrival: (() => void) | null = null;
const simpleDrawerShowing = ref(false);
const widgetsShowing = ref(false);

// 旗鯖fork: デッキモード (デスクトップのみ)。サイドメニュー下部のトグルで切替。
const deckMode = prefer.r['simpleUi.deckMode'];
const deckActive = computed(() => isDesktop.value && deckMode.value && !isPageView.value);
provide(noteCharmDeckActiveKey, deckActive);
const noteCharmShellAvailable = useNoteCharmAvailability();
// 旗鯖fork: デッキを初めて開いた時、チュートリアル(ウィザード)を表示する。
// watch の登録は isDesktop/isPageView 定義後に行う(下方の onMounted 付近)。
let deckTutorialShown = false;

function maybeShowDeckTutorial() {
	if (deckTutorialShown) return;
	if (prefer.r['simpleUi.deckTutorialDone']?.value) return;
	deckTutorialShown = true;
	const { dispose } = os.popup(defineAsyncComponent(() => import('./_common_/HatasabaDeckTutorial.vue')), {}, { closed: () => dispose() });
}

// 旗鯖fork: 上部メニューモード(デスクトップのみ)。ONで左サイドバーを隠し上部ナビバーを出す。
const topNavMode = prefer.r['simpleUi.topNavMode'];
const topNavActive = computed(() => isDesktop.value && topNavMode.value && !isPageView.value);
// 旗鯖fork: デッキ背景のヘッダー画像ぼかしを使わないオプション
const deckNoBannerBg = computed(() => prefer.r['simpleUi.deckNoBannerBg'].value);
// 旗鯖fork: 通常表示(デッキUIではない)タイムライン背景のヘッダー画像ぼかしを使わないオプション
const normalNoBannerBg = computed(() => prefer.r['simpleUi.normalNoBannerBg'].value);
// 旗鯖fork: .timelineBanner(背景ぼかし)が実際に表示されているかどうか。
// 表示されている時だけノートカードを半透明化するため、同じ条件を MkStreamingNotesTimeline へ渡す。
// 旗鯖fork(ベータ): 通常表示タイムラインの背景ぼかしは Hataskey UI 2(glassUiLocal)有効時のみ適用する。
// Hataskey UI 2 は「背景ぼかし + ノート透過」のセット機能で、それ以外の状況(単なる glassEffect ON
// 等)では通常表示のタイムライン背景にぼかしを敷かない = 従来のノート表示を維持する。
// タイムラインと設定・Hatask 系の画面で同じ竹林を使う。
const glassSky = computed(() => {
	if (isSafeMode || (isPageView.value && !isSettingsPage.value && !isHataGoesPage.value &&
		!isHataskPage.value && !isHatadyPage.value && !isHataFeedPage.value)) return null;
	return activeBambuSky(prefer.r['simpleUi.glassTheme'].value);
});
const timelineGlassBg = computed(() => !isPageView.value && !deckActive.value && glassUiLocal.value &&
	(glassSky.value != null ? glassEffect.value : !normalNoBannerBg.value && !!$i?.bannerUrl));
// 旗鯖fork: TL のカードの透け方。ページやデッキを開いても変えない（背景だけを外す）。変えると、裏に隠れた TL のノートが
// 開くたび・戻るたびに全部描き直される。TL が見えている間は、いつも timelineGlassBg と同じ値になる
const timelineGlassCards = computed(() => glassUiLocal.value &&
	(!isSafeMode && activeBambuSky(prefer.r['simpleUi.glassTheme'].value) != null ? glassEffect.value : !normalNoBannerBg.value && !!$i?.bannerUrl));
// 旗鯖fork: TL がページやデッキの裏に隠れているか。隠れている間に届いた新着は、TL の部品が待ち行列に入れる
const timelineCovered = computed(() => isPageView.value || deckActive.value);

function setDeckMode(v: boolean) {
	prefer.commit('simpleUi.deckMode', v);
}

// 旗鯖fork: 左サイドメニューの手動縮小(折りたたみ)。
// deckActive(デッキ時の自動折りたたみ)とは独立。どちらかが真なら畳む。
const isHataGoesPage = computed(() => mainRouter.currentRoute.value.path === '/hatagoes');
// 旗鯖fork(2026-11-19 利用者の指摘): ノートチャームの帯（右の 110px）は、ノートを出す画面だけで取る（設定・地震・津波情報などに太い帯が出ていた）。
// ⚠️まず currentRoute（ref）を読んで依存を作る（getCurrentFullPath() はリアクティブではない）。設定の下位ページなどは route.path では取りこぼすので実URLを見る
const isNoteCharmLanePage = computed(() => {
	const route = mainRouter.currentRoute.value;
	return route != null && isNoteCharmLanePath(mainRouter.getCurrentFullPath());
});
const sidebarCollapsed = useHatagoesBarCollapse(isHataGoesPage, () => prefer.r['simpleUi.sidebarCollapsed'].value, value => prefer.commit('simpleUi.sidebarCollapsed', value));
const rightWidgetsCollapsed = useHatagoesBarCollapse(isHataGoesPage, () => savedRightWidgetsCollapsed.value, setRightWidgetsCollapsed);
// 旗鯖fork(#12): サイドメニューがアイコンのみ(折りたたみ/デッキ)のとき、ホバーでラベルチップを出すための判定。
const sidebarFolded = computed(() => deckActive.value || sidebarCollapsed.value);

function toggleSidebarCollapse() {
	sidebarCollapsed.value = !sidebarCollapsed.value;
}

// 横ホイールも幅にかかわらず、表示中のタイムラインへ渡す。
function onContentWheel(event: WheelEvent) { timelineTabGestures.wheel(event); }

// ===== デスクトップ判定 =====
const DESKTOP_THRESHOLD = 1100;
// 旗鯖fork: 横開きの折りたたみ端末(メインディスプレイ)向け。PC幅未満でもウィジェットを常時出す。
const isFoldableWide = useFoldableWide(DESKTOP_THRESHOLD);
// 折りたたむ/開くでレイアウトが切り替わっても、読んでいた位置を保つ。
useFoldableScrollAnchor(isFoldableWide, () => contentEl.value);
const windowWidth = ref(window.innerWidth);
// 旗鯖fork(#6): 「画面幅に関係なくデッキ表示」設定がON かつ デッキモードONのときは、
// 狭幅でもデスクトップ相当のレイアウト(=デッキが使える)として扱う。
// これは端末ローカル設定(hatasaba-device-prefs)なので、スマホ等にプロファイル共有されない。
const isDesktop = computed(() => (deckIgnoreWidth.value && deckMode.value) ? true : windowWidth.value >= DESKTOP_THRESHOLD);

function onResize() {
	updateNavbarSearchViewport();
	windowWidth.value = window.innerWidth;
	nextTick(() => { updateSbFade(); });
}

window.addEventListener('resize', onResize);

// ===== テーマ判定 =====
const footerIsDark = ref(true);

function detectThemeBrightness() {
	let r = 0, g = 0, b = 0;
	let found = false;

	// Strategy 1: CSS custom property
	const cs = window.getComputedStyle(window.document.documentElement);
	for (const prop of ['--MI_THEME-bg', '--MI_THEME-panel', '--bg', '--panel']) {
		const val = cs.getPropertyValue(prop).trim();
		if (val) {
			const m = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
			if (m) { r = +m[1]; g = +m[2]; b = +m[3]; found = true; break; }
			if (val.startsWith('#')) {
				const h = val.replace('#', '');
				if (h.length >= 6) { r = parseInt(h.substring(0, 2), 16); g = parseInt(h.substring(2, 4), 16); b = parseInt(h.substring(4, 6), 16); found = true; break; }
				if (h.length === 3) { r = parseInt(h[0] + h[0], 16); g = parseInt(h[1] + h[1], 16); b = parseInt(h[2] + h[2], 16); found = true; break; }
			}
		}
	}

	// Strategy 2: Computed background-color of root element or body
	if (!found) {
		for (const el of [window.document.documentElement, window.document.body, window.document.querySelector('.root') as HTMLElement | null]) {
			if (!el) continue;
			const bgc = window.getComputedStyle(el).backgroundColor;
			const m = bgc?.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
			if (m && bgc !== 'rgba(0, 0, 0, 0)') { r = +m[1]; g = +m[2]; b = +m[3]; found = true; break; }
		}
	}

	// Strategy 3: Misskey data-color-mode attribute
	if (!found) {
		const mode = window.document.documentElement.getAttribute('data-color-mode');
		if (mode === 'light') { footerIsDark.value = false; return; }
		if (mode === 'dark') { footerIsDark.value = true; return; }
	}

	footerIsDark.value = !found || (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

let themeObs: MutationObserver | null = null;
let darkMql: MediaQueryList | null = null;
let darkMqlH: ((e:MediaQueryListEvent)=>void) | null = null;

function startThemeWatch() {
	detectThemeBrightness();
	themeObs = new MutationObserver(() => {
		window.setTimeout(detectThemeBrightness, 50);
		window.setTimeout(detectThemeBrightness, 300);
	});
	themeObs.observe(window.document.documentElement, { attributes: true, attributeFilter: ['data-color-mode', 'class', 'style'] });
	darkMql = window.matchMedia('(prefers-color-scheme:dark)');
	darkMqlH = () => { window.setTimeout(detectThemeBrightness, 50); };
	darkMql.addEventListener('change', darkMqlH);
}

function stopThemeWatch() {
	themeObs?.disconnect(); themeObs = null;
	if (darkMql && darkMqlH) darkMql.removeEventListener('change', darkMqlH);
	darkMql = null; darkMqlH = null;
}

// ===== スクロール検知 =====
const announcementsEl = ref<HTMLElement | null>(null);
const announcementsHeight = ref(0);
let announcementsObserver: ResizeObserver | null = null;

function updateAnnouncementsHeight() {
	announcementsHeight.value = announcementsEl.value?.offsetHeight ?? 0;
}

function startAnnouncementsObserver() {
	if (!announcementsEl.value || announcementsObserver) return;
	updateAnnouncementsHeight();
	announcementsObserver = new ResizeObserver(updateAnnouncementsHeight);
	announcementsObserver.observe(announcementsEl.value);
}

function stopAnnouncementsObserver() {
	announcementsObserver?.disconnect();
	announcementsObserver = null;
}

const contentEl = ref<HTMLElement | null>(null);
const timelineCollapseRoot = ref<HTMLElement | null>(null);
const timelineCollapseEffect = createHataTimelineCollapseEffect({
	root: () => timelineCollapseRoot.value,
	animationEnabled: () => prefer.r.animation.value,
});

// 設定同期などで演出が途中から無効になった場合も、その場で元の表示へ戻す。
watch(prefer.r.animation, (enabled) => {
	if (!enabled) timelineCollapseEffect.cancel();
});

// 旗鯖fork: サイドメニューのスクロールバーを隠し、続きがある時だけ上下にフェードを出す
const sbScrollEl = ref<HTMLElement | null>(null);
const sbFadeTop = ref(false);
const sbFadeBottom = ref(false);

function updateSbFade() {
	const el = sbScrollEl.value;
	if (!el) { sbFadeTop.value = false; sbFadeBottom.value = false; return; }
	const top = el.scrollTop;
	const max = el.scrollHeight - el.clientHeight;
	sbFadeTop.value = top > 1;
	sbFadeBottom.value = top < max - 1;
}

function onSbScroll() {
	updateSbFade();
	const el = sbScrollEl.value;
	if (el) el.style.setProperty('--hss-parallax', studioProfile.value.expanded.parallax && !sidebarFolded.value ? `${Math.round(el.scrollTop * -0.035)}px` : '0px');
}

const showBottomBar = ref(true);
const showTopBar = ref(true);
let lastScrollY = 0;
let scrollTimer: number | null = null;

function onContentScroll() {
	if (!contentEl.value) return;
	const sy = contentEl.value.scrollTop;
	const diff = sy - lastScrollY;
	if (diff > 35 && !navbarSearchOpen.value) { showBottomBar.value = false; showTopBar.value = false; }
	if (diff < -25) { showBottomBar.value = true; showTopBar.value = true; }
	lastScrollY = sy;
	if (scrollTimer) window.clearTimeout(scrollTimer);
	scrollTimer = window.setTimeout(() => { showBottomBar.value = true; showTopBar.value = true; }, 400);
}

// 旗鯖fork: 下のバーを隠すかは真偽値にまとめ、バーを出さない PC では、スクロールの向きが変わっても画面の枠を描き直さない
const bottomBarHidden = computed(() => !isDesktop.value && !navbarSearchOpen.value && (!showBottomBar.value || widgetsShowing.value));
const externalBarHidden = computed(() => !isDesktop.value && isExternalTab.value && !showBottomBar.value);

// ===== 外部アカウント =====
const isExternalLinked = computed(() => prefer.r['external.enabled'].value && prefer.r['external.token'].value != null);
const externalHost = computed(() => prefer.s['external.host'] || '');
const externalToken = computed(() => prefer.s['external.token'] || '');
const showOHTL = computed(() => isExternalLinked.value && prefer.s['external.enableOHTL']);
const showOLTL = computed(() => isExternalLinked.value && prefer.s['external.enableOLTL']);
const showCTL = computed(() => concrntState.connection != null && concrntState.settings.enabled);
// 旗鯖fork: 外部通知の未読有無 (件数ではなくドット表示。件数はWS+ポーリングで二重カウントの恐れがあるため)
const extNotifHasUnread = ref(false);

// 旗鯖fork: 外部通知専用ページへ遷移。遷移と同時にバッジを強制解除する
// (ページ側でも既読化するが、UI即時反映のためここでも消す)
function goToExternalNotifications() {
	extNotifHasUnread.value = false;
	mainRouter.push('/my/external-notifications');
}

function onExtPostClick() { window.dispatchEvent(new CustomEvent('ext-tl-post')); }

// 旗鯖fork: ポーリング/既読イベント由来。detail===0(明示的既読化)の時だけドットを消す。
// ポーリングで「未読あり」が来てもここではドットを点けない (タブ切替の度に復活するのを防ぐため)。
// ドットを点けるのは WS リアルタイム受信 (onExtNotifRealtime) のみに一本化する。
function onExtNotifCount(e:Event) {
	const v = (e as CustomEvent).detail ?? 0;
	if (v === 0) {
		extNotifHasUnread.value = false;
	}
}

// 旗鯖fork: WS経由でリアルタイム受信した外部通知で未読ドットを点ける
// (現在外部通知ページを見ている場合は点けない=既読扱い)
function onExtNotifRealtime() {
	if (mainRouter.currentRoute.value.path.startsWith('/my/external-notifications')) return;
	extNotifHasUnread.value = true;
}

// ===== ページ判定 =====
const HOME_ROUTES = new Set(['index', 'timeline']);
// 旗鯖fork: TL はこの UI が描く。隠れた RouterView の中で、もう 1 枚の TL を動かさない
const homeRouteSubstitute = (route: { name?: string }) => route.name != null && HOME_ROUTES.has(route.name) ? HomeRouteStub : null;
const isPageView = ref(false);
const isSearchPage = computed(() => { const r = mainRouter.currentRoute.value; return r.name === 'search' || r.path === '/search'; });
const isNotifPage = computed(() => mainRouter.currentRoute.value.path === '/my/notifications');
const isHataskPage = computed(() => mainRouter.currentRoute.value.path === '/hatask');
// 旗鯖fork(2026-11-25 段階7): HataFeed は Hatask（シェル）の中で開く
const isHataFeedPage = computed(() => hatagoesCurrentApp(mainRouter.currentRef.value._parsedRoute.fullPath) === 'hatafeed');
// 旗鯖fork(2026-12-04): Hatady も単独の画面はやめて Hatask（シェル）の中で開く。左メニューの選択中の印はこちらで決める
const isHatadyPage = computed(() => hatagoesCurrentApp(mainRouter.currentRef.value._parsedRoute.fullPath) === 'hatady');
const isListTimelinePage = computed(() => isListTimelinePath(mainRouter.currentRoute.value.path));
const isListPage = computed(() => mainRouter.currentRoute.value.path.startsWith('/my/lists') || isListTimelinePage.value);
const isChannelPage = computed(() => mainRouter.currentRoute.value.path.startsWith('/channels'));
// 旗鯖fork: チャンネル個別ページ (/channels/:id) の判定。一覧 (/channels) は除外。
// 個別ページはページ下部に「チャンネルへ投稿」ボタンがあり、下部ナビバーが被さって
// タップできなくなるため、個別ページでは下部ナビバーを隠す。
const isChannelDetailPage = computed(() => {
	const p = mainRouter.currentRoute.value.path;
	return /^\/channels\/[^/]+/.test(p);
});
const isAntennaTimelinePage = computed(() => isAntennaTimelinePath(mainRouter.currentRoute.value.path));
const isAntennaPage = computed(() => mainRouter.currentRoute.value.path.startsWith('/my/antennas') || isAntennaTimelinePage.value);
const isCollectionTimelinePage = computed(() => isListTimelinePage.value || isAntennaTimelinePage.value);
/**
 * 旗鯖fork: 設定画面かどうか。
 * ⚠️再設計の設定画面は自前で見出しと戻る操作を持つので、本体のページヘッダーを
 *   重ねて出すと帯が2本並んでしまう。設定の下位ページも含めて対象にする。
 */
const isSettingsPage = computed(() => {
	// ⚠️まず currentRoute（ref）を読んで依存を作る。これが無いと computed が
	//   一度計算したきり更新されず、画面を移っても帯が消えない。
	//   ⚠️getCurrentFullPath() はただのプロパティでリアクティブではない。
	const route = mainRouter.currentRoute.value;
	// ⚠️設定の下位ルートは router.definition.ts で '/profile' のように
	//   親を含まない形で定義されている。route.path だけでは取りこぼすので実URLを見る。
	const path = (route == null ? '' : mainRouter.getCurrentFullPath()).split('?')[0].split('#')[0];
	return path === '/settings' || path.startsWith('/settings/');
});
// currentRoute.path は実URLではなく `/timeline/list/:listId` のようなルート定義。
// ここからIDを切り出すと文字列 `:listId` を管理画面へ渡してしまうため、
// 解決済みルートの props から実際のIDを読む。
const activeListId = computed(() => {
	if (!isListTimelinePage.value) return null;
	const id = mainRouter.currentRef.value.props.get('listId');
	return typeof id === 'string' && id.length > 0 ? id : null;
});
const activeAntennaId = computed(() => {
	if (!isAntennaTimelinePage.value) return null;
	const id = mainRouter.currentRef.value.props.get('antennaId');
	return typeof id === 'string' && id.length > 0 ? id : null;
});
const timelinePickerKind = ref<TimelineCollectionKind | null>(null);
const activeCollectionId = computed(() => timelinePickerKind.value === 'list' ? activeListId.value : activeAntennaId.value);
const activeListName = computed(() => userListsCache.value.value?.find(item => item.id === activeListId.value)?.name ?? String(pageMetadata.value?.title ?? ''));
const activeAntennaName = computed(() => antennasCache.value.value?.find(item => item.id === activeAntennaId.value)?.name ?? String(pageMetadata.value?.title ?? ''));
const timelinePickerItems = computed(() => timelinePickerKind.value === 'list' ? (userListsCache.value.value ?? []) : (antennasCache.value.value ?? []));
const isExternalTab = computed(() => tab.value === 'ohtl' || tab.value === 'oltl');
const isConcrntTab = computed(() => tab.value === 'ctl');
const isHatadyTab = computed(() => tab.value === 'hatady');
const isHomeTL = computed(() => !isPageView.value && !isSearchPage.value && !isNotifPage.value && !isHataskPage.value);

const checkIsPageView = () => { isPageView.value = !HOME_ROUTES.has(mainRouter.currentRoute.value.name as string); };

mainRouter.on('change', () => {
	closeNavbarSearch(false);
	checkIsPageView();
	rememberCurrentCollection();
	timelinePickerKind.value = null;
	simpleDrawerShowing.value = false;
	showBottomBar.value = true;
	showTopBar.value = true;
	// テーマ再検出（ページ遷移でテーマが変わる場合）
	window.setTimeout(detectThemeBrightness, 100);
});

// ===== タブ =====
// 旗鯖fork: 'trending' を追加 (トレンドタイムライン (TTL))
type TabType = 'following' | 'mixed' | 'local' | 'social' | 'ohtl' | 'oltl' | 'trending' | 'hatady' | 'ctl';
type TimelineNavTab = TabType | 'highlights';

// 旗鯖fork: 再読み込み時に最後のタブを復元する。
// ただし外部TL(ohtl/oltl)はトークンが無いと表示できず空タブになるため復元対象から除外し、
// 復元できない場合は 'following' にフォールバックする。
function getInitialTab(): TabType {
	const saved = miLocalStorage.getItem('hatasabaUiLastTab') as TabType | null;
	const restorable: TabType[] = ['following', 'mixed', 'local', 'social', 'trending', 'hatady'];
	if (saved != null && restorable.includes(saved) && isHataskeyTimelineAllowed(saved)) return saved;
	return 'following';
}

const tab = ref<TabType>(getInitialTab());
const concrntMounted = ref(false);
const concrntTimeline = ref<{ refreshFromPull: () => Promise<void>; focusComposer: () => Promise<void>; selectList: (uri: string) => Promise<void> } | null>(null);
watch(isConcrntTab, selected => { if (selected) concrntMounted.value = true; }, { immediate: true });
// 旗鯖fork: CTL を開いている間だけ、上部ナビバーを 2 段にしてコンカレのリストを並べる（設計書 6.2）。
// つながっていない間は出さない（CTL の画面はつなぐ案内などのまま）。
const concrntRowShown = computed(() => showCTL.value && concrntState.status === 'connected' && isConcrntTab.value && !highlightsOpen.value && !isCollectionTimelinePage.value && !isPageView.value && !deckActive.value);
// 保存した選びが一覧に無い（消えた）ときは、ホームのタブを選んだものとして渡す（TL もホームを出す。保存した値は書き換えない）。一覧を読む前は選びのまま。
const concrntRowSelected = computed(() => !concrntListState.uri || (concrntListState.ready && !concrntListState.items.some(list => list.uri === concrntListState.uri)) ? null : concrntListState.uri);
const concrntPanel = ref<ConcrntCtlPanel | null>(null);
// 旗鯖fork: 札の数は同時投稿の待ち・送れなかったもの・削除待ち・Hataskey で削除されたノートの投稿も数える
const concrntPendingCount = concrntQueueBadgeCount;
// 新着の点：いまの socket（realtime.ts）は開いている TL だけを聞き、開いているリストには点を出さないので、ほかのリストを聞くまでは空。
const concrntFreshLists = computed<string[]>(() => []);
const concrntRealtimeDegraded = computed(() => concrntState.realtime === 'reconnecting' || concrntState.realtime === 'polling');
watch([isConcrntTab, () => concrntState.status], ([selected, status]) => { if (selected && status === 'connected') void refreshConcrntPins(); }, { immediate: true });

// 旗鯖fork: 探すから開いたコミュニティ（設計書 6.10）。ピン留めしていないので、開いている間だけ 2 段目の末尾に仮のタブを出す。
const concrntCommunity = ref<{ uri: string; hit?: ConcrntCommunityHit } | null>(null);
const concrntCommunityTab = computed(() => concrntCommunity.value ? { uri: concrntCommunity.value.uri, name: concrntCommunity.value.hit?.name ?? concrntCommunity.value.uri, iconUrl: concrntCommunity.value.hit?.icon ?? concrntCommunity.value.hit?.banner } : null);
// CTL のタブを離れたら、仮のコミュニティは消す（ページを開いて戻るときは残す）。
watch(isConcrntTab, selected => { if (!selected) concrntCommunity.value = null; });
/** 探すを開くときに渡すもの（コミュニティの頭・プロフィールの 🔍 からは札付き）。開くたびに key を進め、前の検索を持ち越さない。 */
const concrntExploreOpening = ref<ConcrntExploreOpening | null>(null);
const concrntExploreKey = ref(0);

function openConcrntExplorePanel(opening: ConcrntExploreOpening | null): void {
	concrntExploreOpening.value = opening;
	concrntExploreKey.value++;
	concrntPanel.value = 'explore';
}

function openConcrntCommunity(uri: string, hit?: ConcrntCommunityHit): void {
	concrntCommunity.value = { uri, ...(hit ? { hit } : {}) };
	concrntPanel.value = null;
}

function searchInConcrntCommunity(filter: ConcrntSearchFilter, label: string): void {
	openConcrntExplorePanel({ target: 'posts', filters: [filter], labels: { [filter.value]: label } });
}

function openConcrntListEditor(): void {
	concrntPanel.value = 'lists';
	void refreshConcrntLists();
	void refreshConcrntPins();
}

/** 2 段目のタブ。null はホーム（自分のホームの TL だけ）。 */
async function selectConcrntRowList(uri: string | null): Promise<void> {
	if (concrntPanel.value === 'explore') concrntPanel.value = null;
	// 仮のコミュニティのタブを押したら、探すを閉じてそのコミュニティに戻るだけ。
	if (concrntCommunity.value && uri === concrntCommunity.value.uri) return;
	if (concrntCommunity.value) {
		// 選びを先に保存してからコミュニティを外す（外すと TL が読み直すので、二度読まない）。
		if ((uri ?? '') !== concrntListState.uri) await selectConcrntList(uri ?? '').catch(() => false);
		concrntCommunity.value = null;
		return;
	}
	void concrntTimeline.value?.selectList(uri ?? '');
}

function openConcrntRowList(uri: string): void {
	concrntPanel.value = null;
	void selectConcrntRowList(uri);
}

function toggleConcrntPanel(panel: ConcrntCtlPanel): void {
	if (concrntPanel.value === panel) { concrntPanel.value = null; return; }
	concrntPanel.value = panel;
	if (panel === 'history') {
		const closed = () => { if (concrntPanel.value === 'history') concrntPanel.value = null; };
		openConcrntHistory(closed).catch(closed);
		return;
	}
	if (panel === 'lists') { void refreshConcrntLists(); void refreshConcrntPins(); }
	// 'emoji' は concrntPanel を見て、テンプレートの ConcrntEmojiPackPanel が開く（中で読み込む）。
	// 'explore' は CTL の TL の場所に「探す」を出す（札なしで、はじめはコミュニティ）。
	if (panel === 'explore') openConcrntExplorePanel(null);
}

// 旗鯖fork: プロフィールの 🔍 は、この画面（Hataskey UI の通常表示）が出ている間だけ出す。デッキでは CTL が列なので出さない。
watch(() => !(isDesktop.value && deckMode.value), available => { concrntExploreHost.value = available; }, { immediate: true });
onUnmounted(() => { concrntExploreHost.value = false; });
// ほかのページから頼まれた探す：TL に戻ったら CTL のタブに移り、2 段目が出ていれば札付きで開く。
watch([concrntExploreRequest, isPageView], ([request, page]) => {
	if (!request || page) return;
	// 旗鯖fork: 移る前に頼みを消す。CTL に移れなかった（2 段目が出ない）ときはその場で捨て、あとで CTL を開いたときに出てこないようにする。
	concrntExploreRequest.value = null;
	if (!isConcrntTab.value) switchTab('ctl');
	if (!concrntRowShown.value) return;
	openConcrntExplorePanel(request);
});

const timelineSlideDirection = ref<1 | -1>(1);

// Role changes also retire the active stream; saved tab preferences are retained.
watch(() => isHataskeyTimelineAllowed(tab.value), allowed => {
	if (!allowed) tab.value = 'following';
}, { flush: 'sync' });

const punchBusy = ref(false);
const punchVisible = ref(false);
const nativeTimeline = ref<InstanceType<typeof MkStreamingNotesTimeline> | null>(null);
const highlightsOpen = ref(false);
// 旗鯖fork: 2 段目が隠れたら、開いていた板も閉じる（concrntRowShown は highlightsOpen を読むので、その宣言のあとで見張る）。
watch(concrntRowShown, shown => { if (!shown) concrntPanel.value = null; });
const highlightsMounted = ref(false);
const highlightsButton = ref<HTMLButtonElement | null>(null);
const highlightsView = ref<HTMLElement | null>(null);
const highlightNativeView = ref<HTMLElement | null>(null);
const highlightViewTarget = ref<boolean | null>(null);
let highlightViewRevision = 0;
const highlightNavigationBar = ref<HTMLElement | null>(null);
const highlightHistory = ref(false);
const highlightLoading = ref(false);
const highlightError = ref('');
const highlightTravel = ref<TimelineHighlightNavigationState>('idle');
const highlightLastNativeTab = ref<TabType | null>(null);
const highlightReturnTab = ref<TabType | null>(null);
watch(tab, selected => {
	if (resolveHighlightSource(selected) && isHataskeyTimelineAllowed(selected)) highlightLastNativeTab.value = selected;
}, { immediate: true, flush: 'sync' });
let highlightRevision = 0;
let highlightMapScroll = 0;
let highlightTimelineScroll = 0;
watch(punchBusy, busy => {
	if (busy) timelineCollapseEffect.cancel();
});
// ===== prefer連動: 上部タブ =====
// 旗鯖fork: トレンドタブ (TTL) は専用トグル simpleUi.showTrendingTab で制御し、
// 有効時はユーザー設定の標準TLの後ろに表示する。
const visibleTopTabs = computed(() => {
	const saved = normalizeTopNavIcons(prefer.r['simpleUi.topNav'].value).filter(t => t.visible && t.id !== 'trending' && t.id !== 'hatady' && isHataskeyTimelineAllowed(t.id));
	const tabs = [...saved];
	if (prefer.r['simpleUi.showTrendingTab'].value) tabs.push({ id: 'trending', icon: 'ti ti-flame', label: i18n.ts._hata._hataskeyUi3.tabTrending, visible: true });
	if (prefer.r['simpleUi.showHatadyTab'].value) tabs.push({ id: 'hatady', icon: 'ti ti-book-2', label: i18n.ts._hata._hataskeyUi3.tabHatady, visible: true });
	return positionExtraTabs(tabs, prefer.r['simpleUi.extraTabOrder']?.value);
});
const tabOrder = computed<TabType[]>(() => {
	const tabs: TabType[] = visibleTopTabs.value.map(t => t.id as TabType);
	if (showOHTL.value) tabs.push('ohtl');
	if (showOLTL.value) tabs.push('oltl');
	if (showCTL.value) tabs.push('ctl');
	return tabs;
});

const highlightSourceTab = computed(() => resolveHighlightTab(tab.value, highlightLastNativeTab.value, visibleTopTabs.value.map(item => item.id)));
const highlightSource = computed(() => resolveHighlightSource(highlightSourceTab.value));
const highlightTopTabs = computed(() => {
	const tabs = [...visibleTopTabs.value];
	if (!highlightSourceTab.value || isPageView.value || deckActive.value) return tabs;
	const trend = tabs.findIndex(item => item.id === 'trending');
	const hatady = tabs.findIndex(item => item.id === 'hatady');
	const index = trend >= 0 ? trend + 1 : hatady >= 0 ? hatady : tabs.length;
	tabs.splice(index, 0, { id: 'highlights', icon: 'ti ti-sparkles', label: i18n.ts._hata._highlights.title, visible: true });
	return tabs;
});
const highlightTabOrder = computed<TimelineNavTab[]>(() => {
	const order: TimelineNavTab[] = [...tabOrder.value];
	const index = highlightTopTabs.value.findIndex(item => item.id === 'highlights');
	if (index >= 0) order.splice(index, 0, 'highlights');
	return order;
});
const highlightTabIndex = computed(() => highlightTabOrder.value.indexOf(highlightsOpen.value ? 'highlights' : tab.value));

function highlightTabDirection(from: TimelineNavTab, to: TimelineNavTab): 1 | -1 {
	return highlightTabOrder.value.indexOf(to) >= highlightTabOrder.value.indexOf(from) ? 1 : -1;
}

watch(tab, (next, previous) => {
	timelineSlideDirection.value = highlightTabDirection(highlightsOpen.value ? 'highlights' : previous, next);
	timelineSwitchMotion.prepare();
}, { flush: 'sync' });

// ===== prefer連動: 下部ナビ =====
const visibleBottomNav = computed(() => getVisibleBottomNav(prefer.r['simpleUi.bottomNav'].value));
const bottomNavHasPage = computed(() => {
	const ids = visibleBottomNav.value.map((t: any) => t.id);
	return (ids.includes('search') && isSearchPage.value)
        || (ids.includes('notifications') && isNotifPage.value)
        || (ids.includes('hatagoes') && isHataGoesPage.value)
        || (ids.includes('hatafeed') && isHataFeedPage.value)
        || isListPage.value || isChannelPage.value || isAntennaPage.value;
});
// 投稿の丸を出す画面（通常 TL とリスト・アンテナの TL と通知）。検索を開いている間は、えぐりを解いてふつうのカプセルに戻す
const bottomNavHasPost = computed(() => !isPageView.value || isCollectionTimelinePage.value || isNotifPage.value);
const navbarDockBite = computed(() => bottomNavHasPost.value && !navbarSearchOpen.value);
const navbarDockPath = useHataNavbarDockShape(navbarSearchShell, navbarDockBite);
// 外部 TL のバーも同じ形にする（投稿の丸はいつも出る）
const externalNavPillEl = ref<HTMLElement | null>(null);
const externalDockPath = useHataNavbarDockShape(externalNavPillEl, isExternalTab);

// ===== prefer連動: ウィジェット縁色 =====
const showWidgetBorder = computed(() => prefer.r['simpleUi.widgetBorder'].value);

// ===== prefer連動: すりガラス効果 =====
const glassEffect = computed(() => prefer.r['simpleUi.glassEffect'].value);
// 通常TLとサイドバーの背景設定を両方尊重し、モバイルやデッキは従来の背景を使う。
const desktopGlassBg = computed(() => isDesktop.value && glassEffect.value && timelineGlassBg.value);
// 旗鯖fork: Hataskey UI のページヘッダー(タイトル+戻るボタン)の表示制御。
// デフォルト false: ページ自身の MkPageHeader と二重表示になるため非表示。
// アクセシビリティ設定からON切替可能。
const showPageHeader = computed(() => prefer.r['simpleUi.showPageHeader'].value);

// ===== prefer連動: サイドバー =====
const sidebarOrder = computed(() => normalizeHatagoesSidebar(prefer.r['simpleUi.sidebar'].value));
// HataSideStudio は端末ローカル。初回だけ、既存の prefer 側サイドバー順を材料にして
// 拡大/縮小の両レイアウトを作るため、これまでの利用者の並びを失わない。
ensureHataSideStudioInitialized(sidebarOrder.value);
const studioProfile = computed(() => getActiveHataSideProfile(hataSideStudioStore.value));
const studioPostButtonIcon = computed(() => studioProfile.value.postButton.icon === 'paw' ? 'ti ti-paw' : 'ti ti-pencil');
const composeLabel = computed(() => !isPageView.value && !deckActive.value ? isConcrntTab.value ? i18n.ts._hata._concrnt._timeline.post : isHatadyTab.value ? copy.record : copy.note : copy.note);
const composeIcon = computed(() => !isPageView.value && !deckActive.value ? isConcrntTab.value ? 'concrnt-icon' : isHatadyTab.value ? 'ti ti-book-2' : studioPostButtonIcon.value : studioPostButtonIcon.value);
const hatadyTimeline = ref<InstanceType<typeof MkHatadyTimelineComponent> | null>(null);
// 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUI*): Hatady のタブの絞り込み（範囲・種類・期間）。タブのピルの下の2段目と一覧が同じものを見る
const hatadyFilter = createHatadyTimelineFilter();
const hatadyBarShown = computed(() => isHatadyTab.value && !isPageView.value && !deckActive.value && !mobileNotificationOnly.value);
const studioPostButtonStyle = computed(() => ({
	background: gradientCss(studioProfile.value.postButton),
	color: studioProfile.value.postButton.foreground,
}));
const studioExpandedNodes = computed(() => studioProfile.value.expanded.nodes);

// 旗鯖fork: 左メニューに置いてある部品だけを読む
function warmUpStudioWidgets() {
	const kinds = new Set(studioExpandedNodes.value.flatMap(node => node.type === 'widget' ? [node.kind] : node.type === 'group' ? node.children.flatMap(child => child.type === 'widget' ? [child.kind] : []) : []));
	if (kinds.has('hataskFlowers') || kinds.has('flowers')) warmUp(loadStudioFlowers);
	if (kinds.has('earthquake')) warmUp(loadStudioEarthquake);
}

// PC では左メニューがすぐ見えるので、描く前に読み始める。スマホでは手すきに読む（warmUpParts）
if (isDesktop.value) warmUpStudioWidgets();
const studioCollapsedButtons = computed(() => studioProfile.value.collapsed.buttons);
const studioLargeMenuKey = computed(() => {
	const ids = new Set<string>();
	for (const node of studioExpandedNodes.value) {
		if (node.type === 'button' && node.size === 'large' && node.shape !== 'circle' && studioMenuItemAvailable(node.menuId)) ids.add(node.menuId);
		if (node.type === 'group') {
			for (const child of node.children) {
				if (child.type === 'button' && child.size === 'large' && child.shape !== 'circle' && studioMenuItemAvailable(child.menuId)) ids.add(child.menuId);
			}
		}
	}
	return [...ids].sort().join('|');
});
type StudioLargePreview = {
	lines: string[];
	signals?: string[];
	targetPath?: string;
};
type StudioButtonSignal = {
	label: string;
	targetPath: string;
};
const studioLargePreviews = ref<Record<string, StudioLargePreview>>({});
const studioLargeLoadedAt = new Map<string, number>();
const studioLargeInFlight = new Map<string, Promise<void>>();
const studioNow = ref(new Date());
let studioClockTimer: number | null = null;
onMounted(() => { studioClockTimer = window.setInterval(() => { studioNow.value = new Date(); }, 30_000); });
onUnmounted(() => { if (studioClockTimer) window.clearInterval(studioClockTimer); });

watch(studioLargeMenuKey, (key) => {
	for (const menuId of key.split('|').filter(Boolean)) void loadStudioLargePreview(menuId);
}, { immediate: true });

function studioIcon(item: HataSideButton): string {
	return SIDEBAR_ICON_OVERRIDES[item.menuId] ?? item.icon;
}

function studioMenuItemAvailable(menuId: string): boolean {
	if (menuId === 'externalNotifications') return isExternalLinked.value;
	const definition = (navbarItemDef as unknown as Record<string, { show?: boolean } | undefined>)[menuId];
	return definition?.show !== false;
}

// 旗鯖fork: 遅れて読む部品が自分で持つ最小の高さ（部品の CSS と同じ）。届く前から枠に同じ高さを取り、下の項目をずらさない
function lazyWidgetMinHeight(item: HataSideWidget): number {
	if (item.kind === 'hataskFlowers' || item.kind === 'flowers') return 72;
	if (item.kind === 'earthquake') return item.size === 'small' ? 58 : 68;
	return 0;
}

function studioItemStyle(item: HataSideButton | HataSideWidget) {
	const rotation = 'rotation' in item ? item.rotation : 0;
	const borderVisible = item.type !== 'button' || item.borderVisible !== false;
	const savedWidgetMinHeight = item.type === 'widget' ? item.sizeSettings[item.size].minHeight : 0;
	const registryWidgetMinHeight = item.type === 'widget' ? HATA_SIDE_WIDGET_REGISTRY[item.kind].sizes[item.size].minHeight : 0;
	const widgetMinHeight = item.type === 'widget' && item.kind === 'aichan'
		? Math.max(savedWidgetMinHeight, registryWidgetMinHeight)
		: Math.max(savedWidgetMinHeight, item.type === 'widget' ? lazyWidgetMinHeight(item) : 0);
	return {
		'--hss-bg': gradientCss(item),
		'--hss-border': item.border,
		'--hss-border-width': `${borderVisible ? (item.borderWidth ?? 1) : 0}px`,
		'--hss-border-style': item.borderStyle ?? 'solid',
		'--hss-fg': item.foreground,
		'--hss-rotation': `${rotation}deg`,
		// 横幅220pxの一列ボタンを最大12度回しても、前後の項目や枠線を侵食しない予約領域。
		// 回転しない大多数の項目は従来同等の2pxだけなので、一覧が間延びしない。
		'--hss-rotation-space': `${rotation === 0 ? 1 : Math.ceil(Math.abs(rotation) * 1.6 + 1)}px`,
		...(item.type === 'widget' ? {
			'--hss-widget-min-height': `${widgetMinHeight}px`,
			...(item.kind === 'aichan' ? { '--hss-aichan-scale': String(Math.min(1, widgetMinHeight / 350)) } : {}),
		} : {}),
	};
}

function studioGroupStyle(group: HataSideGroup) {
	return {
		'--hss-bg': gradientCss(group),
		'--hss-border': group.border,
		'--hss-border-width': `${group.borderWidth ?? 1}px`,
		'--hss-border-style': group.borderStyle ?? 'solid',
		'--hss-fg': group.foreground,
	};
}

function studioItemClick(item: HataSideButton, ev: MouseEvent) {
	if (item.targetId && item.menuId === 'lists') {
		playHataNavigationMotion(ev, `list:${item.targetId}`, 620);
		miLocalStorage.setItem('hatasabaLastListId', item.targetId);
		mainRouter.pushByPath(`/timeline/list/${item.targetId}`);
		return;
	}
	if (item.targetId && item.menuId === 'antennas') {
		playHataNavigationMotion(ev, `antenna:${item.targetId}`, 620);
		miLocalStorage.setItem('hatasabaLastAntennaId', item.targetId);
		mainRouter.pushByPath(`/timeline/antenna/${item.targetId}`);
		return;
	}
	const previewTarget = item.size === 'large' ? studioLargePreviews.value[item.menuId]?.targetPath : null;
	if (previewTarget) {
		playHataNavigationMotion(ev, item.menuId, 620);
		mainRouter.pushByPath(previewTarget as never);
		return;
	}
	sidebarItemClick(item.menuId, ev);
}

function studioPlainText(value: unknown): string {
	return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function studioRecord(value: unknown): Record<string, unknown> {
	return value != null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function studioRecords(value: unknown): Array<Record<string, unknown>> {
	return Array.isArray(value) ? value.filter(item => item != null && typeof item === 'object' && !Array.isArray(item)) as Array<Record<string, unknown>> : [];
}

function studioCountLabel(count: number, limit = 100): string {
	return count >= limit
		? copyx.countAtLeast({ count: simpleNumberFormatter.format(limit) })
		: copyx.count({ count: simpleNumberFormatter.format(count) });
}

function studioDateKey(date = new Date()): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function studioMinutesLabel(minutes: number): string {
	const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
	if (safe < 60) return copyx.minutes({ count: simpleNumberFormatter.format(safe) });
	const hours = Math.floor(safe / 60);
	const rest = safe % 60;
	return rest === 0
		? copyx.hours({ count: simpleNumberFormatter.format(hours) })
		: copyx.hoursMinutes({ hours: simpleNumberFormatter.format(hours), minutes: simpleNumberFormatter.format(rest) });
}

function setStudioLargePreview(menuId: string, preview: StudioLargePreview): void {
	studioLargePreviews.value = { ...studioLargePreviews.value, [menuId]: preview };
}

function studioNotificationLines(notification: Record<string, unknown>): string[] {
	const user = studioRecord(notification.user);
	const note = studioRecord(notification.note);
	const actor = studioPlainText(user.name) || (user.username ? `@${user.username}` : copy.notificationSource);
	const typeLabels: Record<string, string> = {
		reaction: copy.notificationReaction, reply: copy.notificationReply, mention: copy.notificationMention,
		quote: copy.notificationQuote, renote: copy.notificationRenote, follow: copy.notificationFollow,
		receiveFollowRequest: copy.notificationFollowRequest, followRequestAccepted: copy.notificationFollowAccepted,
		pollEnded: copy.notificationPollEnded, achievementEarned: copy.notificationAchievement,
		chatRoomInvitationReceived: copy.notificationChatInvite, channelInvitationReceived: copy.notificationChannelInvite,
	};
	const heading = notification.header ? studioPlainText(notification.header) : `${actor}${typeLabels[String(notification.type)] ?? copy.notificationFallback}`;
	const body = studioPlainText(notification.body) || studioPlainText(note.cw) || studioPlainText(note.text);
	return [heading, body].filter(Boolean);
}

async function loadStudioLargePreview(menuId: string, force = false): Promise<void> {
	const supported = new Set(['notifications', 'announcements', 'chat', 'channels', 'hatask', 'hatady', 'hatafeed']);
	if (!supported.has(menuId)) return;
	// 公開APIのお知らせ以外は認証必須。保存済みprofileをログアウト状態で復元してもAPIを空打ちしない。
	if ($i == null && menuId !== 'announcements') return;
	if (!force && Date.now() - (studioLargeLoadedAt.get(menuId) ?? 0) < 5 * 60_000) return;
	const active = studioLargeInFlight.get(menuId);
	if (active) return active;

	const task = (async() => {
		try {
			const { misskeyApi } = await import('@/utility/misskey-api.js');
			const api = misskeyApi as unknown as (endpoint: string, params: Record<string, unknown>) => Promise<unknown>;

			if (menuId === 'notifications') {
				const rows = studioRecords(await api('i/notifications', { limit: 1, markAsRead: false }));
				if (rows[0]) {
					setStudioLargePreview(menuId, { lines: studioNotificationLines(rows[0]) });
				} else {
					setStudioLargePreview(menuId, { lines: [copy.noNewNotifications] });
				}
			} else if (menuId === 'announcements') {
				const items = studioRecords(await api('announcements', { limit: 5, isActive: true }));
				const maintenance = items.filter(item => item?.icon === 'maintenance');
				const latest = items.find(item => item?.icon !== 'maintenance');
				const lines = [
					...maintenance.slice(0, 3).map(item => copyx.maintenanceTitle({ title: studioPlainText(item.title) })),
					...(latest ? [copyx.latestTitle({ title: studioPlainText(latest.title) })] : []),
				].filter(line => !line.endsWith(': '));
				setStudioLargePreview(menuId, {
					lines: lines.length > 0 ? lines : [copy.noAnnouncements],
					signals: [copyx.maintenanceCount({ count: studioCountLabel(maintenance.length) }), copyx.announcementCount({ count: studioCountLabel(items.length - maintenance.length) })],
				});
			} else if (menuId === 'chat') {
				const [userRows, roomRows] = await Promise.all([
					api('chat/history', { room: false }),
					api('chat/history', { room: true }),
				]);
				const latest = [...studioRecords(userRows), ...studioRecords(roomRows)]
					.toSorted((a, b) => new Date(String(b.createdAt ?? 0)).getTime() - new Date(String(a.createdAt ?? 0)).getTime())[0];
				if (latest) {
					const isRoom = latest.toRoomId != null;
					const other = studioRecord(latest.fromUserId === $i?.id ? latest.toUser : latest.fromUser);
					const room = studioRecord(latest.toRoom);
					const name = isRoom ? (studioPlainText(room.name) || copy.groupChat) : (studioPlainText(other.name) || (other.username ? `@${other.username}` : copy.directChat));
					const targetId = isRoom ? latest.toRoomId : other?.id;
					setStudioLargePreview(menuId, {
						lines: [copyx.lastRoom({ name }), studioPlainText(latest.text) || copy.chatAttachment],
						targetPath: targetId ? (isRoom ? `/chat/room/${targetId}` : `/chat/user/${targetId}`) : '/chat',
					});
				} else {
					setStudioLargePreview(menuId, { lines: [copy.noChatHistory], targetPath: '/chat' });
				}
			} else if (menuId === 'channels') {
				const followed = studioRecords(await api('channels/followed', { limit: 100 }));
				const channel = followed.toSorted((a, b) => new Date(String(b.lastNotedAt ?? 0)).getTime() - new Date(String(a.lastNotedAt ?? 0)).getTime())[0];
				if (channel) {
					const notes = await api('channels/timeline', { channelId: channel.id, limit: 1 });
					const note = studioRecords(notes)[0];
					const noteUser = studioRecord(note?.user);
					const author = studioPlainText(noteUser.name) || (noteUser.username ? `@${noteUser.username}` : copy.newPostAuthor);
					const body = studioPlainText(note?.cw) || studioPlainText(note?.text) || (note ? copy.attachmentPost : copy.noNewPosts);
					setStudioLargePreview(menuId, {
						lines: [studioPlainText(channel.name) || copy.followedChannel, copyx.authorContent({ author, content: body })],
						targetPath: `/channels/${channel.id}`,
					});
				} else {
					setStudioLargePreview(menuId, { lines: [copy.noFollowedChannels], targetPath: '/channels' });
				}
			} else if (menuId === 'hatask') {
				const data = studioRecord(await api('i/registry/get-all', { scope: ['client', 'hatask'] }));
				const events = studioRecords(data.events);
				const todos = studioRecords(data.todos);
				const meals = studioRecords(data.meals);
				const moods = studioRecords(data.moods);
				const now = Date.now();
				const today = studioDateKey();
				const nextEvent = events
					.map(event => ({ event, at: new Date(`${event.date}T${event.timeStart || '23:59'}`).getTime() }))
					.filter(entry => Number.isFinite(entry.at) && entry.at >= now)
					.toSorted((a, b) => a.at - b.at)[0]?.event;
				const pending = todos.filter(todo => todo.done !== true && todo.archivedAt == null);
				const mealToday = meals.filter(meal => meal.date === today).length;
				const moodToday = moods.filter(mood => mood.date === today).length;
				setStudioLargePreview(menuId, {
					lines: [nextEvent ? copyx.nextEvent({ date: simpleShortDateFormatter.format(new Date(`${nextEvent.date}T00:00:00`)), title: studioPlainText(nextEvent.title) }) : copy.noUpcomingEvents, copyx.pendingTodo({ count: simpleNumberFormatter.format(pending.length) }), copyx.todayRecords({ meals: simpleNumberFormatter.format(mealToday), moods: simpleNumberFormatter.format(moodToday) })],
					signals: [nextEvent ? copy.scheduleAvailable : copy.noSchedule, copyx.todoSignal({ count: simpleNumberFormatter.format(pending.length) }), copyx.mealSignal({ count: simpleNumberFormatter.format(mealToday) }), copyx.moodSignal({ count: simpleNumberFormatter.format(moodToday) })],
					targetPath: '/hatask',
				});
			} else if (menuId === 'hatady') {
				const [statsRaw, booksRaw, logsRaw] = await Promise.all([
					api('hata/hatady/stats', { tzOffset: hatadyTzOffset() }),
					api('hata/hatady/books', { limit: 20 }),
					api('hata/hatady/logs', { limit: 20 }),
				]);
				const stats = studioRecord(statsRaw);
				const bookRows = studioRecords(booksRaw);
				const book = bookRows.find(item => item?.status === 'reading') ?? bookRows[0];
				const today = studioDateKey();
				const todayLogs = studioRecords(logsRaw).filter(log => studioDateKey(new Date(String(log.studiedAt))) === today);
				const todayMinutes = todayLogs.reduce((sum, log) => sum + Number(log.durationMinutes ?? 0), 0);
				setStudioLargePreview(menuId, {
					lines: [copyx.weekStudyStreak({ duration: studioMinutesLabel(Number(stats?.weeklyMinutes ?? 0)), days: simpleNumberFormatter.format(Number(stats?.streakDays ?? 0)) }), book ? copyx.readingBook({ title: studioPlainText(book.title) }) : copy.noReadingBook, todayLogs[0] ? copyx.todayStudy({ title: studioPlainText(todayLogs[0].title), duration: studioMinutesLabel(todayMinutes) }) : copy.noStudyToday],
					signals: [copyx.studySignal({ duration: studioMinutesLabel(Number(stats?.weeklyMinutes ?? 0)) }), book ? copyx.readingSignal({ title: studioPlainText(book.title) }) : copy.readingUnregistered],
					targetPath: '/hatady',
				});
			} else if (menuId === 'hatafeed') {
				const availability = studioRecord(await api('hata/feedback/available', {}));
				if (availability.available !== true) return;
				const staff = availability.isStaff === true;
				const projectIssues = api('hata/feedback/projects', { limit: 1 }).then(projects => {
					const projectId = studioRecords(projects)[0]?.id;
					return typeof projectId === 'string' ? api('hata/feedback/issues', { projectId, createdById: staff ? undefined : ($i?.id ?? null), includeClosed: false, limit: 100 }) : [];
				});
				if (staff) {
					const [pending, issues] = await Promise.all([
						api('hata/feedback/emoji-requests', { status: 'pending', limit: 100 }),
						projectIssues,
					]);
					const pendingCount = studioRecords(pending).length;
					const issueCount = studioRecords(issues).length;
					setStudioLargePreview(menuId, { lines: [copyx.emojiPending({ count: studioCountLabel(pendingCount) }), copyx.openIssues({ count: studioCountLabel(issueCount) })], signals: [copyx.reviewSignal({ count: studioCountLabel(pendingCount) }), copyx.issueSignal({ count: studioCountLabel(issueCount) })], targetPath: '/hatafeed' });
				} else {
					const [requests, issues, quota] = await Promise.all([
						api('hata/feedback/emoji-requests', { mine: true, limit: 100 }),
						projectIssues,
						api('hata/feedback/emoji-quota', {}),
					]);
					const requestCount = studioRecords(requests).length;
					const issueCount = studioRecords(issues).length;
					const quotaData = studioRecord(quota);
					const remaining = Number(quotaData.remaining ?? 0);
					const limit = Number(quotaData.limit ?? 0);
					setStudioLargePreview(menuId, { lines: [copyx.emojiRequests({ count: studioCountLabel(requestCount) }), copyx.myIssues({ count: studioCountLabel(issueCount) }), copyx.monthlyQuota({ remaining: simpleNumberFormatter.format(remaining), limit: simpleNumberFormatter.format(limit) })], signals: [copyx.requestSignal({ count: studioCountLabel(requestCount) }), copyx.issueSignal({ count: studioCountLabel(issueCount) }), copyx.remainingSignal({ remaining: simpleNumberFormatter.format(remaining), limit: simpleNumberFormatter.format(limit) })], targetPath: '/hatafeed' });
				}
			}
			studioLargeLoadedAt.set(menuId, Date.now());
		} catch {
			// サイドメニューの補助表示なので、取得失敗時は既存の汎用文言をそのまま使う。
		}
	})();
	studioLargeInFlight.set(menuId, task);
	try {
		await task;
	} finally {
		studioLargeInFlight.delete(menuId);
	}
}

function studioButtonDetail(menuId: string): string {
	if (menuId === 'notifications') return unreadNotifCount.value > 0 ? copyx.unreadCount({ count: simpleNumberFormatter.format(unreadNotifCount.value) }) : copy.noUnread;
	if (menuId === 'hatask') return copy.hataskDetail;
	if (menuId === 'hatady') return copy.hatadyDetail;
	if (menuId === 'hatafeed') return ($i?.isAdmin || $i?.isModerator) ? copy.hatafeedStaffDetail : copy.hatafeedUserDetail;
	if (menuId === 'announcements') return copy.announcementsDetail;
	if (menuId === 'chat') return copy.chatDetail;
	if (menuId === 'channels') return copy.channelsDetail;
	return copy.open;
}

function studioButtonLines(menuId: string): string[] {
	return studioLargePreviews.value[menuId]?.lines ?? [studioButtonDetail(menuId)];
}

function studioButtonSignals(menuId: string): StudioButtonSignal[] {
	const loaded = studioLargePreviews.value[menuId]?.signals;
	if (menuId === 'hatask') {
		const labels = loaded ?? [copy.schedule, copy.todo, copy.meal, copy.mood];
		const tabs = ['cal', 'todo', 'meal', 'mood'];
		return labels.map((label, index) => ({ label, targetPath: `/hatask?tab=${tabs[index] ?? 'home'}` }));
	}
	const targetPath = studioLargePreviews.value[menuId]?.targetPath ?? ({
		notifications: '/my/notifications',
		hatady: '/hatady',
		hatafeed: '/hatafeed',
		announcements: '/announcements',
		chat: '/chat',
		channels: '/channels',
	} as Record<string, string>)[menuId];
	if (!targetPath) return [];
	if (loaded) return loaded.map(label => ({ label, targetPath }));
	if (menuId === 'notifications') return [{ label: unreadNotifCount.value > 0 ? copyx.unreadCount({ count: simpleNumberFormatter.format(unreadNotifCount.value) }) : copy.noUnreadShort, targetPath }];
	if (menuId === 'hatady') return [copy.study, copy.reading].map(label => ({ label, targetPath }));
	if (menuId === 'hatafeed') return (($i?.isAdmin || $i?.isModerator) ? [copy.emojiReview, copy.issue] : [copy.emojiRequest, copy.issue]).map(label => ({ label, targetPath }));
	if (menuId === 'announcements') return [{ label: copy.latestAnnouncement, targetPath }];
	if (menuId === 'chat') return [{ label: copy.recentChat, targetPath }];
	if (menuId === 'channels') return [{ label: copy.followedUpdates, targetPath }];
	return [];
}

function openStudioButtonSignal(signal: StudioButtonSignal): void {
	mainRouter.pushByPath(signal.targetPath as never);
}

function isStudioSearchButton(item: HataSideButton): boolean {
	return item.menuId === 'search' && item.size === 'large' && item.shape !== 'circle';
}

function submitStudioSearch(event: Event): void {
	const form = event.currentTarget as HTMLFormElement | null;
	const query = form == null ? '' : String(new FormData(form).get('query') ?? '').trim();
	mainRouter.pushByPath(query === '' ? '/search' : `/search?q=${encodeURIComponent(query)}`);
}

function submitStudioMobileSearch(event: Event): void {
	simpleDrawerShowing.value = false;
	submitStudioSearch(event);
}

function studioWidgetIcon(kind: HataSideWidgetKind): string {
	return kind === 'clock' ? 'ti ti-clock' : kind === 'flowers' ? 'ti ti-flower' : kind === 'notifications' ? 'ti ti-bell' : 'ti ti-speakerphone';
}

function studioWidgetNativeName(widget: HataSideWidget): string | null {
	// v2開発版の旧名だけを実コンポーネント名へ移す。お知らせには対応するnative widgetが
	// まだ無いため、無関係なRSS等へすり替えず従来の要約表示を維持する。
	if (widget.kind === 'flowers') return 'hataskFlowers';
	if (widget.kind === 'announcements') return null;
	return widget.kind;
}

function studioWidgetContent(widget: HataSideWidget): 'compact' | 'normal' | 'detail' {
	return widget.sizeSettings[widget.size].content ?? widget.content[widget.size] ?? 'normal';
}

function studioWidgetData(widget: HataSideWidget): Record<string, unknown> {
	const data: Record<string, unknown> = {
		...(widget.data ?? {}),
		...(widget.sizeSettings[widget.size].data ?? {}),
	};
	// 旧プロファイルが4円グラフ表示(view:2)を保持していても、狭い小サイズでは
	// CPU/RAMの2枚表示へ正規化し、数値と円グラフの重なりを防ぐ。
	if (widget.kind === 'serverMetric' && widget.size === 'small') data.view = 3;
	return data;
}

function studioWidgetComponent(widget: HataSideWidget): string | null {
	const name = studioWidgetNativeName(widget);
	return name == null ? null : `widget-${name}`;
}

type StudioWidgetView = { model: { id: string; name: string; data: Record<string, unknown> }; renderKey: string };

function createStudioWidgetView(widget: HataSideWidget): StudioWidgetView {
	const data = studioWidgetData(widget);
	return {
		model: { id: widget.id, name: studioWidgetNativeName(widget) ?? widget.kind, data },
		renderKey: `${widget.id}:${widget.size}:${JSON.stringify(data)}`,
	};
}

// 旗鯖fork: ウィジェットに渡す値と key を、設定が変わったときだけ作る。描画のたびに作ると、スクロールでバーが
// 出入りするだけでも、左メニューのウィジェットが全部描き直され、設定の比べ直し（widgets/widget.ts の deep watch）も走る
const studioWidgetViews = computed(() => {
	const views = new Map<HataSideWidget, StudioWidgetView>();
	for (const node of studioExpandedNodes.value) {
		if (node.type === 'widget') views.set(node, createStudioWidgetView(node));
		else if (node.type === 'group') {
			for (const child of node.children) if (child.type === 'widget') views.set(child, createStudioWidgetView(child));
		}
	}
	return views;
});

function studioWidgetView(widget: HataSideWidget): StudioWidgetView {
	return studioWidgetViews.value.get(widget) ?? createStudioWidgetView(widget);
}

function studioWidgetModel(widget: HataSideWidget) {
	return studioWidgetView(widget).model;
}

function studioWidgetRenderKey(widget: HataSideWidget): string {
	return studioWidgetView(widget).renderKey;
}

function updateStudioWidgetProps(widgetId: string, data: Record<string, unknown>): void {
	const next = cloneHataSideStudioStore(hataSideStudioStore.value);
	const profile = getActiveHataSideProfile(next);
	let updated = false;
	for (const node of profile.expanded.nodes) {
		if (node.type === 'widget' && node.id === widgetId) {
			node.data = { ...(node.data ?? {}), ...data };
			updated = true;
			break;
		}
		if (node.type !== 'group') continue;
		const child = node.children.find(item => item.type === 'widget' && item.id === widgetId);
		if (child?.type === 'widget') {
			child.data = { ...(child.data ?? {}), ...data };
			updated = true;
			break;
		}
	}
	if (!updated) return;
	profile.updatedAt = new Date().toISOString();
	applyHataSideStudioStore(next);
}

function onStudioWidgetWheel(kind: HataSideWidgetKind, event: WheelEvent): void {
	if (kind !== 'postForm') return;
	const frame = event.currentTarget as HTMLElement | null;
	const footer = (event.target as HTMLElement | null)?.closest?.('.mkw-post-form footer') as HTMLElement | null;
	// 下部ツール列には独立した実幅を持たせている。ポインタがツール列上なら
	// 外側のフォームではなくツール列自身を動かし、末尾のボタンまで必ず到達させる。
	const target = footer && footer.scrollWidth > footer.clientWidth + 1 ? footer : frame;
	if (!target || target.scrollWidth <= target.clientWidth + 1) return;
	const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
	if (delta === 0) return;
	const before = target.scrollLeft;
	target.scrollLeft += delta;
	if (target.scrollLeft !== before) event.preventDefault();
}

function studioWidgetValue(kind: HataSideWidgetKind): string {
	if (kind === 'clock') return simpleClockFormatter.format(studioNow.value);
	if (kind === 'flowers') return copyx.flowersCount({ count: simpleNumberFormatter.format(Number(($i as any)?.hataskFlowerCount ?? 0)) });
	if (kind === 'notifications') return unreadNotifCount.value > 0 ? studioCountLabel(unreadNotifCount.value) : copy.none;
	return hasUnreadAnnouncements.value ? copy.updated : copy.checked;
}

function studioWidgetDetail(kind: HataSideWidgetKind): string {
	if (kind === 'clock') return simpleShortDateFormatter.format(studioNow.value);
	if (kind === 'flowers') return copy.flowersDetail;
	if (kind === 'notifications') return copy.notificationsDetail;
	return copy.announcementsDetail;
}

function studioWidgetClick(kind: HataSideWidgetKind) {
	if (kind === 'flowers') goToHatask();
	else if (kind === 'notifications') goToNotifications();
	else if (kind === 'announcements') goToAnnouncements();
}

// 旗鯖fork: グループ見出しラベル
const sidebarGroupLabels: Record<string, string> = {
	basic: copy.groupBasic,
	hata: copy.groupHata,
	discover: copy.groupDiscover,
	more: '',
};
// 旗鯖fork: サイドバー項目をグループ単位にまとめる (group未指定の項目は 'basic' 扱いで後方互換)
// 旗鯖fork: visible === false の項目はサイドバーに表示しない。ただし必須項目
// (timeline / notifications / externalNotifications / announcements / followRequests / more) は強制表示。
const REQUIRED_SIDEBAR_IDS = ['timeline', 'notifications', 'externalNotifications', 'announcements', 'followRequests', 'more'];
// 旗鯖fork: 過去に削除された(=コード側に対応する遷移処理が無い)サイドバー項目ID。
// 既存ユーザーの simpleUi.sidebar 保存値に残っている場合、サイドメニュー/Hataskey UI上部ナビバー
// の両方で描画されないよう除外する。将来別の項目が削除された場合はここに追記する。
const DEAD_SIDEBAR_IDS = ['whatsNew', 'portal'];
// 旗鯖fork: アイコン override は utility/sidebar-icon-overrides.ts に集約。
// サイドバー本体と設定UI(settings/hata-custom.vue)で同じマップを参照することで、
// 「サイドバー側だけ新アイコン・設定UI側は旧アイコンのまま」という不整合を防ぐ。
// SIDEBAR_ICON_OVERRIDES は ファイル上部の import で読み込み済み (utility/sidebar-icon-overrides.ts)。
const sidebarGroups = computed(() => {
	const order = ['basic', 'hata', 'discover', 'more'];
	const groups: { key: string; label: string; items: any[] }[] = [];
	for (const item of sidebarOrder.value) {
		// 旗鯖fork: 削除済み項目(whatsNew等)は保存値に残っていても無視する
		if (DEAD_SIDEBAR_IDS.includes(item.id)) continue;
		// 連携を外しても保存位置は変えず、描画だけ隠す。
		if (item.id === 'externalNotifications' && !isExternalLinked.value) continue;
		// 旗鯖fork: visible:false は除外、ただし必須項目は強制的に表示
		if (item.visible === false && !REQUIRED_SIDEBAR_IDS.includes(item.id)) continue;
		const g = item.group ?? 'basic';
		let grp = groups.find(x => x.key === g);
		if (!grp) { grp = { key: g, label: sidebarGroupLabels[g] ?? '', items: [] }; groups.push(grp); }
		grp.items.push(SIDEBAR_ICON_OVERRIDES[item.id] ? { ...item, icon: SIDEBAR_ICON_OVERRIDES[item.id] } : item);
	}
	// 旗鯖fork: chat (メッセージ) は v5 マイグレ (boot/common.ts) で既存ユーザーの sidebar に
	// insertAfter で追加するため、動的注入は不要 (撤去)。これによりユーザーが設定 UI から
	// メッセージ項目の非表示・並び替えを通常の sidebar 項目として行えるようになる。
	// グループの表示順を固定 (定義順に依存しないように)
	return groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
});

function prepareTimelineLeave(element: Element) {
	if (element instanceof HTMLElement) element.style.setProperty('--timeline-slide-direction', String(timelineSlideDirection.value));
}

// 旗鯖fork: スワイプの間は TL を指についてこさせ、タブが替わったら前の TL と次の TL を並べて一緒に滑らせる
const timelineSwitchMotion = createHataTimelineSwitchMotion({
	motion: () => newNotesMotionEnabled.value,
	direction: () => timelineSlideDirection.value,
	scroller: () => contentEl.value,
});
onUnmounted(() => timelineSwitchMotion.dispose());

const switchTab = (t:TabType) => {
	if (!isHataskeyTimelineAllowed(t)) return;
	if ((highlightsOpen.value || highlightViewTarget.value === true) && tab.value === t) { void closeHighlights(); return; }
	cancelHighlightViewSwitch();
	pullRefresh.reset();
	timelineReadingPlace.discard(); // 旗鯖fork: タブを押したときは、これまでどおり先頭を出す
	if (isCollectionTimelinePage.value) mainRouter.push('/');
	timelinePickerKind.value = null;
	if (tab.value === t) { if (contentEl.value) contentEl.value.scrollTo({ top: 0, behavior: newNotesMotionEnabled.value ? 'smooth' : 'auto' }); } else { tab.value = t; }
	if (t !== 'ohtl' && t !== 'oltl' && t !== 'ctl') miLocalStorage.setItem('hatasabaUiLastTab', t);
};

// ===== アカウント切り替えメニュー =====
async function openAccountMenu(ev: MouseEvent) {
	const menuItems = await getAccountMenu({ withExtraOperation: true });
	os.popupMenu(menuItems, ev.currentTarget ?? ev.target);
}

// ===== スワイプ =====
const timelineTabGestures = createTimelineTabGestures({
	enabled: () => !navbarSearchOpen.value && tabSwipeEnabled.value && !isPageView.value && !deckActive.value && !punchBusy.value && !highlightLoading.value && highlightViewTarget.value == null && highlightTravel.value !== 'moving',
	root: () => contentEl.value,
	canMove: (direction, source) => {
		const index = highlightTabIndex.value;
		return index >= 0 && (highlightTabOrder.value[index + direction] != null || (source === 'touch' && direction === -1 && index === 0));
	},
	move: (direction, source) => {
		const index = highlightTabIndex.value;
		const next = highlightTabOrder.value[index + direction];
		if (next === 'highlights') void setHighlightView(true);
		else if (next) switchTab(next);
		else if (source === 'touch' && direction === -1 && index === 0) simpleDrawerShowing.value = true;
	},
	// 隣にタブが無い向き（先頭のタブからメニューを開くスワイプ）では、TL は動かさない
	drag: (element, offset, direction) => {
		const next = highlightTabOrder.value[highlightTabIndex.value + direction];
		timelineSwitchMotion.drag(element, next != null ? offset : 0);
		// 上のナビバーのピルも、指の進み具合のぶんだけ隣のタブへ寄せる
		topTabIndicator.drag(next ?? null, Math.abs(offset) / TIMELINE_TAB_DRAG_MAX);
	},
	release: () => { timelineSwitchMotion.release(); topTabIndicator.release(); },
});
const onTouchStart = timelineTabGestures.touchStart;
const onTouchMove = timelineTabGestures.touchMove;
const onTouchEnd = timelineTabGestures.touchEnd;
const onTouchCancel = timelineTabGestures.touchCancel;
watch([navbarSearchOpen, tabSwipeEnabled, isPageView, deckActive, punchBusy], () => timelineTabGestures.reset());
onUnmounted(timelineTabGestures.destroy);

// ===== ナビゲーション =====
// 旗鯖fork: 上部ナビバーの横スクロール(縦ホイール→横)
const onTopNavWheel = (ev: WheelEvent) => { const el = ev.currentTarget as HTMLElement; el.scrollLeft += (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX); };
const onPostClick = () => {
	if (isConcrntTab.value && !isPageView.value && !deckActive.value) void concrntTimeline.value?.focusComposer();
	else if (isHatadyTab.value && !isPageView.value && !deckActive.value) void openHatadyRecord({ variant: 'ui', onDone: () => hatadyTimeline.value?.reloadTimeline() });
	else os.post({});
};

provide(concrntPagePostContextKey, () => isPageView.value && !deckActive.value);

function interceptConcrntPostForm(request: Parameters<typeof os.post>[0]): boolean {
	if (!isConcrntTab.value || isPageView.value || deckActive.value || !concrntTimeline.value) return false;
	return interceptConcrntPostRequest(request ?? {}, () => concrntTimeline.value?.focusComposer());
}

let releaseConcrntPostInterceptor: (() => void) | undefined;
onMounted(() => { releaseConcrntPostInterceptor = os.registerPostFormInterceptor(interceptConcrntPostForm); });
onUnmounted(() => { releaseConcrntPostInterceptor?.(); });

function onHatadyShortcut(event: KeyboardEvent) {
	if (!isHatadyTab.value || isPageView.value || deckActive.value || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing || !['p', 'n'].includes(event.key.toLowerCase())) return;
	const target = event.target;
	if (!(target instanceof HTMLElement) || !timelineCollapseRoot.value?.contains(target) || target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	onPostClick();
}

onMounted(() => window.document.addEventListener('keydown', onHatadyShortcut, true));
onUnmounted(() => window.document.removeEventListener('keydown', onHatadyShortcut, true));
const scrollToTop = () => { if (contentEl.value) contentEl.value.scrollTo({ top: 0, behavior: 'smooth' }); };
// 旗鯖fork: ホームボタンは「HTLへ強制的に切り替える」ボタンではなく、今見ているTLタブを
// 一番上(最新)まで戻すボタンとして扱う。以前は following(HTL)以外のタブを見ている時に
// switchTab('following') を呼んでいたため、どのタブを見ていても強制的にHTLへ切り替わってしまい、
// 元のタブへ戻す手間が発生していた。
const goHome = () => {
	if (isPageView.value) { mainRouter.pushByPath('/', 'forcePage'); } else { scrollToTop(); }
};
const goBack = () => {
	if (window.history.length > 1) { window.history.back(); } else { goHome(); }
};
const openSearch = () => { mainRouter.push('/search'); };

function setNavbarSearchTrigger(element: unknown) {
	navbarSearchTrigger.value = element instanceof HTMLButtonElement ? element : null;
}

function updateNavbarSearchHeight(height: number) {
	if (Number.isFinite(height) && height > 0) navbarSearchHeight.value = height;
}

function updateNavbarSearchViewport() {
	const viewport = window.visualViewport;
	navbarSearchViewportHeight.value = viewport?.height ?? window.innerHeight;
	navbarSearchKeyboardInset.value = viewport && viewport.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
}

function toggleNavbarSearch() {
	if (navbarSearchOpen.value) { closeNavbarSearch(); return; }
	if (isDesktop.value || deckActive.value) { openSearch(); return; }
	navbarSearchFocusVersion++;
	const focusOrigin = window.document.activeElement;
	simpleDrawerShowing.value = false;
	widgetsShowing.value = false;
	timelinePickerKind.value = null;
	pullRefresh.reset();
	showBottomBar.value = true;
	showTopBar.value = true;
	navbarSearchOpen.value = true;
	updateNavbarSearchViewport();
	// 読み込めなかったら閉じて知らせる。次に押したときに読み直す
	if (!navbarSearchMounted.value) void loadNavbarSearch().then(() => { navbarSearchMounted.value = true; }).catch(() => {
		if (!navbarSearchOpen.value) return;
		closeNavbarSearch();
		void os.alert({ type: 'error', text: i18n.ts.cannotLoad });
	});
	const focusSearch = () => {
		const active = window.document.activeElement;
		if (navbarSearchOpen.value && !navbarSearchShell.value?.closest('[inert]') && (active === focusOrigin || active === window.document.body || active instanceof Node && navbarSearchShell.value?.contains(active))) navbarSearchContent.value?.focus();
	};
	const version = navbarSearchFocusVersion;
	void nextTick(() => {
		if (navbarSearchContent.value) focusSearch();
		else if (version === navbarSearchFocusVersion) focusNavbarSearchOnArrival = focusSearch;
	});
}

watch(navbarSearchContent, content => {
	if (!content) return;
	const focusSearch = focusNavbarSearchOnArrival;
	focusNavbarSearchOnArrival = null;
	focusSearch?.();
}, { flush: 'post' });

// 旗鯖fork: 読み終えてから作る（PC では使わない）。押したときと手すきの両方から呼ぶが、作るのは 1 度だけ
function prepareNavbarSearch() {
	if (navbarSearchMounted.value || isDesktop.value || !visibleBottomNav.value.some(item => item.id === 'search')) return;
	void loadNavbarSearch().then(() => { navbarSearchMounted.value = true; }).catch(() => {});
}

function closeNavbarSearch(restoreFocus = true) {
	const version = ++navbarSearchFocusVersion;
	focusNavbarSearchOnArrival = null;
	if (!navbarSearchOpen.value) return;
	navbarSearchOpen.value = false;
	if (restoreFocus) void nextTick(() => {
		const active = window.document.activeElement;
		if (version === navbarSearchFocusVersion && !navbarSearchOpen.value && navbarSearchTrigger.value?.isConnected && (active === window.document.body || active instanceof Node && navbarSearchShell.value?.contains(active))) navbarSearchTrigger.value.focus({ preventScroll: true });
	});
}

function searchFocusTargets(root: HTMLElement | null): HTMLElement[] {
	return Array.from(root?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])') ?? []).filter(element => {
		if (element.closest('[inert], [aria-hidden="true"], [hidden]')) return false;
		for (let ancestor: HTMLElement | null = element; ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
			const style = window.getComputedStyle(ancestor);
			if (style.display === 'none' || style.visibility === 'hidden') return false;
		}
		return true;
	});
}

function onNavbarSearchKeydown(event: KeyboardEvent) {
	if (!navbarSearchOpen.value || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
	if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeNavbarSearch(); return; }
	if (event.key !== 'Tab') return;
	const elements = searchFocusTargets(navbarSearchShell.value);
	const index = elements.indexOf(window.document.activeElement as HTMLElement);
	if (elements.length && (index < 0 || event.shiftKey && index === 0 || !event.shiftKey && index === elements.length - 1)) {
		event.preventDefault();
		elements[event.shiftKey ? elements.length - 1 : 0]?.focus({ preventScroll: true });
	}
}

const goToHatask = () => { mainRouter.push('/hatask'); };
const goToHataGoes = () => { mainRouter.push('/hatagoes'); };
const goToHataFeed = () => { mainRouter.push('/hatafeed'); };
const goToNotifications = () => { mainRouter.push('/my/notifications'); };
const goToLists = () => { mainRouter.push('/my/lists'); };
const goToChannels = () => { mainRouter.push('/channels'); };
const goToAntennas = () => { mainRouter.push('/my/antennas'); };

function rememberCurrentCollection() {
	const listId = activeListId.value;
	const antennaId = activeAntennaId.value;
	if (listId) miLocalStorage.setItem('hatasabaLastListId', listId);
	if (antennaId) miLocalStorage.setItem('hatasabaLastAntennaId', antennaId);
}

async function openPreferredList() {
	const lists = await userListsCache.fetch().catch(() => []);
	const path = getPreferredTimelinePath(lists, miLocalStorage.getItem('hatasabaLastListId'), 'list');
	if (path != null) mainRouter.pushByPath(path);
	else timelinePickerKind.value = 'list';
}

async function openPreferredAntenna() {
	const antennas = await antennasCache.fetch().catch(() => []);
	const path = getPreferredTimelinePath(antennas, miLocalStorage.getItem('hatasabaLastAntennaId'), 'antenna');
	if (path != null) mainRouter.pushByPath(path);
	else timelinePickerKind.value = 'antenna';
}

async function toggleTimelinePicker(kind: TimelineCollectionKind) {
	if (timelinePickerKind.value === kind) { timelinePickerKind.value = null; return; }
	if (kind === 'list') await userListsCache.fetch().catch(() => []);
	else await antennasCache.fetch().catch(() => []);
	timelinePickerKind.value = kind;
}

function selectTimelineCollection(id: string) {
	const kind = timelinePickerKind.value;
	if (!kind) return;
	miLocalStorage.setItem(kind === 'list' ? 'hatasabaLastListId' : 'hatasabaLastAntennaId', id);
	timelinePickerKind.value = null;
	mainRouter.pushByPath(`/timeline/${kind}/${id}`);
}

function openEmptyCollectionOptions() {
	const kind = timelinePickerKind.value;
	timelinePickerKind.value = null;
	if (kind === 'list') goToLists();
	else if (kind === 'antenna') goToAntennas();
}

function openActiveCollectionSettings(kind: TimelineCollectionKind) {
	const id = kind === 'list' ? activeListId.value : activeAntennaId.value;
	if (!id) return;
	timelinePickerKind.value = null;
	if (kind === 'list') {
		mainRouter.push('/my/lists/:listId', { params: { listId: id } });
	} else {
		mainRouter.push('/my/antennas/:antennaId', { params: { antennaId: id } });
	}
}

const topNavStackEl = ref<HTMLElement | null>(null);
const nativeNavbarVisible = computed(() => (!isPageView.value || isCollectionTimelinePage.value) && !deckActive.value);
const mobileNotificationOnly = computed(() => !isDesktop.value && !nativeNavbarVisible.value);
// 旗鯖fork(2026-12-09 切断表示の作り直し): ナビバーのピルが出せるとき（タイムラインと、スマホで通知だけを出すピル）は、切断の帯をピルに入れる。
// 画面（ページ）の置き場（Hatask の枠・通知ページのカプセル）があれば、そちらが選ばれる
const connectionNavbarOwned = useConnectionHost('navbar', computed(() => nativeNavbarVisible.value || mobileNotificationOnly.value));
const connectionStripOpen = computed(() => connectionNavbarOwned.value && connectionStatus.stripOpen.value);
// 帯が閉じる動き（0.35 秒）の間もバーを出しておく。スマホの通知だけのピルが、× や再接続のあと一瞬で消えないように
const connectionBarLingering = useConnectionClosing(connectionStripOpen);

// × で帯を閉じたときのフォーカスの移し先。スマホのタイムライン以外の画面では、ピルに帯しか入っていない（タブは隠れている）ので、
// ページの中の最初に押せる所へ移す。タブが出ているときは null を返し、帯はピルの中のタブへ移す
function connectionStripFocusFallback(): HTMLElement | null {
	if (!mobileNotificationOnly.value) return null;
	return firstFocusableIn(contentEl.value);
}

// スマホのタイムライン以外の画面では、帯の入ったピルがページの見出しの上に浮く。
// 帯が出ている間だけ、バーと見出しの間に同じ高さの場所を空ける（バーの上下の余白 + 開ききった帯）
const topBarEl = ref<HTMLElement | null>(null);
const connectionStripEl = ref<InstanceType<typeof MkConnectionStrip> | null>(null);
const connectionMotion = useConnectionMotion();

function measureConnectionPageInset(): number {
	const bar = topBarEl.value;
	const strip = connectionStripEl.value;
	if (!bar || !strip) return 0;
	const barStyle = window.getComputedStyle(bar);
	return parseFloat(barStyle.paddingTop) + strip.openHeight() + parseFloat(barStyle.paddingBottom);
}

const connectionPageInset = useConnectionInset(computed(() => mobileNotificationOnly.value && connectionStripOpen.value), measureConnectionPageInset);

// ナビバーのピルも、ページのバー（Hatask・通知など）も出ていない画面の、最後の置き場
const connectionCardOwned = useConnectionHost('card', computed(() => true));
// 右下のカードを閉じたあとに点線の輪を残す、左の列のリロードの丸
const sbReloadBtnEl = ref<HTMLElement | null>(null);
const timelineNewNotes = createHataskeyTimelineNewNotes(() => {
	if (!nativeNavbarVisible.value) return null;
	if (isListTimelinePage.value) return activeListId.value ? `list:${activeListId.value}` : null;
	if (isAntennaTimelinePage.value) return activeAntennaId.value ? `antenna:${activeAntennaId.value}` : null;
	return !isPageView.value ? `main:${tab.value}` : null;
});
provide(hataskeyTimelineNewNotesKey, timelineNewNotes);
const navbarNewNotes = timelineNewNotes.notice;
const newNotesMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const newNotesReducedMotion = ref(newNotesMotionQuery.matches);
const newNotesMotionEnabled = computed(() => prefer.r.animation.value && !newNotesReducedMotion.value);
const navbarPullEnabled = computed(() => prefer.r.enablePullToRefresh.value && nativeNavbarVisible.value && !navbarSearchOpen.value && !punchBusy.value && !timelinePickerKind.value);
const pullRefresh = createNavbarPullRefresh(navbarPullEnabled, newNotesMotionEnabled);
provide(navbarPullRefreshKey, pullRefresh);
provide(notificationNavbarPullKey, {
	mobile: computed(() => isNotifPage.value && !isDesktop.value),
	motion: newNotesMotionEnabled,
});
watch([contentEl, isConcrntTab, isPageView, deckActive], ([content, selected, page, deck], _old, onCleanup) => {
	if (!content || !selected || page || deck) return;
	const gesture = attachNavbarPullGesture(content, content, pullRefresh, () => concrntTimeline.value?.refreshFromPull() ?? Promise.resolve());
	onCleanup(gesture.dispose);
}, { flush: 'post' });
watch([mainRouter.currentRef, tab], () => pullRefresh.reset(), { flush: 'sync' });
// The shared controller also resets immediately when navbarPullEnabled becomes false.
const navbarPullPrompt = computed(() => {
	if (!pullRefresh.active.value) return '';
	if (pullRefresh.state.value.phase === 'refreshing') return i18n.ts.refreshing;
	return pullRefresh.state.value.phase === 'ready' ? i18n.ts.releaseToRefresh : i18n.ts.pullDownToRefresh;
});
const navbarNewNotesContent = useRetainedHataskeyTimelineNewNotes(navbarNewNotes, newNotesMotionEnabled);
// 旗鯖fork: 件数や文言は帯の部品（HataNavbarNewNotes）だけで読む。ここでは出ているかどうかだけを見る
const navbarNewNotesSource = { notice: navbarNewNotes, content: navbarNewNotesContent };
const navbarNewNotesShown = computed(() => navbarNewNotesContent.value != null);
const navbarNewNotesEl = ref<InstanceType<typeof HataNavbarNewNotes> | null>(null);

function onNewNotesMotionChange(event: MediaQueryListEvent) { newNotesReducedMotion.value = event.matches; }

newNotesMotionQuery.addEventListener('change', onNewNotesMotionChange);
onUnmounted(() => newNotesMotionQuery.removeEventListener('change', onNewNotesMotionChange));

function showNavbarNewNotes() {
	showTopBar.value = true;
	return navbarNewNotes.value?.show();
}

const navbarLoadingVisible = ref(false);
const navbarLoadingShown = computed(() => nativeNavbarVisible.value && navbarLoadingVisible.value);
const notificationToasts = createHataskeyNotificationToasts(
	computed(() => !isDesktop.value),
	computed(() => nativeNavbarVisible.value && (pullRefresh.active.value || showTopBar.value || navbarNewNotes.value != null || navbarLoadingShown.value)),
	nativeNavbarVisible,
	{ nativeRing: true }, // 旗鯖fork: 輪は notificationBloomEl に描く
);
const notificationTargetEl = notificationToasts.target;
const notificationOutlineEl = notificationToasts.outline;
const navbarPullPillEl = ref<HTMLElement | null>(null);
const navbarPullFrameStyle = ref<Record<string, string>>({});
const notificationPauseBeforePull = notificationToasts.paused.value;
const stopNavbarPullWatch = watch(pullRefresh.active, active => {
	notificationToasts.paused.value = active || notificationPauseBeforePull;
	if (!active) {
		navbarPullFrameStyle.value = {};
		return;
	}
	const pill = navbarPullPillEl.value;
	if (!pill) return;
	// Read before Vue patches the first pull frame. Receipt and vote expiry keep
	// running underneath; only the measured shell and its surface are held.
	const bounds = pill.getBoundingClientRect();
	const pillStyle = window.getComputedStyle(pill);
	const style: Record<string, string> = {
		width: `${bounds.width}px`,
		'--navbar-pull-base-height': `${pill.offsetHeight}px`,
		'--navbar-pull-base-color': pillStyle.backgroundColor,
	};
	const candidates = [
		notificationToasts.integrated.value && !notificationToasts.surface.value ? notificationTargetEl.value?.querySelector<HTMLElement>('[data-integrated="true"][data-toast-id]') : null,
		navbarNewNotes.value ? navbarNewNotesEl.value?.surface() : null,
	];
	for (const candidate of candidates) {
		if (!candidate || candidate.offsetHeight === 0) continue;
		const surfaceStyle = window.getComputedStyle(candidate);
		const color = surfaceStyle.backgroundColor;
		if (color === 'transparent' || color.endsWith(', 0)') || color.endsWith('/ 0)')) continue;
		style['--navbar-pull-surface-color'] = color;
		style['--navbar-pull-surface-top'] = `${Math.max(0, candidate.getBoundingClientRect().top - bounds.top)}px`;
		style['--navbar-pull-prompt-color'] = surfaceStyle.color;
		break;
	}
	navbarPullFrameStyle.value = style;
}, { flush: 'sync' });
onUnmounted(() => {
	stopNavbarPullWatch();
	pullRefresh.dispose();
	notificationToasts.paused.value = notificationPauseBeforePull;
});
useHataskeyNavbarNotices(notificationToasts, computed(() => !!$i && nativeNavbarVisible.value
	&& !!notificationTargetEl.value && !notificationToasts.surface.value && !notificationToastsSuppressed.value));
const mobileToastVisible = ref(false);
const notificationBloomEl = ref<HTMLElement | null>(null);
const navbarNotificationShowing = ref(false);
const navbarNotificationLeaving = ref(false);
const navbarNotificationShrinking = ref(false);
const navbarNotificationSizing = ref(false);
const navbarNotificationHeight = ref(64);
const navbarNotificationElapsed = ref(0);
const navbarNotificationDuration = ref(NOTIFICATION_TOAST_DURATION);
// Hataskey fork(2026-11-30 軽量化): 通知の輪の経過時間は毎フレーム変わるので、このテンプレートでは読まずに Ref のまま輪へ渡す
// （ここで読むと simple.vue 全体が毎フレーム描き直される）。ふつうのオブジェクトに入れるとテンプレートで自動で開かれない
const navbarNotificationRingSource = { elapsed: navbarNotificationElapsed, duration: navbarNotificationDuration };
const navbarNotificationKind = ref<HataskeyNavbarNotice['kind']>();
const navbarNotificationHeldWidth = ref(0);
const navbarNotificationWidthStyle = computed(() => navbarNotificationHeldWidth.value > 0 ? { width: `${navbarNotificationHeldWidth.value}px` } : {});
const navbarNotification = computed(() => !notificationToasts.surface.value && notificationToasts.integrated.value ? notificationToasts.items.value[0] : undefined);
let navbarNotificationExitTimer: number | undefined;
let navbarNotificationShrinkTimer: number | undefined;
let navbarNotificationWidthAnimation: Animation | undefined;
let navbarNotificationRevision = 0;

function cancelNavbarNotificationWidth() {
	navbarNotificationRevision++;
	navbarNotificationWidthAnimation?.cancel();
	navbarNotificationWidthAnimation = undefined;
	navbarNotificationHeldWidth.value = 0;
	navbarNotificationSizing.value = false;
}

function resetNavbarNotification() {
	window.clearTimeout(navbarNotificationExitTimer);
	window.clearTimeout(navbarNotificationShrinkTimer);
	cancelNavbarNotificationWidth();
	navbarNotificationShowing.value = false;
	navbarNotificationLeaving.value = false;
	navbarNotificationShrinking.value = false;
	navbarNotificationKind.value = undefined;
	mobileToastVisible.value = false;
}

function finishNavbarNotificationExit() {
	const element = topNavStackEl.value;
	const from = element?.getBoundingClientRect().width;
	resetNavbarNotification();
	if (!newNotesMotionEnabled.value) return;

	// HyNav keeps its glow for 550ms, then closes the empty host over 350ms.
	// Keep mobile-only hosts mounted for that height transition as well.
	navbarNotificationShrinking.value = true;
	mobileToastVisible.value = !isDesktop.value;
	const revision = navbarNotificationRevision;
	navbarNotificationShrinkTimer = window.setTimeout(() => {
		navbarNotificationShrinking.value = false;
		mobileToastVisible.value = false;
		cancelNavbarNotificationWidth();
	}, 350);
	nextTick(() => {
		if (!element?.isConnected || !from || revision !== navbarNotificationRevision || !newNotesMotionEnabled.value || pullRefresh.active.value) return;
		const to = element.getBoundingClientRect().width;
		if (from <= to + 0.5 || !element.animate) return;

		// Measure intrinsic layout first; stretch the existing pill only while
		// its enclosing stack is held or animated. No fixed width survives.
		navbarNotificationSizing.value = true;
		const animation = element.animate([{ width: `${from}px` }, { width: `${to}px` }], {
			duration: 350,
			easing: 'cubic-bezier(.22,1,.36,1)',
		});
		navbarNotificationWidthAnimation = animation;
		animation.onfinish = () => {
			if (navbarNotificationWidthAnimation === animation) {
				navbarNotificationWidthAnimation = undefined;
				navbarNotificationSizing.value = false;
			}
		};
	});
}

watch([navbarNotification, newNotesMotionEnabled, notificationToasts.surface, nativeNavbarVisible, isDesktop], ([notice, motion, surface, native, desktop]) => {
	if (surface || (desktop && !native) || (!notice && notificationToasts.items.value.length > 0)) {
		resetNavbarNotification();
	} else if (notice) {
		resetNavbarNotification();
		navbarNotificationShowing.value = true;
		navbarNotificationHeight.value = notificationToasts.height.value || navbarNotificationHeight.value;
		navbarNotificationElapsed.value = notice.elapsed;
		navbarNotificationDuration.value = getToastDuration(notice);
		navbarNotificationKind.value = notice.source === 'status' ? notice.navbarNotice?.kind : undefined;
		mobileToastVisible.value = !desktop;
	} else if (!motion) {
		resetNavbarNotification();
	} else if (navbarNotificationShowing.value && !navbarNotificationLeaving.value) {
		navbarNotificationLeaving.value = true;
		if (!pullRefresh.active.value) {
			navbarNotificationHeldWidth.value = topNavStackEl.value?.getBoundingClientRect().width ?? 0;
			navbarNotificationSizing.value = navbarNotificationHeldWidth.value > 0;
		}
		navbarNotificationExitTimer = window.setTimeout(finishNavbarNotificationExit, 550);
	}
}, { immediate: true });
watch([() => navbarNotification.value?.elapsed, notificationToasts.height], ([elapsed, height]) => {
	if (!navbarNotification.value) return;
	if (elapsed != null) navbarNotificationElapsed.value = elapsed;
	if (height > 0) navbarNotificationHeight.value = height;
}, { immediate: true });
watch(pullRefresh.active, pulling => {
	if (pulling) cancelNavbarNotificationWidth();
});
window.addEventListener('resize', cancelNavbarNotificationWidth);
onUnmounted(() => {
	resetNavbarNotification();
	window.removeEventListener('resize', cancelNavbarNotificationWidth);
});
provide(hataskeyNotificationToastsKey, notificationToasts);
// 旗鯖fork: 上のバーを隠すかを真偽値 1 つにまとめる。テンプレートで 1 つずつ読むと、結果が同じでも画面の枠全体が描き直される
const topBarHidden = computed(() => !mobileMascotRestore.value && !pullRefresh.active.value && !navbarLoadingShown.value && !punchVisible.value && !showTopBar.value && !mobileToastVisible.value && navbarNewNotes.value == null && !navbarNotificationShowing.value && !navbarNotificationShrinking.value && !connectionBarLingering.value);

function closeTimelinePickerOnOutsidePointer(ev: PointerEvent) {
	if (timelinePickerKind.value == null) return;
	const target = ev.target;
	if (target instanceof Node && topNavStackEl.value?.contains(target)) return;
	timelinePickerKind.value = null;
}

function openAntennaList(ev?: MouseEvent) {
	if (isAntennaTimelinePage.value && ev) toggleTimelinePicker('antenna');
	else openPreferredAntenna();
}

const goToDrive = () => { mainRouter.push('/my/drive'); };
// 旗鯖fork: メッセージ (チャット) へ遷移
const goToChat = () => { mainRouter.push('/chat'); };
const goToAnnouncements = () => { mainRouter.push('/announcements'); };
const openUiSetup = async () => {
	const { defineAsyncComponent: dac } = await import('vue');
	const { dispose } = os.popup(dac(() => import('@/components/MkUISetup.vue')), {}, { closed: () => dispose() });
};
const goToSettings = () => { mainRouter.push('/settings'); };
const goToAdmin = () => { mainRouter.push('/admin'); };

// 旗鯖fork: ページ全体をリロードする。
async function reloadPage(ev?: Event) {
	if (ev) {
		playHataIconMotion(ev, 'reload-spin', 540);
		if (prefer.s.animation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => window.setTimeout(resolve, 540));
	}
	window.location.reload();
}

async function clearCacheWithMotion(ev?: Event) {
	if (ev) {
		playHataIconMotion(ev, 'cache-clear', 720);
		if (prefer.s.animation && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => window.setTimeout(resolve, 720));
	}
	await clearCache();
}

// ===== サイドバー項目ヘルパー =====
function sidebarItemClick(id: string, ev?: MouseEvent) {
	if (ev && id !== 'reload' && id !== 'cacheClear' && id !== 'more') {
		playHataNavigationMotion(ev, id, 620);
	}
	// モバイルドロワーのボタンを先に消すと、遅延読込中にLaunchPadのアンカーを失う。
	// LaunchPadが閉じるまでドロワーを残し、狭幅PCのpopup配置も壊さない。
	if (id === 'more' && ev && simpleDrawerShowing.value) {
		void openMore(ev, true);
		return;
	}
	simpleDrawerShowing.value = false;
	// 旗鯖fork: 外部リンク項目は新しいタブで開く
	const item = sidebarOrder.value.find((x: any) => x.id === id);
	if (item?.external && item.url) {
		window.open(item.url, '_blank', 'noopener');
		return;
	}
	const map: Record<string, ()=>void> = {
		timeline: goHome, notifications: () => goToNotifications(), search: () => openSearch(),
		chat: () => goToChat(),
		hatagoes: () => goToHataGoes(),
		hatask: () => goToHatask(), lists: () => goToLists(), channels: () => goToChannels(),
		antennas: () => { if (ev) openAntennaList(ev); else goToAntennas(); }, drive: () => goToDrive(),
		announcements: () => goToAnnouncements(), uiSetup: () => openUiSetup(),
		// 旗鯖fork: 新規追加項目
		favorites: () => mainRouter.push('/my/favorites'),
		explore: () => mainRouter.push('/explore'),
		followRequests: () => mainRouter.push('/my/follow-requests'),
		// 旗鯖fork: HataFeed / Hatady / 地震・津波情報
		hatafeed: () => mainRouter.push('/hatafeed'),
		hatady: () => mainRouter.push('/hatady'),
		earthquake: () => mainRouter.push('/earthquake'),
		// 旗鯖fork: 外部通知専用ページへ
		externalNotifications: () => goToExternalNotifications(),
		more: () => { if (ev) openMore(ev); },
		// 旗鯖fork: reload はクリックでページ全体をリロード (旧来は独立ボタンだったが sidebar 項目化)
		reload: () => reloadPage(ev),
		// 既存のクライアントキャッシュ削除処理を使い、取得し直したあと全タブを再読み込みする。
		cacheClear: () => { void clearCacheWithMotion(ev); },
	};
	if (map[id]) {
		map[id]();
		return;
	}

	// HataSideStudioは「もっと！」(navbarItemDef)の項目も直接配置できる。
	// 既存の専用mapと外部リンクを優先したうえで、未知IDだけ本家定義へ安全に委譲する。
	type StudioNavbarFallback = {
		show?: boolean;
		to?: string;
		action?: (event?: MouseEvent) => void;
	};
	const fallback = (navbarItemDef as unknown as Record<string, StudioNavbarFallback | undefined>)[id];
	if (fallback == null || fallback.show === false) return;
	if (typeof fallback.to === 'string') {
		mainRouter.pushByPath(fallback.to as never);
		return;
	}
	fallback.action?.(ev);
}

// 旗鯖fork: メニューのボタンを押した時点で、行き先のページを読み始める（指を離すまでの間に進める）。
// ページを開かない項目と外部リンクは、何もしない
const MENU_PAGE_PATHS: Record<string, string | undefined> = {
	notifications: '/my/notifications', search: '/search', chat: '/chat', hatagoes: '/hatagoes', hatask: '/hatask',
	lists: '/my/lists', channels: '/channels', drive: '/my/drive', announcements: '/announcements',
	favorites: '/my/favorites', explore: '/explore', followRequests: '/my/follow-requests',
	hatafeed: '/hatafeed', hatady: '/hatady', earthquake: '/earthquake', externalNotifications: '/my/external-notifications',
	// ホームへ戻る・一覧を開くだけで、ページは開かない
	timeline: undefined, antennas: undefined,
};

function preloadMenuPage(ev: PointerEvent) {
	const button = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-preload-page], [data-preload-menu], [data-menu-id]') : null;
	if (!button) return;
	const id = button.dataset.preloadMenu ?? button.dataset.menuId;
	if (id != null && sidebarOrder.value.some(item => item.id === id && item.external)) return;
	const path = button.dataset.preloadPage ?? (id == null ? undefined : id in MENU_PAGE_PATHS ? MENU_PAGE_PATHS[id] : (navbarItemDef as unknown as Record<string, { to?: string } | undefined>)[id]?.to);
	if (path != null) preloadPage(path);
}

function playSimpleNavMotion(ev: Event, id: string): void {
	playHataNavigationMotion(ev, id, 620);
}

// 旗鯖fork: 上のタブと下のナビバーは、選んだボタンの丸の滑りに合わせた控えめな動きにする（hata-navbar-icon-motion.ts）。
// active は押す前に選ばれていたか（押し直しは沈むだけ）。null は選ぶボタンではないもの
function playNavbarIconMotion(ev: Event, id: string, active: boolean | null): void {
	playHataNavbarIconMotion(ev, id, active);
}

function sidebarItemActive(id: string): boolean {
	const known = ({
		timeline: isHomeTL.value && !isPageView.value,
		notifications: isNotifPage.value, search: isSearchPage.value,
		chat: isChatPage.value,
		hatagoes: isHataGoesPage.value && !isHataFeedPage.value && !isHatadyPage.value,
		hatask: isHataskPage.value, lists: isListPage.value,
		channels: isChannelPage.value, antennas: isAntennaPage.value,
		drive: isDrivePage.value,
		announcements: mainRouter.currentRoute.value.path.startsWith('/announcements'),
		// 旗鯖fork: 新規追加項目のアクティブ判定
		favorites: mainRouter.currentRoute.value.path.startsWith('/my/favorites'),
		explore: mainRouter.currentRoute.value.path.startsWith('/explore'),
		followRequests: mainRouter.currentRoute.value.path.startsWith('/my/follow-requests'),
		hatafeed: isHataFeedPage.value,
		hatady: isHatadyPage.value,
		earthquake: mainRouter.currentRoute.value.path.startsWith('/earthquake'),
		// 旗鯖fork: 外部通知ページのアクティブ判定
		externalNotifications: mainRouter.currentRoute.value.path.startsWith('/my/external-notifications'),
	} as Record<string, boolean | undefined>)[id];
	if (known != null) return known;
	const fallback = (navbarItemDef as unknown as Record<string, { show?: boolean; to?: string } | undefined>)[id];
	return fallback?.show !== false && typeof fallback?.to === 'string' && mainRouter.currentRoute.value.path.startsWith(fallback.to);
}

// ===== インスタンス情報 =====
const instanceNameStr = computed(() => instance.name || instanceName);
const instanceIconUrl = computed(() => instance.iconUrl || '/favicon.ico');

// ===== ドライブページ判定 =====
const isDrivePage = computed(() => mainRouter.currentRoute.value.path.startsWith('/my/drive'));
// 旗鯖fork: メッセージ (チャット) ページ判定
const isChatPage = computed(() => mainRouter.currentRoute.value.path.startsWith('/chat'));
const isAdminPage = computed(() => mainRouter.currentRoute.value.path.startsWith('/admin'));

// ===== もっとメニュー（ランチパッド） =====
async function openMore(ev: MouseEvent | PointerEvent, closeMobileDrawerAfter = false) {
	const target = (ev.currentTarget ?? ev.target) as HTMLElement;
	if (!target) return;
	playHataIconMotion(ev, 'more-dots', 520);
	const { dispose } = await os.popupAsyncWithDialog(
		import('@/components/MkLaunchPad.vue').then(component => component.default),
		{ anchorElement: target },
		{
			closed: () => {
				if (closeMobileDrawerAfter) simpleDrawerShowing.value = false;
				dispose();
			},
		},
	);
}

// ===== サーバーメニュー =====
function openInstanceMenuMobile(ev: MouseEvent | PointerEvent) {
	openInstanceMenu(ev as PointerEvent);
}

// ===== TL設定ポップアップ =====
const withRenotes = computed<boolean>({
	get: () => store.r.tl.value.filter.withRenotes,
	set: (x) => saveTlFilter('withRenotes', x),
});
const withSensitive = computed<boolean>({
	get: () => store.r.tl.value.filter.withSensitive,
	set: (x) => saveTlFilter('withSensitive', x),
});
const onlyFiles = computed<boolean>({
	get: () => store.r.tl.value.filter.onlyFiles,
	set: (x) => saveTlFilter('onlyFiles', x),
});
const showFixedPostForm = prefer.model('showFixedPostForm');

const highlightNavigation = createTimelineHighlightNavigation({
	container: () => contentEl.value,
	motion: () => newNotesMotionEnabled.value,
	inset: () => {
		const container = contentEl.value;
		if (!container) return 72;
		const pillBottom = topNavStackEl.value?.getBoundingClientRect().bottom ?? 0;
		return Math.max(72, pillBottom - container.getBoundingClientRect().top + 12) + (highlightNavigationBar.value?.offsetHeight ?? 0);
	},
	onState: state => {
		highlightTravel.value = state;
		if (state === 'missing') highlightError.value = i18n.ts._hata._highlights.unavailable;
	},
});

function stopHighlightRequest() {
	++highlightRevision;
	nativeTimeline.value?.cancelReveal();
	highlightLoading.value = false;
	highlightNavigation.cancel();
}

function invalidateHighlightRequest() {
	if (highlightLoading.value) stopHighlightRequest();
}

function getHighlightScrollInset(): number {
	const container = contentEl.value;
	const stack = topNavStackEl.value;
	if (!container || !stack) return 0;
	// Scrolling upward reveals the navbar, so reserve its shown position even mid-hide animation.
	const transform = stack.parentElement ? window.getComputedStyle(stack.parentElement).transform : 'none';
	let offset = 0;
	if (transform && transform !== 'none' && typeof window.DOMMatrixReadOnly === 'function') {
		offset = new window.DOMMatrixReadOnly(transform).m42;
	}
	return Math.max(0, stack.getBoundingClientRect().bottom - offset - container.getBoundingClientRect().top - container.clientTop + 12);
}

const highlightViewMotion = createTimelineHighlightTabMotion({ motion: () => newNotesMotionEnabled.value });

function setHighlightsButton(element: unknown) {
	highlightsButton.value = element instanceof HTMLButtonElement ? element : null;
}

// 旗鯖fork: 上のナビバーのタブを替えたら、下に敷いたピルを前のタブから滑らせ、名前を幅ごと伸び縮みさせる
const topTabIndicatorEl = ref<HTMLElement | null>(null);
const topTabReveal = createHataTopTabRevealHooks({ motion: () => newNotesMotionEnabled.value });
// 選ばれて見えるタブ（data-top-tab）。いくつも重なるときは、ハイライト・リスト・アンテナ・チャンネル・TL の順に 1 つを選ぶ
const activeTopTab = computed<string | null>(() => {
	if (highlightsOpen.value) return 'highlights';
	if (isListTimelinePage.value) return 'list';
	if (isAntennaTimelinePage.value) return 'antenna';
	if (isChannelPage.value) return 'channel';
	return tab.value;
});
const topTabIndicatorVariant = computed(() => activeTopTab.value === 'highlights' ? 'accent' : activeTopTab.value === 'list' || activeTopTab.value === 'antenna' ? 'collection' : 'plain');
const topTabIndicator = useHataNavIndicator({
	indicator: topTabIndicatorEl, active: () => activeTopTab.value, attribute: 'topTab',
	motion: () => newNotesMotionEnabled.value, sources: [highlightTopTabs, showOHTL, showOLTL, showCTL],
});

// 旗鯖fork: 下のナビバーも、選んだボタンの下の丸を 1 つにし、前のボタンから滑らせる（判定は各ボタンの navActive と同じ）
const bottomNavIndicatorEl = ref<HTMLElement | null>(null);
const activeBottomNav = computed<string | null>(() => {
	if (navbarSearchOpen.value || isSearchPage.value) return 'search';
	if (isHomeTL.value) return 'home';
	if (isNotifPage.value) return 'notifications';
	if (isHataFeedPage.value) return 'hatafeed';
	if (isHataGoesPage.value) return 'hatagoes';
	return null;
});
useHataNavIndicator({
	indicator: bottomNavIndicatorEl, active: () => activeBottomNav.value, attribute: 'bottomNav',
	motion: () => newNotesMotionEnabled.value, sources: [visibleBottomNav],
});

function onHighlightsMounted() {
	// Changing the backing TL mounts this view after the outer tab has finished leaving.
	if (!highlightsOpen.value || highlightViewTarget.value != null || !highlightReturnTab.value || isPageView.value || deckActive.value) return;
	if (contentEl.value) {
		contentEl.value.scrollTop = highlightMapScroll;
		lastScrollY = contentEl.value.scrollTop;
	}
	highlightsView.value?.focus({ preventScroll: true });
}

function cancelHighlightViewSwitch() {
	highlightViewRevision++;
	highlightsAwaited = false;
	highlightViewMotion.cancel();
	highlightViewTarget.value = null;
}

function toggleHighlights() {
	if (highlightsAwaited) {
		cancelHighlightViewSwitch();
		return;
	}
	const open = !(highlightViewTarget.value ?? highlightsOpen.value);
	if (!open && highlightReturnTab.value && tabOrder.value.includes(highlightReturnTab.value)) {
		switchTab(highlightReturnTab.value);
		return;
	}
	return setHighlightView(open);
}

function closeHighlights() {
	return setHighlightView(false);
}

// 旗鯖fork: ハイライトは、読み終えてから出す（空の画面へ切り替えない）
let highlightsReady = false;
/** 読み終えるのを待っている間だけ true。もう一度押したら、開くのをやめる */
let highlightsAwaited = false;

async function prepareHighlights(): Promise<boolean> {
	if (highlightsReady) return true;
	try {
		await loadTimelineHighlights();
		highlightsReady = true;
	} catch {
		// 開いたときに、もう一度読む
	}
	return highlightsReady;
}

async function setHighlightView(open: boolean) {
	const sourceTab = highlightSourceTab.value;
	if (isPageView.value || deckActive.value || (open && !sourceTab)) return;
	cancelHighlightViewSwitch();
	stopHighlightRequest();
	if (open === highlightsOpen.value) return;
	const revision = highlightViewRevision;
	const current = () => revision === highlightViewRevision && !isPageView.value && !deckActive.value;
	if (open && !highlightsReady) {
		highlightsAwaited = true;
		const loaded = await prepareHighlights();
		if (!current()) return;
		highlightsAwaited = false;
		if (!loaded) {
			highlightError.value = i18n.ts._hata._highlights.loadFailed;
			return;
		}
	}
	const direction = open ? highlightTabDirection(tab.value, 'highlights') : highlightTabDirection('highlights', tab.value);
	if (open && sourceTab && sourceTab !== tab.value) {
		// Trend and external feeds cannot reveal these notes. Mount the corresponding
		// native timeline beneath Highlights in the same tab transition.
		const previous = tab.value;
		tab.value = sourceTab;
		highlightReturnTab.value = previous;
		timelineSlideDirection.value = direction;
		highlightsMounted.value = true;
		highlightsOpen.value = true;
		showTopBar.value = true;
		return;
	}
	highlightReturnTab.value = null;
	highlightViewTarget.value = open;
	highlightError.value = '';
	if (highlightsOpen.value) highlightMapScroll = contentEl.value?.scrollTop ?? 0;
	else highlightTimelineScroll = contentEl.value?.scrollTop ?? 0;
	try {
		if (!await highlightViewMotion.play(highlightsOpen.value ? highlightsView.value : highlightNativeView.value, 'leave', direction, timelineSwitchMotion.handOver()) || !current()) return;
		if (open) highlightsMounted.value = true;
		highlightsOpen.value = open;
		await nextTick();
		if (!current()) return;
		if (contentEl.value) {
			contentEl.value.scrollTop = open ? highlightMapScroll : highlightTimelineScroll;
			lastScrollY = contentEl.value.scrollTop;
		}
		showTopBar.value = true;
		if (!await highlightViewMotion.play(open ? highlightsView.value : highlightNativeView.value, 'enter', direction) || !current()) return;
		// Inertness is removed before focus is returned to the live view.
		highlightViewTarget.value = null;
		await nextTick();
		if (!current()) return;
		(open ? highlightsView.value : highlightsButton.value)?.focus({ preventScroll: true });
	} finally {
		if (revision === highlightViewRevision) highlightViewTarget.value = null;
	}
}

watch(newNotesMotionEnabled, enabled => { if (!enabled) highlightViewMotion.finish(); });

async function navigateHighlight(note: Misskey.entities.Note) {
	const timeline = nativeTimeline.value;
	if (!timeline || !highlightSource.value) return;
	cancelHighlightViewSwitch();
	stopHighlightRequest();
	const revision = highlightRevision;
	highlightLoading.value = true;
	highlightError.value = '';
	const selector = `[data-scroll-anchor="${CSS.escape(note.id)}"]`;
	const wasLoaded = !!timeline.noteRoot?.querySelector(selector);
	try {
		const found = await timeline.revealNote(note);
		if (revision !== highlightRevision) return;
		if (!found) {
			highlightError.value = i18n.ts._hata._highlights.unavailable;
			return;
		}
		highlightMapScroll = contentEl.value?.scrollTop ?? 0;
		highlightsOpen.value = false;
		await nextTick();
		if (revision !== highlightRevision) return;
		if (contentEl.value) contentEl.value.scrollTop = wasLoaded ? highlightTimelineScroll : 0;
		showTopBar.value = true;
		highlightNavigationBar.value?.focus({ preventScroll: true });
		highlightNavigation.start(() => nativeTimeline.value?.noteRoot?.querySelector<HTMLElement>(selector) ?? null);
	} catch {
		if (revision === highlightRevision) highlightError.value = i18n.ts._hata._highlights.jumpFailed;
	} finally {
		if (revision === highlightRevision) highlightLoading.value = false;
	}
}

async function returnToLatest() {
	cancelHighlightViewSwitch();
	stopHighlightRequest();
	const revision = highlightRevision;
	highlightError.value = '';
	highlightsOpen.value = false;
	await nativeTimeline.value?.reloadTimeline();
	await nextTick();
	if (revision !== highlightRevision) return;
	if (contentEl.value) contentEl.value.scrollTop = 0;
	showTopBar.value = true;
	highlightsButton.value?.focus({ preventScroll: true });
}

function onHighlightHistoryChange(active: boolean) {
	highlightHistory.value = active;
	if (!active) highlightNavigation.cancel();
}

watch([tab, withRenotes, withSensitive, onlyFiles, highlightSourceTab], () => {
	cancelHighlightViewSwitch();
	stopHighlightRequest();
	highlightsOpen.value = false;
	highlightsMounted.value = false;
	highlightReturnTab.value = null;
	highlightHistory.value = false;
	highlightError.value = '';
	highlightMapScroll = 0;
	highlightTimelineScroll = 0;
}, { flush: 'sync' });
watch([isPageView, deckActive], () => {
	if (!isPageView.value && !deckActive.value) {
		if (highlightsOpen.value) void nextTick(() => {
			if (highlightsOpen.value && !isPageView.value && !deckActive.value && contentEl.value) contentEl.value.scrollTop = highlightMapScroll;
		});
		return;
	}
	cancelHighlightViewSwitch();
	stopHighlightRequest();
	if (highlightsOpen.value) highlightMapScroll = contentEl.value?.scrollTop ?? 0;
});
onUnmounted(() => {
	cancelHighlightViewSwitch();
	stopHighlightRequest();
});

// 旗鯖fork: ページやデッキを開いて戻ったとき、TL を離れたときの位置から読めるようにする（ハイライトを開いていたら、上の復元に任せる）。
// 戻すのは描き終えた直後。TL の部品が「先頭にいるか」を見て待ち行列を出す前に、元の位置へ戻しておく。
// flush: 'post' では v-show が TL を出すより先に走り、位置が 0 に切り詰められるので、nextTick で全部終わるのを待つ
const timelineReadingPlace = createTimelineReadingPlace({
	container: () => contentEl.value,
	onScroll: scrollTop => { lastScrollY = scrollTop; },
});
watch(timelineCovered, covered => {
	if (!covered) return;
	if (highlightsOpen.value) timelineReadingPlace.discard();
	else timelineReadingPlace.save();
});
watch(timelineCovered, covered => {
	if (covered) return;
	void nextTick(() => {
		if (!timelineCovered.value && !highlightsOpen.value) timelineReadingPlace.restore();
	});
});
watch([tab, withRenotes, withSensitive, onlyFiles], () => timelineReadingPlace.discard(), { flush: 'sync' });
onUnmounted(() => timelineReadingPlace.discard());

function saveTlFilter(key: string, newValue: boolean) {
	const out = deepMerge({ filter: { [key]: newValue } }, store.s.tl);
	store.set('tl', out);
}

function openTlOptions(ev: MouseEvent | PointerEvent) {
	os.popupMenu([{
		type: 'switch',
		icon: 'ti ti-repeat',
		text: i18n.ts.showRenotes,
		ref: withRenotes,
	}, {
		type: 'switch',
		icon: 'ti ti-eye-exclamation',
		text: i18n.ts.withSensitive,
		ref: withSensitive,
	}, {
		type: 'switch',
		icon: 'ti ti-photo',
		text: i18n.ts.fileAttachedOnly,
		ref: onlyFiles,
	}, {
		type: 'divider',
	}, {
		type: 'switch',
		text: i18n.ts.showFixedPostForm,
		ref: showFixedPostForm,
	}, {
		type: 'divider',
	}, {
		icon: 'ti ti-layout-sidebar-left-expand',
		text: copy.openHataSideStudio,
		action: () => mainRouter.push('/hata-side-studio'),
	}], ev.currentTarget ?? ev.target);
}

// ===== リアルタイムモード =====
const isRealtimeMode = computed(() => store.r.realtimeMode.value);

async function toggleRealtimeMode() {
	await store.set('realtimeMode', !store.s.realtimeMode);
	window.location.reload();
}

// ===== 通知バッジ / お知らせ未読 =====
// hasUnreadNotif: 未読通知の有無 (boolean)
// unreadNotifCount: 未読通知の件数 (number) - 表示用
// hasUnreadAnnouncements: 未読お知らせの有無 (computed) - 本家準拠で $i.hasUnreadAnnouncement を直接参照
const hasUnreadNotif = ref(false);
const unreadNotifCount = ref(0);
const hasUnreadAnnouncements = computed(() => $i != null && $i.hasUnreadAnnouncement === true);
// 旗鯖fork: 未読メッセージ (チャット) の有無
const hasUnreadChat = computed(() => $i != null && $i.hasUnreadChatMessages === true);
// 通知バッジに件数を表示するかどうかの preference 参照（既存設定との統合）
// true: 件数バッジ表示 / false: ドットのみ表示
const showUnreadNotifCount = computed(() => prefer.s.showUnreadNotificationsCount === true);
let mainCh:any = null;
let broadcastStream: ReturnType<typeof useStream> | null = null;
let stopUnreadPollTimer: (() => void) | null = null;
let streamRetryTimer: number | null = null;
let streamUnmounted = false;

function onHataTimelineCollapse() {
	if (punchBusy.value) return;
	timelineCollapseEffect.play();
}

// 通知の現在値を $i から同期（reactivity 補強）
const syncUnreadFromI = () => {
	if (!$i) return;
	// 本家準拠: hasUnreadNotification (boolean) を最優先
	if (typeof $i.hasUnreadNotification === 'boolean') {
		hasUnreadNotif.value = $i.hasUnreadNotification;
	}
	if (typeof $i.unreadNotificationsCount === 'number') {
		unreadNotifCount.value = $i.unreadNotificationsCount;
		// hasUnreadNotification が無い古い環境のフォールバック
		if (typeof $i.hasUnreadNotification !== 'boolean') {
			hasUnreadNotif.value = $i.unreadNotificationsCount > 0;
		}
	}
};
watch(() => [$i?.unreadNotificationsCount, $i?.hasUnreadNotification], syncUnreadFromI);

// 起動時と定期確認では、イベントを取り逃した未読件数もサーバーから同期する。
const checkUnread = async() => {
	syncUnreadFromI();
	await refreshNotificationUnreadState($i?.id);
	syncUnreadFromI();
};

// useStream() でストリームのシングルトンを取得し、main チャンネルを購読
// 接続未完了でも先にリスナーを登録しておけば、接続成立後に正しく発火する
const initStream = () => {
	if (streamUnmounted || mainCh) return; // 破棄後の再試行と二重初期化を防止
	try {
		const stream = useStream();
		if (!stream) {
			console.warn('[hatasaba] useStream() returned null, scheduling retry');
			scheduleStreamRetry();
			return;
		}
		mainCh = stream.useChannel('main');
		broadcastStream = stream;
		stream.on('hataTimelineCollapse', onHataTimelineCollapse);

		const ownerId = $i?.id;
		const updateUnread = (state: { unreadNotificationsCount: number; revision: string }) => {
			if ($i?.id !== ownerId) return;
			const count = acceptNotificationUnreadState(ownerId, state);
			if (count === null) return;
			updateCurrentAccount({ hasUnreadNotification: count > 0, unreadNotificationsCount: count });
			syncUnreadFromI();
		};
		mainCh.on('unreadNotification', updateUnread);
		mainCh.on('readNotification', updateUnread);
		mainCh.on('notificationChanged', updateUnread);
		mainCh.on('notificationFlushed', updateUnread);
		mainCh.on('readAllNotifications', updateUnread);

		// 接続切断時のログのみ（ハンドラ自体は残る、再接続時に発火継続）
		stream.on('_disconnected_', () => {
			console.info('[hatasaba] stream disconnected (will auto-reconnect)');
		});

		// 接続成立後に1度同期しておく（$i に最新値があるはず）
		syncUnreadFromI();
	} catch (e) {
		console.warn('[hatasaba] Stream init failed, retrying:', e);
		broadcastStream?.off('hataTimelineCollapse', onHataTimelineCollapse);
		broadcastStream = null;
		mainCh?.dispose();
		mainCh = null;
		scheduleStreamRetry();
	}
};

function scheduleStreamRetry() {
	if (streamUnmounted || streamRetryTimer !== null) return;
	streamRetryTimer = window.setTimeout(() => {
		streamRetryTimer = null;
		initStream();
	}, 2000);
}

// サーバーの未読件数を定期的に再取得（ストリーム不調時の保険）
const startUnreadPoll = () => {
	if (stopUnreadPollTimer) return;
	// 旗鯖fork: 画面を見ていない間は取りに行かず、戻ったときに間が空いていれば 1 度だけ取る
	stopUnreadPollTimer = createVisibilityAwareInterval(checkUnread, 60000);
};
const stopUnreadPoll = () => {
	stopUnreadPollTimer?.();
	stopUnreadPollTimer = null;
};

// 旗鯖fork: デッキ初表示時にチュートリアルを出す監視(全変数定義後に登録)
watch(deckActive, (v) => { if (v) maybeShowDeckTutorial(); }, { immediate: true });

watch([mainRouter.currentRef, tab], () => closeNavbarSearch(false));
watch([isDesktop, deckActive, simpleDrawerShowing, widgetsShowing, timelinePickerKind], ([desktop, deck, drawer, widgets, picker]) => {
	if (desktop || deck || drawer || widgets || picker) closeNavbarSearch(false);
});
watch(visibleBottomNav, items => { if (!items.some(item => item.id === 'search')) closeNavbarSearch(false); });

// 旗鯖fork: 分けた部品のうち、この画面で押されうるものを手すきに読んでおく
function warmUpParts() {
	prepareNavbarSearch();
	if (highlightSource.value) void prepareHighlights();
	if (tabOrder.value.includes('hatady')) warmUp(loadHatadyTimeline, loadHatadyFilterBar);
	if (showOHTL.value || showOLTL.value) warmUp(loadExternalTimeline);
	warmUpStudioWidgets();
}

let cancelPagePreload: (() => void) | undefined;
let cancelWarmUp: (() => void) | undefined;
onMounted(() => {
	cancelPagePreload = schedulePagePreload();
	cancelWarmUp = runWhenIdle(warmUpParts);
});
onUnmounted(() => {
	cancelPagePreload?.();
	cancelWarmUp?.();
});
watch(isDesktop, desktop => { if (!desktop) prepareNavbarSearch(); });

let stopViewportRecovery: (() => void) | undefined;
onMounted(() => {
	stopViewportRecovery = attachIOSViewportRecovery(mainRouter);
	updateNavbarSearchViewport();
	window.visualViewport?.addEventListener('resize', updateNavbarSearchViewport);
	window.visualViewport?.addEventListener('scroll', updateNavbarSearchViewport);
	window.addEventListener('pageshow', updateNavbarSearchViewport);
	startAnnouncementsObserver();
	cleanupStaleUiElements();
	checkIsPageView();
	rememberCurrentCollection();
	if (isListTimelinePage.value) userListsCache.fetch().catch(() => []);
	if (isAntennaTimelinePage.value) antennasCache.fetch().catch(() => []);
	// 旗鯖fork: ログインボーナス(ログイン日数)ポップアップは universal.vue でしか呼ばれておらず、
	//   Hataskey UI(simple)では表示されなかった(他UIに切替えると出る)。ここでも呼んで設定を尊重する。
	showLoginBonusIfNeeded();
	// 旗鯖fork: 復元したタブが現在の設定で表示可能か検証し、非表示なら先頭タブにフォールバック
	if (!tabOrder.value.includes(tab.value)) {
		tab.value = tabOrder.value[0] ?? 'following';
	}
	// ストリームを先に初期化してから初期同期（接続未完了でもリスナー登録は有効）
	initStream();
	checkUnread();
	startUnreadPoll();
	nextTick(() => { startThemeWatch(); });
	nextTick(() => { updateSbFade(); });
	window.addEventListener('ext-tl-notif-count', onExtNotifCount);
	window.addEventListener('external-notification', onExtNotifRealtime);
	window.document.addEventListener('pointerdown', closeTimelinePickerOnOutsidePointer, true);
	// 旗鯖fork: 起動時に1回だけ外部通知の未読有無を初期化 (WS受信前の既存未読を反映)
	// 外部通知ページ閲覧中は除外。localStorage の lastReadAt 基準で未読判定。
	if (isExternalLinked.value && !mainRouter.currentRoute.value.path.startsWith('/my/external-notifications')) {
		(async () => {
			try {
				const { callExternalApi } = await import('@/utility/external-api.js');
				const notifs = await callExternalApi('i/notifications', { limit: 20, markAsRead: false });
				if (Array.isArray(notifs)) {
					const lastReadTs = localStorage.getItem('extNotifLastReadAt');
					const lastReadTime = lastReadTs ? new Date(lastReadTs).getTime() : 0;
					const hasUnread = notifs.some((n: any) => !lastReadTime || new Date(n.createdAt).getTime() > lastReadTime);
					extNotifHasUnread.value = hasUnread;
				}
			} catch { /* 取得失敗時はドットなし */ }
		})();
	}
});
onUnmounted(() => {
	stopViewportRecovery?.();
	navbarSearchFocusVersion++;
	window.visualViewport?.removeEventListener('resize', updateNavbarSearchViewport);
	window.visualViewport?.removeEventListener('scroll', updateNavbarSearchViewport);
	window.removeEventListener('pageshow', updateNavbarSearchViewport);
	stopAnnouncementsObserver();
	streamUnmounted = true;
	if (streamRetryTimer !== null) {
		window.clearTimeout(streamRetryTimer);
		streamRetryTimer = null;
	}
	mainCh?.dispose();
	mainCh = null;
	broadcastStream?.off('hataTimelineCollapse', onHataTimelineCollapse);
	broadcastStream = null;
	timelineCollapseEffect.destroy();
	stopUnreadPoll();
	stopThemeWatch();
	if (scrollTimer) window.clearTimeout(scrollTimer);
	window.removeEventListener('ext-tl-notif-count', onExtNotifCount);
	window.removeEventListener('external-notification', onExtNotifRealtime);
	window.document.removeEventListener('pointerdown', closeTimelinePickerOnOutsidePointer, true);
	window.removeEventListener('resize', onResize);
});
</script>

<style lang="scss" module>
.root { display:flex; flex-direction:column; height:var(--MI-viewport-height, 100dvh); background:var(--MI_THEME-bg); overflow:hidden; user-select:none; -webkit-tap-highlight-color:transparent; }

// ===== デスクトップレイアウト =====
.desktopLayout {
    flex-direction:row;
}

// 画像だけをルートの背面へ敷く。本文やウィジェットへぼかし・マスクを掛けない。
.root[data-shared-glass] {
    position:relative;
    isolation:isolate;
}
.root[data-shared-glass] .sidebar,
.root[data-shared-glass] .desktopWidgets,
.root[data-bambu='glass'] .sidebar,
.root[data-bambu='glass'] .desktopWidgets {
    background:transparent;
    border-color:transparent;
}

// 竹林は 1 枚だけ敷く。配色とカードの濃さは利用中のテーマ・すりガラス設定を引き継ぐ。
.root[data-bambu] {
	position: relative;
	isolation: isolate;
}

.bambuSky {
	z-index: -1;
	opacity: .63;
}

// 配色と明るさが逆の空（明るい配色に夕暮れ・夜、暗い配色に朝）は、配色の地の色に寄せる。
// そのままだと、明るいカードの下に暗い空（またはその逆）が透けてカードが中間の明るさになり、本文もボタンの字も沈む。
:global(html[data-color-scheme=light]) .bambuSky:is([data-bambu-sky='dusk'], [data-bambu-sky='night']),
:global(html[data-color-scheme=dark]) .bambuSky[data-bambu-sky='morning'] {
	opacity: .25;
}

// 本文は MkStreamingNotesTimeline のガラス面だけを使う。重ねぼかしはしない。
.root[data-bambu='glass'] {
	// 両端の文字の下だけ、共通の空を緩やかに薄める。列ごとの塗りやぼかしで竹を切らない。
	&.desktopLayout .bambuSky, &[data-hata-foldable='true'] .bambuSky {
		mask-image: linear-gradient(to right, #0007, #000 28% 68%, #0007);
	}

	.topNav {
		background: linear-gradient(152deg, #ffffff1c, transparent 43%, #ffd6aa0d),
			color-mix(in srgb, var(--MI_THEME-panel) 64%, transparent);
		box-shadow: inset 0 1px #ffffff38, inset 0 -1px #ffc89612;
		-webkit-backdrop-filter: var(--MI-blur, blur(18px) saturate(1.5));
		backdrop-filter: var(--MI-blur, blur(18px) saturate(1.5));
	}

	.topPill, .navPill {
		-webkit-backdrop-filter: var(--MI-blur, blur(20px) saturate(1.4));
		backdrop-filter: var(--MI-blur, blur(20px) saturate(1.4));
	}
}

@media not (prefers-reduced-transparency: reduce) {
	.root[data-bambu='glass'] {
		// 絵の上のカードは、設定が薄くても下限までは濃くする（utility/glass-card-opacity.ts）
		--htk-glass-card-opacity: var(--htk-bambu-card-opacity, 78%);
		--bambu-tint: 18%;
		--bambu-note: color-mix(in srgb, color-mix(in srgb, var(--MI_THEME-accent) var(--bambu-tint), var(--MI_THEME-panel)) var(--htk-glass-card-opacity, 55%), transparent);
		--bambu-hover: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
		--bambu-toolbar: color-mix(in srgb, var(--MI_THEME-panel) 74%, transparent);
		--bambu-blur: var(--MI-blur, blur(18px) saturate(1.3));

		&.desktopLayout .pageContainer, &[data-hata-foldable='true'] .pageContainer {
			--bambu-page-alpha: 0%;
		}

		:global([data-glass-bg="on"]) {
			--bambu-bubble-bg: transparent;
		}

		.pageContainer {
			// RouterView とそのスクロール面の下地も透かす。
			--MI-page-canvas: transparent;
			--bambu-page-alpha: 32%;
			--bambu-card-alpha: 72%;
			--bambu-inner-bg: transparent;

			// Hatask の予定・タスク等はホームと異なり、ルートとレイアウトの両方に地色がある。
			:global(.htk-root[data-embedded='true']:not(.htk-goes-capture)),
			:global(.htk-akatsuki-layout[data-embedded='true']) {
				background: transparent;
			}
		}
	}
	:global(html[data-color-scheme=light]) .root[data-bambu='glass'] {
		--bambu-tint: 8%;
	}
}

.root[data-bambu='solid'] {
	--htk-glass-card-opacity: 100%;

	.topPill, .navPill {
		background: var(--MI_THEME-panel);
		-webkit-backdrop-filter: none;
		backdrop-filter: none;
	}
}

@media (prefers-reduced-transparency: reduce) {
	.root[data-bambu] {
		--htk-glass-card-opacity: 100%;

		.bambuSky {
			display: none;
		}

		.sidebar, .desktopWidgets, .topNav, .topPill, .navPill {
			background: var(--MI_THEME-panel);
			-webkit-backdrop-filter: none;
			backdrop-filter: none;
		}
	}
}

// ===== オリジナルサイドバー =====
.sidebar {
    width:220px;
    flex-shrink:0;
    height:var(--MI-viewport-height, 100dvh);
    background:var(--MI_THEME-navBg);
    display:flex;
    flex-direction:column;
    border-right:solid 0.5px var(--MI_THEME-divider);
    position:relative;
    overflow:hidden;
}
.sidebarWide {
	width:280px;
}
/* 旗鯖fork: デッキモード時はサイドバーをアイコンのみの細表示に折り畳む(横幅を最大化) */
.sidebarDeckFolded {
    width:64px;
    transition:width .2s ease;
}
.sidebarDeckFolded .sbLabel,
.sidebarDeckFolded .sbGroupLabel,
.sidebarDeckFolded .sbBadge,
.sidebarDeckFolded .sbUsername,
.sidebarDeckFolded .sbLogoWrap,
.sidebarDeckFolded .sbLogoSub,
.sidebarDeckFolded .sbLogoText,
.sidebarDeckFolded .sidebarBanner {
    display:none;
}
.sidebarDeckFolded .sbItem,
.sidebarDeckFolded .sbPostBtn,
.sidebarDeckFolded .sbAccount {
    justify-content:center;
    padding-left:0;
    padding-right:0;
    gap:0;
}
.sidebarDeckFolded .sidebarInner {
    padding-left:8px;
    padding-right:8px;
}
.sidebarDeckFolded .sbModeToggle {
    flex-direction:column;
    gap:4px;
}
/* 応急処置: 折り畳み時にメニューが縦に収まらず切れる問題を緩和。
   下部(投稿/モード/アカウント)をコンパクトにし、メニュー領域(sbScroll)の可視範囲を確保。
   本格対応(ペンのみ表示・リアルタイムのボタン化等)はサイドメニュー刷新(S1)で行う。 */
.sidebarDeckFolded .sbBottom {
    gap:4px;
    padding-top:8px;
    margin-top:4px;
}
.sidebarDeckFolded .sbPostBtn {
    height:44px;
}
.sidebarDeckFolded .sbScroll {
    overflow-y:auto;
}
.sidebarBanner {
    position:absolute;
    inset:0;
    z-index:0;
    overflow:hidden;
    &::after {
        content:'';
        position:absolute;
        inset:0;
        background:var(--MI_THEME-navBg);
        opacity:.75;
        backdrop-filter:blur(20px);
        -webkit-backdrop-filter:blur(20px);
    }
}
.sidebarBannerImg {
    width:100%;
    height:100%;
    object-fit:cover;
    filter:blur(16px) saturate(1.2);
    transform:scale(1.1);
}
.sidebarInner {
    display:flex;
    flex-direction:column;
    height:100%;
    padding:16px 12px;
    box-sizing:border-box;
    overflow:hidden;
    position:relative;
    z-index:1;
}
.sbScrollWrap {
    /* 旗鯖fork: スクロール領域を内包し、上下のフェードを重ねる枠 */
    position:relative;
    flex:1;
    min-height:0;
    display:flex;
    flex-direction:column;
}
.sbScroll {
    /* 旗鯖fork: メニュー群だけをスクロールさせる領域。下部の投稿/アカウントは外側で固定。 */
    flex:1;
    min-height:0;
    overflow-y:auto;
    overflow-x:hidden;
    /* スクロールバーは非表示にし、代わりにフェードで続きを示す */
    scrollbar-width:none;
    -ms-overflow-style:none;
    display:flex;
    flex-direction:column;
	justify-content:flex-start;
	padding-bottom:2px;
	box-sizing:border-box;
}
.sbScroll::-webkit-scrollbar { width:0; height:0; display:none; }
/* 旗鯖fork: 続きがある方向をフェードで示す。以前は navBg 色のグラデーションを重ねていたが、
   サイドバーがすりガラス背景(バナーぼかし)の時に不透明な帯が浮いて目立っていた。
   代わりに mask-image でスクロール内容そのものを端で徐々に透明にする。背景色に依存せず、
   メニュー項目が端で自然に薄くなって「続きがある」と伝わる。 */
.sbScroll {
    transition: mask-image .2s, -webkit-mask-image .2s;
}
.fadeTop .sbScroll {
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 12px);
    mask-image: linear-gradient(to bottom, transparent 0, #000 12px);
}
.fadeBottom .sbScroll {
    -webkit-mask-image: linear-gradient(to top, transparent 0, #000 12px);
    mask-image: linear-gradient(to top, transparent 0, #000 12px);
}
.fadeTop.fadeBottom .sbScroll {
    -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%);
    mask-image: linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%);
}
.sbLogoRow {
    position:relative;
    display:flex;
    align-items:center;
    gap:4px;
    margin-bottom:20px;
}
.sbLogo {
    display:flex;
    align-items:center;
    gap:10px;
    padding:8px 10px;
    cursor:pointer;
    border-radius:12px;
    transition:background .2s;
    flex:1;
    min-width:0;
    &:hover { background:var(--MI_THEME-accentedBg); }
}
.sbLogoAction {
    width:34px;
    height:34px;
    border-radius:8px;
    display:flex;
    align-items:center;
    justify-content:center;
    background:transparent;
    border:none;
    color:var(--MI_THEME-navFg);
    opacity:.5;
    cursor:pointer;
    font-size:1.05rem;
    transition:all .2s;
    flex-shrink:0;
    &:hover { opacity:1; background:color-mix(in srgb, var(--MI_THEME-navFg) 8%, transparent); }
}
.sbLogoImg {
    width:28px;
    height:28px;
    border-radius:8px;
    object-fit:cover;
    flex-shrink:0;
}
.sbLogoText {
    font-size:.88rem;
    font-weight:700;
    color:var(--MI_THEME-navFg);
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.sbLogoWrap {
    display:flex;
    flex-direction:column;
    min-width:0;
}
.sbLogoSub {
    font-size:.58rem;
    font-weight:400;
    opacity:.5;
    color:var(--MI_THEME-navFg);
    line-height:1;
    margin-bottom:1px;
}
.sbNav {
    display:flex;
    flex-direction:column;
    gap:2px;
}
.sbScroll > .sbNav:first-child {
    transform:translateY(var(--hss-parallax, 0));
    transition:transform 80ms linear;
}
.sbItem {
    display:flex;
    align-items:center;
    gap:12px;
    padding:10px 12px;
    border-radius:10px;
    border:none;
    background:transparent;
    cursor:pointer;
    font-family:inherit;
    font-size:.9rem;
    font-weight:700; // 旗鯖fork: 組の見出し（hssGroupTitle）と同じ太さ。button は「文字を太くする」を受け継がず 400 になるので、ここで決める
    color:var(--MI_THEME-navFg);
    opacity:.7;
    transition:all .2s ease;
    position:relative;
    &:hover {
        background:color-mix(in srgb, var(--MI_THEME-navFg) 8%, transparent);
        opacity:1;
    }
}
.sbActive {
    background:var(--MI_THEME-accentedBg) !important;
    color:var(--MI_THEME-accent) !important;
    opacity:1 !important;
}
.sbIcon {
    font-size:1.15rem;
    width:22px;
    text-align:center;
    flex-shrink:0;
}
.sbLabel {
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.sbBadge {
    position:absolute;
    top:50%;
    right:10px;
    transform:translateY(-50%);
    min-width:18px;
    height:18px;
    padding:0 5px;
    border-radius:9px;
    background:var(--MI_THEME-indicator, #f44);
    color:#fff;
    font-size:10px;
    font-weight:700;
    line-height:18px;
    text-align:center;
    box-sizing:border-box;
}
/* 旗鯖fork: 外部通知の未読青ドット (サイドメニュー用) */
.sbExtDot {
    position:absolute;
    top:50%;
    right:14px;
    transform:translateY(-50%);
    width:8px;
    height:8px;
    border-radius:50%;
    background:#4a9eff;
}
.sbDot {
    position:absolute;
    top:50%;
    right:14px;
    transform:translateY(-50%);
    width:8px;
    height:8px;
    border-radius:50%;
    background:var(--MI_THEME-accent, #4c93e2);
    box-shadow:0 0 0 2px var(--MI_THEME-panel, #fff);
}
.sbNotifDot {
    position:absolute;
    top:50%;
    right:14px;
    transform:translateY(-50%);
    width:8px;
    height:8px;
    border-radius:50%;
    background:var(--MI_THEME-indicator, #f44);
    box-shadow:0 0 0 2px var(--MI_THEME-panel, #fff);
}
.sbGroupLabel {
    font-size:11px;
    font-weight:600;
    opacity:0.5;
    padding:4px 12px 2px;
    margin-top:8px;
    letter-spacing:0.04em;
    user-select:none;
}
.sbGroupLabel:first-child {
    margin-top:0;
}
/* HataSideStudio: 拡大時の自由配置。グループ内のウィジェットは必ず全幅を占有し、
   回転したボタンは上下の予約領域内で描画して隣の項目へ重ならない。 */
.hssGroup {
    min-width:0;
    padding:8px;
    margin:3px 0;
    border:var(--hss-border-width, 1px) var(--hss-border-style, solid) var(--hss-border, var(--MI_THEME-divider));
    border-radius:14px;
    background:var(--hss-bg, transparent);
	overflow:visible;
}
.hssRoot[data-hss-mode="expanded"] {
    display:grid;
    grid-template-columns:repeat(var(--hss-normal-columns, 1), minmax(0, 1fr));
    align-items:start;
	gap:4px;
	align-content:start;
}
.hssRoot[data-hss-mode="expanded"] .hssGroup,
.hssRoot[data-hss-mode="expanded"] .hssWidget {
    grid-column:1 / -1;
}
.hssMobileRoot {
	width:100%;
	min-width:0;
	padding:0 8px 8px;
	box-sizing:border-box;
}
.hssRoot[data-hss-mode="collapsed"] {
    display:flex;
    flex-direction:column;
    align-items:center;
}
.hssGroupTitle {
    padding:1px 5px 7px;
    color:var(--hss-fg, var(--MI_THEME-navFg));
    font-size:11px;
    font-weight:700;
    opacity:.62;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.hssGroupGrid {
    display:grid;
    grid-template-columns:repeat(var(--hss-columns, 1), minmax(0, 1fr));
	gap:4px;
    min-width:0;
}
.hssGroup[data-hss-masonry="on"] .hssGroupGrid {
    display:block;
    column-count:var(--hss-columns, 1);
	column-gap:4px;
}
.hssGroup[data-hss-masonry="on"] .hssItemSlot,
.hssGroup[data-hss-masonry="on"] .hssWidget {
	display:grid;
	width:100%;
	margin:0 0 4px;
	break-inside:avoid;
}
.hssGroup[data-hss-masonry="on"] .hssWidget {
	column-span:all;
}
.hssItemSlot {
	min-width:0;
	box-sizing:border-box;
	display:grid;
	align-items:stretch;
	padding:var(--hss-rotation-space, 1px) 1px;
	overflow:visible;
}
.hssItemSlot[data-hss-shape="circle"] { place-items:center; }
.hssButton {
	width:100%;
	min-width:0;
	min-height:40px;
	box-sizing:border-box;
    color:var(--hss-fg, var(--MI_THEME-navFg));
    border:var(--hss-border-width, 1px) var(--hss-border-style, solid) var(--hss-border, transparent);
	background:var(--hss-bg, transparent);
	transform:rotate(var(--hss-rotation, 0deg));
	transform-origin:center;
	margin:0;
	overflow:visible;
	font-size:.9rem;
}
.hssGroupGrid[data-hss-columns="2"] .hssButton,
.hssGroupGrid[data-hss-columns="3"] .hssButton {
    flex-direction:column;
    justify-content:center;
    gap:4px;
    padding:8px 4px;
    text-align:center;
}
.hssGroupGrid[data-hss-columns="2"] .sbLabel,
.hssGroupGrid[data-hss-columns="3"] .sbLabel {
    width:100%;
	justify-content:center;
	font-size:12px;
	line-height:1.25;
}
.hssButton[data-hss-shape="circle"] {
	justify-self:center;
	width:44px;
	min-width:44px;
	height:44px;
	min-height:44px;
	margin-inline:auto;
	padding:7px;
	border-radius:50%;
	aspect-ratio:auto;
	justify-content:center;
}
.hssButton[data-hss-shape="circle"] .sbLabel,
.hssButton[data-hss-shape="circle"] .hssButtonLines { display:none; }
.hssButton[data-hss-shape="circle"][data-hss-size="small"] { width:36px;min-width:36px;height:36px;min-height:36px; }
.hssButton[data-hss-shape="circle"][data-hss-size="large"] { display:flex;width:54px;min-width:54px;height:54px;min-height:54px; }
.hssButton[data-hss-shape="pill"] { width:calc(100% - 4px);margin-inline:2px;border-radius:999px; }
.hssButton[data-hss-size="small"] { min-height:34px; padding-block:6px; font-size:.78rem; }
.hssButton[data-hss-size="large"] {
	display:grid;
	grid-template-columns:minmax(0, 1fr);
	grid-auto-rows:auto;
	align-items:start;
	justify-items:stretch;
	gap:4px;
	min-height:98px;
	padding:11px 12px;
	font-size:.95rem;
	line-height:1.35;
	text-align:left;
}
.hssButton[data-hss-shape="circle"][data-hss-size="large"] {
	display:flex;
	grid-template-columns:none;
	grid-template-rows:none;
	min-height:54px;
	padding:7px;
}
.hssButton[data-hss-size="large"] .sbIcon { grid-column:1;grid-row:auto;width:auto;text-align:left;font-size:1.25rem; }
.hssButton[data-hss-size="large"] .sbLabel { grid-column:1;display:block;width:100%;min-width:0;font-size:.95rem;font-weight:700;line-height:1.3;text-align:left;white-space:normal;overflow-wrap:anywhere; }
.hssButton[data-menu-id="earthquake"] .sbLabel {
	white-space:normal;
	overflow-wrap:anywhere;
	text-overflow:clip;
	overflow:visible;
	letter-spacing:-.04em;
	font-size:11px;
}
.hssGroupGrid[data-hss-columns="3"] .hssButton[data-menu-id="earthquake"] .sbLabel { font-size:9px; }
.hssButtonLines {
	grid-column:1;
	display:grid;
	gap:2px;
    min-width:0;
	max-height:none;
	overflow:visible;
    line-height:1.35;
	font-size:12.5px;
    font-weight:400;
	opacity:.72;
	text-align:left;
	writing-mode:horizontal-tb;
}
.hssButtonLines > span {
	min-width:0;
	white-space:normal;
	word-break:normal;
	overflow-wrap:break-word;
}
.hssButtonSignals {
	grid-column:1 / -1;
	display:flex;
	flex-wrap:wrap;
	gap:3px;
	min-width:0;
	margin-top:6px;
}
.hssButtonSignals > button {
	min-width:0;
	padding:2px 6px;
	border:0;
	border-radius:999px;
	background:color-mix(in srgb, currentColor 10%, transparent);
	color:inherit;
	cursor:pointer;
	font:inherit;
	font-size:9px;
	font-weight:650;
	line-height:1.35;
	overflow:hidden;
	text-overflow:ellipsis;
	white-space:nowrap;
}
.hssButtonSignals > button:hover,.hssButtonSignals > button:focus-visible { background:color-mix(in srgb, currentColor 20%, transparent);outline:1px solid currentColor; }
.hssSearchButton {
	display:grid !important;
	grid-template-columns:20px minmax(0, 1fr) 28px !important;
	grid-template-rows:1fr !important;
	gap:6px !important;
	min-height:52px !important;
	padding:7px 7px 7px 10px !important;
	border-radius:14px;
	opacity:1;
}
.hssSearchButton > input {
	min-width:0;
	width:100%;
	padding:7px 8px;
	border:0;
	outline:0;
	border-radius:9px;
	background:color-mix(in srgb, var(--MI_THEME-panel) 78%, transparent);
	color:var(--hss-fg, var(--MI_THEME-navFg));
	font:inherit;
	font-size:11px;
}
.hssSearchButton > input::placeholder { color:currentColor; opacity:.52; }
.hssSearchButton > button {
	display:grid;
	place-items:center;
	width:28px;
	height:28px;
	padding:0;
	border:0;
	border-radius:9px;
	background:var(--MI_THEME-accent);
	color:var(--MI_THEME-fgOnAccent);
	cursor:pointer;
}
.hssWidget {
	grid-column:1 / -1;
	display:block;
	width:100%;
	min-width:0;
	height:auto;
	/* minHeight は native widget の内容領域に対する保証値。外枠の
	   padding と border を加え、内容がそれ以上なら自然に伸ばす。 */
	min-height:calc(var(--hss-widget-min-height, 72px) + 10px);
	box-sizing:border-box;
	padding:4px;
	color:var(--hss-fg, var(--MI_THEME-navFg));
    border:var(--hss-border-width, 1px) var(--hss-border-style, solid) var(--hss-border, var(--MI_THEME-divider));
    border-radius:13px;
	background:var(--hss-bg, var(--MI_THEME-panel));
	overflow:clip;
	text-align:left;
}
.hssWidget > * { width:100%; min-width:0; }
.hssWidgetFrame { width:100%;height:auto;min-width:0;min-height:var(--hss-widget-min-height,72px);box-sizing:border-box;overflow:visible;overscroll-behavior:auto;touch-action:auto; }
.hssWidgetFrame > * { width:100%;min-width:0;box-sizing:border-box; }
.hssWidget[data-hss-kind="announcements"] .hssWidgetFrame { display:grid;place-items:center;text-align:center;overflow:clip; }
.hssWidget[data-hss-kind="announcements"] .hssWidgetFallback { justify-content:center;text-align:center; }
.hssWidget[data-hss-kind="postForm"] .hssWidgetFrame { overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;touch-action:pan-x;scroll-behavior:smooth;scrollbar-width:thin; }
.hssWidget[data-hss-kind="postForm"] :global(.mkw-post-form) { width:max(100%,260px)!important;min-width:260px!important;box-sizing:border-box; }
.hssWidget[data-hss-kind="postForm"] :global(.mkw-post-form footer) { display:block!important;width:100%!important;max-width:none!important;overflow-x:auto!important;overflow-y:hidden!important;overscroll-behavior-x:contain;touch-action:pan-x;padding-inline:8px!important;box-sizing:border-box;scrollbar-width:thin; }
.hssWidget[data-hss-kind="postForm"] :global(.mkw-post-form footer > div) { display:flex!important;flex-wrap:nowrap!important;width:max-content!important;min-width:100%!important;max-width:none!important;overflow:visible!important; }
.hssWidget[data-hss-kind="postForm"] :global(.mkw-post-form footer > div > button) { flex:0 0 38px!important;width:38px!important;min-width:38px!important;height:40px!important; }
.hssWidget[data-hss-kind="digitalClock"] .hssWidgetFrame,
.hssWidget[data-hss-kind="clock"] .hssWidgetFrame,
.hssWidget[data-hss-kind="rssTicker"] .hssWidgetFrame,
.hssWidget[data-hss-kind="onlineUsers"] .hssWidgetFrame { display:grid;place-items:center;overflow:clip; }
.hssWidget[data-hss-kind="digitalClock"] :global([data-testid="mkw-digitalClock"]),
.hssWidget[data-hss-kind="clock"] :global([data-testid="mkw-clock"]),
.hssWidget[data-hss-kind="onlineUsers"] :global([data-testid="mkw-onlineUsers"]) { display:grid!important;place-items:center!important;width:100%!important;height:100%!important;min-height:0!important;padding-block:0!important;box-sizing:border-box; }
.hssWidget[data-hss-kind="digitalClock"] :global([data-testid="mkw-digitalClock"]) { padding-block:0!important; }
.hssWidget[data-hss-kind="clock"] :global([data-testid="mkw-clock"]) { opacity:1!important;filter:none!important; }
.hssWidget[data-hss-kind="rssTicker"] :global(.mkw-rss-ticker) { width:100%!important;min-height:0!important;margin:auto 0; }
.hssWidget[data-hss-kind="rss"] :global(.mkw-rss),
.hssWidget[data-hss-kind="trends"] :global(.mkw-trends) { width:100%!important;min-height:0!important; }
.hssWidget[data-hss-kind="rss"] :global(.mkw-rss a) { padding:5px 9px!important;font-size:.8rem; }
.hssWidget[data-hss-kind="trends"] :global(.wbrkwala),
.hssWidget[data-hss-kind="federation"] :global(.wbrkwalb) { height:auto!important;max-height:none!important;overflow:visible!important; }
.hssWidget[data-hss-kind="trends"] :global(.tags > div) { min-height:0!important;padding:7px 9px!important; }
.hssWidget[data-hss-kind="federation"] :global(.instances > .instance) { min-height:0!important;padding:7px 9px!important; }
.hssWidget[data-hss-kind="trends"][data-hss-size="small"] :global(.tags > div:nth-child(n+2)),
.hssWidget[data-hss-kind="federation"][data-hss-size="small"] :global(.instances > .instance:nth-child(n+2)),
.hssWidget[data-hss-kind="trends"][data-hss-size="normal"] :global(.tags > div:nth-child(n+3)),
.hssWidget[data-hss-kind="federation"][data-hss-size="normal"] :global(.instances > .instance:nth-child(n+3)),
.hssWidget[data-hss-kind="trends"][data-hss-size="large"] :global(.tags > div:nth-child(n+4)),
.hssWidget[data-hss-kind="federation"][data-hss-size="large"] :global(.instances > .instance:nth-child(n+4)) { display:none!important; }
.hssWidget[data-hss-kind="notifications"] :global(.mkw-notifications),
.hssWidget[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications),
.hssWidget[data-hss-kind="timeline"] :global(.mkw-timeline) { width:100%!important;height:auto!important;min-height:var(--hss-widget-min-height,112px)!important;box-sizing:border-box;overflow:clip!important; }
.hssWidget[data-hss-kind="notifications"] :global(.mkw-notifications > div:last-child),
.hssWidget[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications > div:last-child),
.hssWidget[data-hss-kind="timeline"] :global(.mkw-timeline > div:last-child) { overflow:visible!important; }
.hssWidget[data-hss-kind="notifications"] :global(.mkw-notifications > div:last-child > div > div > div > button),
.hssWidget[data-hss-kind="timeline"] :global(.mkw-timeline > div:last-child > div > div > div > button) { display:none!important; }
.hssWidget[data-hss-kind="notifications"][data-hss-size="small"] :global([data-scroll-anchor]:nth-child(n+2)),
.hssWidget[data-hss-kind="timeline"][data-hss-size="small"] :global([data-scroll-anchor]:nth-child(n+2)),
.hssWidget[data-hss-kind="notifications"][data-hss-size="normal"] :global([data-scroll-anchor]:nth-child(n+3)),
.hssWidget[data-hss-kind="timeline"][data-hss-size="normal"] :global([data-scroll-anchor]:nth-child(n+3)),
.hssWidget[data-hss-kind="notifications"][data-hss-size="large"] :global([data-scroll-anchor]:nth-child(n+4)),
.hssWidget[data-hss-kind="timeline"][data-hss-size="large"] :global([data-scroll-anchor]:nth-child(n+4)) { display:none!important; }
.hssWidget[data-hss-kind="externalNotifications"][data-hss-size="small"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+2)),
.hssWidget[data-hss-kind="externalNotifications"][data-hss-size="normal"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+3)),
.hssWidget[data-hss-kind="externalNotifications"][data-hss-size="large"] :global(.mkw-externalNotifications > div:last-child > div > div > div:nth-child(n+4)) { display:none!important; }
.hssWidget[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications),
.hssWidget[data-hss-kind="notifications"] :global(.mkw-notifications) { width:100%!important; }
.hssWidget[data-hss-kind="externalNotifications"] :global(.mkw-externalNotifications) div:has(> .ti-plug-connected-x) { display:flex!important;flex-direction:column;align-items:center;justify-content:center;min-height:var(--hss-widget-min-height,88px)!important;padding:4px 8px!important;box-sizing:border-box;overflow:clip!important;text-align:center; }
.hssWidget[data-hss-kind="photos"][data-hss-size="small"] :global(.mkw-photos [style*="background-image"]:nth-child(n+4)),
.hssWidget[data-hss-kind="photos"][data-hss-size="normal"] :global(.mkw-photos [style*="background-image"]:nth-child(n+7)) { display:none!important; }
.hssWidget[data-hss-kind="userList"][data-hss-size="small"] :global(.mkw-userList .users > .user:nth-child(n+5)),
.hssWidget[data-hss-kind="userList"][data-hss-size="normal"] :global(.mkw-userList .users > .user:nth-child(n+9)),
.hssWidget[data-hss-kind="userList"][data-hss-size="large"] :global(.mkw-userList .users > .user:nth-child(n+13)) { display:none!important; }
.hssWidget[data-hss-kind="chat"][data-hss-size="small"] :global(.mkw-chat ._gaps_s > a:nth-child(n+2)),
.hssWidget[data-hss-kind="chat"][data-hss-size="normal"] :global(.mkw-chat ._gaps_s > a:nth-child(n+3)),
.hssWidget[data-hss-kind="chat"][data-hss-size="large"] :global(.mkw-chat ._gaps_s > a:nth-child(n+4)) { display:none!important; }
.hssWidget[data-hss-kind="birthdayFollowings"][data-hss-size="small"] :global(.mkw-bdayfollowings a:nth-child(n+7)),
.hssWidget[data-hss-kind="birthdayFollowings"][data-hss-size="normal"] :global(.mkw-bdayfollowings a:nth-child(n+13)) { display:none!important; }
.hssWidget[data-hss-kind="instanceCloud"] :global(.mkw-instance-cloud canvas) { width:100%!important;height:var(--hss-widget-min-height,128px)!important;max-height:var(--hss-widget-min-height,128px)!important; }
.hssWidget[data-hss-kind="profile"] .hssWidgetFrame,
.hssWidget[data-hss-kind="profile"] .hssWidgetFrame > *,
.hssWidget[data-hss-kind="profile"] .hssWidgetFrame > * > * { width:100%!important;max-width:none!important;box-sizing:border-box; }
.hssWidget[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"]) { width:100%!important;min-width:0!important;contain:layout paint;font-variant-numeric:tabular-nums; }
.hssWidget[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"]) * { min-width:0!important;max-width:100%;box-sizing:border-box;font-variant-numeric:tabular-nums; }
.hssWidget[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"] > div) { width:100%!important;overflow:hidden; }
.hssWidget[data-hss-kind="serverMetric"] :global([data-testid="mkw-serverMetric"] svg) { max-width:100%!important;height:auto!important; }
.hssWidget[data-hss-kind="aichan"] .hssWidgetFrame { position:relative;height:var(--hss-widget-min-height,168px);min-height:var(--hss-widget-min-height,168px);overflow:hidden; }
.hssWidget[data-hss-kind="aichan"] .hssWidgetFrame > * { position:relative;height:var(--hss-widget-min-height,168px)!important;overflow:hidden!important; }
.hssWidget[data-hss-kind="aichan"] .hssWidgetFrame iframe { position:absolute;top:0;left:50%;width:300px!important;height:350px!important;max-width:none!important;transform:translateX(-50%) scale(var(--hss-aichan-scale,1));transform-origin:top center; }
.hssWidget[data-hss-kind="mascot"][data-hss-size="small"] .hssWidgetFrame > *,
.hssWidget[data-hss-kind="dice"][data-hss-size="small"] .hssWidgetFrame > * { width:125%!important;transform:scale(.8);transform-origin:top left; }
.hssWidget[data-hss-kind="mascot"][data-hss-size="normal"] .hssWidgetFrame > *,
.hssWidget[data-hss-kind="dice"][data-hss-size="normal"] .hssWidgetFrame > * { width:111.12%!important;transform:scale(.9);transform-origin:top left; }
.hssWidget[data-hss-shape="circle"] { justify-self:center;width:100%;min-width:0;height:var(--hss-widget-min-height, 72px);min-height:0;margin-inline:auto;border-radius:50%;aspect-ratio:1; }
.hssWidget[data-hss-shape="circle"] > * { height:100%; overflow:hidden; border-radius:50%; }
.hssWidget[data-hss-shape="pill"] { width:calc(100% - 4px);max-width:calc(100% - 4px);margin-inline:2px;border-radius:999px; }
.hssWidgetFallback {
	display:flex;
	align-items:center;
	gap:9px;
	width:100%;
	min-width:0;
	min-height:54px;
	padding:7px 8px;
	border:0;
	border-radius:inherit;
	background:transparent;
	color:inherit;
	text-align:left;
	cursor:pointer;
}
.hssWidgetFallback > i { flex:0 0 auto; font-size:22px; }
.hssWidgetFallback > span { display:grid; min-width:0; }
.hssWidgetFallback b,
.hssWidgetFallback small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hssWidgetFallback small { font-size:9px; opacity:.62; }
/* 縮小時専用: 内幅48pxへ左右2pxずつ余白を残し、太い枠線も切らずに縦一列へ収める。 */
.hssCollapsedItem {
    flex:0 0 44px;
    // Let v-show's inline display:none hide unavailable items without losing their saved position.
    display:flex;
    align-items:center;
    justify-content:center;
    width:calc(100% - 4px);
    max-width:44px;
    height:44px;
    min-width:0;
    min-height:44px;
    margin:0 2px;
    padding:0 !important;
    gap:0 !important;
    box-sizing:border-box;
    color:var(--hss-fg, var(--MI_THEME-navFg));
    border:var(--hss-border-width, 1px) var(--hss-border-style, solid) var(--hss-border, transparent);
    background:var(--hss-bg, transparent);
    background-clip:padding-box;
    transform:none !important;
    overflow:visible;
}
.hssCollapsedItem[data-hss-shape="circle"] { border-radius:50%; }
.hssCollapsedItem[data-hss-shape="pill"] { border-radius:999px; height:40px; min-height:40px; flex-basis:40px; }
.sbDivider {
    height:1px;
    background:var(--MI_THEME-divider);
    margin:10px 8px;
}
.sbSpacer {
    flex:1;
}
.sbBottom {
    display:flex;
    flex-direction:column;
    gap:8px;
    padding-top:12px;
    border-top:1px solid var(--MI_THEME-divider);
    margin-top:8px;
    flex-shrink:0;
}
.sbPostBtn {
    display:flex;
    align-items:center;
    justify-content:center;
    gap:8px;
    padding:11px 0;
    border:none;
    border-radius:999px;
    background:linear-gradient(135deg, var(--MI_THEME-accent), hsl(from var(--MI_THEME-accent) h s calc(l + 5)));
    color:var(--MI_THEME-fgOnAccent, #fff);
    font-family:inherit;
    font-size:.88rem;
    font-weight:700;
    cursor:pointer;
    transition:all .2s;
    &:hover { filter:brightness(1.1); transform:translateY(-1px); box-shadow:0 4px 16px rgba(0,0,0,.15); }
    &:active { transform:scale(.97); }
}
/* 旗鯖fork: デッキUI時のリロードボタン(ノートボタンの上に固定) */
.sbReloadBtn {
    display:flex;
    align-items:center;
    justify-content:center;
    padding:9px 0;
    margin-bottom:8px;
    border:1px solid var(--MI_THEME-divider);
    border-radius:999px;
    background:var(--MI_THEME-panel);
    color:var(--MI_THEME-fg);
    font-size:1.05rem;
    cursor:pointer;
    transition:all .2s;
    &:hover { background:var(--MI_THEME-buttonHoverBg); transform:translateY(-1px); }
    &:active { transform:scale(.97); }
}
.sbBottomRow {
    display:flex;
    align-items:center;
    gap:6px;
}
.sbBottomIcon {
    width:36px;
    height:36px;
    border-radius:8px;
    display:flex;
    align-items:center;
    justify-content:center;
    background:transparent;
    border:none;
    color:var(--MI_THEME-navFg);
    opacity:.5;
    cursor:pointer;
    font-size:1.05rem;
    transition:all .2s;
    flex-shrink:0;
    &:hover { opacity:1; background:color-mix(in srgb, var(--MI_THEME-navFg) 8%, transparent); }
}
/* 旗鯖fork: デッキモード切替トグル */
/* 旗鯖fork(タスク6): 縮小表示時にサーバーアイコン下に出す拡大ボタン[＞] */
.sbExpandBtn {
    display:flex;
    align-items:center;
    justify-content:center;
    width:40px;
    height:32px;
    margin:0 auto 12px;
    border-radius:8px;
    border:none;
    background:color-mix(in srgb, var(--MI_THEME-navFg) 8%, transparent);
    color: var(--MI_THEME-navFg);
    cursor:pointer;
    opacity:.7;
    transition:all .2s;
}
.sbExpandBtn:hover { opacity:1; background:color-mix(in srgb, var(--MI_THEME-navFg) 16%, transparent); }
.sbModeToggle {
    position: relative;
    display:flex;
    gap:2px;
    padding:3px;
    margin-bottom:8px;
    border-radius:999px;
    background:color-mix(in srgb, var(--MI_THEME-accent) 8%, transparent);
}
.sbModeBtn {
    flex:1;
    padding:6px 0;
    border:none;
    border-radius:999px;
    background:none;
    color:var(--MI_THEME-fg);
    opacity:.55;
    cursor:pointer;
    font-size:1em;
    transition:background .15s, opacity .15s;
    &:hover { opacity:.85; }
}
.sbModeActive {
    background:var(--MI_THEME-accent);
    color:var(--MI_THEME-fgOnAccent);
    opacity:1;
    &:hover { opacity:1; }
}
/* 旗鯖fork: デッキモード表示領域 */
.deckArea {
    height:100%;
    position:relative;
}
/* 旗鯖fork: デッキ背景のヘッダー画像ぼかし */
.deckBanner {
    position:absolute;
    inset:0;
    z-index:0;
    overflow:hidden;
    &::after {
        content:'';
        position:absolute;
        inset:0;
        background:color-mix(in srgb, var(--MI_THEME-bg) 78%, transparent);
    }
}
.deckBannerImg {
    width:100%;
    height:100%;
    object-fit:cover;
    filter:blur(20px) saturate(1.2);
    transform:scale(1.1);
}
/* 背景はmainColumn全体に敷き、チャーム領域まで途切れず覆う。
   後続のmainColumnInnerより奥で、スクロールには追従させない。 */
.timelineBanner, .desktopBanner {
    position:absolute;
    inset:0;
    z-index:0;
    overflow:hidden;
    &::after {
        content:'';
        position:absolute;
        inset:0;
        background:color-mix(in srgb, var(--MI_THEME-bg) 78%, transparent);
    }
}
.desktopBanner {
    z-index:-1;
    pointer-events:none;
}
.timelineBannerImg {
    width:100%;
    height:100%;
    object-fit:cover;
    filter:blur(20px) saturate(1.2);
    transform:scale(1.1);
}
.deckAreaInner {
    position:relative;
    z-index:1;
    height:100%;
}
/* 旗鯖fork: macの履歴スワイプ(横オーバースクロール)による「戻る」誤発火を抑止 */
/* .root/.content だけでは Mac PWA のトラックパッド横スワイプ(履歴ナビ)が止まらないため、
   html/body にもグローバルに overscroll-behavior-x:none を効かせる。 */
:global(html), :global(body) {
    overscroll-behavior-x: none;
}
.root {
    overscroll-behavior-x:none;
}
.content {
    overscroll-behavior-x:none;
}

.sbAccount {
    flex:1;
    min-width:0;
    display:flex;
    align-items:center;
    gap:8px;
    padding:6px 8px;
    border-radius:8px;
    border:none;
    background:transparent;
    cursor:pointer;
    font-family:inherit;
    transition:background .2s;
    &:hover { background:color-mix(in srgb, var(--MI_THEME-navFg) 8%, transparent); }
}
.sbAvatarImg {
    width:28px;
    height:28px;
    border-radius:999px;
    object-fit:cover;
    flex-shrink:0;
}
.sbUsername {
    font-size:.78rem;
    color:var(--MI_THEME-navFg);
    opacity:.6;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
// リアルタイムモード用インラインスイッチ
.sbOnOff {
    margin-left:auto;
    flex-shrink:0;
    padding:2px 9px;
    border-radius:999px;
    font-size:.72em;
    font-weight:700;
    background:color-mix(in srgb, var(--MI_THEME-navFg) 14%, transparent);
    color:var(--MI_THEME-navFg);
    opacity:.6;
    transition:background .2s, color .2s, opacity .2s;
}
.sbOnOffOn {
    background:var(--MI_THEME-accent);
    color:var(--MI_THEME-fgOnAccent);
    opacity:1;
}
.sbToggle {
    margin-left:auto;
    width:32px;
    height:18px;
    border-radius:9px;
    background:color-mix(in srgb, var(--MI_THEME-navFg) 15%, transparent);
    position:relative;
    flex-shrink:0;
    transition:background .25s;
    &::after {
        content:'';
        position:absolute;
        top:2px;
        left:2px;
        width:14px;
        height:14px;
        border-radius:50%;
        background:color-mix(in srgb, var(--MI_THEME-navFg) 50%, transparent);
        transition:all .25s cubic-bezier(.34,1.56,.64,1);
    }
}
.sbToggleOn {
    background:color-mix(in srgb, var(--MI_THEME-accent) 40%, transparent);
    &::after {
        left:16px;
        background:var(--MI_THEME-accent);
    }
}
.mainColumn {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    height:var(--MI-viewport-height, 100dvh);
    position:relative;
    overflow:hidden;
}
// Reserve the lane inside the column so its scrollbar stays beyond the charms.
.root[data-note-charm-lane='on'] > .mainColumn > .mainColumnInner {
    box-sizing:border-box;
    padding-right:var(--note-charm-rail-width);

    > .topBar {
        right:var(--note-charm-rail-width);
    }

    > .content {
        box-sizing:border-box;
        margin-right:calc(-1 * var(--note-charm-rail-width));
        padding-right:var(--note-charm-rail-width);

        // Routed pages own their scrollbar; expand only the outer router chain.
        > .pageContainer {
            margin-right:calc(-1 * var(--note-charm-rail-width));

            > :global(._pageContainer) {
                box-sizing:border-box;
                padding-right:var(--note-charm-rail-width);

                > :global(._pageScrollable), > :global(._pageScrollableReversed) {
                    box-sizing:border-box;
                    margin-right:calc(-1 * var(--note-charm-rail-width));
                    padding-right:var(--note-charm-rail-width);
                }
            }
        }
    }
}
/* 旗鯖fork: 上部メニューモードのナビバー */
.topNav {
    flex-shrink: 0; display: flex; align-items: center; gap: 6px;
    padding: 8px 12px; position: sticky; top: 0; z-index: 50;
    background: color-mix(in srgb, var(--MI_THEME-bg) 72%, transparent);
    backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px);
    border-bottom: 1px solid var(--MI_THEME-divider);
}
.topNavSolid { background: var(--MI_THEME-bg); backdrop-filter: none; -webkit-backdrop-filter: none; }
.topNavScroll {
    flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 4px;
    overflow-x: auto; scrollbar-width: none;
    &::-webkit-scrollbar { display: none; }
}
.topNavItem {
    flex-shrink: 0; position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    min-width: 56px; padding: 5px 10px; border: none; background: transparent; cursor: pointer;
    border-radius: 12px; color: var(--MI_THEME-fg); opacity: .7; transition: background .12s, opacity .12s;
    font-size: .68em; font-weight: 600; white-space: nowrap;
    > i { font-size: 1.5em; }
    &:hover { opacity: 1; background: color-mix(in srgb, var(--MI_THEME-accent) 10%, transparent); }
}
.topNavItemActive { opacity: 1; color: var(--MI_THEME-accent); background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent); }
.topNavLogo {
    flex-shrink: 0; width: 40px; height: 40px; padding: 0; border-radius: 12px; border: none; cursor: pointer; overflow: hidden;
    display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--MI_THEME-accent) 10%, transparent);
    > i { font-size: 1.3em; color: var(--MI_THEME-accent); }
}
.topNavLogoImg { width: 100%; height: 100%; object-fit: cover; }
.topNavDivider { flex-shrink: 0; width: 1px; height: 28px; background: var(--MI_THEME-divider); margin: 0 2px; }
.topNavPost {
    flex-shrink: 0; display: flex; align-items: center; gap: 6px; padding: 8px 16px; border: none; cursor: pointer;
    border-radius: 999px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); font-weight: 700; font-size: .85em;
    &:hover { opacity: .9; }
}
.topNavAvatar { flex-shrink: 0; width: 38px; height: 38px; padding: 0; border: none; background: transparent; cursor: pointer; border-radius: 999px; }
.topNavAvatarImg { width: 38px; height: 38px; }
.topNavDot { position: absolute; top: 4px; right: 10px; width: 7px; height: 7px; border-radius: 999px; background: var(--MI_THEME-accent); }
.topNavDotBlue { position: absolute; top: 4px; right: 10px; width: 7px; height: 7px; border-radius: 999px; background: #4a9eff; }
.mainColumnInner {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    height:var(--MI-viewport-height, 100dvh);
    position:relative;
    overflow:hidden;
}
.announcementsBanner {
    flex-shrink:0;
    min-width:0;
    position:relative;
    z-index:201;
}
.desktopWidgets {
    // タイムラインの切替演出とウィジェットバーの重なり順を分離する。
    isolation:isolate;
    --widget-bar-width:350px;
    width:var(--widget-bar-width);
    flex-shrink:0;
    height:var(--MI-viewport-height, 100dvh);
    box-sizing:border-box;
    overflow:hidden;
    border-left:none;
    background:var(--MI_THEME-bg);
    position:relative;
    transition:width .28s cubic-bezier(.22,1,.36,1);
}
.desktopWidgetsBanner {
    position:absolute;
    inset:0;
    z-index:0;
    overflow:hidden;
    transition:opacity .18s ease;
    &::after {
        content:'';
        position:absolute;
        inset:0;
        background:var(--MI_THEME-bg);
        opacity:.75;
        backdrop-filter:blur(20px);
        -webkit-backdrop-filter:blur(20px);
    }
}
.desktopWidgetsBannerImg {
    width:100%;
    height:100%;
    object-fit:cover;
    filter:blur(16px) saturate(1.2);
    transform:scale(1.1);
}
.desktopWidgetsInner {
    // 内容は元の幅を保ち、バーの右端から開閉する。カードや文字を押し潰さない。
    position:absolute;
    top:0;
    right:0;
    width:var(--widget-bar-width);
    z-index:1;
    height:100%;
    box-sizing:border-box;
    overflow-y:auto;
    padding:16px 12px 0;
    transition:padding .28s cubic-bezier(.22,1,.36,1);
    scrollbar-width:thin;
    scrollbar-color:color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent) transparent;

    /* スクロール末尾の余白を、実体のあるウィジェット領域の margin で確保する。 */
    > div {
        margin-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    }

    /* 旗鯖fork: サーバーメトリクス等のウィジェットでヘッダが sticky 設定されているため、
       スクロール時にタイトルバーだけが分離して動いて見える問題があった。
       ウィジェット領域内では sticky を打ち消して、コンテンツと一緒にスクロールするようにする。 */
    :deep(.mkw-container > header) {
        position: relative !important;
        top: auto !important;
    }

    // ウィジェットカード間のスタイル
    :deep(.mkw-container) {
        border-radius:14px !important;
        border:none !important;
        background:var(--MI_THEME-panel) !important;
        box-shadow:0 2px 12px rgba(0,0,0,.06);
        margin-bottom:12px !important;
        overflow:hidden;
        transition:box-shadow .3s ease;
    }
    :deep(.mkw-container > header) { border-radius:14px 14px 0 0; }
    :deep(.mkw-container > div) { border-top:none !important; }
    :deep(._panel) {
        border-radius:14px !important;
        border:none !important;
        background:var(--MI_THEME-panel) !important;
        box-shadow:0 2px 12px rgba(0,0,0,.06);
        transition:box-shadow .3s ease;
    }
}

// ===== トップバー（ピル型、スクロール連動） =====
.topBar {
    container:hataskey-navbar / inline-size;
    position:fixed; top:calc(var(--simple-announcements-height, 0px) + var(--MI-fixed-top-inset, 0px)); left:0; right:0; z-index:200;
    display:flex; justify-content:center; align-items:flex-start; gap:6px;
    padding:calc(10px + env(safe-area-inset-top,0px)) 16px 8px;
	box-sizing:border-box; min-width:0;
    pointer-events:none;
    transition: transform .35s cubic-bezier(.22,1,.36,1), opacity .3s ease;
    transform: translateY(0); opacity: 1;
}
.desktopLayout .topBar {
    position:absolute;
    top:var(--simple-announcements-height, 0px);
    left:0; right:0;
}
.topBar[data-hidden='true'] {
    transform: translateY(calc(-100% - 20px));
    opacity: 0;
    transition: transform .25s cubic-bezier(.55,.06,.68,.19), opacity .2s ease;
}
.topNavStack {
    position:relative; display:flex; flex-direction:column; align-items:center; gap:7px;
	width:max-content; min-width:0; max-width:min(680px,100%); flex:0 1 auto; pointer-events:none;
}
.topNavStack[data-navbar-notice='emojiAdded'] { width:min(640px,100%); }
.topNavStack[data-navbar-notice='emojiAdded'] .topPillFrame,
.topNavStack[data-navbar-notice='emojiAdded'] .topPill { width:100%; }
.topNavStack[data-navbar-notice='noteAction'] { width:min(510px,100%); }
.topNavStack[data-navbar-notice='noteAction'] .topPillFrame,
.topNavStack[data-navbar-notice='noteAction'] .topPill { width:100%; }

// ナビの内容のクリップを保ち、通知のぼかした縁取りだけを背面へ広げる。
.topPillFrame {
    --hata-toast-leave-offset:-10px;
    position:relative; isolation:isolate; border-radius:24px;
    width:max-content; max-width:100%; min-width:0;
}
.topPillFrame > svg[data-integrated='true'] {
    overflow:visible; z-index:-1;
    stroke-width:40; stroke-linecap:round;
    filter:blur(14px); opacity:.55;
}
// Like HyNav, keep the native glow alive after the shared card has left.
.topPillFrame > svg[data-integrated='true']:not([data-emoji-vote-outline]) { display:none; }
.notificationBloom {
    position:absolute; inset:0; border-radius:inherit; z-index:-1; pointer-events:none;
    opacity:1; transition:opacity .55s cubic-bezier(.4,0,.2,1);
}
.notificationBloom > svg {
    overflow:visible; stroke-width:40; stroke-linecap:round;
    filter:blur(14px); opacity:.55; transition:filter .55s ease;
}
.notificationBloom[data-leaving='true'] { opacity:0; }
.notificationBloom[data-leaving='true'] > svg { filter:blur(20px); }
.topNavStack[data-notification-sizing='true'] .topPillFrame,
.topNavStack[data-notification-sizing='true'] .topPill { width:100%; }
// Reuse the notification's blurred outer SVG path; keep it mounted while the
// vote and its width collapse so the light fades along the changing outline.
.topPillFrame > svg[data-emoji-vote-outline='true'] {
    opacity:0; transition:opacity .48s cubic-bezier(.22,1,.36,1);
}
.topPillFrame[data-emoji-celebrating='true'][data-emoji-leaving='false'] > svg[data-emoji-vote-outline='true'] { opacity:.55; }
.topBar[data-emoji-vote='true'] .topNavStack { transition:width .48s cubic-bezier(.22,1,.36,1); }
.topBar[data-emoji-vote='true'] .topPillFrame { width:100%; }
.punchNavbarTarget {
    width:100%; min-width:0;
}
.emojiVoteNavbarViewport {
    order:2; width:100%; min-width:0; max-height:0; overflow:hidden;
}
.emojiVoteNavbarViewport[data-active='true'] {
    max-height:min(420px,max(96px,calc(var(--MI-viewport-height, 100dvh) - var(--simple-announcements-height,0px) - env(safe-area-inset-top,0px) - 160px)));
    overflow-y:auto; overscroll-behavior:contain; scrollbar-width:thin;
}
.topPill {
    position:relative; display:flex; flex-direction:column; align-items:center;
    border-radius:24px; width:max-content; max-width:100%; min-width:0; box-sizing:border-box;
    pointer-events:auto; transition:background .3s,box-shadow .3s; overflow:hidden;
}
.topPill[data-notification='true'], .topPill[data-new-notes='true'] { min-width:min(360px,100%); }
.topPill[data-connection='true'] { min-width:min(400px,100%); }
.navbarPullContent {
    display:contents;
}
.navbarPullContent[inert] { pointer-events:none; user-select:none; }
.topNavStack[data-pull-active='true'] { transition:none; }
.topNavStack[data-pull-active='true'] .topPillFrame { width:100%; }
.topNavStack[data-pull-active='true'] .topPill {
    width:100%; min-width:0;
    height:calc(var(--navbar-pull-base-height) + var(--navbar-pull-height,0px));
    background:var(--navbar-pull-base-color); transition:none;
}
.topNavStack[data-pull-active='true'] .topPill::before {
    content:''; position:absolute;
    inset:calc(var(--navbar-pull-surface-top,0px) * var(--navbar-pull-nav-opacity,1)) 0 0;
    background:var(--navbar-pull-surface-color,transparent); pointer-events:none;
}
.topNavStack[data-pull-active='true'] .navbarPullContent {
    position:relative; display:flex; flex-direction:column; align-items:center; flex:none;
    width:100%; max-width:100%; min-width:0; height:var(--navbar-pull-base-height); overflow:hidden;
    opacity:var(--navbar-pull-nav-opacity,1);
    transform:translateY(var(--navbar-pull-shift,0px));
}
.navbarPullPrompt {
    position:absolute; inset:0; display:flex; align-items:center; justify-content:center; gap:10px;
    padding:0 16px; color:var(--navbar-pull-prompt-color,var(--MI_THEME-accent));
    font-size:13px; font-weight:700; line-height:1.5;
    opacity:var(--navbar-pull-prompt-opacity,0); pointer-events:none;
}
.navbarPullSymbol { font-size:19px; transform:rotate(var(--navbar-pull-turn,0deg)); }
.topNavStack[data-pull-phase='refreshing'][data-pull-motion='true'] .navbarPullSymbol { animation:navbarPullSpin 1.6s linear infinite; }
@keyframes navbarPullSpin {
    from { transform:rotate(var(--navbar-pull-turn,0deg)); }
    to { transform:rotate(calc(var(--navbar-pull-turn,0deg) + 360deg)); }
}
@media (prefers-reduced-motion:reduce) {
    .topNavStack[data-pull-phase='refreshing'] .navbarPullSymbol { animation:none; }
}
.topPillNav {
    order:1; display:flex; align-items:center; gap:2px; padding:4px 6px;
    width:max-content; max-width:100%; min-width:0; box-sizing:border-box;
}
// 旗鯖fork: CTL の 2 段目はタブの下に折り返す。ピルの幅は 1 段目で決め（2 段目は contain で幅を押し広げない）、狭すぎるときだけ広げる
.topPillNav[data-concrnt-row='true'] { flex-wrap:wrap; justify-content:center; min-width:min(560px,calc(100vw - 32px)); }
.concrntRow {
    flex:1 0 100%; contain:inline-size; box-sizing:border-box;
    margin:4px -6px -4px; padding:6px 8px;
    border-top:1px solid color-mix(in srgb,var(--MI_THEME-divider) 60%,transparent);
}
.concrntPanel {
    position:absolute; top:calc(100% + 8px); right:0; z-index:3;
    width:min(380px,calc(100vw - 32px)); pointer-events:auto;
}
.concrntMark { position:relative; display:inline-grid; }
.concrntRealtimeDot {
    position:absolute; right:-3px; bottom:-2px; width:7px; height:7px; border-radius:999px;
    background:var(--MI_THEME-warn); box-shadow:0 0 0 2px var(--MI_THEME-panel);
}
.navbarMascot { margin-block:-2px; }
.topPillTabs {
    // 旗鯖fork: 選んだタブのピル（.topTabIndicator）を、この中でタブの後ろに敷く
    position:relative; isolation:isolate;
    display:flex; align-items:center; gap:2px;
    width:max-content; max-width:100%; min-width:0; box-sizing:border-box;
    overflow-x:auto; scrollbar-width:none; -ms-overflow-style:none;
    &::-webkit-scrollbar { display:none; }
}
.notificationViewport {
	order:3; position:relative; width:100%; min-width:0; overflow:hidden;
    transition:height .35s ease;
}
.notificationViewport[data-mobile='true'] { order:0; }
// 旗鯖fork(2026-12-09): 切断の帯。PC は タブ（1）→ 帯（1・DOM の後）→ 新しいノート（2）→ 通知（3）、スマホは 通知（0）→ 帯（0・DOM の後）→ タブ（1）
.connectionStrip { order:1; }
.connectionStrip[data-mobile='true'] { order:0; }

.topBar[data-toast-motion='false'] .notificationViewport,
.topBar[data-toast-motion='false'] .notificationBloom,
.topBar[data-toast-motion='false'] .notificationBloom > svg { transition:none; }
@media (prefers-reduced-motion:reduce) {
    .notificationViewport, .notificationBloom, .notificationBloom > svg { transition:none; }
}

.timelinePicker {
    position:absolute; top:calc(100% + 7px); left:0; z-index:2;
    display:flex; align-items:center; gap:7px; width:100%; max-width:100%; box-sizing:border-box;
    padding:6px; overflow-x:auto; scrollbar-width:none; pointer-events:auto;
    border-radius:9999px; animation:timelinePickerIn .18s ease-out;
    background:color-mix(in srgb,var(--MI_THEME-panel) 88%,transparent);
    box-shadow:0 8px 28px rgba(0,0,0,.18),0 0 0 1px color-mix(in srgb,var(--MI_THEME-fg) 9%,transparent) inset;
    backdrop-filter:blur(24px) saturate(1.35); -webkit-backdrop-filter:blur(24px) saturate(1.35);
    &::-webkit-scrollbar { display:none; }
}
.timelinePickerItem {
    display:flex; align-items:center; gap:6px; flex:0 0 auto; max-width:220px;
    height:34px; padding:0 14px; border:0; border-radius:9999px; cursor:pointer;
    color:var(--MI_THEME-fg); background:color-mix(in srgb,var(--MI_THEME-fg) 6%,transparent);
    font:inherit; font-size:.84em; white-space:nowrap;
    span { overflow:hidden; text-overflow:ellipsis; }
    &:hover { background:color-mix(in srgb,var(--MI_THEME-accent) 14%,transparent); }
}
.timelinePickerItemActive { color:var(--MI_THEME-accent); background:var(--MI_THEME-accentedBg); font-weight:700; }
.timelinePickerEmpty { display:flex; align-items:center; gap:8px; padding:0 4px 0 12px; font-size:.82em; white-space:nowrap; }
.timelinePickerOptions {
    display:flex; align-items:center; gap:5px; height:34px; padding:0 12px; border:0; border-radius:9999px;
    color:var(--MI_THEME-accent); background:var(--MI_THEME-accentedBg); cursor:pointer; font:inherit; font-weight:700;
    &:hover { filter:brightness(1.05); }
    &:focus-visible { outline:2px solid var(--MI_THEME-accent); outline-offset:1px; }
}
@keyframes timelinePickerIn { from { opacity:0; transform:translateY(-5px) scale(.98); } to { opacity:1; transform:none; } }
.topBarDark .topPill {
    --hata-toast-fg:rgba(255,255,255,.9); --hata-toast-muted:rgba(255,255,255,.65);
    --hata-conn-fg:var(--hata-toast-fg); --hata-conn-muted:var(--hata-toast-muted);
    --hata-conn-line:rgba(255,255,255,.09); --hata-conn-line-strong:rgba(255,255,255,.14); --hata-conn-hover:rgba(255,255,255,.08);
    background:rgba(30,30,30,.78); backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
    box-shadow:0 4px 24px rgba(0,0,0,.15),0 0 0 .5px rgba(255,255,255,.08) inset;
}
.topBarLight .topPill {
    --hata-toast-fg:rgba(0,0,0,.85); --hata-toast-muted:rgba(0,0,0,.6);
    --hata-conn-fg:var(--hata-toast-fg); --hata-conn-muted:var(--hata-toast-muted);
    --hata-conn-line:rgba(0,0,0,.07); --hata-conn-line-strong:rgba(0,0,0,.1); --hata-conn-hover:rgba(0,0,0,.05);
    background:rgba(245,245,245,.78); backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
    box-shadow:0 4px 24px rgba(0,0,0,.06),0 0 0 .5px rgba(0,0,0,.06) inset;
}
.topPill[data-emoji-vote='true'] {
    width:100%;
}
.topBar[data-toast-motion='false'] .topNavStack,
.topBar[data-toast-motion='false'] .topPillFrame > svg[data-emoji-vote-outline='true'] { transition:none; }
@media (prefers-reduced-motion:reduce) {
    .topBar[data-emoji-vote='true'] .topNavStack,
    .topPillFrame > svg[data-emoji-vote-outline='true'] { transition:none !important; }
}
.topBar[data-notification-only='true'] .topNavStack { width:min(360px,100%); max-width:100%; }
.topBar[data-notification-only='true'] .topPillFrame { width:100%; }
.topBar[data-notification-only='true'] .topPill {
    width:100%; backdrop-filter:none; -webkit-backdrop-filter:none;
}
.topBarDark[data-notification-only='true'] .topPill { background:rgb(30,30,30); }
.topBarLight[data-notification-only='true'] .topPill { background:rgb(245,245,245); }
.topTabBtn {
    min-width:40px; height:40px; border-radius:9999px; background:transparent; border:none;
    font-size:1.1em; cursor:pointer; display:flex; align-items:center; justify-content:center;
    // 旗鯖fork: 印と名前の間は .topTabReveal の左の空きで取る（名前と一緒に 0 から伸ばすため）
    gap:0; padding:0 12px;
    transition:all .25s ease; font-family:inherit; flex-shrink:0;
    box-sizing:border-box;
}
.topBarDark .topTabBtn { color:rgba(255,255,255,.4); }
.topBarLight .topTabBtn { color:rgba(0,0,0,.38); }
// 旗鯖fork: 左右のスワイプの間、寄せる先のタブの印を、指の進み具合のぶんだけ選んだ色へ近づける（--hata-nav-pull は use-hata-nav-indicator.ts）
.topTabBtn[data-nav-pull] { transition:none; }
.topBarDark .topTabBtn[data-nav-pull] { color:color-mix(in srgb, var(--MI_THEME-accent) calc(var(--hata-nav-pull, 0) * 100%), rgba(255,255,255,.4)); }
.topBarLight .topTabBtn[data-nav-pull] { color:color-mix(in srgb, var(--MI_THEME-accent) calc(var(--hata-nav-pull, 0) * 100%), rgba(0,0,0,.38)); }
.topTabActive, .topTabBtn[data-timeline-active='true'] { color:var(--MI_THEME-accent) !important; }
.topTabBtn[data-concrnt-active='true'] { color:var(--MI_THEME-accent) !important; opacity:1; }
.topTabBtn[data-highlights-active='true'] { color:var(--MI_THEME-accent) !important; }
// 旗鯖fork: 選んだタブの背景は、タブごとに塗らず、1 つのピルを滑らせて敷く（位置と大きさは hata-top-tab-motion.ts が毎フレーム合わせる）
.topTabIndicator {
    position:absolute; top:0; left:0; z-index:-1; width:0; height:0;
    border-radius:9999px; pointer-events:none; will-change:transform,width;
    transition:opacity .2s ease,background-color .25s ease,box-shadow .25s ease;
    &[data-visible='false'] { opacity:0; }
}
.topBarDark .topTabIndicator { background:rgba(255,255,255,.1); }
.topBarLight .topTabIndicator { background:rgba(0,0,0,.06); }
.topBarDark .topTabIndicator[data-variant='collection'] { box-shadow:0 0 0 1px rgba(255,255,255,.08) inset; }
.topBarLight .topTabIndicator[data-variant='collection'] { box-shadow:0 0 0 1px rgba(0,0,0,.06) inset; }
.topBar .topTabIndicator[data-variant='accent'] { background:var(--MI_THEME-accentedBg); }
// 名前は幅ごと伸び縮みさせる。伸びている途中で字が「…」に切れないよう、中身は縮めずに隠す
.topTabReveal {
    display:inline-flex; align-items:center; flex-shrink:0; min-width:0; overflow:hidden;
    margin-inline-start:6px;
    > * { flex-shrink:0; }
}
.listTabPill {
    display:flex; align-items:center; flex-shrink:0; border-radius:9999px;
}
.listTabTools {
    display:inline-flex; align-items:center; flex-shrink:0; min-width:0; overflow:hidden;
    > * { flex-shrink:0; }
    > :last-child { margin-inline-end:4px; }
}
.listSelectBtn {
    width:32px; height:32px; padding:0; border:0; border-radius:9999px;
    display:flex; align-items:center; justify-content:center; flex-shrink:0;
    background:transparent; color:var(--MI_THEME-accent); cursor:pointer;
    transition:background .15s ease,transform .15s ease;
    &:hover { background:color-mix(in srgb,var(--MI_THEME-accent) 14%,transparent); }
    &:active { transform:scale(.92); }
    &:focus-visible { outline:2px solid var(--MI_THEME-accent); outline-offset:1px; }
}
// アクティブタブのテキストラベル
.topTabLabel {
    font-size:.78em; font-weight:600; line-height:1;
    white-space:nowrap; max-width:100px;
    overflow:hidden; text-overflow:ellipsis;
}
.topTabCopy { display:flex; min-width:0; flex-direction:column; align-items:flex-start; gap:2px; }
.topTabName { max-width:112px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:.62em; line-height:1; opacity:.72; }
// 外部TL (OH/OL) のアイコン色を変えて区別
.topTabExt { color:var(--MI_THEME-accent) !important; opacity:.45; }
.topTabExt.topTabActive, .topTabExt[data-timeline-active='true'] { opacity:1; }
// ピル内のディバイダー（TLタブとページ遷移タブの区切り）
.topTabDivider {
    width:1px; height:20px; flex-shrink:0; margin:0 4px;
}
.topBarDark .topTabDivider { background:rgba(255,255,255,.15); }
.topBarLight .topTabDivider { background:rgba(0,0,0,.1); }

// 旗鯖fork(2026-12-09): スマホのタイムライン以外の画面で、切断の帯が出ている間だけ見出しを下げる場所。帯の開閉（MkConnectionStrip の .viewport）と同じ動き
.connectionPageInset { flex:none; height:0; transition:height .35s cubic-bezier(.22,1,.36,1); }
.connectionPageInset[data-motion='false'] { transition:none; }

// ===== ページビューヘッダ =====
.pageHeader {
    flex-shrink:0; height:50px; background:var(--MI_THEME-panel); border-bottom:solid 1px var(--MI_THEME-divider);
    display:flex; align-items:center; padding:0 12px; z-index:100;
}
.pageBackBtn {
    background:transparent; border:none; font-size:1.2em; padding:8px;
    color:var(--MI_THEME-fg); cursor:pointer; flex-shrink:0;
}
.pageTitle {
    flex:1; text-align:center; font-weight:bold; font-size:.95em;
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.pageHeaderSpacer { flex:none; width:38px; }
.pageHeaderSpacer[data-mascot] { width:82px; }

// ===== コンテンツ =====
.content { flex:1; overflow-y:auto; position:relative; min-height:0; }
.ltlEmojiVoteEffects {
    position:absolute;
    overflow:hidden;
    isolation:isolate;
    pointer-events:none;
    z-index:50;
}
// 滑る TL が列の外（PC の左右の余白）を横切らないように、TL の列と同じ幅の枠で隠す。overflow:clip なので、中の sticky は効いたまま
.timelineStage { position:relative; width:100%; max-width:800px; height:100%; margin:0 auto; }
.content[data-timeline-switching='true'] .timelineStage { overflow-x:clip; }
// 滑っている間は読み込み中の表示を描かない。すぐに読み込み終わるときに、一瞬だけ出て消えるのを防ぐ
.content[data-timeline-switching='true'] .timelineStage :global([data-hata-loading-block]) { visibility:hidden; }
.timelineContainer {
    max-width:800px; margin:0 auto; min-height:100%;
    /* 旗鯖fork: 従来はタイムライン列の左右に divider の縦線を出していたが、
       ノートを一体化した太い帯として見せる方針 (連なるノート群が途切れない見た目) と
       ヘッダー画像ぼかし背景 (Hataskey UI 2) の上で縦線が浮く問題の両方に対処するため撤去。 */
    padding-top:calc(56px + env(safe-area-inset-top,0px));
    padding-bottom:calc(80px + env(safe-area-inset-bottom,0px));
    touch-action:pan-y;
}
.desktopLayout .timelineContainer {
    padding-top:calc(56px);
}
/* 旗鯖fork(2026-11-26 キャンバス HatadyTimelineUI*): Hatady のタブは、タブのピルの下に絞り込みの2段目（52px＋間 7px）が付くぶん下げる（カードとの間 8px） */
.timelineContainer[data-hatady-bar='on'] { padding-top:calc(124px + env(safe-area-inset-top,0px)); }
.desktopLayout .timelineContainer[data-hatady-bar='on'] { padding-top:124px; }
.hatadyBar { width:min(600px,calc(100vw - 32px)); max-width:100%; }
/* 旗鯖fork: CTL の 2 段目（約 45px）が付くぶん、TL の始まりを下げてカードを 2 段目に潜らせない */
.timelineContainerConcrntRow { padding-top:calc(102px + env(safe-area-inset-top,0px)); }
.desktopLayout .timelineContainerConcrntRow { padding-top:102px; }
.timelineContainerWithFixedForm { padding-top:0; }
/* 旗鯖fork: CTL 表示中は通常TLを隠す。Transition 直下の子に v-show を付けると persisted 扱いになり、
   キー付きの入れ替えが壊れる (タブ切り替えで投稿欄・TL が消える不具合の再発)。クラスで隠す。 */
.timelineContainerConcrntHidden { display:none!important; }
.highlightNavigation {
    position:sticky;
    top:calc(60px + env(safe-area-inset-top, 0px));
    z-index:4;
    display:flex;
    flex-wrap:wrap;
    align-items:center;
    justify-content:flex-end;
    gap:6px;
    padding:6px 12px;
    background:var(--bambu-toolbar, var(--MI_THEME-panel));
    -webkit-backdrop-filter:var(--bambu-blur, none);
    backdrop-filter:var(--bambu-blur, none);
    border-bottom:1px solid var(--MI_THEME-divider);
    font-size:0.8em;
    > span { flex:1; min-width:0; overflow-wrap:anywhere; }
    > span:empty { display:none; }
    > button { padding:9px 10px; border-radius:24px; color:var(--MI_THEME-accent); }
}
.highlightError { padding:12px 16px; color:var(--MI_THEME-fg); font-size:0.85em; }
.timelineContainer :global([data-highlight-arrival]) { position:relative; }
.timelineContainer :global([data-highlight-arrival-marker]) { position:absolute; inset:0; border:2px solid var(--MI_THEME-accent); border-radius:inherit; pointer-events:none; z-index:2; }
.timelineContainer[data-timeline-motion='true'] :global([data-highlight-arrival-marker]) { animation:highlightArrival 1.8s ease-out both; }
@keyframes highlightArrival {
    0%, 35% { opacity:1; }
    100% { opacity:0; }
}
@media (prefers-reduced-motion:reduce) {
    .timelineContainer :global([data-highlight-arrival-marker]) { animation:none!important; }
}
.fixedFormHost { max-width:800px; margin:0 auto; padding-top:calc(56px + env(safe-area-inset-top,0px)); }
.desktopLayout .fixedFormHost { padding-top:56px; }
/* 旗鯖fork: タイムライン上部固定投稿フォーム */
.fixedPostForm {
    margin: 0 auto var(--MI-margin) auto;
    max-width: 800px;
}
.pageContainer { height:100%; overflow-y:auto; }
.collectionPageContainer {
    box-sizing:border-box;
    padding-top:calc(68px + env(safe-area-inset-top,0px));
}

.timelineContainer[data-timeline-motion='false'] { transition:none!important; }

// ===== ボトムバー =====
.navbarSearchScrim { position:fixed; inset:0; z-index:199; background:#0002; touch-action:none; }
.bottomBar.bottomSearchBar { bottom:var(--navbar-search-keyboard-inset,0px); align-items:flex-end; }
.bottomSearchBar[data-search-open='true'] > .navPost { width:0; min-width:0; margin-left:0; padding:0; opacity:0; transform:scale(.55); pointer-events:none; }
.bottomSearchBar[data-search-open='true'] .navDock { flex:1; }
.bottomSearchBar[data-search-open='true'] .navMenu, .bottomSearchBar[data-search-open='true'] .navDivider { width:0; min-width:0; margin:0; padding:0; opacity:0; overflow:hidden; pointer-events:none; }
.bottomSearchBar .searchPill { position:relative; isolation:isolate; display:flex; flex-direction:column; gap:0; padding:0; flex:1 1 auto; min-width:0; border-radius:28px; overflow:hidden; transition:border-radius .42s ease; }
.bottomSearchBar[data-search-open='true'] .searchPill { border-radius:26px; }
.searchPill::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; opacity: 0; box-shadow: inset 0 0 0 2px var(--MI_THEME-accent), 0 0 14px color-mix(in srgb, var(--MI_THEME-accent) 18%, transparent); transition: opacity .2s ease; }
.searchPill:has(:global([data-embedded-search] input[type='search']:focus))::after { opacity: 1; }
.searchPill[data-search-open='false'] .navbarSearchBody { width:0; }
.bottomNavRow { display:flex; justify-content:center; align-items:center; gap:2px; padding:6px; flex:none; }
.bottomNavRow > button:disabled { opacity:.38; cursor:default; }
.navbarSearchBody { width:100%; min-height:0; overflow:hidden; transition:height .46s cubic-bezier(.22,1,.36,1),opacity .2s ease; }
.navbarSearchBody[aria-hidden='true'] { opacity:0; pointer-events:none; }
.searchPill[data-search-open='true'] .bottomNavRow { position:relative; }
.searchPill[data-search-open='true'] .bottomNavRow::before { content:''; position:absolute; top:0; left:16px; right:16px; height:1px; background:var(--MI_THEME-divider); }
.navbarSearchIcons { display:grid; place-items:center; }
.navbarSearchIcon, .navbarSearchCloseIcon { grid-area:1/1; transition:opacity .2s ease,transform .25s ease; }
.navbarSearchCloseIcon { opacity:0; transform:scale(.55) rotate(-35deg); }
.navbarSearchIcons[data-open='true'] .navbarSearchIcon { opacity:0; transform:scale(.55) rotate(35deg); }
.navbarSearchIcons[data-open='true'] .navbarSearchCloseIcon { opacity:1; transform:scale(1); }
.bottomSearchBar[data-search-motion='false'], .bottomSearchBar[data-search-motion='false'] * { transition:none!important; }
@media(prefers-reduced-motion:reduce) { .bottomSearchBar, .bottomSearchBar * { transition:none!important; } }

.bottomBar {
    position:fixed; bottom:0; left:0; right:0; z-index:200;
    display:flex; justify-content:center; align-items:center; gap:0;
    padding:0 12px calc(12px + env(safe-area-inset-bottom,0px));
    pointer-events:none;
    transition: transform .35s cubic-bezier(.22,1,.36,1), opacity .3s ease;
    transform: translateY(0); opacity: 1;
}
.desktopLayout .bottomBar {
    position:absolute;
    left:0; right:0;
}
.bottomBarHidden {
    transform: translateY(calc(100% + 20px));
    opacity: 0;
    transition: transform .25s cubic-bezier(.55,.06,.68,.19), opacity .2s ease;
}

.navPill {
    display:flex; align-items:center; gap:4px; padding:6px 8px; border-radius:9999px;
    pointer-events:auto; transition:background .3s,box-shadow .3s;
}

/* 旗鯖fork: 外部通知ボタンの未読青ドット (モバイルナビ用) */
.extDot {
    position:absolute;
    top:6px;
    right:6px;
    width:8px;
    height:8px;
    border-radius:50%;
    background:#4a9eff;
    border:1.5px solid var(--MI_THEME-panel);
}
.bottomBarDark .navPill {
    background:color-mix(in srgb,var(--MI_THEME-panel) 92%,transparent); backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
    box-shadow:0 5px 26px rgba(0,0,0,.24),0 0 0 1px color-mix(in srgb,var(--MI_THEME-fg) 13%,transparent) inset;
}
.bottomBarLight .navPill {
    background:color-mix(in srgb,var(--MI_THEME-panel) 92%,transparent); backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
    box-shadow:0 5px 26px rgba(0,0,0,.16),0 0 0 1px color-mix(in srgb,var(--MI_THEME-fg) 13%,transparent) inset;
}
.navBtn {
    width:44px; height:44px; border-radius:50%; background:transparent; border:none; cursor:pointer;
    position:relative; display:flex; align-items:center; justify-content:center;
    font-size:1.15em; transition:all .25s cubic-bezier(.34,1.56,.64,1); font-family:inherit; padding:0;
}
.bottomBarDark .navBtn,
.bottomBarLight .navBtn { color:color-mix(in srgb,var(--MI_THEME-fg) 76%,transparent); }
.navActive { color:var(--MI_THEME-accent) !important; }
// 旗鯖fork: 選んだボタンの背景は、ボタンごとに塗らず、1 つの丸を滑らせて敷く（位置は use-hata-nav-indicator.ts が合わせる）
.bottomNavRow { position:relative; isolation:isolate; }
.bottomNavIndicator {
    position:absolute; top:0; left:0; z-index:-1; width:0; height:0;
    border-radius:9999px; pointer-events:none; will-change:transform,width;
    transition:opacity .2s ease;
    &[data-visible='false'] { opacity:0; }
}
.bottomBarDark .bottomNavIndicator { background:rgba(255,255,255,.1); }
.bottomBarLight .bottomNavIndicator { background:rgba(0,0,0,.06); }

// ナビの部屋（≡・仕切り・ボタン）と、その右端にかみ合う投稿の丸。
// 部屋は clip-path でえぐり、縁の線と影は同じパスの SVG で描く。影を祖先の filter にすると、部屋のすりガラスのぼかしが効かなくなる
.navDock { position:relative; display:flex; align-items:flex-end; min-width:0; pointer-events:none; transition:flex-grow .42s ease; }
.navDockShadow { position:absolute; inset:0; z-index:-1; width:100%; height:100%; overflow:visible; pointer-events:none; filter:blur(13px); transform:translateY(5px); }
.bottomBarDark .navDockShadow { fill:rgba(0,0,0,.24); }
.bottomBarLight .navDockShadow { fill:rgba(0,0,0,.16); }
.navDockEdge { position:absolute; inset:0; z-index:1; width:100%; height:100%; overflow:visible; pointer-events:none; fill:none; stroke:color-mix(in srgb,var(--MI_THEME-fg) 13%,transparent); stroke-width:2px; }
/* 余白と丸の食い込みは「えぐりたいか」で先にそろえ、部屋の影と縁の線は、えぐった形の SVG を描けた間だけ差し替える */
.navDock:has(> .navDockShadow) .navPill { box-shadow:none; }
.navDock[data-dock-bite='true'] .bottomNavRow { padding-right:25px; }
.navDock > .navPill { position:relative; isolation:isolate; padding:0; border-radius:28px; overflow:hidden; }
.navMenu { transition:width .38s ease,margin .38s ease,opacity .2s ease,background .25s ease; }
.navDivider { flex:none; width:1px; height:20px; margin:0 3px; background:color-mix(in srgb,var(--MI_THEME-fg) 14%,transparent); transition:width .38s ease,margin .38s ease,opacity .2s ease; }
.navPost {
    // 食い込んだ所でも丸が部屋の上に来るよう、重なり順を自分で持つ（すりガラスを切っても、そこのタップは投稿が受ける）
    position:relative; z-index:1;
    width:56px; height:56px; margin-left:8px; padding:0; border:none; border-radius:50%; cursor:pointer; flex:none;
    display:flex; align-items:center; justify-content:center; font-size:1.15em; font-family:inherit;
    color:var(--MI_THEME-accent); pointer-events:auto;
    background:color-mix(in srgb,color-mix(in srgb,var(--MI_THEME-accent) 26%,var(--MI_THEME-panel)) 92%,transparent);
    backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
    transition:width .38s ease,margin .38s ease,opacity .2s ease,transform .25s cubic-bezier(.34,1.56,.64,1);
}
.navDock[data-dock-bite='true'] + .navPost { margin-left:-16px; }
.bottomBarDark .navPost { box-shadow:0 5px 26px rgba(0,0,0,.24),0 0 0 1px color-mix(in srgb,var(--MI_THEME-fg) 13%,transparent) inset; }
.bottomBarLight .navPost { box-shadow:0 5px 26px rgba(0,0,0,.16),0 0 0 1px color-mix(in srgb,var(--MI_THEME-fg) 13%,transparent) inset; }
.navPost:active { transform:scale(.9); }

/* 旗鯖fork(Hataskey UI 2): 上部/下部ナビバーもノートと同じガラス面デザインで統一する。
   透過率は `--htk-glass-card-opacity` (simpleUi.glassUiCardOpacity から boot 経由で注入、
   default 55%) で連動。ダーク/ライトはテーマ変数 (--MI_THEME-panel/accent) 経由。
   デザインの骨格 (ピル/ボタンの形状・レイアウト) は保持し、色/背景のみ差し替える。 */
:global(html.hataGlassUi) .topNav {
    background: color-mix(in srgb,
        color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel))
        var(--htk-glass-card-opacity, 55%),
        transparent) !important;
    backdrop-filter: blur(18px) saturate(1.5);
    -webkit-backdrop-filter: blur(18px) saturate(1.5);
    border-bottom-color: color-mix(in srgb, var(--MI_THEME-divider) 50%, transparent);
}
/* topNavSolid の背景単色化は glass モードでは無効化 (glass 有効時は常にガラス面) */
:global(html.hataGlassUi) .topNavSolid { background: color-mix(in srgb,
    color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel))
    var(--htk-glass-card-opacity, 55%),
    transparent) !important; backdrop-filter: blur(18px) saturate(1.5) !important; -webkit-backdrop-filter: blur(18px) saturate(1.5) !important; }

:global(html.hataGlassUi) .bottomBarDark .navPill,
:global(html.hataGlassUi) .bottomBarLight .navPill {
    background: color-mix(in srgb,
        color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel))
        90%,
        transparent) !important;
    backdrop-filter: blur(22px) saturate(1.5) !important;
    -webkit-backdrop-filter: blur(22px) saturate(1.5) !important;
}

.badge { position:absolute; top:8px; right:8px; width:8px; height:8px; background:var(--MI_THEME-indicator); border-radius:50%; }
.badgeCount {
    position:absolute; top:2px; right:0; min-width:16px; height:16px; padding:0 4px; border-radius:8px;
    background:var(--MI_THEME-indicator, #f44); color:#fff; font-size:.6em; font-weight:700;
    display:flex; align-items:center; justify-content:center; line-height:1;
}
.extBadge {
    position:absolute; top:2px; right:0; min-width:16px; height:16px; padding:0 4px; border-radius:8px;
    background:#e74040; color:#fff; font-size:.6em; font-weight:700;
    display:flex; align-items:center; justify-content:center; line-height:1;
}

// デスクトップではウィジェットバーを非表示にする閾値
@media (max-width: 1100px) {
    .desktopWidgets { display:none; }
}

// ===== 旗鯖fork: 横開き折りたたみ端末(メインディスプレイ) =====
// 中央はモバイル表示のまま、右にウィジェットを常時出して少しPCライクにする。
// ⚠️PC用の .desktopLayout / .desktopWidgets の指定は一切変更せず、
//   data-hata-foldable が付いたときだけ上書きする(PC表示を巻き込まないため)。
// ⚠️上の @media(max-width:1100px) が .desktopWidgets を display:none にしているので、
//   ここで戻す。詳細度で勝つ形にしてあり、記述順には依存しない。
// ⚠️この2規則は必ず module ブロック(この <style module> の中)に置くこと。
//   末尾の global ブロックへ書くと .root / .desktopWidgets がハッシュ名に解決されず、
//   セレクタがどこにも当たらないまま「書いたのに効かない」状態になる。
// ⚠️.root の直下の子は サイドバー(PC時のみ) / .mainColumn / .desktopWidgets だけ。
//   上下のバーは .mainColumn の中にあるので、row にしてもモバイル表示は崩れない。
.root[data-hata-foldable='true'] {
    flex-direction: row;
}

.root[data-hata-foldable='true'] .desktopWidgets {
    display: block;
    // PCの350pxは折りたたみ端末には広すぎるので詰める。⚠️実測後に見直すこと。
    --widget-bar-width: 300px;
}

// 折りたたみ端末では画面全幅ではなく、タイムライン列を基準にピルを中央へ置く。
.root[data-hata-foldable='true'] .topBar {
    position: absolute;
    top: var(--simple-announcements-height, 0px);
}

// 右ウィジェット列の先頭を、バナー下にある左のノート列と同じ高さへ揃える。
.root[data-hata-foldable='true'] .desktopWidgetsInner {
    padding-top: calc(56px + env(safe-area-inset-top, 0px) + var(--simple-announcements-height, 0px));
}

/* 旗鯖fork(2026-11-19 利用者の指示): 隠しているあいだは右の帯（64px）を取らず、展開ボタンだけを右端の真ん中に出す（Hatask に限らず）。
   右上に置くと Hatask の見出しの歯車と重なるので、縦の真ん中の細いつまみにする（MkWidgetControls の閉じた形と対） */
.root .desktopWidgets[data-collapsed='true'] { width: 0; overflow: visible; }
.desktopWidgets[data-collapsed='true'] .desktopWidgetsBanner { opacity: 0; }
.root .desktopWidgets[data-collapsed='true'] .desktopWidgetsInner {
    top: 50%;
    bottom: auto;
    height: auto;
    z-index: 20;
    width: auto;
    padding: 0;
    overflow: visible;
    transform: translateY(-50%);
}
.desktopWidgets[data-motion='false'],
.desktopWidgets[data-motion='false'] .desktopWidgetsInner,
.desktopWidgets[data-motion='false'] .desktopWidgetsBanner { transition: none; }
@media (prefers-reduced-motion: reduce) {
    .desktopWidgets, .desktopWidgetsInner, .desktopWidgetsBanner { transition: none; }
}

.bottomBarDark {}
.bottomBarLight {}
.topBarDark {}
.topBarLight {}

// ===== モバイルドロワーメニュー =====
.drawerBg {
    position:fixed;
    inset:0;
    z-index:900000;
    background:rgba(0,0,0,.5);
    backdrop-filter:blur(4px);
    -webkit-backdrop-filter:blur(4px);
}
.drawerNav {
    position:fixed;
    top:var(--MI-fixed-top-inset, 0px);
    left:0;
    bottom:0;
    z-index:900001;
    width:250px;
    max-width:72vw;
    background:var(--MI_THEME-navBg);
    overflow:hidden;
    box-shadow:4px 0 24px rgba(0,0,0,.25);
}
.drawerBanner {
    position:absolute;
    inset:0;
    z-index:0;
    overflow:hidden;
    &::after {
        content:'';
        position:absolute;
        inset:0;
        background:var(--MI_THEME-navBg);
        opacity:.75;
        backdrop-filter:blur(20px);
        -webkit-backdrop-filter:blur(20px);
    }
}
.drawerBannerImg {
    width:100%;
    height:100%;
    object-fit:cover;
    filter:blur(16px) saturate(1.2);
    transform:scale(1.1);
}

// ===== すりガラスOFF時の単色表示 =====
.sidebarSolid { background:var(--MI_THEME-navBg) !important; }
.desktopWidgetsSolid { background:var(--MI_THEME-bg) !important; }
.drawerNavSolid { background:var(--MI_THEME-navBg) !important; }

[data-menu-id='hatabo'] .sbLabel {
	font-family: 'Righteous', system-ui, sans-serif;
	font-weight: 400; // 旗鯖fork: Righteous は 400 しか無いので、項目の 700 を受け継いで作り物の太字にならないようにする
}
</style>

<!-- グローバルスタイル: ドロワートランジション + ウィジェット縁色 -->
<style lang="scss">
.simple-drawer-bg-enter-active, .simple-drawer-bg-leave-active { transition:opacity .3s ease; }
.simple-drawer-bg-enter-from, .simple-drawer-bg-leave-to { opacity:0; }
.simple-drawer-enter-active { transition:transform .3s cubic-bezier(.22,1,.36,1); }
.simple-drawer-leave-active { transition:transform .25s cubic-bezier(.55,.06,.68,.19); }
.simple-drawer-enter-from, .simple-drawer-leave-to { transform:translateX(-100%); }
</style>
