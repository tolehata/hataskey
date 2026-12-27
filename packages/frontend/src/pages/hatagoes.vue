<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div ref="shellRoot" data-hatagoes-root :data-kyu="kyuLook ?? undefined" :data-active="shellActive" :data-narrow="narrowShell" :class="[$style.shell, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :data-motion="lookMotion" :data-season="season ?? undefined" :data-exiting="exiting" :data-window="inWindow || undefined" :style="shellStyle">
	<!-- 旗鯖fork: 段階6.5。HataGoes の画面と Hatask はキャンバスの見出し。Hatady・HataFeed は利用者の裁定でモックができるまで下の2段のまま。
	     Hatask 統合の段階①a: 住所は /hatask。PC の見出しで Hatask・Apps・Hatady・HataFeed を切り替える。
	     スマホは × ・題名（Hatask / Apps）・さがす・歯車、下のナビは Today・Apps・＋・Hatady・HataFeed（キャンバス MergedMobile）。
	     段階①b: PC のホームは Hatask の小窓の「きょう」（HataskNewHome の5列）。Hatask の画面はホームの上にパネルが広がって開き、← とホームの帯が付く。
	     PC の見出しは Hatask の画面でもアプリの切り替えのまま（画面タブと横の入れ物は外した）。 -->
	<template v-if="shellMode !== 'legacy'">
	<header ref="shellHeader" :class="$style.lookHeader" :data-mode="shellMode" :data-narrow="narrowShell" data-season-garland>
		<div :class="$style.lookLeft">
			<!-- 旗鯖fork(2026-11-24): HataFeed の PC はキャンバス HataFeedPC の見出し。左は × と、プロジェクトの切り替え（旗・名前・▼）。
			     デッキの窓の中では × は窓の枠にあるので置かない（キャンバス HataFeedDeck） -->
			<template v-if="shellMode === 'hatafeed'">
				<button v-if="!inWindow" ref="exitButton" type="button" :class="[$style.lookIcon, !narrowShell && $style.lookRing]" :aria-label="shellCopy.closeHatafeed" :title="shellCopy.close" :aria-expanded="narrowShell ? caseMode === 'confirm' : undefined" @click="requestExit"><HataFeedIcon name="x" :size="18" :stroke="2"/></button>
				<!-- 旗鯖fork(2026-11-25 利用者の指示): スマホの「アクションが必要です」を畳んだときの「!」。右は通知・検索・設定で埋まるので、閉じるの隣（画面が差し込む） -->
				<span v-if="narrowShell" ref="feedHeaderHost" :class="$style.feedHeaderHost"></span>
				<button v-if="!narrowShell" type="button" :class="$style.feedProject" :aria-label="shellCopyX.switchProjectCurrent({ feedProjectName })" :title="feedProjectName" @click="openProjectSwitch"><HataFeedIcon :class="$style.feedProjectFlag" name="flag" :size="17" :stroke="2"/><b>{{ feedProjectName }}</b><HataFeedIcon :class="$style.feedProjectChevron" name="chevronDown" :size="14" :stroke="2"/></button>
			</template>
			<!-- 旗鯖fork(2026-11-26 段階8): Hatady の PC の左は × だけ（キャンバス HatadyPC。今の左上のロゴと「Hatady」の文字は、カプセルの中のロゴに置き換えた）。
			     デッキの窓の中では × は窓の枠にあるので置かない -->
			<template v-else-if="shellMode === 'hatady'">
				<button v-if="!inWindow" ref="exitButton" type="button" :class="[$style.lookIcon, $style.lookRing]" :aria-label="shellCopy.closeHatady" :title="shellCopy.closeHatady" @click="requestExit"><HataFeedIcon name="x" :size="18" :stroke="2"/></button>
			</template>
			<!-- 段階③: デッキの窓の中では、窓の枠に × があるので置かない（キャンバス MergedDeck） -->
			<button v-else-if="(location.view === 'home' || location.view === 'apps' || pcHataskScreen) && !inWindow" ref="exitButton" type="button" :class="[$style.lookIcon, $style.lookEdge]" :aria-label="shellCopy.closeHatask" :title="shellCopy.close" :aria-expanded="narrowShell ? caseMode === 'confirm' : undefined" @click="requestExit"><i class="ti ti-x" aria-hidden="true"></i></button>
			<button v-else-if="!(location.view === 'home' || location.view === 'apps' || pcHataskScreen)" type="button" :class="[$style.lookIcon, $style.lookEdge]" :aria-label="shellCopy.back" :title="shellCopy.back" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<!-- 旗鯖fork(2026-11-26 利用者の指摘): PC の左上の Hatask のロゴ（2026-11-18 に戻したもの）は要らない。ホームへは真ん中のピルの「Hatask」から -->
			<!-- 旗鯖fork(2026-12-13): 季節テーマの上の帯の飾り（玉・蝶結び）を吊るす空き。絵のボタンとピルの間に広がり、狭いときは何も描かない（hata-season-look.scss） -->
			<span v-if="season && !narrowShell" data-season-hang="start" aria-hidden="true"></span>
		</div>
		<!-- 旗鯖fork(2026-11-19 利用者の指摘): スマホの題名「Hatask」は、リデザイン前と同じくロゴの動き（開いたとき）とロゴの文字にする（文字だけになって動きが消えていた） -->
		<!-- 旗鯖fork(2026-11-26 利用者の指摘): HataFeed の見出しも Hatask と同じロゴ（タイル＋2色の文字）にそろえる。押すとプロジェクトの切り替えのまま。
		     2026-11-27 段階8g：スマホの Hatady も同じロゴ。押すと記録（＝ホーム）へ（キャンバス HatadyMobile） -->
		<h1 v-if="narrowShell" :class="[$style.lookTitle, brandLabel === 'Hatask' && $style.lookTitleBrand]" :aria-label="brandLabel === 'Hatask' ? brandLabel : undefined"><template v-if="brandLabel === 'Hatask'"><HataAppLogo app="hatask" :size="20" motion="startup" :monochrome="brandOnDark" :active="shellActive" :tapSequence="logoTapSequence.hatask" aria-hidden="true"/><HataAppWordmark :class="$style.lookTitleWord" app="hatask" :onDark="brandOnDark" aria-hidden="true"/></template><button v-else-if="shellMode === 'hatafeed'" type="button" :class="[$style.feedTitle, $style.lookTitleBrand]" :aria-label="shellCopyX.hataFeedSwitchProject({ feedProjectName })" @click="openProjectSwitch"><HataAppLogo app="hatafeed" :size="20" motion="startup" :monochrome="brandOnDark" :active="shellActive" aria-hidden="true"/><HataAppWordmark :class="$style.lookTitleWord" app="hatafeed" :onDark="brandOnDark" aria-hidden="true"/></button><button v-else-if="shellMode === 'hatady'" type="button" :class="[$style.feedTitle, $style.lookTitleBrand]" :aria-label="shellCopy.goHatadyRecords" @click="openHatadyRecord"><HataAppLogo app="hatady" :size="20" motion="startup" :monochrome="brandOnDark" :active="shellActive" aria-hidden="true"/><HataAppWordmark :class="$style.lookTitleWord" app="hatady" :onDark="brandOnDark" aria-hidden="true"/></button><template v-else>{{ brandLabel }}</template></h1>
		<div v-else :class="$style.lookCenter">
			<div ref="appsCapsule" :class="$style.lookCase" data-kyu-card="after" :data-app="shellMode === 'hatafeed' || shellMode === 'hatady' ? shellMode : undefined" :data-welcome="caseMode === 'welcome'" :data-notice="noticeGlowVisible || connectionStripOpen" :data-connection="connectionStripOpen" data-connection-radius="26" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut">
				<HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/>
				<span v-if="caseMode === 'welcome'" role="status" :class="$style.lookWelcome"><HataShellIcon :class="$style.lookHand" name="hand" :size="22"/><span>{{ welcomeText }}</span></span>
				<!-- 旗鯖fork(2026-11-24): HataFeed の PC は融合型のナビ（キャンバス HataFeedPC）。他のアプリ（Hatask・Hatady）｜HataFeed のロゴ｜画面タブ。
				     画面タブは選んでいるものだけアイコン＋名前（HataTabLabel の2段の動き）。選んだタブは自分の地を塗るので、横に滑るピルは使わない -->
				<nav v-if="shellMode === 'hatafeed'" v-show="caseMode !== 'welcome'" :class="$style.feedNav" aria-label="HataFeed">
					<button v-for="app in feedOtherApps" :key="app.id" type="button" :class="$style.feedApp" :aria-label="app.label" :title="app.label" @click="openApp(app.id)"><HataAppMark :app="app.id" :size="24" cut="var(--hl-panel)"/></button>
					<span :class="$style.feedDivider" aria-hidden="true"></span>
					<span role="img" aria-label="HataFeed" :class="$style.feedLogo"><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/></span>
					<button v-for="tab in feedTabs" :key="tab.screen.id" type="button" :class="$style.feedTab" :aria-label="tab.label" :title="tab.label" :aria-current="tab.current ? 'page' : undefined" @click="openScreen(tab.screen)"><HataKyuArt name="waving" spot="tab" :when="tab.current"><HataFeedIcon :name="tab.icon" :size="21" :stroke="1.9"/></HataKyuArt><HataTabLabel :on="tab.current">{{ tab.label }}</HataTabLabel></button>
				</nav>
				<!-- 旗鯖fork(2026-11-26 段階8): Hatady の PC も融合型のナビ（キャンバス HatadyPC）。他のアプリ（Hatask・HataFeed）｜Hatady のロゴ｜画面タブ。Hatask はホームへ（ボードの行き先は MergedPC）。
				     タイムライン・コレクション・管理では、2段目（絞り込み）を Hatady の画面が差し込み、カプセルが下へ伸びる。メニューはカプセルの下に開く（置き場はカプセルの箱が基準） -->
				<template v-else-if="shellMode === 'hatady'">
					<nav v-show="caseMode !== 'welcome'" :class="$style.feedNav" aria-label="Hatady">
						<button v-for="app in dyOtherApps" :key="app.id" type="button" :class="$style.feedApp" :aria-label="app.label" :title="app.label" @click="app.id === 'hatask' ? switchToHataskHome() : openApp(app.id)"><HataAppMark :app="app.id" :size="24" cut="var(--hl-panel)"/></button>
						<span :class="$style.feedDivider" aria-hidden="true"></span>
						<span role="img" aria-label="Hatady" :class="$style.feedLogo"><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/></span>
						<button v-for="tab in dyTabs" :key="tab.screen.id" type="button" :class="$style.feedTab" :aria-label="tab.label" :title="tab.label" :aria-current="tab.current ? 'page' : undefined" @click="openScreen(tab.screen)"><HataKyuArt name="waving" spot="tab" :when="tab.current"><HatadyIcon :name="tab.icon" :size="21"/></HataKyuArt><HataTabLabel :on="tab.current">{{ tab.label }}</HataTabLabel></button>
					</nav>
					<div v-show="caseMode !== 'welcome'" ref="hatadyLookRow2" :class="$style.dyRow2"></div>
					<div ref="hatadyLookPop" :class="$style.dyPop"></div>
				</template>
				<!-- Hatask はホーム、Apps は利用できるアプリの一覧へ。名前はロゴと同じ Righteous（キャンバス MergedPC。15px） -->
				<nav v-else v-show="caseMode !== 'welcome'" ref="desktopAppTabs" :class="$style.lookTabs" :data-pill-ready="appsPillStyle.opacity === '1'" :aria-label="shellCopy.apps">
					<span :class="$style.activePill" data-kyu-pill :style="appsPillStyle" aria-hidden="true"></span>
					<button type="button" :class="$style.lookTab" aria-label="Hatask" title="Hatask" :aria-current="hataskCurrent ? 'page' : undefined" @click="switchToHataskHome"><HataAppMark app="hatask" :size="24" :cut="hataskCurrent ? 'var(--hl-accent)' : 'var(--hl-panel)'"/><span :class="$style.lookWord">Hatask</span></button>
					<button type="button" :class="$style.lookTab" aria-label="Apps" title="Apps" :aria-current="location.view === 'apps' ? 'page' : undefined" @click="openApps"><HataShellIcon name="apps" viewBox="2.4 2.4 19.2 19.2" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></button>
					<button v-for="app in otherApps" :key="app.id" type="button" :class="$style.lookTab" :aria-label="app.label" :title="app.label" @click="openApp(app.id)"><HataAppMark :app="app.id" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">{{ app.label }}</span></button>
				</nav>
				<MkConnectionStrip v-if="connectionOwned && !narrowShell" place="case" :class="$style.connectionStrip"/>
				<div ref="desktopNoticeHost" :class="$style.noticeHost" :style="noticeHostStyle"></div>
			</div>
		</div>
		<div :class="$style.lookRight">
			<span v-if="season && !narrowShell" data-season-hang="end" aria-hidden="true"></span>
			<button v-if="narrowShell && location.view === 'notifications'" type="button" :class="$style.lookIcon" :aria-label="shellCopy.notificationSettings" :title="shellCopy.notificationSettings" @click="navigate('/settings/notify/receive')"><i class="ti ti-settings" aria-hidden="true"></i></button>
			<!-- 旗鯖fork(2026-11-25 利用者の指示): HataFeed のスマホの右も、Hatask と同じ 通知・検索・設定の並びにする（キャンバス HataFeedMobile は検索・設定だけ）。
			     検索は押すと見出しいっぱいに伸び、フォーカスが外れると閉じる。確定すると HataFeed の中の検索を開く -->
			<template v-else-if="shellMode === 'hatafeed' && narrowShell">
				<button type="button" :class="$style.lookIcon" data-header-action="notifications" :aria-label="unread ? shellCopyX.notificationsUnread({ unread }) : shellCopy.notifications" :title="shellCopy.notifications" @click="openNotifications"><HataFeedIcon name="bell" :size="20"/><span v-if="unread" :class="$style.lookBadge">{{ unread > 99 ? '99+' : unread }}</span></button>
				<span :class="$style.feedSearchRoom" aria-hidden="true"></span>
				<button type="button" :class="$style.lookIcon" data-header-action="settings" :aria-label="shellCopy.hatafeedSettings" :title="shellCopy.settings" @click="openAppSettings('hatafeed')"><HataFeedIcon name="settings" :size="20"/></button>
				<form role="search" :class="$style.feedSearch" :data-open="feedSearchOpen" @submit.prevent="submitFeedSearch">
					<input v-if="feedSearchOpen" ref="feedSearchInput" v-model="feedSearchText" type="search" enterkeyhint="search" :aria-label="shellCopy.searchHatafeed" :placeholder="shellCopy.feedSearchPlaceholder" @blur="closeFeedSearchLater" @keydown.esc.stop="feedSearchOpen = false">
					<button ref="searchButton" type="button" data-header-action="search" :aria-label="feedSearchOpen ? shellCopy.closeSearch : shellCopy.search" :aria-expanded="feedSearchOpen" @mousedown.prevent @click="toggleFeedSearch"><HataFeedIcon name="search" :size="20"/></button>
				</form>
			</template>
			<!-- 旗鯖fork(2026-11-24): HataFeed の PC の右は ＋（開くと×に回る）・検索・通知・設定（キャンバス HataFeedPC）。設定は HataFeed の設定 -->
			<template v-else-if="shellMode === 'hatafeed'">
				<button ref="pcCreateButton" type="button" :class="[$style.lookIcon, $style.lookPcCreate]" :data-open="createOpen" :aria-label="createOpen ? shellCopy.closeCreateMenu : shellCopy.create" :title="shellCopy.create" :aria-expanded="createOpen" aria-haspopup="menu" @pointerdown="startLongPress" @pointerup="endLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @click="showCreate"><HataFeedIcon name="plus" :size="20" :stroke="2.2"/></button>
				<button ref="searchButton" type="button" :class="$style.lookIcon" data-header-action="search" :aria-label="shellCopy.searchHatafeed" :title="shellCopy.search" @click="openSearch"><HataFeedIcon name="search" :size="20"/></button>
				<button type="button" :class="$style.lookIcon" data-header-action="notifications" :aria-label="unread ? shellCopyX.notificationsUnread({ unread }) : shellCopy.notifications" :title="shellCopy.notifications" :aria-current="location.view === 'notifications' ? 'page' : undefined" @click="openNotifications"><HataFeedIcon name="bell" :size="20"/><span v-if="unread" :class="$style.lookBadge">{{ unread > 99 ? '99+' : unread }}</span></button>
				<button type="button" :class="$style.lookIcon" data-header-action="settings" :aria-label="shellCopy.hatafeedSettings" :title="shellCopy.settings" @click="openAppSettings('hatafeed')"><HataFeedIcon name="settings" :size="20"/></button>
			</template>
			<!-- 旗鯖fork(2026-11-26 段階8): Hatady の PC の右は（デザインを編集）・＋・横断検索・通知・設定（キャンバス HatadyPC）。
			     ＋は「活動を記録」をすぐ開き（コレクションでは作品を登録）、横断検索は Hatady の検索。この3つは Hatady の画面が差し込む。設定は Hatady の設定 -->
			<template v-else-if="shellMode === 'hatady'">
				<div ref="hatadyLookActions" :class="$style.dyActions"></div>
				<!-- 2026-11-27 段階8g：スマホの右は Hatady が差し込むもの（横断検索・「…」か設定・じぶん）だけ。通知は2段目 -->
				<template v-if="!narrowShell">
				<button type="button" :class="$style.lookIcon" data-header-action="notifications" :aria-label="unread ? shellCopyX.notificationsUnread({ unread }) : shellCopy.notifications" :title="shellCopy.notifications" :aria-current="location.view === 'notifications' ? 'page' : undefined" @click="openNotifications"><HataFeedIcon name="bell" :size="20"/><span v-if="unread" :class="$style.lookBadge">{{ unread > 99 ? '99+' : unread }}</span></button>
				<button type="button" :class="$style.lookIcon" data-header-action="settings" :aria-label="shellCopy.hatadySettings" :title="shellCopy.settings" @click="openAppSettings('hatady')"><HataFeedIcon name="settings" :size="20"/></button>
				</template>
			</template>
			<template v-else>
				<!-- 旗鯖fork: 右は ＋ ・さがす・通知・歯車の順（キャンバス MergedPC）。＋の長押しは今までどおり最近使った作成。投稿はタイムラインの欄の＋から -->
				<button v-if="!narrowShell" ref="pcCreateButton" type="button" :class="[$style.lookIcon, $style.lookPcCreate]" :data-open="createOpen" :aria-label="shellCopy.create" :title="shellCopy.create" :aria-expanded="createOpen" @pointerdown="startLongPress" @pointerup="endLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @click="showCreate"><i class="ti ti-plus" aria-hidden="true"></i></button>
				<button ref="searchButton" type="button" :class="$style.lookIcon" data-header-action="search" :aria-label="shellCopy.find" :title="shellCopy.find" @click="openSearch"><i class="ti ti-search" aria-hidden="true"></i></button>
				<button type="button" :class="$style.lookIcon" data-header-action="notifications" :aria-label="shellCopy.notifications" :title="shellCopy.notifications" :aria-current="location.view === 'notifications' ? 'page' : undefined" @click="openNotifications"><i class="ti ti-bell" aria-hidden="true"></i><span v-if="unread" :class="$style.lookBadge">{{ unread > 99 ? '99+' : unread }}</span></button>
				<button v-if="currentScreen?.id !== 'hatask.support-admin'" type="button" :class="$style.lookIcon" data-header-action="settings" :aria-label="shellCopy.hataskSettings" :title="shellCopy.settings" @click="openLookSettings"><i class="ti ti-settings" aria-hidden="true"></i></button>
			</template>
		</div>
		<div ref="fallbackNoticeSurface" :class="$style.fallbackNoticeSurface" :data-notification="shellActive && narrowShell && !mobileCase && !dialogNoticeTarget && ownsNoticeSurface && noticeGlowVisible" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut"><HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && narrowShell && !mobileCase && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/><div ref="fallbackNoticeHost" :class="$style.mobileNoticeHost" :style="noticeHostStyle"></div></div>
	</header>
	<!-- 段階④: スマホの Apps の画面は、見出しと入れ物のあいだにアプリ紹介のカルーセル（キャンバス MergedMobile。中身はコントロールパネル「Apps のカルーセル」） -->
	<div v-if="narrowShell && location.view === 'apps' && appsSlides.length" :class="$style.appsCarouselRow"><HatagoesAppsCarousel :slides="appsSlides" @open="openHomeLauncherScreen"/></div>
	<div v-if="mobileCase" ref="screenNav" data-shell-case :class="$style.lookCaseRow" :data-feed="shellMode === 'hatafeed' || undefined" :data-hatady="shellMode === 'hatady' || undefined">
		<div ref="mobileNoticeSurface" :class="$style.lookMobileCase" data-kyu-card="after" :data-mode="caseMode" :data-notice="noticeGlowVisible || connectionStripOpen" :data-connection="connectionStripOpen" data-connection-radius="26" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut">
			<HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/>
			<div v-if="caseMode === 'welcome'" role="status" :class="$style.lookWelcome"><HataShellIcon :class="$style.lookHand" name="hand" :size="22"/><span>{{ welcomeText }}</span></div>
			<div v-else-if="caseMode === 'confirm'" role="alertdialog" :aria-label="shellCopyX.closeAppQuestion({ closingAppName })" :class="$style.lookConfirm" @keydown.esc.stop="cancelCaseClose">
				<p>{{ shellCopyX.closeAppQuestion({ closingAppName }) }}</p>
				<div><button ref="closeCancel" type="button" @click="cancelCaseClose">{{ shellCopy.cancel }}</button><button type="button" :class="$style.lookConfirmPrimary" @click="confirmCaseClose">{{ shellCopy.close }}</button></div>
			</div>
			<div v-show="caseMode === 'tabs'" v-if="shellMode === 'hatafeed'" ref="feedCaseHost"></div>
			<!-- 旗鯖fork(2026-11-27 段階8g): スマホの Hatady の2段目（3タブのカプセル・通知・＋）。中身は Hatady の画面が差し込む（キャンバス HatadyMobile） -->
			<div v-show="caseMode === 'tabs'" v-else-if="shellMode === 'hatady'" ref="hatadyLookRow2" :class="$style.dyRowMobile"></div>
			<div v-show="caseMode === 'tabs'" v-else-if="location.view === 'home' || location.view === 'search'" role="group" :aria-label="shellCopy.view" :class="$style.lookDayTabs">
				<span :class="$style.lookDayPill" :data-tab="homeTab" aria-hidden="true"></span>
				<button type="button" :aria-pressed="homeTab === 'today'" @click="homeTab = 'today'"><span v-if="homeTab === 'today'" :class="$style.lookDayWord"><HataShellIcon :class="$style.lookIconPop" name="today" :stroke="2" style="opacity: 0"/><span :class="$style.lookWordIn">Today</span></span><span v-else>Today</span></button>
				<button type="button" :aria-pressed="homeTab === 'timeline'" @click="homeTab = 'timeline'"><span v-if="homeTab === 'timeline'" :class="[$style.lookDayWord, $style.lookDayWide]"><HataShellIcon :class="$style.lookIconPop" name="timeline" :stroke="2" style="opacity: 0"/><span :class="$style.lookWordIn">Timeline</span></span><span v-else>Timeline</span></button>
			</div>
			<div v-show="caseMode === 'tabs'" v-else-if="location.view === 'apps'" role="group" :aria-label="shellCopy.appType" :class="$style.lookDayTabs">
				<span :class="$style.lookDayPill" :data-tab="appsKind" aria-hidden="true"></span>
				<button type="button" :aria-pressed="appsKind === 'hatask'" @click="appsKind = 'hatask'">Hatask App</button>
				<button type="button" :aria-pressed="appsKind === 'hataskey'" @click="appsKind = 'hataskey'">Hataskey App</button>
			</div>
			<nav v-show="caseMode === 'tabs'" v-else ref="screenCapsule" :class="$style.lookScreens" :aria-label="shellCopy.screens">
				<button v-for="screen in appCapsuleScreens" :key="screen.id" type="button" :class="[$style.lookTab, isTemporaryScreen(screen) && $style.lookTemporary]" :aria-label="screenLabel(screen)" :title="screenLabel(screen)" :aria-current="isCurrent(screen) ? 'page' : undefined" @click="openScreen(screen)"><HataFeatureIcon v-if="hataFeatureForScreen(screen.id)" bare :feature="hataFeatureForScreen(screen.id)!" :size="isCurrent(screen) ? 22 : 26"/><i v-else :class="screen.icon" aria-hidden="true"></i><span v-if="isCurrent(screen)" :class="[$style.lookWord, $style.lookWordIn]">{{ screenLabel(screen) }}</span></button>
				<HatagoesSupportButton bare :current="location.view === 'app' && currentScreen?.id === 'hatask.support'" :class="[$style.lookTab, $style.lookExtra]" @open="leavePane(() => navigate('/hatask?tab=support'))"/>
				<button v-for="screen in activeStaffScreens" :key="screen.id" type="button" :class="[$style.lookTab, $style.lookExtra]" :aria-label="screenLabel(screen)" :title="screenLabel(screen)" :aria-current="isCurrent(screen) ? 'page' : undefined" @click="openScreen(screen)"><HataFeatureIcon v-if="hataFeatureForScreen(screen.id)" bare mode="theme" :feature="hataFeatureForScreen(screen.id)!" :size="20"/><i v-else :class="screen.icon" aria-hidden="true"></i></button>
			</nav>
			<MkConnectionStrip v-if="connectionOwned && narrowShell" place="case" :class="$style.connectionStrip"/>
			<div ref="mobileNoticeHost" :class="$style.mobileNoticeHost" :style="noticeHostStyle"></div>
		</div>
	</div>
	</template>
	<template v-else>
	<header ref="shellHeader" :class="$style.header" :data-home="location.view === 'home'" :data-mobile-hatady="mobileHatady && hasScreenCapsule" :data-centered-brand="brandApp !== 'hatady' && !inWindow">
		<div :class="$style.brandGroup">
			<button ref="exitButton" type="button" :class="$style.iconButton" :aria-label="shellCopy.exit" :title="shellCopy.exit" @click="requestExit"><i class="ti ti-x" aria-hidden="true"></i></button>
			<button v-if="mobileHatady && !hasScreenCapsule" type="button" :class="$style.navBack" :aria-label="shellCopy.goBack" :title="shellCopy.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
			<button v-if="!mobileHatady" type="button" :class="$style.brand" :aria-label="brandLabel" @click="openBrandHome"><HataAppLogo :key="brandApp" :monochrome="brandOnDark" :app="brandApp" :size="narrowShell ? 20 : 24" motion="startup" :active="shellActive" :tapSequence="logoTapSequence[brandApp]"/><Transition mode="out-in" :enterActiveClass="$style.brandEnter" :leaveActiveClass="$style.brandLeave" :enterFromClass="$style.brandHidden" :leaveToClass="$style.brandHidden"><HataAppWordmark :key="brandApp" :class="$style.brandText" :app="brandApp" :onDark="brandOnDark"/></Transition></button>
		</div>
		<div :class="$style.appsSlot"><nav ref="appsCapsule" :class="$style.apps" :data-connection="connectionStripOpen" :style="{ '--hg-app-count': otherApps.length + (narrowShell ? 1 : 2) }" :aria-label="shellCopy.apps" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut">
			<HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && !narrowShell && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/>
			<button type="button" aria-label="Hatask" title="Hatask" :aria-current="location.view === 'home' ? 'page' : undefined" @click="tapLogo('hatask'); switchToHataskHome()"><HataAppLogo bare app="hatask" :size="20" :active="shellActive" :tapSequence="logoTapSequence.hatask"/><HataAppWordmark app="hatask" :onDark="brandOnDark" :inheritColor="location.view === 'home'"/></button>
			<button v-if="!narrowShell" type="button" aria-label="Apps" title="Apps" @click="openApps"><HataShellIcon name="apps" viewBox="2.4 2.4 19.2 19.2" :size="20" :stroke="1.9"/><span :class="$style.wordmark">Apps</span></button>
			<button v-for="app in otherApps" :key="app.id" type="button" :aria-label="app.label" :title="app.label" :aria-pressed="location.view === 'app' && location.app === app.id" @click="tapLogo(app.id); openApp(app.id)"><HataAppLogo bare :app="app.id" :size="20" :active="shellActive" :tapSequence="logoTapSequence[app.id]"/><HataAppWordmark :app="app.id" :onDark="brandOnDark" :inheritColor="location.view === 'app' && location.app === app.id"/></button>
			<span :class="$style.activePill" data-kyu-pill :style="appsPillStyle" aria-hidden="true"></span>
			<MkConnectionStrip v-if="connectionOwned && !narrowShell" place="case" :class="$style.connectionStrip"/>
			<div ref="desktopNoticeHost" :class="$style.noticeHost" :style="noticeHostStyle"></div>
		</nav></div>
		<div :class="$style.actions">
			<button ref="legacyCreateButton" type="button" :class="$style.createButton" :data-open="createOpen" :aria-label="shellCopy.create" :title="shellCopy.create" :aria-expanded="createOpen" @pointerdown="startLongPress" @pointerup="endLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @click="showCreate"><i class="ti ti-plus"></i></button>
			<button ref="searchButton" type="button" data-header-action="search" :aria-label="shellCopy.searchEverywhere" :title="shellCopy.searchEverywhere" @click="openSearch"><i class="ti ti-search"></i></button>
			<button type="button" data-header-action="notifications" :aria-label="shellCopy.threeAppNotifications" :title="shellCopy.threeAppNotifications" @click="openNotifications"><i class="ti ti-bell"></i><span v-if="unread" :class="$style.badge">{{ unread > 99 ? '99+' : unread }}</span></button>
			<div v-if="mobileHatady" v-show="hasScreenCapsule" ref="hatadyMobileDate" :class="$style.hatadyDate"></div>
			<button v-if="currentScreen?.id !== 'hatask.support-admin'" type="button" data-header-action="settings" :aria-label="shellCopy.settings" :title="shellCopy.settings" @click="openShellSettings"><i class="ti ti-settings"></i></button>
			<button type="button" data-header-action="refresh" :aria-label="shellCopy.reload" :title="shellCopy.reload" :disabled="refreshing" @click="refresh"><i class="ti ti-refresh" aria-hidden="true"></i></button>
			<button v-if="mobileHatady && hasScreenCapsule" type="button" :class="$style.directoryButton" :aria-label="shellCopy.allApps" :title="shellCopy.allApps" @click="openDirectory"><i class="ti ti-layout-grid" aria-hidden="true"></i></button>
		</div>
	</header>
	<nav ref="screenNav" :class="$style.screenNav" :data-home="location.view === 'home'" :data-hatady="hatadyHeaderVisible" :data-mobile-hatask="narrowShell && location.view === 'app' && location.app === 'hatask' && hasScreenCapsule" :data-notification="noticeGlowVisible" :aria-label="shellCopy.screens">
		<div v-show="hatadyHeaderVisible && !narrowShell" ref="hatadyHeaderDate" :class="$style.hatadyDate"></div>
		<button v-if="location.view !== 'home' && (!mobileHatady || hasScreenCapsule)" type="button" :class="$style.navBack" :aria-label="shellCopy.goBack" :title="shellCopy.goBack" @click="back"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<div v-show="hasScreenCapsule" :class="$style.screenCapsuleSlot"><div ref="mobileNoticeSurface" :class="$style.mobileNoticeSurface" :data-connection="connectionStripOpen" data-connection-radius="26" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut">
			<HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && narrowShell && hasScreenCapsule && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/>
			<div ref="screenCapsule" :class="$style.screenCapsule">
			<template v-if="location.view === 'app'">
				<button v-for="screen in appCapsuleScreens" :key="screen.id" type="button" :class="{ [$style.temporaryScreen]: isTemporaryScreen(screen) }" :aria-label="screenLabel(screen)" :title="screenLabel(screen)" :aria-current="isCurrent(screen) ? 'page' : undefined" @click="openScreen(screen)"><HataFeatureIcon v-if="hataFeatureForScreen(screen.id)" bare :feature="hataFeatureForScreen(screen.id)!" :size="20"/><i v-else :class="screen.icon" aria-hidden="true"></i><Transition :enterActiveClass="$style.navEnter" :leaveActiveClass="$style.navLeave" :enterFromClass="$style.navHidden" :leaveToClass="$style.navHidden"><span v-if="isCurrent(screen)" :class="screen.id === 'hatask.apps' || screen.id === 'hatask.tools' ? $style.wordmark : undefined">{{ screenLabel(screen) }}</span></Transition></button>
			</template>
				<span :class="$style.activePill" data-kyu-pill :style="screensPillStyle" aria-hidden="true"></span>
			</div>
			<MkConnectionStrip v-if="connectionOwned && narrowShell" place="case" :class="$style.connectionStrip"/>
			<div ref="mobileNoticeHost" :class="$style.mobileNoticeHost" :style="noticeHostStyle"></div>
		</div></div>
		<div v-show="hatadyHeaderVisible" ref="hatadyHeaderActions" :class="$style.hatadyActions">
			<div v-if="narrowShell" ref="hatadyMobileOverview" :class="$style.hatadyOverview"></div>
		</div>
		<button v-if="!isDetail && (location.view === 'app' ? location.app === 'hatask' : narrowShell || location.view === 'home')" type="button" :class="$style.directoryButton" :aria-label="shellCopy.allApps" :title="shellCopy.allApps" :aria-current="location.view === 'screens' ? 'page' : undefined" @click="openDirectory"><i class="ti ti-layout-grid" aria-hidden="true"></i></button>
		<HatagoesSupportButton v-if="location.view === 'app' && location.app === 'hatask'" :monochrome="brandOnDark" :class="$style.staffButton" @open="leavePane(() => navigate('/hatask?tab=support'))"/>
		<button v-for="screen in activeStaffScreens" :key="screen.id" type="button" :class="$style.staffButton" :aria-label="screenLabel(screen)" :title="screenLabel(screen)" :aria-current="isCurrent(screen) ? 'page' : undefined" @click="openScreen(screen)"><HataFeatureIcon v-if="hataFeatureForScreen(screen.id)" :feature="hataFeatureForScreen(screen.id)!" :size="24" :mode="brandOnDark ? 'mono-dark' : 'color'"/><i v-else :class="screen.icon" aria-hidden="true"></i></button>
		<button v-if="location.view === 'app' && location.app === 'hatafeed'" type="button" :class="$style.projectButton" :aria-label="shellCopyX.switchProjectTo({ p: appearances.hatafeed?.projectName || shellCopy.currentProject })" :title="appearances.hatafeed?.projectName || shellCopy.switchProject" @click="openProjectSwitch"><i class="ti ti-folders" aria-hidden="true"></i><span>{{ appearances.hatafeed?.projectName || shellCopy.switchProject }}</span><i class="ti ti-chevron-down" aria-hidden="true"></i></button>
		<div ref="fallbackNoticeSurface" :class="$style.fallbackNoticeSurface" :data-notification="shellActive && narrowShell && !hasScreenCapsule && !dialogNoticeTarget && ownsNoticeSurface && noticeGlowVisible" @pointerenter="onNoticePointerEnter" @pointerleave="noticeHovered = false" @pointercancel="noticeHovered = false" @focusin="onNoticeFocusIn" @focusout="onNoticeFocusOut"><HatagoesNoticeBloom v-if="shellActive && !dialogNoticeTarget && noticeGlowVisible && narrowShell && !hasScreenCapsule && noticeGeometryReady" :class="$style.noticeBloom" :data-leaving="noticeGlowLeaving" aria-hidden="true" :viewBox="noticeViewBox" :svgStyle="noticeSvgStyle" :paths="noticePaths" :source="noticeBloomSource"/><div ref="fallbackNoticeHost" :class="$style.mobileNoticeHost" :style="noticeHostStyle"></div></div>
	</nav>
	</template>
	<div :class="$style.body">
		<div ref="contentSurface" :class="$style.content" :data-panel="pcHataskScreen" @pointerdown.capture="rememberPanelOrigin">
			<div v-if="message" :class="$style.message" role="alert">{{ message }} <button type="button" :aria-label="shellCopy.close" @click="message = ''">×</button></div>
			<!-- 段階①b: PC で Hatask の画面を開いたときの帯（キャンバス MergedPC の、広がったパネルの上の ← ・ホーム・題名） -->
			<!-- 旗鯖fork(2026-11-18 利用者の指示): 開いたアプリの題名は真ん中に。← とホームは左、右は同じ幅の空きで釣り合わせる -->
			<div v-if="pcHataskScreen" :class="$style.panelBar">
				<div :class="$style.panelActions">
					<button type="button" :class="[$style.lookIcon, $style.lookRing]" :aria-label="shellCopy.back" :title="shellCopy.back" @click="back"><HataShellIcon name="back" :stroke="2"/></button>
					<button type="button" :class="[$style.lookIcon, $style.lookRing]" :aria-label="shellCopy.home" :title="shellCopy.home" @click="common('home')"><HataShellIcon name="home"/></button>
				</div>
				<h2 :class="$style.panelTitle" data-season-heading>{{ currentScreen ? screenLabel(currentScreen) : 'Hatask' }}</h2>
				<span aria-hidden="true"></span>
			</div>
			<!-- 段階②: スマホの Today も Hatask の小窓。HatagoesNewHome は Timeline のタブ（タイムラインと投稿シート）だけを受け持つ -->
			<div v-show="(location.view === 'home' || location.view === 'search') && narrowShell && homeTab === 'timeline'" ref="homeScrollEl" data-hatagoes-home-scroll :class="[$style.common, $style.homeScroll]"><HatagoesNewHome v-if="visited.narrow" ref="newHomeRef" v-model:tab="homeTab" :composeTarget="narrowShell ? mobileComposeSlot : null" :theme="shellLook" :externalCase="narrowShell" :layout="narrowShell ? 'mobile' : 'desktop'" :launcherApps="launcherApps" :revision="revision" :userName="$i ? $i.name || $i.username : null" :active="shellActive && narrowShell && homeTab === 'timeline' && (location.view === 'home' || location.view === 'search')" :busyTodoIds="busyTodoIds" :busyActions="busyActions" @navigate="navigate" @create="create" @toggleTodo="toggleTodo" @recordMood="recordMood" @water="water" @recordMeal="recordMeal" @openApp="openHomeLauncherScreen" @allApps="openAllDirectory" @notifications="openNotifications"/></div>
			<div v-show="location.view === 'notifications'" :class="[$style.common, noticeHyTheme ? ['hatady-scope', $style.noticeHy] : undefined]" :data-hatady-theme="noticeHyTheme ?? undefined"><HataNotifications :theme="noticeHyTheme ? null : shellLook" :layout="narrowShell ? 'mobile' : 'desktop'" :active="shellActive && location.view === 'notifications'" :pollingActive="shellActive" :revision="revision" :openTab="noticeOpenTab" @count="unread = $event" @navigate="navigate"/></div>
			<div v-show="location.view === 'apps'" :class="$style.common"><HatagoesAppsView v-model:kind="appsKind" :motion="lookMotion" :slides="!narrowShell && shellActive && location.view === 'apps' ? appsSlides : NO_APPS_SLIDES" :hataskApps="hataskAppScreens" :hataskeyApps="hataskeyAppScreens" :layout="narrowShell ? 'mobile' : 'desktop'" :externalCase="narrowShell" @open="openHomeLauncherScreen"/></div>
			<div v-if="visited.settings" v-show="location.view === 'settings'" :class="$style.common">
				<HatagoesSettings :monochrome="brandOnDark" :pins="visiblePins" :appPins="visibleAppPins" :availableApps="availableAppIds" :look="lookView.theme()" :homeLayout="prefs.homeLayout.value" :canEditHomeInPlace="!narrowShell" :lookReady="look.ready.value" :lookSaving="look.saving.value" :ready="prefs.ready.value" :saving="prefs.saving.value" :error="prefs.error.value" :screens="screens" :hataskReveal="hataskSettingsReveal" @retry="prefs.load" @saveLook="saveLook" @appSettings="openAppSettings" @editAppPins="editAppPins" @navigate="navigate" @hataskChanged="applyHataskSettings" @hataskTutorial="reopenHataskTutorial" @saveHomeLayout="saveHomeLayout" @editHomeLayout="startHomeEdit"/>
			</div>
			<HatagoesPane v-for="slot in slots" v-show="paneShown(slot)" :key="slot.key" :class="$style.appPane" :data-home-pane="homePane && slot.key === 'hatask' || undefined" :monochrome="brandOnDark" :app="slot.app" :path="slot.path" :appearance="appearances[slot.app]" :launcherApps="launcherApps" :wide="!narrowShell" :hatadyHeaderDate="narrowShell ? hatadyMobileDate : hatadyHeaderDate" :hatadyHeaderActions="hatadyHeaderActions" :hatadyHeaderOverview="narrowShell ? hatadyMobileOverview : hatadyHeaderActions" :newLook="shellLook" :lookChosen="lookView.chosen()" :windowed="inWindow" :homeLayout="prefs.homeLayout.value" :saveHomeLayout="saveHomeLayout" :homeEditing="homeEditing" :darkSync="darkSync" :feedHeader="feedHeaderHost" :feedCase="feedCaseHost" :feedOverlay="feedOverlay" :hatadyLookActions="hatadyLookActions" :hatadyLookRow2="hatadyLookRow2" :hatadyLookPop="hatadyLookPop" :active="shellActive && !returnSettling && paneShown(slot)" @endHomeEdit="homeEditing = false" @navigate="(path, replace) => navigateFromPane(slot, path, replace)" @shellNavigate="navigate" @create="create" @closeCreate="closeCreate" @notifications="openNotifications" @settings="openAppSettings" @register="registerBridge" @unregister="unregisterBridge" @appearance="appearances[slot.app] = $event" @mode="appModes[slot.app] = $event" @changed="changed" @exit="exit" @leave="leaveShellTo($event)" @openLauncherScreen="openHomeLauncherScreen" @openAllApps="openDirectory"/>
		</div>
	</div>
	<!-- 旗鯖fork(2026-11-19 利用者の指摘): スマホの Timeline の＋で開く投稿欄は、＋メニューと同じく下のナビの真上に出してナビとつなげる（前は下のナビの下に隠れていた）。中身は HatagoesNewHome が Teleport で入れる。＋メニュー（HatagoesCreateHost）と同時には開かない -->
	<div ref="mobileComposeSlot" :class="$style.mobileComposeSlot"></div>
	<HatagoesCreateHost :open="createOpen" :mobile="narrowShell" :look="lookShell" :motionStyle="shellMode === 'hatafeed' ? 'feed' : undefined" :anchor="narrowShell ? null : shellMode === 'legacy' ? legacyCreateButton : pcCreateButton" :maxHeight="mobileCreateMaxHeight" :returnFocus="mobileCreateButton" @close="closeCreate" @closed="clearCreate">
		<section :class="[$style.createMenu, $style.overlayTheme, themeClasses]" :data-feed="feedCreateMenu || undefined" :data-window="inWindow || undefined" :data-mobile="narrowShell" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle" role="dialog" data-hatagoes-create-menu :aria-label="shellCopy.create" :aria-modal="narrowShell ? 'true' : undefined">
			<!-- 旗鯖fork(2026-11-18 利用者の指示): 閉じるのは上の＋（開いているあいだは×）。メニューの中の×は置かない（Esc・外側を押しても閉じる） -->
			<!-- 旗鯖fork(2026-11-20 利用者の指示): 新しいデザインで「予定」を選んだときは、ケースを予定の作成欄（HataskEventComposer）だけにする（見出しとメニューは隠す） -->
			<!-- 旗鯖fork(2026-11-24): HataFeed の PC の＋は、キャンバス HataFeedPC の「Create」（作成と移動・他のアプリ） -->
			<HataFeedCreateMenu v-if="feedCreateMenu" :isStaff="!!($i?.isAdmin || $i?.isModerator)" :canManage="canManageEmoji()" @pick="feedCreate" @other="feedOther"/>
			<header v-if="!createComposerOnly && !feedCreateMenu"><h2>{{ inlineCreateLabel || shellCopy.create }}</h2></header>
			<p v-if="createLoading" role="status">{{ shellCopy.openingEditor }}</p>
			<p v-if="message" role="alert">{{ message }}</p>
			<div ref="createSurface" class="htk-root htk-goes-inline" :data-mode="appModes.hatask" :class="$style.createSurface" data-embedded="true" :data-theme="appearances.hatask?.theme" :style="appearances.hatask?.cssVars"></div>
			<template v-if="!createComposerOnly && !feedCreateMenu">
			<template v-if="location.view !== 'app' && recentCreates.length">
				<h3>{{ shellCopy.recentlyCreated }}</h3><button v-for="item in recentCreates" :key="`${item.app}:${item.kind}`" type="button" @click="create(item.app, item.kind)">{{ appNames[item.app] }} · {{ item.label }}</button>
			</template>
			<section :class="$style.appPins">
				<header>
					<h3 v-if="appPinned.length">{{ shellCopy.plusMenuItems }}</h3>
					<h3 v-else :class="$style.appPinHeading"><button type="button" :class="$style.appDisclosure" :aria-expanded="emptyAppPinsExpanded" @click="emptyAppPinsExpanded = !emptyAppPinsExpanded">{{ shellCopy.plusMenuItems }}<i class="ti ti-chevron-down" aria-hidden="true"></i></button></h3>
					<button v-if="showAppPinActions" type="button" :aria-label="shellCopy.editPlusMenuItems" :title="shellCopy.editPlusMenuItems" @click="editAppPins"><i class="ti ti-pin" aria-hidden="true"></i>{{ shellCopy.edit }}</button>
				</header>
				<div v-if="showAppPinActions" :class="$style.appPinGrid"><button v-for="screen in appPinned" :key="screen.id" type="button" :aria-label="screen.label" @pointerdown="startAppPinPress" @pointerup="cancelLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @contextmenu.prevent="editAppPins" @click="openAppPin(screen)"><HataFeatureIcon v-if="hataFeatureForScreen(screen.id)" :feature="hataFeatureForScreen(screen.id)!" :size="28" :mode="brandOnDark ? 'mono-dark' : 'color'"/><i v-else :class="screen.icon" aria-hidden="true"></i>{{ screen.label }}</button><button type="button" @click="editAppPins"><i class="ti ti-plus" aria-hidden="true"></i>{{ shellCopy.add }}</button></div>
			</section>
			<section><h3>{{ shellCopyX.createAndGo({ p: appNames[createApp] }) }}</h3><div :class="$style.quickGrid"><button v-for="item in contextualCreates(createApp)" :key="item.kind" type="button" @click="create(createApp, item.kind)"><i :class="item.icon" aria-hidden="true"></i>{{ item.label }}</button></div></section>
			<section :class="$style.otherApps">
				<h3>{{ shellCopy.otherApps }}</h3><div v-for="app in apps.filter(item => item.id !== createApp)" :key="app.id">
					<button type="button" :class="$style.appDisclosure" :aria-expanded="expandedCreateApps.includes(app.id)" :aria-controls="`hg-create-${app.id}`" @click="toggleCreateApp(app.id)"><HataAppLogo :app="app.id" :size="18" :monochrome="brandOnDark"/><HataAppWordmark :app="app.id" :onDark="brandOnDark"/><i class="ti ti-chevron-down" aria-hidden="true"></i></button>
					<Transition :enterActiveClass="$style.disclosureActive" :leaveActiveClass="$style.disclosureActive" :enterFromClass="$style.disclosureClosed" :leaveToClass="$style.disclosureClosed"><div v-show="expandedCreateApps.includes(app.id)" :id="`hg-create-${app.id}`" :class="$style.createOptions"><div><div :class="$style.quickGrid"><button v-for="item in createKinds[app.id]" :key="item.kind" type="button" @click="create(app.id, item.kind)"><i :class="item.icon" aria-hidden="true"></i>{{ item.label }}</button></div></div></div></Transition>
				</div>
			</section>
			</template>
		</section>
	</HatagoesCreateHost>
	<div ref="mobileDock" :class="$style.mobileDock" :data-feed="shellMode === 'hatafeed' || undefined" :data-create-expanded="(createOpen || mobileComposeOpen) && narrowShell" :data-create-layer="mobileCreateExpanded || mobileComposeOpen" :data-compose-ring="mobileComposeRing ? 'true' : undefined" :style="mobileComposeRing ? { '--hg-compose-ring-color': mobileComposeRing.color, '--hg-compose-ring-width': `${mobileComposeRing.width}px` } : undefined">
	<!-- 旗鯖fork: 段階6.5。下のナビはキャンバス（Mobile）どおり。Hatask の中でも出す（利用者の裁定。キャンバスの右下の＋はこの＋に置き換え）。 -->
	<nav v-if="shellMode !== 'legacy'" ref="mobileCapsule" :class="$style.lookNav" :aria-label="shellCopy.appNavigation">
		<button type="button" aria-label="Today" :aria-current="location.view === 'home' ? 'page' : undefined" @click="common('home')"><HataAppMark app="hatask" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Today</span></button>
		<button type="button" aria-label="Apps" :aria-current="location.view === 'apps' ? 'page' : undefined" @click="common('apps')"><HataShellIcon name="apps" :size="24" :stroke="1.9"/><span :class="$style.lookWord">Apps</span></button>
		<div :class="$style.lookCreateSlot"><button ref="mobileCreateButton" type="button" :class="$style.lookCreate" :data-open="createOpen || mobileComposeOpen" :aria-label="createOpen ? shellCopy.closeCreate : mobileComposeOpen ? shellCopy.closePostForm : location.view === 'home' && homeTab === 'timeline' ? shellCopy.post : mobileCapture?.label ?? shellCopy.create" :aria-expanded="createOpen || mobileComposeOpen" :title="location.view === 'home' && homeTab === 'timeline' ? shellCopy.post : shellCopy.create" @pointerdown="startLongPress" @pointerup="endLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @click="showCreate"><HataShellIcon name="plus" :size="22" :stroke="2.2"/></button></div>
		<button type="button" aria-label="Hatady" :aria-current="location.view === 'app' && location.app === 'hatady' ? 'page' : undefined" @click="openApp('hatady')"><HataAppMark app="hatady" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">Hatady</span></button>
		<button v-if="canFeed" type="button" aria-label="HataFeed" :aria-current="location.view === 'app' && location.app === 'hatafeed' ? 'page' : undefined" @click="openApp('hatafeed')"><HataAppMark app="hatafeed" :size="24" cut="var(--hl-panel)"/><span :class="$style.lookWord">HataFeed</span></button>
	</nav>
	<nav v-else ref="mobileCapsule" :class="$style.mobileNav" data-kyu-card="after" :aria-label="shellCopy.appNavigation">
		<button type="button" aria-label="Today" :aria-current="location.view === 'home' ? 'page' : undefined" @click="tapLogo('hatask'); switchToHataskHome()"><HataAppLogo bare app="hatask" :size="location.view === 'home' ? 28 : 32" :active="shellActive" :tapSequence="logoTapSequence.hatask"/><span v-if="location.view === 'home'">Today</span></button>
		<button type="button" aria-label="Apps" :aria-current="location.view === 'apps' ? 'page' : undefined" @click="common('apps')"><HataShellIcon name="apps" :size="location.view === 'apps' ? 26 : 30" :stroke="1.9"/><span v-if="location.view === 'apps'">Apps</span></button>
		<button ref="mobileCreateButton" type="button" :class="$style.mobileCreate" :data-open="createOpen || mobileComposeOpen" :aria-label="createOpen ? shellCopy.closeCreate : mobileComposeOpen ? shellCopy.closePostForm : location.view === 'home' && homeTab === 'timeline' ? shellCopy.post : mobileCapture?.label ?? shellCopy.create" :aria-expanded="createOpen || mobileComposeOpen" :title="location.view === 'home' && homeTab === 'timeline' ? shellCopy.post : shellCopy.create" @pointerdown="startLongPress" @pointerup="endLongPress" @pointerleave="cancelLongPress" @pointercancel="cancelLongPress" @click="showCreate"><i class="ti ti-plus" aria-hidden="true"></i></button>
		<button type="button" aria-label="Hatady" :aria-current="location.view === 'app' && location.app === 'hatady' ? 'page' : undefined" @click="tapLogo('hatady'); openApp('hatady')"><HataAppLogo bare app="hatady" :size="location.view === 'app' && location.app === 'hatady' ? 28 : 32" :active="shellActive" :tapSequence="logoTapSequence.hatady"/><HataAppWordmark v-if="location.view === 'home' || location.view === 'app' && location.app === 'hatady'" app="hatady" :inheritColor="true"/></button>
		<button v-if="canFeed" type="button" aria-label="HataFeed" :aria-current="location.view === 'app' && location.app === 'hatafeed' ? 'page' : undefined" @click="tapLogo('hatafeed'); openApp('hatafeed')"><HataAppLogo bare app="hatafeed" :size="location.view === 'app' && location.app === 'hatafeed' ? 28 : 32" :active="shellActive" :tapSequence="logoTapSequence.hatafeed"/><HataAppWordmark v-if="location.view === 'home' || location.view === 'app' && location.app === 'hatafeed'" app="hatafeed" :inheritColor="true"/></button>
		<span :class="$style.activePill" data-kyu-pill :style="mobilePillStyle" aria-hidden="true"></span>
	</nav>
	</div>
	<!-- 旗鯖fork(2026-11-24): HataFeed のスマホの詳細・下のシートを重ねる面（見出しと下のナビも覆う）。中身は HataFeed の画面が差し込む -->
	<div ref="feedOverlay" :class="$style.feedOverlay"></div>
	<MkHataskeyNotificationToasts v-if="shellActive && !inheritedNotices" :context="noticeContext" :receiveExternal="ownsNoticeSurface"/>
	<!-- 旗鯖fork(2026-12-09 切断表示の作り直し): 切断しているあいだ、お知らせを入れる上のカプセルの外周を点線でなぞる -->
	<MkConnectionOutline v-if="connectionOwned" :target="shellNoticeOutline" :suspended="noticeGlowVisible"/>
	<Teleport to="body">
		<HatagoesDialog :open="shellActive && searchOpen" preferType="dialog" keepRendered @close="closeSearch" @closed="restoreSearchFocus">
			<div :class="[$style.overlayTheme, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle">
				<HatagoesSearch v-if="visited.search" :active="shellActive && searchOpen" :revision="revision" :scope="searchScope" :seed="searchSeed" :monochrome="brandOnDark" @open="openSearchResult" @close="closeSearch"/>
			</div>
		</HatagoesDialog>
		<HatagoesDialog :open="settingsChoiceOpen" @close="settingsChoiceOpen = false">
			<section :class="[$style.choiceMenu, $style.overlayTheme, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle" role="dialog" :aria-label="shellCopy.chooseSettings">
				<h2>{{ shellCopyX.goToAppSettings({ p: appNames[settingsChoiceApp] }) }}</h2>
				<div :class="$style.choiceActions">
					<button type="button" :class="$style.choicePrimary" @click="chooseAppSettings"><i class="ti ti-settings" aria-hidden="true"></i><span>{{ shellCopyX.appSettings({ p: appNames[settingsChoiceApp] }) }}</span></button>
					<button type="button" @click="chooseCommonSettings"><i class="ti ti-apps" aria-hidden="true"></i><span>{{ shellCopy.generalSettings }}</span></button>
					<button type="button" :class="$style.choiceCancel" @click="settingsChoiceOpen = false"><i class="ti ti-x" aria-hidden="true"></i><span>{{ shellCopy.cancel }}</span></button>
				</div>
			</section>
		</HatagoesDialog>
		<HatagoesDialog :open="exitConfirmOpen" preferType="dialog" @close="cancelExit" @closed="restoreExitFocus">
			<section :class="[$style.choiceMenu, $style.overlayTheme, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle" role="dialog" :aria-label="shellCopyX.confirmExitApp({ closingAppName })">
				<h2 :class="$style.exitChoiceTitle"><i class="ti ti-logout-2" aria-hidden="true"></i>{{ shellCopyX.exitAppQuestion({ closingAppName }) }}</h2>
				<div :class="$style.choiceActions">
					<button type="button" :class="$style.choicePrimary" @click="confirmExit"><i class="ti ti-logout-2" aria-hidden="true"></i><span>{{ shellCopy.exitConfirm }}</span></button>
					<button type="button" :class="$style.choiceCancel" @click="cancelExit"><i class="ti ti-x" aria-hidden="true"></i><span>{{ shellCopy.cancel }}</span></button>
				</div>
			</section>
		</HatagoesDialog>
		<HatagoesDialog :open="shellActive && location.view === 'screens'" responsiveSheet @close="closeScreens">
			<div :class="[$style.overlayTheme, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle">
				<HatagoesScreenPicker :title="shellCopy.allApps" :screens="screens" :pins="visiblePins" :appPins="visibleAppPins" :pinLabel="shellCopy.appsShownNavigation" :inlineReorder="false" :showNavigationPins="false" :monochrome="brandOnDark" :ready="prefs.ready.value" :saving="prefs.saving.value" @open="openPickerScreen" @close="closeScreens" @savePins="saveSetting('pins', $event)" @saveAppPins="saveSetting('appPins', $event)" @editPins="openPinSettings"/>
			</div>
		</HatagoesDialog>
		<HatagoesDialog :open="appPinsOpen" responsiveSheet @close="appPinsEditor?.requestClose()">
			<div :class="[$style.overlayTheme, themeClasses]" :data-hatady-theme="activeTheme" :data-look="lookShell || undefined" :style="shellStyle">
				<HatagoesAppPins ref="appPinsEditor" :monochrome="brandOnDark" :pins="visibleAppPins" :screens="screens" :ready="prefs.ready.value" :saving="prefs.saving.value" :error="prefs.error.value" @save="saveSetting('appPins', $event)" @close="appPinsOpen = false"/>
			</div>
		</HatagoesDialog>
	</Teleport>
	<!-- 旗鯖fork(2026-12-02): ハタキュテーマの手描きの線のフィルターと、data-kyu で効く見た目 -->
	<HataKyuLayer v-if="kyuLook"/>
	<!-- 旗鯖fork: 新デザインのテーマ（look）をまだ選んでいない人に、最初のテーマ選択の窓を出す。 -->
	<Teleport to="body">
		<HataLookWelcome v-if="lookWelcome" :migrating="lookMigrating === true" :initial="look.theme()" :saving="look.saving.value" :error="lookError" @preview="lookTrial = $event" @start="startLook"/>
	</Teleport>
</div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue';
import type { Endpoints } from 'misskey-js';
import type { HatagoesApp, HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import { openAppSettings as openSettingsEntry } from '@/utility/open-app-settings.js';
import type { HatagoesCommonView } from '@/utility/hatagoes-navigation.js';
import type { HataGoesAppearance, HataGoesBridge, HataGoesLeaveGuard } from '@/utility/hatagoes-context.js';
import { captureHatagoesPageTurn } from '@/utility/hatagoes-page-motion.js';
import { readAkatsukiUsage } from '@/utility/hatask-akatsuki-usage.js';
import { rankHatagoesLauncherScreens, recordHatagoesScreenUsage } from '@/utility/hatagoes-launcher-usage.js';
import { loadHataskRecapStatus } from '@/utility/hatask-recap-status.js';
import { recordHatagoesHomeUsage } from '@/utility/hatagoes-home-usage.js';
import type { HatagoesRitual } from '@/utility/hatagoes-home-v3.js';
import { $i } from '@/i.js';
import { DI } from '@/di.js';
import { useRouter } from '@/router.js';
import { definePage, provideMetadataReceiver } from '@/page.js';
import { store } from '@/store.js';
import { prefer } from '@/preferences.js';
import { hatadyTheme } from '@/utility/hatady-prefs.js';
import { hatadyDialogSurfaces, hatadyNotice } from '@/utility/hatady-ui.js';
import { hataFeedDraftPromptOpen, registerHataFeedNoticeHost } from '@/utility/hatafeed-ui.js';
import MkHataskeyNotificationToasts from '@/components/MkHataskeyNotificationToasts.vue';
import MkConnectionStrip from '@/components/MkConnectionStrip.vue';
import MkConnectionOutline from '@/components/MkConnectionOutline.vue';
import { connectionStatus, useConnectionHost } from '@/utility/connection-status.js';
import { createHataskeyNotificationToasts, getToastDuration, hataskeyNotificationToastsKey, notificationOutlinePaths, registerNotificationPageContext } from '@/utility/hataskey-notification-toast.js';
import { hataskeyToastCard } from '@/utility/hataskey-toast-card.js';
import { getHatagoesCatalogGroup, getHatagoesScreen, isHatagoesVisibleScreen } from '@/utility/hatagoes-catalog.js';
import { getHatagoesOrigin, hatagoesAppForPath, hatagoesPaneKey, hatagoesScreenPath, hatagoesUrl, isHatagoesCurrentScreen, isHatagoesPath, readHatagoesLocation } from '@/utility/hatagoes-navigation.js';
import { hatagoesSearchResultUrl } from '@/utility/hatagoes-search.js';
import { readHatagoesDeviceCache, writeHatagoesDeviceCache } from '@/utility/hatasaba-device-prefs.js';
import { useHatagoesPreferences } from '@/utility/hatagoes-preferences.js';
import { takeHatagoesHomeEdit } from '@/utility/hatagoes-home-edit.js';
import { canAccessHatagoesFeed, hatagoesScreensFor } from '@/utility/hatagoes-screens.js';
import type { HatagoesPreferenceKey } from '@/utility/hatagoes-preferences.js';
import { isHatagoesHataskPinCandidate } from '@/utility/hatagoes-hatask-pins.js';
import { HATA_GOES_LEAVE_GUARDS, HATA_GOES_SESSION } from '@/utility/hatagoes-context.js';
import { createHataGoesPopupSession } from '@/utility/hatagoes-popup.js';
import HatagoesPane from '@/components/hatagoes/HatagoesPane.vue';
import HatagoesNoticeBloom from '@/components/hatagoes/HatagoesNoticeBloom.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import type { HataApp } from '@/utility/hata-app-brand.js';
import HatagoesNewHome from '@/components/hatagoes/HatagoesNewHome.vue';
import HatagoesAppsView from '@/components/hatagoes/HatagoesAppsView.vue';
import HatagoesAppsCarousel from '@/components/hatagoes/HatagoesAppsCarousel.vue';
import { loadHataAppsExtras } from '@/utility/hata-apps-carousel.js';
import type { HataAppsExtras } from '@/utility/hata-apps-carousel.js';
import { hataLookOverrideKey, hataLookSeason, hataLookVars, hataLookView, isLightHataLook, loadHataLookMigrating, useHataLook } from '@/utility/hata-look.js';
import { hataSeasonVars } from '@/utility/hata-season-art.js';
// 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマ（クリスマス・お正月）のあしらい。根の data-season の下だけに効く
import '@/components/hataseason/hata-season-look.scss';
// Hatask を開く前（Hatady・HataFeed だけを開いたとき）でも、お正月の明朝（Shippori Mincho B1）が読めるように
import '@/components/hatask/hatask-fonts.scss';
import { HATA_SHELL_EXIT_MS, HATA_SHELL_WELCOME_MS, hataShellAppsRank, hataShellMode, hataShellWelcome } from '@/utility/hata-shell.js';
import { welcomeBackState } from '@/utility/welcome-back-display.js';
import type { HataShellAppsKind, HataShellCaseMode } from '@/utility/hata-shell.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import HataFeedCreateMenu from '@/components/hatafeed/HataFeedCreateMenu.vue';
import { canManageEmoji } from '@/utility/hatafeed-emoji-portal.js';
import type { HataFeedCreateKind, HataFeedOtherKind } from '@/components/hatafeed/HataFeedCreateMenu.vue';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import * as os from '@/os.js';
import type { HataLookTheme } from '@/utility/hata-look.js';
import { hataDarkSyncedTheme, hataskHomeDarkSync } from '@/utility/hatask-home-layout.js';
import type { HataskHomeLayout } from '@/utility/hatask-home-layout.js';
import HataLookWelcome from '@/components/hatagoes/HataLookWelcome.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import HataKyuLayer from '@/components/hatakyu/HataKyuLayer.vue';
import { provideHataKyuLook } from '@/utility/hata-kyu-look.js';
import { markHatakyuLookNoticeSeen, maybeShowHatakyuLookNotice } from '@/utility/hatakyu-look-notice.js';
import { useHatakyuBranding } from '@/utility/hatakyu-assets.js';
import HatagoesSearch from '@/components/hatagoes/HatagoesSearch.vue';
// 旗鯖fork: 新デザインの通知ページ（旧 HatagoesNotifications は段階7で撤去）。
import HataNotifications from '@/components/hatagoes/HataNotifications.vue';
import type { HataNoticeTab } from '@/utility/hata-notifications.js';
import HatagoesSettings from '@/components/hatagoes/HatagoesSettings.vue';
import HatagoesScreenPicker from '@/components/hatagoes/HatagoesScreenPicker.vue';
import HatagoesAppPins from '@/components/hatagoes/HatagoesAppPins.vue';
import HatagoesSupportButton from '@/components/hatask/HatagoesSupportButton.vue';
import { useHataMascotSuppression } from '@/utility/hata-mascot-suppression.js';
import HatagoesDialog from '@/components/hatagoes/HatagoesDialog.vue';
import HatagoesCreateHost from '@/components/hatagoes/HatagoesCreateHost.vue';
import { i18n } from '@/i18n.js';
const shellCopy = i18n.ts._hata._hatask._shell;
const shellCopyX = i18n.tsx._hata._hatask._shell;

const router = useRouter();
const closeWindow = inject(DI.pageWindowClose, null);
/** 段階③: デッキ UI の窓（MkPageWindow）の中。窓の幅でもスマホの形にせず、PC の見出しと2列のホームで出す（キャンバス MergedDeck）。 */
const inWindow = !!closeWindow;
const prefs = useHatagoesPreferences();
// 旗鯖fork: HataGoes リデザイン。新しいホームは設定でオンにした人だけ（新しい画面が揃うまで既定は旧ホーム）。
const newHomeRef = ref<InstanceType<typeof HatagoesNewHome> | null>(null);
const mobileComposeSlot = ref<HTMLElement | null>(null);
/** スマホの Timeline の投稿欄が開いているか（下のナビとつなげる・＋を×にする） */
const mobileComposeOpen = computed(() => narrowShell.value && newHomeRef.value?.composeSheetOpen() === true);
// 旗鯖fork(2026-11-20 利用者の指示): 投稿欄の公開範囲の枠色を、つながった下のナビの縁（左右と下）にも続けて描く
const mobileComposeRing = computed(() => mobileComposeOpen.value ? newHomeRef.value?.composeRing() ?? null : null);
const look = useHataLook();
// 旗鯖fork(2026-12-08): 外から見た目が差し込まれたら（Hataskey UI V の臨時のページ。hataLookOverrideKey）、描くテーマと「選び済み」はそれにする。
// 描く所（新ホーム・通知・設定・ペイン・地の色・ハタキュの印・ダーク連動）は look.theme() の代わりに lookView.theme() を読む。差し込みが無ければ今までどおり look
// 旗鯖fork(2026-12-19): 描く所は lookView.look()（テーマを引き継いだアカウントでは当てているテーマの配色）。設定のテーマを選ぶ所は id の lookView.theme() のまま
const lookView = hataLookView(look, inject(hataLookOverrideKey, null));
// 旗鯖fork(2026-12-25): 最初のテーマ選択の窓で選択中は、そのテーマ（lookTrial）で試しに描く。シェルの描く所は、必ず shellLook を読む
// テーマを引き継いだアカウントでは look() が呼ぶたびに新しい配色を作るので、テンプレートからは同じ物を渡す（描き直しのたびにペインの中まで作り直さない）
const shellLook = computed(() => (lookWelcome.value ? lookTrial.value : null) ?? lookView.look());
// 旗鯖fork: 最初のテーマ選択。look が無い人にだけ出す。読み込みに失敗したとき（ready にならない）は出さず、仮のテーマのまま。
// 旗鯖fork(2026-12-08): 差し込みで選び済みのときも出さない（lookView.needsChoice。差し込みが無ければ look.ready && choice === null のまま）
const lookMigrating = ref<boolean | null>(null);
const lookError = ref<string | null>(null);
// 旗鯖fork(2026-12-25): 窓で選択中のテーマ。Start で保存するまでは、シェルとペインを試しに描くためだけに使う（窓が消えたら捨てて、元の配色に戻す）
const lookTrial = ref<HataLookTheme | null>(null);
const lookWelcome = computed(() => shellActive.value && lookView.needsChoice() && lookMigrating.value !== null);
watch(() => lookView.needsChoice(), async needed => {
	if (!needed || lookMigrating.value !== null) return;
	// 見分けられないときは、いまの利用者の大半にあたる「前のバージョンから」の文言にする。
	try { lookMigrating.value = await loadHataLookMigrating(); } catch { lookMigrating.value = true; }
}, { immediate: true });

async function startLook(theme: HataLookTheme) {
	lookError.value = null;
	try {
		await look.save(theme);
		// 初回の一覧で新テーマを見たので、別途案内は出さない
		markHatakyuLookNoticeSeen();
	} catch { lookError.value = shellCopy.couldNotSavePlease; }
}

async function saveLook(theme: HataLookTheme) {
	try { await look.save(theme); } catch { message.value = shellCopy.couldNotSaveTheme; }
}

const location = ref(readHatagoesLocation(router.getCurrentFullPath()));
const shellActive = ref(true);
// KeepAlive で隠れているあいだは、ほかの殻の移動に付いていかない（同じ画面を裏でも作り、同じ API を取ってしまうため）。戻ったときに行き先を合わせる
let keptHidden = false;
// 戻った直後は、中の画面へ行き先だけを先に渡し、次の描画で動かし始める（中の画面が、戻ったのを画面内の移動として動かさないように）
const returnSettling = ref(false);
// 旗鯖fork(2026-12-25): 窓が消えたら（保存した・画面を離れた）、試し塗りと失敗の表示を捨てる
watch(lookWelcome, open => { if (!open) { lookTrial.value = null; lookError.value = null; } });

// 旗鯖fork: 段階6.5 シェルの見た目。Hatady（legacy）はモックができるまで今の2段のまま。
// HataFeed は 2026-11-24 から新しい見出し（キャンバス HataFeedPC / HataFeedMobile。hatafeed-redesign/REDESIGN-PLAN.md）
const narrowShell = ref(false);
const shellMode = computed(() => hataShellMode(location.value, narrowShell.value));
/** 開いたときの「Welcome, ◯◯」を出す見出し。Hatady・HataFeed で開いたときは出さない */
const welcomeShell = computed(() => shellMode.value === 'home' || shellMode.value === 'hatask');
const homeTab = ref<'today' | 'timeline'>('today');
const caseMode = ref<HataShellCaseMode>('tabs');
const welcomeText = computed(() => hataShellWelcome($i ? $i.name || $i.username : null));
const systemReduced = ref(false);
const lookMotion = computed(() => prefer.r.animation.value && !systemReduced.value);
const exiting = ref(false);
let welcomeTimer: number | undefined;
let awaitingWelcomeDecision = false;
let exitTimer: number | undefined;
let reducedMedia: MediaQueryList | undefined;

function onReducedChange() { systemReduced.value = reducedMedia?.matches ?? false; }

/** 開いたときに入れ物で「Welcome, ◯◯」を出し、少ししたらタブに戻す（キャンバスと同じ 1.7 秒）。Hatady・HataFeed で開いたときは出さない。 */
function startWelcome() {
	window.clearTimeout(welcomeTimer);
	awaitingWelcomeDecision = welcomeShell.value && welcomeBackState.value === 'checking';
	if (!welcomeShell.value || welcomeBackState.value !== 'idle') { caseMode.value = 'tabs'; return; }
	caseMode.value = 'welcome';
	welcomeTimer = window.setTimeout(() => { if (caseMode.value === 'welcome') caseMode.value = 'tabs'; }, HATA_SHELL_WELCOME_MS);
}

watch(welcomeBackState, state => {
	if (state === 'showing') {
		awaitingWelcomeDecision = false;
		if (caseMode.value === 'welcome') {
			window.clearTimeout(welcomeTimer);
			caseMode.value = 'tabs';
		}
	} else if (state === 'idle' && awaitingWelcomeDecision && shellActive.value && caseMode.value === 'tabs') {
		startWelcome();
	}
}, { flush: 'sync' });

const closeCancel = ref<HTMLButtonElement>();

useHataMascotSuppression(shellActive);
const shellRoot = ref<HTMLElement>();
const shellHeader = ref<HTMLElement>();
const searchButton = ref<HTMLButtonElement>();
const appsCapsule = ref<HTMLElement>();
const desktopAppTabs = ref<HTMLElement>();
const screenNav = shallowRef<HTMLElement | null>(null);
const hatadyHeaderDate = shallowRef<HTMLElement | null>(null);
const hatadyHeaderActions = shallowRef<HTMLElement | null>(null);
const hatadyMobileDate = shallowRef<HTMLElement | null>(null);
const hatadyMobileOverview = shallowRef<HTMLElement | null>(null);
const mobileNoticeSurface = shallowRef<HTMLElement | null>(null);
const fallbackNoticeSurface = shallowRef<HTMLElement | null>(null);
const desktopNoticeHost = shallowRef<HTMLElement | null>(null);
const mobileNoticeHost = shallowRef<HTMLElement | null>(null);
const fallbackNoticeHost = shallowRef<HTMLElement | null>(null);
const feedHeaderHost = shallowRef<HTMLElement | null>(null);
const feedCaseHost = shallowRef<HTMLElement | null>(null);
const feedOverlay = shallowRef<HTMLElement | null>(null);
const noticeHovered = ref(false);
const noticeFocused = ref(false);

function onNoticePointerEnter(event: PointerEvent) { noticeHovered.value = shellActive.value && ownsNoticeSurface.value && !dialogNoticeTarget.value && event.currentTarget === shellNoticeOutline.value && event.pointerType === 'mouse'; }

function onNoticeFocusIn(event: FocusEvent) { noticeFocused.value = shellActive.value && ownsNoticeSurface.value && !dialogNoticeTarget.value && event.currentTarget === shellNoticeOutline.value && event.target instanceof Element && event.target.matches(':focus-visible'); }

function onNoticeFocusOut(event: FocusEvent) { noticeFocused.value = shellActive.value && ownsNoticeSurface.value && !dialogNoticeTarget.value && event.currentTarget === shellNoticeOutline.value && event.currentTarget instanceof Element && event.relatedTarget instanceof Element && event.currentTarget.contains(event.relatedTarget) && event.relatedTarget.matches(':focus-visible'); }

const inheritedNotices = inject(hataskeyNotificationToastsKey, null);
const noticeContext = inheritedNotices ?? createHataskeyNotificationToasts(computed(() => false), computed(() => false));
provide(hataskeyNotificationToastsKey, noticeContext);
const dialogNoticeTarget = computed(() => shellActive.value ? hatadyDialogSurfaces.value.findLast(element => element.isConnected && !element.closest('[inert]')) ?? null : null);
// スマホで見出しの下の入れ物があるとき（新しい見出しのホームと Hatask、旧2段の画面タブ）は、通知もその入れ物で見せる。
const noticeInCase = computed(() => mobileCase.value || hasScreenCapsule.value);
const noticeTarget = computed(() => dialogNoticeTarget.value ?? (narrowShell.value ? noticeInCase.value ? mobileNoticeHost.value : fallbackNoticeHost.value : desktopNoticeHost.value));
const shellNoticeOutline = computed(() => (narrowShell.value ? noticeInCase.value ? mobileNoticeSurface.value : fallbackNoticeSurface.value : appsCapsule.value) ?? null);
// 面の中の入れ物（data-notice-outline）に出すときは、お知らせの場所だけでなく入れ物のまわりをなぞる
const noticeOutline = computed(() => dialogNoticeTarget.value?.closest<HTMLElement>('[data-notice-outline]') ?? dialogNoticeTarget.value ?? shellNoticeOutline.value);
// 旗鯖fork(2026-12-09 切断表示の作り直し): お知らせを入れる上のカプセルがあるあいだは、切断の帯もそこに入れる（タブのすぐ下）。
// 入れ物の無い狭い画面（fallbackNoticeSurface）では、外側の UI のピルに任せる。小さな画面のダイアログにお知らせを出しているときも、帯はカプセルのまま
const connectionOwned = useConnectionHost('page', computed(() => shellActive.value && (!narrowShell.value || noticeInCase.value)));
const connectionStripOpen = computed(() => connectionOwned.value && connectionStatus.stripOpen.value);
const noticeSurface = {
	active: computed(() => shellActive.value),
	target: noticeTarget,
	outline: noticeOutline,
	animations: computed(() => true),
	forceAnimations: computed(() => true),
	paused: computed(() => noticeHovered.value || noticeFocused.value || hataFeedDraftPromptOpen.value),
};
let releaseNoticeSurface = noticeContext.registerSurface(noticeSurface);
let noticeSurfaceRegistered = true;

function unregisterNoticeSurface() { if (noticeSurfaceRegistered) { releaseNoticeSurface(); noticeSurfaceRegistered = false; } }

function registerNoticeSurface() { if (!noticeSurfaceRegistered) { releaseNoticeSurface = noticeContext.registerSurface(noticeSurface); noticeSurfaceRegistered = true; } }

const ownsNoticeSurface = computed(() => noticeContext.surface.value === noticeSurface);
const heldNoticeHeight = ref(64);
const noticeHostStyle = computed(() => ({ height: shellActive.value && ownsNoticeSurface.value && !dialogNoticeTarget.value && noticeGlowVisible.value ? `${heldNoticeHeight.value}px` : '0px' }));
const noticeGlowVisible = ref(false);
const noticeGlowLeaving = ref(false);
const noticeSize = ref({ width: 0, height: 0, radius: 24 });
const noticeGeometryReady = computed(() => noticeSize.value.width > 4 && noticeSize.value.height > 4);
const noticeSvgStyle = computed(() => ({ width: `${noticeSize.value.width}px`, height: `${noticeSize.value.height}px` }));
const noticeViewBox = computed(() => `0 0 ${noticeSize.value.width} ${noticeSize.value.height}`);
const noticePaths = computed(() => notificationOutlinePaths(noticeSize.value.width, noticeSize.value.height, noticeSize.value.radius, true));
const lastNoticeProgress = ref(100);
const noticeProgress = computed(() => {
	const item = ownsNoticeSurface.value ? noticeContext.items.value[0] : undefined;
	return item ? 100 * (1 - item.elapsed / getToastDuration(item)) : lastNoticeProgress.value;
});
// お知らせの間は毎フレーム変わるので、テンプレートでは読まず、Ref のまま HatagoesNoticeBloom に渡す
const noticeBloomSource = { progress: noticeProgress };
let noticeGlowTimer: number | undefined;

// 旗鯖fork(2026-11-27 利用者の指摘「通知の枠が枠に沿わない」): にじみは入れ物の中に描くので、入れ物のレイアウトの大きさ（offsetWidth/offsetHeight）で測る。
// getBoundingClientRect は拡大縮小の動き（Welcome の入れ物・窓の開く動き）の途中だと縮んだ大きさを返す。
// 入れ物は通知が来ると伸び、PC は幅も動くので、大きさが変わるたびに ResizeObserver で測り直す（前は入れ物・置き場が変わったときに1回測るだけで、伸びた分がはみ出していた）
function measureNoticeOutline() {
	const outline = shellNoticeOutline.value;
	if (!outline) return;
	const rect = outline.getBoundingClientRect();
	noticeSize.value = { width: outline.offsetWidth || rect.width, height: outline.offsetHeight || rect.height, radius: parseFloat(getComputedStyle(outline).borderTopLeftRadius) || 24 };
}

let noticeOutlineObserver: ResizeObserver | undefined;
watch(shellNoticeOutline, element => {
	noticeOutlineObserver?.disconnect();
	if (!element || typeof ResizeObserver === 'undefined') return;
	noticeOutlineObserver ??= new ResizeObserver(() => measureNoticeOutline());
	noticeOutlineObserver.observe(element);
}, { immediate: true, flush: 'post' });

const releaseNoticeReceiver = registerNotificationPageContext(noticeContext, () => shellActive.value && ownsNoticeSurface.value);
const releaseFeedNotice = registerHataFeedNoticeHost({ active: () => shellActive.value && ownsNoticeSurface.value, notify: message => noticeContext.enqueueStatus(message) });
provide(HATA_GOES_SESSION, createHataGoesPopupSession(shellActive));
const leaveGuards = new Set<HataGoesLeaveGuard>();
provide(HATA_GOES_LEAVE_GUARDS, leaveGuards);
const contentSurface = ref<HTMLElement>();
const homeScrollEl = ref<HTMLElement>();
const screenCapsule = ref<HTMLElement>();
const mobileCapsule = ref<HTMLElement>();
const mobileDock = ref<HTMLElement>();
type PillStyle = { transform: string; width: string; height: string; top: string; opacity: string };
const hiddenPill: PillStyle = { transform: 'translateX(0)', width: '0px', height: '0px', top: '0px', opacity: '0' };
const appsPillStyle = ref<PillStyle>(hiddenPill);
const screensPillStyle = ref<PillStyle>(hiddenPill);
const mobilePillStyle = ref<PillStyle>(hiddenPill);
let surfaceMotion: ReturnType<typeof captureHatagoesPageTurn> | undefined;
const appNames = { hatask: 'Hatask', hatady: 'Hatady', hatafeed: 'HataFeed' };
// 旗鯖fork(2026-11-27 利用者の指摘): 閉じる確認は、いま開いているアプリの名前で聞く（Hatady・HataFeed で Hatask の文言を使い回さない）
const closingAppName = computed(() => shellMode.value === 'hatafeed' ? appNames.hatafeed : shellMode.value === 'hatady' ? appNames.hatady : appNames.hatask);
const brandLabel = computed(() => location.value.view === 'app' ? appNames[location.value.app] : location.value.view === 'apps' ? 'Apps' : 'Hatask');
const brandApp = computed<'hatagoes' | HatagoesApp>(() => location.value.view === 'app' ? location.value.app : 'hatagoes');
const logoTapSequence = reactive<Record<HataApp, number>>({ hatagoes: 0, hatask: 0, hatady: 0, hatafeed: 0, hataigo: 0, hatabo: 0 });

function tapLogo(app: HataApp): void { logoTapSequence[app]++; }

function openBrandHome() {
	const app = brandApp.value;
	tapLogo(app);
	if (app === 'hatagoes') common('home');
	else openApp(app);
}

function screenLabel(screen: HatagoesCatalogEntry): string {
	const prefix = `${appNames[screen.app]} `;
	return screen.label.startsWith(prefix) ? screen.label.slice(prefix.length) : screen.label;
}

// 旗鯖fork(2026-12-20): 画面の絞り込みは新しい設定画面（＋メニュー・ナビの候補）と同じ判定を使う（utility/hatagoes-screens.ts）
const canFeed = computed(() => canAccessHatagoesFeed($i));
const apps = computed(() => ([{ id: 'hatask', label: 'Hatask' }, { id: 'hatady', label: 'Hatady' }, { id: 'hatafeed', label: 'HataFeed' }] as const).filter(app => app.id !== 'hatafeed' || canFeed.value));
const availableAppIds = computed(() => apps.value.map(app => app.id));
/** Hatask 統合: Hatask はホームそのもの。アプリの切り替えでは Hatask をホームとして先頭に置き、残りを並べる */
const otherApps = computed(() => apps.value.filter(app => app.id !== 'hatask'));
const hataskCurrent = computed(() => location.value.view === 'home' || location.value.view === 'search' || (location.value.view === 'app' && location.value.app === 'hatask'));
const appsKind = ref<HataShellAppsKind>('hatask');
// Recap のタイルは状態（期間中か）で出し入れする。computed の中で読むので、状態が変わればタイルも変わる
const screens = computed<readonly HatagoesCatalogEntry[]>(() => hatagoesScreensFor($i));
const launcherUsage = ref(readAkatsukiUsage($i?.id));
const launcherApps = computed(() => rankHatagoesLauncherScreens(screens.value, launcherUsage.value));
/** Apps の画面の Hatask App。並びはキャンバス（MergedMobile）どおり。ほかの Hatask の画面はその後ろ */
const hataskAppScreens = computed(() => screens.value.filter(screen => screen.app === 'hatask' && getHatagoesCatalogGroup(screen) === 'hatask' && screen.id !== 'hatask.apps' && screen.id !== 'hatask.tools').sort((left, right) => hataShellAppsRank(left.id) - hataShellAppsRank(right.id)));
/** Apps の画面の Hataskey App。ホームの Hataskey App と同じく、よく使う順 */
const hataskeyAppScreens = computed(() => launcherApps.value.filter(screen => screen.app === 'hatask' && getHatagoesCatalogGroup(screen) !== 'hatask' && screen.id !== 'hatask.tools'));
/** 段階④: Apps の画面のアプリ紹介カルーセル。開くたびに読み直す。見られないアプリのスライドは外す */
const appsExtras = ref<HataAppsExtras | null>(null);
const appsSlides = computed(() => (appsExtras.value?.apps ?? []).filter(slide => screens.value.some(screen => screen.id === slide.app)));
// 出していないときの空の一覧。描画のたびに [] を作ると、Apps の画面が毎回描き直される
const NO_APPS_SLIDES: typeof appsSlides.value = [];
const visiblePins = computed(() => prefs.pins.value.filter(id => { const screen = getHatagoesScreen(id); return !!screen && isHatagoesVisibleScreen(screen); }));
const visibleAppPins = computed(() => prefs.appPins.value.filter(id => { const screen = getHatagoesScreen(id); return !!screen && isHatagoesVisibleScreen(screen); }));
const appPinned = computed(() => visibleAppPins.value.map(getHatagoesScreen).filter((screen): screen is HatagoesCatalogEntry => !!screen && screens.value.some(s => s.id === screen.id)));
const appPinsOpen = ref(false);
const appPinsEditor = ref<InstanceType<typeof HatagoesAppPins> | null>(null);
const staffScreens = computed(() => screens.value.filter(screen => screen.access === 'admin' || screen.access === 'moderator' || screen.access === 'hatafeedStaff'));
const activeStaffScreens = computed(() => {
	const currentLocation = location.value;
	return currentLocation.view === 'app' ? staffScreens.value.filter(screen => screen.app === currentLocation.app && screen.id !== 'hatask.support-admin' && screen.id !== 'hatady.moderation') : [];
});
const appScreens = computed(() => screens.value.filter(screen => location.value.view === 'app' && screen.app === location.value.app && !screen.action && (!staffScreens.value.includes(screen) || screen.id === 'hatady.moderation') && (screen.path === `/${screen.app}` || screen.path.startsWith(`/${screen.app}?`) || screen.id === 'hatafeed.beta')));
const activeHataskPins = computed(() => narrowShell.value ? prefs.hataskPins.value : prefs.hataskPinsDesktop.value);
const hataskPinnedScreens = computed(() => activeHataskPins.value.map(getHatagoesScreen).filter((screen): screen is HatagoesCatalogEntry => !!screen && screens.value.some(item => item.id === screen.id)));
const appCapsuleScreens = computed(() => {
	if (location.value.view !== 'app' || location.value.app !== 'hatask') return appScreens.value;
	const current = screens.value.find(screen => isHatagoesHataskPinCandidate(screen) && isCurrent(screen) && screen.id !== 'hatask.support');
	return current && !hataskPinnedScreens.value.some(screen => screen.id === current.id) ? [...hataskPinnedScreens.value, current] : hataskPinnedScreens.value;
});
const isDetail = computed(() => {
	if (location.value.view !== 'app') return false;
	const url = new URL(location.value.path, 'https://hatagoes.invalid');
	return url.searchParams.has('hgId') || /^\/hatafeed\/(?!beta(?:\/|$))[^/]/u.test(url.pathname);
});
const hasScreenCapsule = computed(() => !isDetail.value && location.value.view === 'app' && appCapsuleScreens.value.length > 0);

// 旗鯖fork(2026-11-24): HataFeed の PC の画面タブ。キャンバス HataFeedPC の tabDefs と同じ並び・名前・アイコン。
// 絵文字は全員（自分の申請）。審査はその中で、モデレーターだけ。
// イシューの詳細（/hatafeed/:id）を開いているあいだはイシューのタブを選んだままにする（キャンバスでは詳細はイシューのタブの中）
const FEED_TAB_DEFS: readonly { screen: string; label: string; icon: HataFeedIconName }[] = [
	{ screen: 'hatafeed.home', label: shellCopy.home, icon: 'home' },
	{ screen: 'hatafeed.issues', label: shellCopy.issues, icon: 'issue' },
	{ screen: 'hatafeed.roadmap', label: shellCopy.roadmap, icon: 'map' },
	{ screen: 'hatafeed.emoji', label: shellCopy.emoji, icon: 'smile' },
	{ screen: 'hatafeed.beta', label: shellCopy.beta, icon: 'flask' },
];
const feedTabs = computed(() => FEED_TAB_DEFS.flatMap(def => {
	const screen = screens.value.find(item => item.id === def.screen);
	if (!screen) return [];
	return [{ screen, label: def.label, icon: def.icon, current: isCurrent(screen) || (def.screen === 'hatafeed.issues' && isDetail.value) }];
}));
const feedOtherApps = computed(() => apps.value.filter(app => app.id !== 'hatafeed'));
// 旗鯖fork(2026-11-26 段階8): Hatady の PC の画面タブ。キャンバス HatadyPC の tabDefs と同じ並び・名前・アイコン（記録タブは外し、日々の記録＝タイムライン）。
// 管理はモデレーターだけ（カタログの権限）。タイムラインは今の「記録」（hatady.records）
const DY_TAB_DEFS: readonly { screen: string; label: string; icon: HatadyIconName }[] = [
	{ screen: 'hatady.home', label: shellCopy.home, icon: 'home' },
	{ screen: 'hatady.collection', label: shellCopy.collection, icon: 'collection' },
	{ screen: 'hatady.records', label: shellCopy.timeline, icon: 'timeline' },
	{ screen: 'hatady.profile', label: shellCopy.me, icon: 'profile' },
	{ screen: 'hatady.moderation', label: shellCopy.moderation, icon: 'shield' },
];
const dyTabs = computed(() => DY_TAB_DEFS.flatMap(def => {
	const screen = screens.value.find(item => item.id === def.screen);
	if (!screen) return [];
	return [{ screen, label: def.label, icon: def.icon, current: isCurrent(screen) }];
}));
const dyOtherApps = computed(() => apps.value.filter(app => app.id !== 'hatady'));
const hatadyLookActions = shallowRef<HTMLElement | null>(null);
const hatadyLookRow2 = shallowRef<HTMLElement | null>(null);
const hatadyLookPop = shallowRef<HTMLElement | null>(null);
const feedProjectName = computed(() => appearances.hatafeed?.projectName || shellCopy.project);

// 旗鯖fork(2026-11-24): HataFeed のスマホの見出しの検索（キャンバス HataFeedMobile の searchWrap）。押すと伸び、フォーカスが外れると .12 秒後に閉じる
const feedSearchOpen = ref(false);
const feedSearchText = ref('');
const feedSearchInput = ref<HTMLInputElement>();
const searchSeed = ref<{ text: string; nonce: number } | null>(null);
let feedSearchTimer: number | undefined;

async function toggleFeedSearch() {
	window.clearTimeout(feedSearchTimer);
	feedSearchOpen.value = !feedSearchOpen.value;
	if (!feedSearchOpen.value) return;
	await nextTick();
	feedSearchInput.value?.focus();
}

function closeFeedSearchLater() {
	window.clearTimeout(feedSearchTimer);
	feedSearchTimer = window.setTimeout(() => { feedSearchOpen.value = false; }, 120);
}

function submitFeedSearch() {
	const text = feedSearchText.value.trim();
	if (!text) return;
	window.clearTimeout(feedSearchTimer);
	searchSeed.value = { text, nonce: (searchSeed.value?.nonce ?? 0) + 1 };
	feedSearchOpen.value = false;
	feedSearchText.value = '';
	openSearch();
}

/** スマホの見出しの下の入れ物（キャンバス）。ホームは Today / Timeline、Hatask は画面タブ。通知・設定の画面には無い。 */
const mobileCase = computed(() => narrowShell.value && shellMode.value !== 'legacy' && (location.value.view === 'home' || location.value.view === 'search' || location.value.view === 'apps' || shellMode.value === 'hatafeed' || shellMode.value === 'hatady' || (shellMode.value === 'hatask' && hasScreenCapsule.value)));

const hatadyHeaderVisible = computed(() => location.value.view === 'app' && location.value.app === 'hatady' && hasScreenCapsule.value);
const mobileHatady = computed(() => narrowShell.value && brandApp.value === 'hatady');
// 札の部品を読み終えるまでは枠を開かない（中身の無い枠だけが先に出るのを防ぐ）
watch([() => shellActive.value && ownsNoticeSurface.value && !dialogNoticeTarget.value, () => hataskeyToastCard.value ? noticeContext.items.value[0]?.id : undefined], ([integrated, id]) => {
	window.clearTimeout(noticeGlowTimer);
	if (!integrated) { noticeGlowVisible.value = false; noticeGlowLeaving.value = false; return; }
	if (id != null) { noticeGlowVisible.value = true; noticeGlowLeaving.value = false; } else if (noticeGlowVisible.value) {
		noticeGlowLeaving.value = true;
		noticeGlowTimer = window.setTimeout(() => { noticeGlowVisible.value = false; noticeGlowLeaving.value = false; }, 550);
	}
});
watch(() => noticeContext.height.value, height => { if (height > 0) heldNoticeHeight.value = Math.max(64, height); }, { immediate: true });
watch([shellNoticeOutline, noticeTarget], () => { noticeHovered.value = false; noticeFocused.value = false; void nextTick(measureNoticeOutline); });
watch(noticeProgress, progress => { if (noticeContext.items.value.length) lastNoticeProgress.value = progress; });
watch(hatadyNotice, notice => { if (!notice || !shellActive.value || !ownsNoticeSurface.value) return; noticeContext.enqueueStatus(notice.message); hatadyNotice.value = null; });
watch(() => noticeContext.surface.value, surface => {
	if (!shellActive.value || surface === noticeSurface || !noticeTarget.value) return;
	const previous = releaseNoticeSurface;
	releaseNoticeSurface = noticeContext.registerSurface(noticeSurface);
	previous();
});
const currentScreen = computed(() => screens.value.find(isCurrent));

function revealCurrentScreen() {
	const capsule = screenCapsule.value;
	const current = capsule?.querySelector<HTMLElement>('[aria-current="page"]');
	if (!capsule || !current || !capsule.clientWidth) return;
	const bounds = capsule.getBoundingClientRect();
	const active = current.getBoundingClientRect();
	const delta = active.left < bounds.left + 4 ? active.left - bounds.left - 4 : active.right > bounds.right - 4 ? active.right - bounds.right + 4 : 0;
	if (delta) capsule.scrollTo({ left: capsule.scrollLeft + delta, behavior: 'smooth' });
}

function measurePill(container: HTMLElement | undefined, destination: typeof appsPillStyle) {
	const current = container?.querySelector<HTMLElement>('button[aria-current="page"], button[aria-pressed="true"]');
	if (!container || !current || !current.offsetWidth) { destination.value = hiddenPill; return; }
	destination.value = { transform: `translateX(${current.offsetLeft}px)`, width: `${current.offsetWidth}px`, height: `${current.offsetHeight}px`, top: `${current.offsetTop}px`, opacity: '1' };
}

function measurePills() {
	measurePill(desktopAppTabs.value ?? appsCapsule.value, appsPillStyle);
	measurePill(screenCapsule.value, screensPillStyle);
	measurePill(mobileCapsule.value, mobilePillStyle);
}

function measureMobileCreateHeight() {
	const height = shellRoot.value?.clientHeight ?? 0;
	if (height <= 0) return;
	mobileCreateMaxHeight.value = Math.max(0, height
		- (shellHeader.value?.offsetHeight ?? 0)
		- (screenNav.value?.offsetHeight ?? 0)
		- (mobileDock.value?.offsetHeight ?? 0)
		- 32);
}

function syncShellSize() {
	narrowShell.value = !inWindow && (shellRoot.value?.clientWidth ?? 1000) <= 850;
	measurePills();
	measureNoticeOutline();
	measureMobileCreateHeight();
}

watch([location, appCapsuleScreens, caseMode, narrowShell], () => { void nextTick(() => { revealCurrentScreen(); measurePills(); measureNoticeOutline(); }); }, { flush: 'post', immediate: true });

// PC の入れ物は中身（Welcome・アプリのタブ・Hatask の画面タブ）で幅が変わる。幅を前後で測って滑らかにつなぐ（キャンバスの .hg-case）。
let caseWidthTimer: number | undefined;
watch([shellMode, caseMode], () => {
	const element = appsCapsule.value;
	if (!element || narrowShell.value || !lookMotion.value || shellMode.value === 'legacy') return;
	const from = element.getBoundingClientRect().width;
	void nextTick(() => {
		const current = appsCapsule.value;
		if (current !== element || !from) return;
		window.clearTimeout(caseWidthTimer);
		current.style.width = '';
		const to = current.getBoundingClientRect().width;
		if (!to || Math.abs(to - from) < 1) return;
		current.style.width = `${from}px`;
		void current.offsetWidth;
		current.style.width = `${to}px`;
		caseWidthTimer = window.setTimeout(() => { current.style.width = ''; measurePills(); }, 560);
	});
}, { flush: 'pre' });

function isCurrent(screen: HatagoesCatalogEntry) {
	return location.value.view === 'app' && isHatagoesCurrentScreen(screen, location.value.path);
}

function isTemporaryScreen(screen: HatagoesCatalogEntry) {
	return location.value.view === 'app' && location.value.app === 'hatask' && !hataskPinnedScreens.value.some(pin => pin.id === screen.id);
}

const slots = reactive<{ key: string; app: HatagoesApp; path: string }[]>([]);
const bridges = new Map<HatagoesApp, HataGoesBridge>();
const waiting = new Map<HatagoesApp, (() => void)[]>();
const visited = reactive({ search: false, settings: false, narrow: false });
// HatagoesNewHome を見せるのはスマホ幅の Timeline だけ。PC では作らない（隠れたままタイムラインを読み、流れてくるノートを溜め続けるため）。
// 一度スマホ幅になったら、画面を広げても外さない（書きかけの投稿欄などを今までどおり残す）
watch(narrowShell, narrow => { if (narrow) visited.narrow = true; }, { flush: 'sync', immediate: true });
// 旗鯖fork(2026-11-20 利用者の指示): 検索ボタンは、開いているアプリ（Hatask・Hatady・HataFeed）の中から探すところから始める。ホームなどでは3つまとめて
const searchScope = computed<'all' | HatagoesApp>(() => location.value.view === 'app' ? location.value.app : 'all');
const searchOpen = ref(false);
const restoreFocusOnSearchClose = ref(false);
const appearances = reactive<Partial<Record<HatagoesApp, HataGoesAppearance>>>({});
const history = ref<string[]>([]);
const revision = ref(0);
const unread = ref(0);
const message = ref('');
const createOpen = ref(false);
const emptyAppPinsExpanded = ref(false);
const showAppPinActions = computed(() => appPinned.value.length > 0 || emptyAppPinsExpanded.value);
watch(() => createOpen.value && appPinned.value.length === 0, empty => {
	if (empty) emptyAppPinsExpanded.value = false;
});
const mobileCreateExpanded = ref(false);
const mobileCreateButton = ref<HTMLButtonElement>();
// 旗鯖fork: PC の見出しの＋。作成メニューはこのボタンの直下に出す。
const pcCreateButton = ref<HTMLButtonElement | null>(null);
// 旗鯖fork(2026-11-18 利用者の指示): Hatady・HataFeed の見出し（2段）の＋。PC では作成メニューをこの直下に出す
const legacyCreateButton = ref<HTMLButtonElement | null>(null);
const mobileCreateMaxHeight = ref(500);

watch([createOpen, narrowShell], ([open, mobile]) => {
	if (open && mobile) mobileCreateExpanded.value = true;
	else if (!mobile) mobileCreateExpanded.value = false;
});

const createSurface = ref<HTMLElement>();
const createLoading = ref(false);
const inlineCreateLabel = ref('');
// 旗鯖fork(2026-11-20): 作成のケースで開いている作成の種類。新しいデザインの「予定」は作成欄だけを出す
const inlineCreateKind = ref('');
// 旗鯖fork(2026-11-21): ToDo の作成欄（HataskTodoComposer）も予定と同じく、ケースを作成欄だけにする
const createComposerOnly = computed(() => createOpen.value && ((lookShell.value && (inlineCreateKind.value === 'event' || inlineCreateKind.value === 'todo')) || (narrowShell.value && inlineCreateKind.value === 'meal')));
const expandedCreateApps = ref<HatagoesApp[]>([]);

function toggleCreateApp(app: HatagoesApp) {
	if (expandedCreateApps.value.includes(app)) expandedCreateApps.value = expandedCreateApps.value.filter(item => item !== app);
	else expandedCreateApps.value = narrowShell.value && location.value.view === 'home' ? [...expandedCreateApps.value, app] : [app];
}

const deviceKey = `hatagoes:state:${$i?.id ?? 'anonymous'}` as const;
const lastPaths: Partial<Record<HatagoesApp, string>> = {};
try {
	const saved = JSON.parse(readHatagoesDeviceCache(deviceKey) ?? '{}');
	for (const app of ['hatask', 'hatady', 'hatafeed'] as const) if (typeof saved[app] === 'string' && hatagoesAppForPath(saved[app]) === app) lastPaths[app] = saved[app];
} catch { /* A corrupt device cache must not affect account records. */ }

function ensureSlot(app: HatagoesApp, path?: string) {
	const key = hatagoesPaneKey(path ?? `/${app}`);
	let slot = slots.find(s => s.key === key);
	if (!slot) { slot = reactive({ key, app, path: path ?? `/${app}` }); slots.push(slot); } else if (path) slot.path = path;
	return slot;
}

/**
 * 旗鯖fork: Hatask 統合の段階①b。PC のホームは Hatask の小窓の「きょう」（HataskNewHome の5列、キャンバス MergedPC）。
 * スマホは今まで通り HatagoesNewHome（段階②でキャンバス MergedMobile に寄せる）。さがすはホームの上に出すので、下はホームのまま。
 */
const pcHome = computed(() => !narrowShell.value && (location.value.view === 'home' || location.value.view === 'search'));
/** 段階②: ホームに Hatask の小窓を出すとき。PC はいつも、スマホは Today のタブのとき（Timeline のタブは HatagoesNewHome）。 */
const homePane = computed(() => (location.value.view === 'home' || location.value.view === 'search') && (!narrowShell.value || homeTab.value === 'today'));
/** PC で Hatask の画面を開いているとき。ホームの上にパネルが広がり、← とホームの帯が付く。 */
const pcHataskScreen = computed(() => !narrowShell.value && location.value.view === 'app' && location.value.app === 'hatask' && hatagoesPaneKey(location.value.path) === 'hatask');
watch(homePane, home => { if (home) ensureSlot('hatask', '/hatask'); }, { immediate: true });
watch(() => location.value.view === 'apps', apps => {
	if (apps) void loadHataAppsExtras().then(extras => { appsExtras.value = extras; }, () => { /* 読めないときはカルーセルを出さない */ });
}, { immediate: true });

function paneShown(slot: { key: string }): boolean {
	return (location.value.view === 'app' && hatagoesPaneKey(location.value.path) === slot.key) || (homePane.value && slot.key === 'hatask');
}

// パネルが広がる元。ホームで押したところの列（カラム）か、列の外ならそのボタン。
let panelOrigin: { rect: DOMRect; at: number } | null = null;

function rememberPanelOrigin(event: PointerEvent): void {
	if (!pcHome.value || !(event.target instanceof Element)) return;
	const from = event.target.closest('section') ?? event.target.closest('button, a');
	panelOrigin = from && contentSurface.value?.contains(from) ? { rect: from.getBoundingClientRect(), at: Date.now() } : null;
}

/** ホームから Hatask の画面へ移ったとき、押した列からパネルを広げる。動きを止める設定のときは何もしない。 */
function expandPanel(): void {
	const origin = panelOrigin;
	panelOrigin = null;
	const surface = contentSurface.value;
	if (!origin || Date.now() - origin.at > 2000 || !surface || !lookMotion.value || typeof surface.animate !== 'function') return;
	const box = surface.getBoundingClientRect();
	const top = Math.max(0, origin.rect.top - box.top);
	const left = Math.max(0, origin.rect.left - box.left);
	const right = Math.max(0, box.right - origin.rect.right);
	const bottom = Math.max(0, box.bottom - origin.rect.bottom);
	surface.animate([
		{ clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round 20px)` },
		{ clipPath: 'inset(0 round 20px)' },
	], { duration: 550, easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)' });
}

function applyLocation(path: string, pageTurn = true) {
	const next = readHatagoesLocation(path);
	const previous = location.value;
	const previousKey = location.value.view === 'app' ? hatagoesPaneKey(location.value.path) : location.value.view;
	const nextKey = next.view === 'app' ? hatagoesPaneKey(next.path) : next.view;
	location.value = next;
	if (next.view === 'search') { visited.search = true; searchOpen.value = true; } else if (searchOpen.value && (previous.view !== next.view || (previous.view === 'app' && next.view === 'app' && previous.path !== next.path))) { searchOpen.value = false; restoreFocusOnSearchClose.value = false; }
	if (previousKey !== nextKey && createOpen.value) closeCreate();
	const expanding = !narrowShell.value && previous.view === 'home' && next.view === 'app' && next.app === 'hatask' && nextKey === 'hatask';
	if (expanding) {
		surfaceMotion?.cancel();
		void nextTick(() => { if (shellActive.value) expandPanel(); });
	} else if (previousKey !== nextKey && nextKey !== 'screens') {
		surfaceMotion?.cancel();
		const order = ['home', 'hatask', 'apps', 'hatady', 'hatafeed', 'search', 'notifications', 'settings'];
		const from = previous.view === 'app' ? previous.app : previous.view;
		const to = next.view === 'app' ? next.app : next.view;
		const motion = captureHatagoesPageTurn(contentSurface.value, order.indexOf(to) < order.indexOf(from) ? -1 : 1);
		surfaceMotion = motion;
		void nextTick(() => { if (pageTurn && shellActive.value && lookMotion.value) motion.play(); });
	}
	if (next.view === 'settings') visited.settings = true;
	if (next.view === 'app') {
		ensureSlot(next.app, next.path);
		lastPaths[next.app] = next.path;
		writeHatagoesDeviceCache(deviceKey, lastPaths);
		const current = screens.value.find(screen => isHatagoesCurrentScreen(screen, next.path));
		if (current) launcherUsage.value = recordHatagoesScreenUsage($i?.id, current.id, screens.value);
		void openTarget(next.app, next.path);
	} else if (next.view === 'home') launcherUsage.value = readAkatsukiUsage($i?.id);
}

router.useListener('push', ({ beforeFullPath, fullPath }) => {
	if (keptHidden) return;
	if (isHatagoesPath(beforeFullPath) && isHatagoesPath(fullPath) && beforeFullPath !== fullPath) history.value.push(beforeFullPath);
});
router.useListener('change', ({ fullPath }) => {
	if (keptHidden || !isHatagoesPath(fullPath)) return;
	if (history.value.at(-1) === fullPath) history.value.pop();
	applyLocation(fullPath);
});

function navigateFromPane(slot: { key: string; app: HatagoesApp; path: string }, path: string, replace = false) {
	// PC のホームに出している Hatask の小窓は、見えている画面として扱う（押したカードの行き先へそのまま移る）。
	if (shellActive.value && paneShown(slot)) navigate(path, replace);
	else if (hatagoesAppForPath(path) === slot.app && hatagoesPaneKey(path) === slot.key) {
		// A background form or number resolution may update its own app, never
		// the user's visible screen or the outer browser history.
		slot.path = path;
		lastPaths[slot.app] = path;
		writeHatagoesDeviceCache(deviceKey, lastPaths);
	}
}

// 旗鯖fork(2026-11-19 利用者の指摘): シェルの中のボタン・リンクから外の画面（通知の設定など）へ出て戻ったときは、Welcome を出し直さない。
// サイドバーなどから Hatask を開き直したときは今までどおり出す
let leftFromShell = false;
const HATA_SHELL_PATH = /^\/(?:hatagoes|hatask)(?:[\/?#]|$)/;

function leaveShellTo(path: string): void { leftFromShell = true; router.pushByPath(path); }

function navigate(path: string, replace = false) {
	const destination = hatagoesAppForPath(path) ? hatagoesUrl(path) : path;
	if (!HATA_SHELL_PATH.test(destination)) leftFromShell = true;
	if (replace) router.replaceByPath(destination); else router.pushByPath(destination);
}

function scrollHomeTop() {
	const behavior = prefer.s.animation ? 'smooth' : 'auto';
	if (narrowShell.value && homeTab.value === 'timeline') homeScrollEl.value?.scrollTo({ top: 0, behavior });
	else contentSurface.value?.querySelector<HTMLElement>('[data-home-pane]')?.scrollTo({ top: 0, behavior });
}

// 旗鯖fork(2026-12-25): 中の画面に未保存の編集があれば、移る前にその画面の確認へ任せる。
// 確認のあとも編集は残っている（引き止めは外れない）ので、run の中からもう一度 leavePane を通さない（goCommon・goBack を使う）
function leavePane(run: () => void): void {
	for (const guard of leaveGuards) if (guard(run)) return;
	run();
}

function common(view: HatagoesCommonView) {
	if (createOpen.value) closeCreate();
	if (view === 'search') { openSearch(); return; }
	leavePane(() => goCommon(view));
}

function goCommon(view: Exclude<HatagoesCommonView, 'search'>) {
	if (view === 'home' && location.value.view === 'home') { scrollHomeTop(); return; }
	leaveHome(() => router.pushByPath(hatagoesUrl(view)));
}

function openSearch() {
	if (createOpen.value) closeCreate();
	visited.search = true;
	restoreFocusOnSearchClose.value = false;
	searchOpen.value = true;
}

function closeSearch() {
	if (!searchOpen.value) return;
	restoreFocusOnSearchClose.value = true;
	searchOpen.value = false;
	if (location.value.view === 'search') back();
}

function restoreSearchFocus() {
	if (!restoreFocusOnSearchClose.value || !shellActive.value) return;
	restoreFocusOnSearchClose.value = false;
	void nextTick(() => searchButton.value?.focus({ preventScroll: true }));
}

const settingsChoiceOpen = ref(false);
const exitConfirmOpen = ref(false);
const exitButton = ref<HTMLButtonElement>();
const restoreExitFocusOnClose = ref(false);
const settingsChoiceApp = ref<HatagoesApp>('hatask');

function openShellSettings() {
	if (location.value.view !== 'app') { common('settings'); return; }
	settingsChoiceApp.value = location.value.app;
	settingsChoiceOpen.value = true;
}

function chooseAppSettings() {
	settingsChoiceOpen.value = false;
	void openAppSettings(settingsChoiceApp.value);
}

function chooseCommonSettings() { settingsChoiceOpen.value = false; common('settings'); }

// 旗鯖fork: 段階6.5。新しい見出しの歯車は、Hatask の中では「Hataskの設定」、それ以外は HataGoes の設定（キャンバス）。
// 歯車はどの画面からでも同じ設定画面を開く（Hatask の項目もそこにある）。
function openLookSettings() {
	common('settings');
}

const refreshing = ref(false);

async function refresh() {
	if (refreshing.value || !shellActive.value) return;
	refreshing.value = true;
	try {
		if (location.value.view === 'app') await (await ensureBridge(location.value.app)).refresh();
		else if (location.value.view === 'settings') await prefs.load();
		else revision.value++;
	} catch { message.value = shellCopy.couldNotReloadPlease; } finally { refreshing.value = false; }
}

// Hataskey fork(2026-11-30 利用者の指示): 「すべてのアプリ」・ALL は、古いアプリ一覧（screens のダイアログ）ではなく
// Apps タブへ。古い一覧はもう使わない。見ていたアプリが Hatask 以外なら「Hataskey App」側を開く
function openAppsOf(kind: HataShellAppsKind) {
	appsKind.value = kind;
	openApps();
}

// アプリの画面（Hatask のホームの ALL など）から種類を指定されたらそちらを開く。ボタンから直接呼ばれたとき（引数はクリックのイベント）は見ていたアプリで決める
function openDirectory(kind?: unknown) {
	if (kind === 'hatask' || kind === 'hataskey') { openAppsOf(kind); return; }
	openAppsOf(location.value.view === 'app' && location.value.app !== 'hatask' ? 'hataskey' : 'hatask');
}

// ホームの「Hataskey App」の列の ALL
function openAllDirectory() { openAppsOf('hataskey'); }

function openHomeLauncherScreen(screenId: string) {
	const screen = screens.value.find(candidate => candidate.id === screenId);
	if (screen) void openScreen(screen);
}

function closeScreens() { if (location.value.view === 'screens') back(); }

function openPickerScreen(screen: HatagoesCatalogEntry) {
	if (screen.action) closeScreens();
	void openScreen(screen);
}

function openPinSettings() { common('settings'); }

function editAppPins() { closeCreate(); appPinsOpen.value = true; }

function openAppPin(screen: HatagoesCatalogEntry) {
	if (longPressed) { longPressed = false; return; }
	closeCreate();
	void openScreen(screen);
}

function startAppPinPress(event: PointerEvent) {
	cancelLongPress();
	longPressed = false;
	if (event.button !== 0) return;
	pressTimer = window.setTimeout(() => { longPressed = true; editAppPins(); }, 550);
}

// 旗鯖fork(2026-11-18 利用者の指示): 通知ボタンは、押したときに使っていたアプリの通知のタブで開く。
// Hatady・HataFeed の画面からはそのアプリ、Hatask のホーム・画面とシェルの画面（Apps・設定など）からは Hatask。通知の画面で押したときはタブを変えない
const noticeOpenTab = ref<{ tab: HataNoticeTab; nonce: number } | null>(null);
// 旗鯖fork(2026-11-19 利用者の指示): 通知の画面は、通知を開いたアプリのテーマの色にする（Hatady・HataFeed はそれぞれのテーマ、Hatask は新しいテーマ）
const noticeOrigin = ref<'hatady' | null>(null);
const noticeHyTheme = computed<string | null>(() => noticeOrigin.value === 'hatady' ? hataDarkSyncedTheme(hatadyTheme.value, darkSync.value) : null);

function noticeTabForCurrentApp(): HataNoticeTab {
	const view = location.value;
	if (view.view === 'app' && view.app === 'hatady') return 'hatady';
	if (view.view === 'app' && view.app === 'hatafeed') return 'hataFeed';
	return 'hatask';
}

function openNotifications(): void {
	if (location.value.view !== 'notifications') {
		const tab = noticeTabForCurrentApp();
		noticeOpenTab.value = { tab, nonce: (noticeOpenTab.value?.nonce ?? 0) + 1 };
		// 旗鯖fork(2026-11-24): HataFeed から開いた通知は、Hatask と同じ新しいテーマ（HataFeed 専用のテーマは廃止）
		// 2026-11-26 段階8: PC の Hatady から開いた通知も新しいテーマ（スマホの Hatady は Hatady のテーマのまま）
		noticeOrigin.value = tab === 'hatady' && narrowShell.value ? 'hatady' : null;
	}
	common('notifications');
}

function openApps(): void {
	if (location.value.view !== 'apps') leavePane(() => switchAppSmoothly(() => goCommon('apps')));
}

function openApp(app: HatagoesApp) { if (createOpen.value) closeCreate(); leavePane(() => leaveHome(() => switchAppSmoothly(() => navigate(`/${app}`)))); }

/**
 * 旗鯖fork(2026-11-18 利用者の指示): Hatask・Hatady・HataFeed のタブを移るとき、色が一度に切り替わらないよう画面ごとクロスフェードする。
 * 本体のテーマの切り替えと同じ View Transitions。アニメーションの設定・「視差効果を減らす」・対応していないブラウザでは今までどおりすぐ切り替える。
 */
function switchAppSmoothly(change: () => void): void {
	if (!lookMotion.value || !shellActive.value || typeof window.document.startViewTransition !== 'function') { change(); return; }
	let done = false;
	const update = async () => { if (done) return; done = true; change(); await nextTick(); await nextTick(); };
	try {
		const transition = window.document.startViewTransition(update);
		(transition as { types?: Set<string> }).types?.add('hatask-tab');
		void transition.ready.catch(() => undefined);
		void transition.updateCallbackDone.catch(() => { if (!done) { done = true; change(); } });
	} catch {
		if (!done) { done = true; change(); }
	}
}

/** Hatask のタブ・左上のロゴ。ほかのアプリからはクロスフェードしてホームへ */
function switchToHataskHome(): void {
	if (hataskCurrent.value) { common('home'); return; }
	leavePane(() => switchAppSmoothly(() => goCommon('home')));
}

async function openScreen(screen: HatagoesCatalogEntry) {
	if (screen.action === 'settings') { await openAppSettings(screen.app); launcherUsage.value = recordHatagoesScreenUsage($i?.id, screen.id, screens.value); return; }
	if (screen.action) {
		try { const bridge = await ensureBridge(screen.app); if (!shellActive.value) return; if (!bridge.openTool) throw new Error('tool'); await bridge.openTool(screen.action); launcherUsage.value = recordHatagoesScreenUsage($i?.id, screen.id, screens.value); } catch { message.value = shellCopy.couldNotOpenScreen; }
		return;
	}
	// HATabo は独立した画面で開く。タイル表示後に権限が変わった場合も確認する。
	if (screen.access === 'canUseHatabo' && !$i?.policies.canUseHatabo) return;
	if (screen.standalone) { leavePane(() => { launcherUsage.value = recordHatagoesScreenUsage($i?.id, screen.id, screens.value); leaveShellTo(screen.path); }); return; }
	if (isCurrent(screen)) { bridges.get(screen.app)?.reselect?.(); navigate(hatagoesScreenPath(screen)); return; }
	leavePane(() => navigate(hatagoesScreenPath(screen)));
}

function back() { leavePane(goBack); }

function goBack() {
	const target = history.value.at(-1);
	if (!target) { goCommon('home'); return; }
	router.replaceByPath(target);
}

// 旗鯖fork: 段階6.5。スマホの新しい見出しでは、閉じる確認を見出しの下の入れ物で出す（キャンバス）。旧2段の画面は今までどおりダイアログ。
function requestExit() {
	awaitingWelcomeDecision = false;
	if (narrowShell.value) {
		if (mobileCase.value) {
			if (caseMode.value === 'confirm') { cancelCaseClose(); return; }
			window.clearTimeout(welcomeTimer);
			caseMode.value = 'confirm';
			void nextTick(() => closeCancel.value?.focus({ preventScroll: true }));
			return;
		}
		restoreExitFocusOnClose.value = false;
		exitConfirmOpen.value = true;
	} else leaveShell();
}

function cancelCaseClose() {
	if (caseMode.value !== 'confirm') return;
	caseMode.value = 'tabs';
	void nextTick(() => exitButton.value?.focus({ preventScroll: true }));
}

function confirmCaseClose() { caseMode.value = 'tabs'; leaveShell(); }

/** 画面を薄くしてから出ていく（キャンバスの .hg-exit）。動きを止める設定のときはすぐ出る。 */
function leaveShell() {
	if (exiting.value) return;
	if (!lookMotion.value || shellMode.value === 'legacy') { exit(); return; }
	exiting.value = true;
	exitTimer = window.setTimeout(() => { exiting.value = false; if (shellActive.value) exit(); }, HATA_SHELL_EXIT_MS);
}

function cancelExit() { restoreExitFocusOnClose.value = true; exitConfirmOpen.value = false; }

function restoreExitFocus() {
	if (!restoreExitFocusOnClose.value || !shellActive.value) return;
	restoreExitFocusOnClose.value = false;
	void nextTick(() => exitButton.value?.focus({ preventScroll: true }));
}

function confirmExit() { restoreExitFocusOnClose.value = false; exitConfirmOpen.value = false; exit(); }

function exit() { deactivateShell(); if (closeWindow) closeWindow(); else router.pushByPath(getHatagoesOrigin(router)); }

function registerBridge(app: HatagoesApp, bridge: HataGoesBridge) {
	bridges.set(app, bridge);
	for (const resolve of waiting.get(app) ?? []) resolve();
	waiting.delete(app);
}

function unregisterBridge(app: HatagoesApp, bridge: HataGoesBridge) { if (bridges.get(app) === bridge) bridges.delete(app); }

async function ensureBridge(app: HatagoesApp, signal?: AbortSignal) {
	signal?.throwIfAborted();
	if (app === 'hatafeed' && !canFeed.value) throw new Error('access');
	ensureSlot(app);
	await nextTick();
	signal?.throwIfAborted();
	if (!bridges.has(app)) await new Promise<void>((resolve, reject) => {
		const cleanup = () => {
			window.clearTimeout(timeout);
			signal?.removeEventListener('abort', abort);
			waiting.set(app, (waiting.get(app) ?? []).filter(item => item !== done));
		};
		const timeout = window.setTimeout(() => { cleanup(); reject(new Error('load')); }, 20000);
		const done = () => { cleanup(); resolve(); };
		const abort = () => { cleanup(); reject(signal?.reason ?? new Error('cancelled')); };
		waiting.set(app, [...(waiting.get(app) ?? []), done]);
		signal?.addEventListener('abort', abort, { once: true });
	});
	signal?.throwIfAborted();
	const bridge = bridges.get(app);
	if (!bridge) throw new Error('load');
	return bridge;
}

let targetRequest = 0;

async function openTarget(app: HatagoesApp, path: string) {
	const request = ++targetRequest;
	const url = new URL(path, 'https://hatagoes.invalid');
	const kind = url.searchParams.get('hgKind');
	const id = url.searchParams.get('hgId');
	if (!kind || !id) return;
	const closed = () => {
		// A delayed close must not replace a newer result or another screen.
		if (!shellActive.value || request !== targetRequest || location.value.view !== 'app' || location.value.path !== path) return;
		url.searchParams.delete('hgKind');
		url.searchParams.delete('hgId');
		router.replaceByPath(hatagoesUrl(`${url.pathname}${url.search}${url.hash}`));
	};
	try {
		const bridge = await ensureBridge(app);
		await nextTick();
		if (request === targetRequest && location.value.view === 'app' && location.value.path === path) {
			if (!bridge.openResult) throw new Error('detail');
			await bridge.openResult(kind, id, closed);
		}
	} catch {
		if (request === targetRequest) {
			message.value = shellCopy.couldNotOpenRequested;
			closed();
		}
	}
}

function openSearchResult(item: Endpoints['hata/hatagoes/search']['res']['items'][number]) {
	searchOpen.value = false;
	restoreFocusOnSearchClose.value = false;
	leavePane(() => navigate(hatagoesSearchResultUrl(item)));
}

function changed() { revision.value++; }

const busyTodoIds = ref<string[]>([]);
const busyActions = ref<string[]>([]);

async function homeAction(key: HatagoesRitual, app: HatagoesApp, action: (bridge: HataGoesBridge) => Promise<void>, error: string): Promise<void> {
	if (busyActions.value.includes(key) || !shellActive.value) return;
	const accountId = $i?.id;
	busyActions.value = [...busyActions.value, key];
	try {
		const bridge = await ensureBridge(app);
		if (!shellActive.value) return;
		await action(bridge);
		if (shellActive.value) recordHatagoesHomeUsage(accountId, key);
		// Journal saves already notify this shell through their mounted owner.
		if (key === 'water') changed();
	} catch { message.value = error; } finally { busyActions.value = busyActions.value.filter(value => value !== key); }
}

function recordMood(level: 1 | 2 | 3 | 4 | 5) { return homeAction('mood', 'hatask', async bridge => { if (!bridge.recordMood) throw new Error('unavailable'); await bridge.recordMood(level); }, shellCopy.couldNotRecordMood); }

function water(day: string) { return homeAction('water', 'hatask', async bridge => { if (!bridge.water) throw new Error('unavailable'); await bridge.water(day); newHomeRef.value?.markWatered(day); }, shellCopy.couldNotWaterCheck); }

async function recordMeal(slot?: 'breakfast' | 'lunch' | 'dinner') {
	if (busyActions.value.includes('meal') || !shellActive.value) return;
	const accountId = $i?.id;
	createController?.abort();
	const controller = new AbortController();
	createController = controller;
	createOpen.value = true;
	if (narrowShell.value) mobileCreateExpanded.value = true;
	inlineCreateLabel.value = shellCopy.meals;
	inlineCreateKind.value = 'meal';
	createLoading.value = true;
	busyActions.value = [...busyActions.value, 'meal'];
	try {
		await nextTick();
		const bridge = await ensureBridge('hatask', controller.signal);
		controller.signal.throwIfAborted();
		if (!createSurface.value) throw new Error('unavailable');
		if (slot) {
			if (!bridge.recordMeal) throw new Error('unavailable');
			await bridge.recordMeal(slot, controller.signal, createSurface.value);
		} else {
			await bridge.create('meal', controller.signal, createSurface.value);
		}
		if (shellActive.value && !controller.signal.aborted) recordHatagoesHomeUsage(accountId, 'meal');
	} catch { if (!controller.signal.aborted) { message.value = shellCopy.couldNotOpenMeal; closeCreate(); } } finally { if (createController === controller) createLoading.value = false; busyActions.value = busyActions.value.filter(value => value !== 'meal'); }
}

async function toggleTodo(id: string) {
	if (busyTodoIds.value.includes(id)) return;
	const accountId = $i?.id;
	busyTodoIds.value = [...busyTodoIds.value, id];
	try {
		const bridge = await ensureBridge('hatask');
		if (!shellActive.value || !bridge.toggleTodo) return;
		await bridge.toggleTodo(id);
		if (shellActive.value) recordHatagoesHomeUsage(accountId, 'todo');
		changed();
	} catch { message.value = shellCopy.couldNotUpdateTodo; } finally { busyTodoIds.value = busyTodoIds.value.filter(value => value !== id); }
}

/** 旗鯖fork(2026-11-27 段階8g): スマホの Hatady の見出しのロゴ。記録（＝ホーム）へ（キャンバス HatadyMobile の goRecord） */
function openHatadyRecord() {
	const screen = getHatagoesScreen('hatady.home');
	if (screen) void openScreen(screen);
}

async function openProjectSwitch(event: MouseEvent) {
	try {
		const bridge = await ensureBridge('hatafeed');
		if (shellActive.value) await bridge.openProjectSwitch?.(event);
	} catch { message.value = shellCopy.couldNotSwitchProjects; }
}

// 旗鯖fork(統合 2026-11-18): Hatask の設定はポップアップではなく、この画面の設定（HatagoesSettings の「Hatask の項目」）で開く。
const hataskSettingsReveal = ref<{ section?: string; nonce: number } | null>(null);

// 旗鯖fork: 段階⑥。統合ホームの配置。保存はここ（HataGoes の registry の homeV4）で受け持ち、ホームと設定の画面は値を受け取るだけ。
const homeEditing = ref(false);
const darkSync = computed(() => hataskHomeDarkSync(prefs.homeLayout.value, shellLook.value));

async function saveHomeLayout(layout: HataskHomeLayout): Promise<void> {
	try { await prefs.save('homeV4', layout); } catch (error) { message.value = shellCopy.couldNotSaveHome; throw error; }
}

/** 設定の「画面で並べ替える」。ホームへ戻ってから、列をドラッグで入れ替える状態にする（PC だけ） */
function startHomeEdit(): void {
	if (narrowShell.value) return;
	homeEditing.value = true;
	common('home');
}

/**
 * 旗鯖fork(2026-12-20): 新しい設定画面の「画面で並べ替える」から開いたとき。配置を読み直してから並べ替えを始める
 * （古い配置のまま並べ替えて保存すると、設定画面で変えた表示・ウィジェットを戻してしまう）
 */
function startRequestedHomeEdit(): void {
	if (!takeHatagoesHomeEdit()) return;
	void prefs.load().then(() => nextTick(startHomeEdit));
}

// ホームを離れたら並べ替えを終える（ほかの画面で列の枠が出たままにしない）
watch(() => location.value.view, view => { if (view !== 'home') homeEditing.value = false; });

async function openAppSettings(app: HatagoesApp, section?: string) {
	// 旗鯖fork(2026-12-20): 新しい設定画面の端末では、設定画面のそのアプリのページへ移る（utility/open-app-settings.ts）
	await openSettingsEntry(app, section, () => void openShellAppSettings(app, section));
}

async function openShellAppSettings(app: HatagoesApp, section?: string) {
	if (app === 'hatask') {
		hataskSettingsReveal.value = { section, nonce: (hataskSettingsReveal.value?.nonce ?? 0) + 1 };
		if (location.value.view !== 'settings') common('settings');
		return;
	}
	try { const bridge = await ensureBridge(app); if (shellActive.value) await bridge.openSettings(section); } catch { message.value = shellCopy.couldNotOpenApp; }
}

/** 設定画面で変えた Hatask の設定を、開いている Hatask の画面へすぐ映す（古い値で上書き保存されないように）。 */
function applyHataskSettings(settings: Record<string, unknown>): void {
	bridges.get('hatask')?.applySettings?.(settings);
}

// 旗鯖fork(2026-11-28): 設定の「使い方」「新しいところ」のどちらを押したかを Hatask へ渡す（Hatask の面に移ってから、Hatask が案内を開く）
async function reopenHataskTutorial(kind?: 'initial' | 'update'): Promise<void> {
	common('home');
	try { const bridge = await ensureBridge('hatask'); if (shellActive.value) bridge.reopenTutorial?.(kind === 'update' ? 'update' : 'initial'); } catch { message.value = shellCopy.couldNotOpenTutorial; }
}

async function saveSetting(key: HatagoesPreferenceKey, value: unknown) { try { await prefs.save(key, value); } catch { message.value = shellCopy.couldNotSaveSettings; } }

const createKinds = {
	hatask: [{ kind: 'event', label: shellCopy.event, icon: 'ti ti-calendar-plus' }, { kind: 'todo', label: 'ToDo', icon: 'ti ti-checkbox' }, { kind: 'mood', label: shellCopy.openMood, icon: 'ti ti-mood-smile' }, { kind: 'meal', get label() { return narrowShell.value ? shellCopy.recordMeal : shellCopy.openMeals; }, icon: 'ti ti-bowl' }, { kind: 'garden', label: shellCopy.water, icon: 'ti ti-flower' }, { kind: 'recipe', label: shellCopy.recipe, icon: 'ti ti-chef-hat' }],
	hatady: [{ kind: 'activity', label: shellCopy.record, icon: 'ti ti-notebook' }, { kind: 'book', label: shellCopy.book, icon: 'ti ti-book' }, { kind: 'movie', label: shellCopy.video, icon: 'ti ti-movie' }, { kind: 'game', label: shellCopy.game, icon: 'ti ti-device-gamepad' }, { kind: 'work', label: shellCopy.work, icon: 'ti ti-sparkles' }],
	hatafeed: [{ kind: 'issue', label: shellCopy.issues, icon: 'ti ti-message-report' }, { kind: 'emoji', get label() { return canManageEmoji() ? shellCopy.addEmoji : shellCopy.requestEmoji; }, icon: 'ti ti-mood-smile' }],
};
const createApp = computed(() => location.value.view === 'app' ? location.value.app : 'hatask');
type RecentCreate = { app: HatagoesApp; kind: string; label: string };
const recentCreates = ref<RecentCreate[]>([]);
const recentKey = `hatagoes:create:${$i?.id ?? 'anonymous'}` as const;
try {
	const values: unknown = JSON.parse(readHatagoesDeviceCache(recentKey) ?? '[]');
	if (Array.isArray(values)) for (const v of values.slice(0, 3)) {
		if (!v || !Object.hasOwn(createKinds, v.app)) continue;
		const app = v.app as HatagoesApp;
		const kind = createKinds[app].find(item => item.kind === (app === 'hatask' && v.kind === 'cooking' ? 'recipe' : v.kind));
		if (kind && kind.kind !== 'mood' && kind.kind !== 'meal' && !recentCreates.value.some(item => item.app === app && item.kind === kind.kind)) recentCreates.value.push({ app, ...kind });
	}
} catch { /* Optional cache. */ }

function currentAppTab(): string | null {
	return currentScreen.value?.tab ?? (location.value.view === 'app' ? new URL(location.value.path, 'https://hatagoes.invalid').searchParams.get('tab') : '');
}

const mobileCapture = computed(() => {
	// 旗鯖fork(2026-11-27 段階8g・裁定「HataFeed と同じナビを置く」): スマホの Hatady の下のナビの＋は「活動を記録」をすぐ開く
	if (narrowShell.value && shellMode.value === 'hatady') return { app: 'hatady' as const, kind: 'activity', label: shellCopy.recordActivity };
	if (!narrowShell.value || location.value.view !== 'app' || location.value.app !== 'hatask') return null;
	const tab = currentAppTab();
	if (tab === 'meal') return { app: 'hatask' as const, kind: 'meal', label: shellCopy.recordMeal };
	if (lookShell.value && tab === 'cal') return { app: 'hatask' as const, kind: 'event', label: shellCopy.createEvent };
	if (lookShell.value && tab === 'todo') return { app: 'hatask' as const, kind: 'todo', label: shellCopy.createTodo };
	return null;
});

// 旗鯖fork(2026-11-24): HataFeed の PC の＋メニュー「Create」。＋を押したときの中身だけを差し替え、作成欄（Hatask の予定など）は今までどおり
const feedCreateMenu = computed(() => shellMode.value === 'hatafeed' && !inlineCreateLabel.value);

function feedCreate(kind: HataFeedCreateKind) {
	if (kind === 'roadmap') {
		closeCreate();
		const screen = getHatagoesScreen('hatafeed.roadmap');
		if (screen) void openScreen(screen);
		return;
	}
	void create('hatafeed', kind);
}

/** 「他のアプリ」から。目標は Hatady の画面で作るので、今は Hatady を開く（Hatady の新しいデザインで作成に差し替える） */
function feedOther(app: 'hatask' | 'hatady', kind: HataFeedOtherKind) {
	if (kind === 'goal') { closeCreate(); openApp('hatady'); return; }
	void create(app, kind);
}

function contextualCreates(app: HatagoesApp) {
	const tab = currentAppTab();
	const kind = tab === 'cal' ? 'event' : tab;
	return [...createKinds[app]].sort((a, b) => Number(b.kind === kind) - Number(a.kind === kind));
}

let createController: AbortController | undefined;

async function create(app: HatagoesApp, kind: string) {
	if (!shellActive.value) return;
	if (app === 'hatask' && kind === 'meal' && narrowShell.value) return recordMeal();
	if (app === 'hatask' && (kind === 'mood' || kind === 'meal')) {
		closeCreate();
		leavePane(() => navigate(hatagoesUrl(`/hatask?tab=${kind}`)));
		return;
	}
	if (app === 'hatask' && (kind === 'garden' || kind === 'recipe' || kind === 'cooking')) {
		closeCreate();
		leavePane(() => navigate(hatagoesUrl(`/hatask?tab=${kind === 'garden' ? 'garden' : 'recipe'}`)));
		const item = createKinds.hatask.find(value => value.kind === kind);
		if (item) { recentCreates.value = [{ app, ...item }, ...recentCreates.value.filter(value => value.app !== app || value.kind !== kind)].slice(0, 3); writeHatagoesDeviceCache(recentKey, recentCreates.value); }
		return;
	}
	createController?.abort();
	const controller = new AbortController();
	createController = controller;
	createOpen.value = app === 'hatask';
	if (createOpen.value && narrowShell.value) mobileCreateExpanded.value = true;
	inlineCreateLabel.value = app === 'hatask' ? createKinds.hatask.find(item => item.kind === kind)?.label ?? shellCopy.create : '';
	inlineCreateKind.value = app === 'hatask' ? kind : '';
	createLoading.value = app === 'hatask';
	message.value = '';
	try {
		if (app === 'hatask') await nextTick();
		const bridge = await ensureBridge(app, controller.signal);
		controller.signal.throwIfAborted();
		await bridge.create(kind, controller.signal, app === 'hatask' ? createSurface.value : undefined);
		if (controller.signal.aborted) return;
		const item = createKinds[app].find(item => item.kind === kind);
		if (item) {
			recentCreates.value = [{ app, ...item }, ...recentCreates.value.filter(v => v.app !== app || v.kind !== kind)].slice(0, 3);
			writeHatagoesDeviceCache(recentKey, recentCreates.value);
		}
	} catch { if (!controller.signal.aborted) message.value = shellCopy.couldNotOpenEditor; } finally { if (createController === controller) createLoading.value = false; }
}

function closeCreate() { createController?.abort(); createOpen.value = false; createLoading.value = false; }

function clearCreate() { if (!createOpen.value) { inlineCreateLabel.value = ''; inlineCreateKind.value = ''; mobileCreateExpanded.value = false; } }

let pressTimer: number | undefined;
let longPressed = false;

function startLongPress() {
	longPressed = false;
	pressTimer = window.setTimeout(() => { const recent = recentCreates.value[0]; if (recent) { longPressed = true; void create(recent.app, recent.kind); } }, 550);
}

function cancelLongPress() { window.clearTimeout(pressTimer); }

function endLongPress() { cancelLongPress(); }

function showCreate() {
	if (createOpen.value) { closeCreate(); longPressed = false; return; }
	// 投稿欄を開いているときの＋（×）は閉じるだけ。書きかけは下書きとして残る
	if (mobileComposeOpen.value) { newHomeRef.value?.closeCompose(false); longPressed = false; return; }
	// 旗鯖fork: スマホのホームでは、Timeline のタブを見ているときだけ下の＋で投稿シートを開く。Today では今までどおりの＋メニュー（利用者の指摘 2026-11-17）。
	if (!longPressed && narrowShell.value && location.value.view === 'home' && homeTab.value === 'timeline' && newHomeRef.value) {
		newHomeRef.value.openCompose();
		return;
	}
	if (!longPressed && mobileCapture.value) {
		void create(mobileCapture.value.app, mobileCapture.value.kind);
		return;
	}
	if (!longPressed) {
		expandedCreateApps.value = narrowShell.value && location.value.view === 'home' ? apps.value.filter(app => app.id !== createApp.value).map(app => app.id) : expandedCreateApps.value.slice(-1);
		// 閉じる動きが終わる前に開き直しても、前の「予定の作成欄だけ」の表示を持ち越さず、作成メニューを出す
		inlineCreateLabel.value = '';
		inlineCreateKind.value = '';
		createOpen.value = true;
		if (narrowShell.value) mobileCreateExpanded.value = true;
		// 旗鯖fork: Hatask では＋で ToDo や予定の入力欄を直接開かず、いつも作成メニューを出す（利用者の指摘 2026-11-17）。専用の記録画面は上で直接開く
	}
	longPressed = false;
}

// 旗鯖fork: スマホのホームで投稿シートを開いたままほかの画面へ移るとき、入力中なら破棄してよいか確かめてから閉じる（利用者の指摘 2026-11-17）。
function leaveHome(run: () => void): void {
	const home = newHomeRef.value;
	if (location.value.view !== 'home' || !home?.composeSheetOpen?.()) { run(); return; }
	if (!home.composeDirty?.()) { home.closeCompose?.(false); run(); return; }
	void os.confirm({ type: 'warning', text: shellCopy.unsavedInputWillDiscarded, okText: shellCopy.discardLeave, cancelText: shellCopy.cancel }).then(({ canceled }) => {
		if (canceled || !shellActive.value) return;
		home.closeCompose?.(true);
		run();
	});
}

const appearanceApp = computed<HatagoesApp | null>(() => location.value.view === 'app' ? location.value.app : null);
// 旗鯖fork: 段階6.5。HataGoes の画面と Hatask のシェル（見出し・下のナビ・ポップアップの地）は新デザインのテーマの色。
// 段階⑦：旧 HataGoes ホームのテーマ（prefs.theme・クリスマス）は撤去した。Hatady・HataFeed はそれぞれのテーマ。
// 旗鯖fork(2026-11-24): HataFeed は新しいテーマ。HataFeed 専用のテーマは廃止（キャンバス hatafeedMemo）
// 2026-11-26 段階8: PC の Hatady も新しいテーマ（スマホは新しい見出しができるまで Hatady のテーマ）
// 2026-11-27 段階8g：スマホの Hatady も新しいテーマ（旧い2段の見出しのときだけ Hatady のテーマ）
const lookShell = computed(() => shellMode.value !== 'legacy');
const appModes = reactive<Partial<Record<HatagoesApp, string>>>({});
const activeAppearance = computed(() => appearanceApp.value ? appearances[appearanceApp.value] : undefined);
// 段階⑥：ダーク連動のときは、シェルの見出し・重ねる窓も Hatady の表示と同じく暗くする（HataFeed は Hatask のテーマそのもの）
// 旗鯖fork(2026-11-19 利用者の指示): Hatady・HataFeed から開いた通知の画面は、見出しも含めてそのアプリの色にする
const noticeThemed = computed(() => location.value.view === 'notifications' && noticeHyTheme.value != null);
const HY_AS_LOOK_VARS: Record<string, string> = { '--hl-bg': 'var(--hy-bg)', '--hl-panel': 'var(--hy-surface)', '--hl-panel2': 'var(--hy-soft)', '--hl-line': 'var(--hy-border)', '--hl-line2': 'var(--hy-border)', '--hl-text': 'var(--hy-ink)', '--hl-sub': 'var(--hy-ink)', '--hl-muted': 'var(--hy-muted)', '--hl-accent': 'var(--hy-accent)', '--hl-on-accent': 'var(--hy-on-accent)', '--hl-accent-soft': 'color-mix(in srgb, var(--hy-accent) 16%, transparent)', '--hl-accent-fill': 'var(--hy-accent)', '--hl-bg-image': 'none' };
const activeTheme = computed(() => noticeThemed.value ? noticeHyTheme.value ?? undefined : appearanceApp.value === 'hatady' && !lookShell.value ? hataDarkSyncedTheme(hatadyTheme.value, darkSync.value) : activeAppearance.value?.theme);
// Hatady・HataFeed の見出しは、そのアプリのテーマ（ダーク連動の差し替えを含む）が暗いときに白抜き
const brandOnDark = computed(() => !noticeThemed.value && lookShell.value ? !isLightHataLook(shellLook.value) : activeTheme.value === 'dark' || activeTheme.value === 'espresso' || (activeTheme.value === 'hataskey' && store.r.darkMode.value));
const themeClasses = computed(() => !lookShell.value || noticeThemed.value ? 'hatady-scope' : '');
// 旗鯖fork(2026-12-02): ハタキュテーマ（らくがき・よふかし）のとき、根に data-kyu を付け、中の画面へ「絵を出してよい」を配る。
// Hatady・HataFeed の色で開いた通知の画面と、旧い2段の見出しのときは付けない（そこはハタキュテーマの色ではないため）
const kyuLook = provideHataKyuLook(() => lookShell.value && !noticeThemed.value ? shellLook.value : null, {
	art: () => useHatakyuBranding(),
	motion: () => prefer.r.animation.value,
});
// 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月）のとき、根に data-season を付け、絵（--hs-*）を配る。ハタキュテーマと同じく、通知の画面の色・旧い見出しのときは付けない
const season = computed(() => lookShell.value && !noticeThemed.value ? hataLookSeason(shellLook.value) : null);
// Hatask を開いたとき（ホーム・Hatask の画面）に、ハタキュ・クリスマス・お正月を1回だけ紹介する。
// 最初のテーマ選択（HataLookWelcome）が出ている人・テーマを読めなかった人には出さない
// 旗鯖fork(2026-12-08): 外から見た目が差し込まれているとき（Hataskey UI V の臨時のページ）も出さない（そこでは利用者のテーマを描かない）
const kyuNoticeReady = computed(() => shellActive.value && welcomeShell.value && lookView.own && look.ready.value && look.choice.value !== null && !lookWelcome.value);
watch(kyuNoticeReady, ready => {
	if (!ready) return;
	void maybeShowHatakyuLookNotice({ stillOpen: () => kyuNoticeReady.value, current: () => look.theme(), apply: theme => look.save(theme) });
}, { immediate: true });
const shellStyle = computed(() => {
	if (noticeThemed.value) return HY_AS_LOOK_VARS;
	if (lookShell.value) return season.value ? { ...hataLookVars(shellLook.value), ...hataSeasonVars(season.value) } : hataLookVars(shellLook.value);
	const vars = activeAppearance.value?.cssVars;
	if (!vars || appearanceApp.value !== 'hatask') return vars;
	// Hatask reports computed variables from its pane. Its background may reflect
	// the host's dark canvas while the app itself is light. The shell resolves
	// background from the selected Hatask theme and mode instead.
	return Object.fromEntries(Object.entries(vars).filter(([name]) => name !== '--bg' && name !== '--bg-image'));
});

function onFocus() { if (shellActive.value) void prefs.load(); }

function resetHomeScrollOnEntry() {
	if (location.value.view !== 'home') return;
	void nextTick(() => {
		if (!shellActive.value || location.value.view !== 'home') return;
		if (homeScrollEl.value) homeScrollEl.value.scrollTop = 0;
	});
}

function deactivateShell() {
	awaitingWelcomeDecision = false;
	shellActive.value = false;
	unregisterNoticeSurface();
	noticeHovered.value = false;
	noticeFocused.value = false;
	settingsChoiceOpen.value = false;
	exitConfirmOpen.value = false;
	restoreExitFocusOnClose.value = false;
	searchOpen.value = false;
	restoreFocusOnSearchClose.value = false;
	surfaceMotion?.cancel();
	targetRequest++;
	createOpen.value = false;
	mobileCreateExpanded.value = false;
	appPinsOpen.value = false;
	createController?.abort();
	cancelLongPress();
	window.clearTimeout(welcomeTimer);
	window.clearTimeout(exitTimer);
	window.clearTimeout(caseWidthTimer);
	exiting.value = false;
	caseMode.value = 'tabs';
}

let shellSizeObserver: ResizeObserver | undefined;
onMounted(() => {
	resetHomeScrollOnEntry();
	void loadHataskRecapStatus(); // Recap のタイルを出すか決める状態。読めたことがあれば API は呼ばない
	void prefs.load(); window.addEventListener('focus', onFocus);
	void look.load();
	reducedMedia = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined;
	onReducedChange();
	reducedMedia?.addEventListener?.('change', onReducedChange);
	startWelcome();
	if (typeof ResizeObserver !== 'undefined') {
		shellSizeObserver = new ResizeObserver(entries => {
			syncShellSize();
			if (mobileHatady.value && entries.some(entry => entry.target === screenCapsule.value)) revealCurrentScreen();
		});
		for (const element of [shellRoot.value, shellHeader.value, appsCapsule.value, screenCapsule.value, mobileNoticeSurface.value, fallbackNoticeSurface.value, mobileCapsule.value, mobileDock.value, screenNav.value]) if (element) shellSizeObserver.observe(element);
	}
	syncShellSize();
	void nextTick(syncShellSize);
	window.addEventListener('resize', syncShellSize);
	startRequestedHomeEdit();
});
onActivated(() => {
	// 初回の onActivated（shellActive が true のまま）では何もしない。KeepAlive から戻ったときだけ Welcome をやり直す。
	const returning = !shellActive.value;
	const path = router.getCurrentFullPath();
	if (keptHidden) {
		keptHidden = false;
		if (history.value.at(-1) === path) history.value.pop();
		returnSettling.value = true;
		void nextTick(() => { returnSettling.value = false; });
	}
	// 画面の切り替えをクロスフェードする設定のときは、戻ったときのページめくりを重ねない
	shellActive.value = true; registerNoticeSurface(); applyLocation(path, !(returning && prefer.s.animation && prefer.s.smoothTransitionAnimations)); resetHomeScrollOnEntry();
	// 旗鯖fork(2026-12-20): 離れている間に新しい設定画面でホームの配置を変えたかもしれないので、戻ったら読み直す
	if (returning) void prefs.load();
	startRequestedHomeEdit();
	if (returning && !leftFromShell) startWelcome();
	else if (returning) caseMode.value = 'tabs';
	leftFromShell = false;
});
onDeactivated(() => { keptHidden = true; deactivateShell(); });
onBeforeUnmount(() => { reducedMedia?.removeEventListener?.('change', onReducedChange); window.removeEventListener('focus', onFocus); window.removeEventListener('resize', syncShellSize); shellSizeObserver?.disconnect(); noticeOutlineObserver?.disconnect(); window.clearTimeout(noticeGlowTimer); releaseFeedNotice(); releaseNoticeReceiver(); deactivateShell(); });
// 旗鯖fork: 画面そのものが狭ければ殻も必ず狭いので、描く前にスマホの並びにしておく（PC の並びで一度作ってから作り直すと、ホームの欄が同じ読み取りを 2 回する）。
// narrowShell を見る計算が下の定義も使うので、定義が出そろうここで決める。本当の幅は、描いたあと syncShellSize が合わせる
if (!inWindow && window.innerWidth <= 850) narrowShell.value = true;
applyLocation(router.getCurrentFullPath());
// Hatask 統合: HataGoes の画面は Hatask の名前とロゴで出す（デッキの窓の題名もこれ）。
definePage(() => ({ title: brandLabel.value, icon: 'ti ti-sparkles', hataApp: brandApp.value === 'hatagoes' ? 'hatask' : brandApp.value, hideHeader: true }));
// Embedded pages keep their own metadata, but only this shell owns the outer title.
provideMetadataReceiver(() => undefined);
</script>

<style lang="scss" src="../components/hatask/hatask-themes.scss"></style>
<style>
/* 旗鯖fork(2026-11-18): Hatask・Hatady・HataFeed のタブを移るときの画面全体のクロスフェード（switchAppSmoothly）。色が溶けるように少しゆっくり */
html:active-view-transition-type(hatask-tab)::view-transition-old(root),
html:active-view-transition-type(hatask-tab)::view-transition-new(root) {
	animation-duration: 420ms;
	animation-timing-function: cubic-bezier(0.2, 0.75, 0.2, 1);
}
</style>
<style module>
@font-face { font-family: 'Righteous'; font-style: normal; font-weight: 400; font-display: swap; src: url('/client-assets/Righteous-Regular.woff2') format('woff2'); }
.shell { --hg-case: var(--case-radius, 999px); --hg-radius: var(--card-radius, 24px); --hg-button: var(--control-radius, 999px); position: relative; height: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: var(--fg, var(--MI_THEME-fg)); background: var(--bg-image, none), color-mix(in srgb, var(--bg, var(--MI_THEME-bg)) var(--bambu-page-alpha, 100%), transparent); container-type: inline-size; transition: background-color 240ms ease, color 240ms ease; }
.overlayTheme { color: var(--fg, var(--MI_THEME-fg)); }
:is(.shell, .overlayTheme):not([data-hatask-theme]):not(:global(.hatady-scope)) { --bg: var(--MI_THEME-bg); --surface: var(--MI_THEME-panel); --fg: var(--MI_THEME-fg); --rule: var(--MI_THEME-divider); --accent: var(--MI_THEME-accent); }
:is(.shell, .overlayTheme, :global([data-hatagoes-palette]))[data-hatask-theme='akatsuki'] { --bg: #fff3ec; --bg-image: none; --surface: #fffaf7; --fg: #2b1f2c; --rule: #ead8df; --accent: #b02e56; --accent-ink: #b02e56; --fg-2: #66525d; --fg-3: #806c75; --on-accent: #fff; --card-radius: 24px; --case-radius: 999px; --control-radius: 999px; --shadow: 0 20px 40px -28px #5a32468c; }
:is(.shell, .overlayTheme, :global([data-hatagoes-palette]))[data-hatask-theme='akatsuki'][data-hatask-mode='dark'] { --bg: #211825; --surface: #302035; --fg: #f6ecf3; --fg-2: #d8c0d0; --fg-3: #bda3b4; --rule: #654052; --accent: #ff7fa3; --accent-ink: #ff7fa3; --on-accent: #211825; }
:is(.shell, .overlayTheme)[data-hatask-theme='akatsuki'] { background: linear-gradient(135deg, #ffede2, #f4effc); }
:is(.shell, .overlayTheme)[data-hatask-theme='akatsuki'][data-hatask-mode='dark'] { background: linear-gradient(135deg, #35212c, #211825); }
:global([data-hatagoes-palette]) { color: var(--MI_THEME-fg); }
.shell:global(.hatady-scope), .overlayTheme:global(.hatady-scope) { --bg: var(--hy-bg); --surface: var(--hy-surface); --fg: var(--hy-ink); --rule: var(--hy-border); --accent: var(--hy-accent); --on-accent: var(--hy-on-accent); --card-radius: 24px; --case-radius: 999px; --control-radius: 999px; }
:is(.shell, .overlayTheme, :global([data-hatagoes-palette])):is([data-hatask-theme], [data-look='true']) {
	--MI_THEME-bg: var(--bg);
	--MI_THEME-panel: var(--surface);
	--MI_THEME-panelHighlight: color-mix(in srgb, var(--accent) 10%, var(--surface));
	--MI_THEME-fg: var(--fg);
	--MI_THEME-divider: var(--rule);
	--MI_THEME-accent: var(--accent-ink, var(--accent));
	--MI_THEME-fgOnAccent: var(--on-accent);
	--MI_THEME-fgMuted: var(--fg-2, var(--fg));
	--MI_THEME-fgTransparent: var(--fg-2, var(--fg));
	--MI_THEME-fgTransparentWeak: var(--fg-3, var(--fg-2, var(--fg)));
	--MI_THEME-fgOnPanel: var(--fg);
	--MI_THEME-buttonBg: var(--fill, color-mix(in srgb, var(--accent) 6%, var(--surface)));
	--MI_THEME-buttonHoverBg: var(--fill-2, color-mix(in srgb, var(--accent) 12%, var(--surface)));
	--MI_THEME-inputBorder: var(--rule);
	--MI_THEME-inputBorderHover: var(--accent);
	--MI_THEME-panelBorder: var(--rule);
	--MI_THEME-panelHeaderBg: var(--surface);
	--MI_THEME-panelHeaderFg: var(--fg);
	--MI_THEME-popup: var(--surface);
	--MI_THEME-windowHeader: var(--surface);
	--MI_THEME-pageHeaderBg: var(--surface);
	--MI_THEME-pageHeaderFg: var(--fg);
	--MI_THEME-focus: var(--accent);
}
:is(.shell, .overlayTheme, :global([data-hatagoes-palette])):global(.hatady-scope):not([data-hatady-theme='hataskey']) {
	--MI_THEME-bg: var(--hy-bg);
	--MI_THEME-panel: var(--hy-surface);
	--MI_THEME-panelHighlight: var(--hy-soft);
	--MI_THEME-fg: var(--hy-ink);
	--MI_THEME-divider: var(--hy-border);
	--MI_THEME-accent: var(--hy-accent);
	--MI_THEME-fgOnAccent: var(--hy-on-accent);
	--MI_THEME-fgMuted: var(--hy-muted);
	--MI_THEME-fgTransparent: var(--hy-muted);
	--MI_THEME-fgTransparentWeak: var(--hy-muted);
	--MI_THEME-fgOnPanel: var(--hy-ink);
	--MI_THEME-buttonBg: var(--hy-soft);
	--MI_THEME-buttonHoverBg: color-mix(in srgb, var(--hy-accent) 18%, var(--hy-surface));
	--MI_THEME-inputBorder: var(--hy-border);
	--MI_THEME-inputBorderHover: var(--hy-accent);
	--MI_THEME-panelBorder: var(--hy-border);
	--MI_THEME-panelHeaderBg: var(--hy-header-bg);
	--MI_THEME-panelHeaderFg: var(--hy-ink);
	--MI_THEME-popup: var(--hy-surface);
	--MI_THEME-windowHeader: var(--hy-surface);
	--MI_THEME-pageHeaderBg: var(--hy-surface);
	--MI_THEME-pageHeaderFg: var(--hy-ink);
	--MI_THEME-focus: var(--hy-accent);
}
.brandGroup > button, .apps > button, .actions > button, .mobileNav > button, .screenNav > button, .screenCapsule > button { font: inherit; color: inherit; }
:is(.shell, .overlayTheme, :global([data-hatagoes-palette]))[data-hatask-theme='halloween'] { background-size: var(--bg-size, auto); --MI_THEME-fgOnAccent: var(--htk-on-ink); }
/* The wide shell's app capsule covers the mobile moon position. Follow the shell width, including in windows. */
.shell[data-hatask-theme='halloween'][data-hatask-mode='dark'][data-narrow='false'] { background-image: radial-gradient(circle at 24% 34px, #ffe9b8 0 16px, #ffcf7a44 17px, transparent 90px), radial-gradient(ellipse at 100% 100%, #6b3fa066, transparent 55%), linear-gradient(180deg, #1e1530, #120c1a); }
.shell[data-hatask-theme='halloween'][data-hatask-mode='light'][data-narrow='false'] { background-image: radial-gradient(circle at 24% 34px, #fff4c7 0 15px, #96632c 15px 16px, #e7b45a55 17px, transparent 90px), radial-gradient(circle at 92% 0%, #ffd58a80, transparent 22%), radial-gradient(#6b3fa014 1.2px, transparent 1.5px); }
.header { position: relative; z-index: 6; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px; padding: 16px 28px 8px; flex-shrink: 0; }
.brandGroup > button, .apps > button, .actions > button, .mobileNav > button, .screenNav > button, .screenCapsule > button { border: 0; border-radius: var(--hg-button); background: transparent; cursor: pointer; min-height: 44px; padding: 8px 12px; display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.brandGroup > button, .apps > button, .actions > button, .mobileNav > button, .screenNav > button, .screenCapsule > button { transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease; }
.brandGroup { display: flex; align-items: center; justify-self: start; min-width: 0; gap: 5px; }
.brandGroup .iconButton { min-width: 36px; width: 36px; padding: 6px; color: var(--fg, var(--MI_THEME-fg)); }
.navEnter { transition: opacity 160ms ease, transform 160ms ease; }
.navLeave { position: absolute; transition: opacity 120ms ease, transform 120ms ease; pointer-events: none; }
.navHidden { opacity: 0; transform: translateX(8px); }
.brandGroup > button > i, .apps > button > i, .actions > button > i, .screenNav > button > i, .screenCapsule > button > i { font-size: 20px; }
.brandGroup > button:focus-visible, .apps > button:focus-visible, .actions > button:focus-visible, .mobileNav > button:focus-visible, .screenNav > button:focus-visible, .screenCapsule > button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.brandGroup > button:disabled, .apps > button:disabled, .actions > button:disabled, .mobileNav > button:disabled, .screenNav > button:disabled, .screenCapsule > button:disabled { opacity: .4; cursor: default; }
.brandGroup > button:hover, .apps > button:hover, .actions > button:hover, .screenNav > button:hover, .screenCapsule > button:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.brand { justify-self: start; font-family: Righteous, var(--htk-font-head, sans-serif) !important; font-weight: 400 !important; font-synthesis: none; font-size: 25px !important; white-space: nowrap; padding-left: 0 !important; min-width: 0; }
.wordmark { font-family: Righteous, sans-serif; font-weight: 400; font-synthesis: none; }
.brandEnter { transition: opacity 110ms ease, transform 110ms ease; }
.brandLeave { transition: opacity 90ms ease, transform 90ms ease; }
.brandHidden { opacity: 0; transform: translateY(3px); }
.appsSlot { position: relative; height: 56px; z-index: 1; }
.apps { position: relative; isolation: isolate; display: grid; grid-template-columns: repeat(var(--hg-app-count), max-content); grid-template-rows: auto auto; align-items: center; column-gap: 4px; row-gap: 0; padding: 5px; border: 1px solid var(--rule); border-radius: min(var(--hg-case), 30px); background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); }
.noticeBloom { position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none; opacity: 1; transition: opacity 550ms cubic-bezier(.4,0,.2,1); }
.noticeBloom svg { position: absolute; width: 100%; height: 100%; overflow: visible; fill: none; stroke: var(--accent); stroke-width: 40; stroke-linecap: round; filter: blur(14px); opacity: .55; transition: filter 550ms ease; }
.noticeBloom path { stroke-dasharray: 100; transition: stroke-dashoffset 100ms linear; }
.noticeBloom[data-leaving='true'] { opacity: 0; }
.noticeBloom[data-leaving='true'] svg { filter: blur(20px); }
.apps > .noticeBloom::after, .mobileNoticeSurface > .noticeBloom::after, .fallbackNoticeSurface > .noticeBloom::after, .lookCase > .noticeBloom::after, .lookMobileCase > .noticeBloom::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: var(--surface); }
.apps > svg[data-integrated='true'], .mobileNoticeSurface > svg[data-integrated='true'], .fallbackNoticeSurface > svg[data-integrated='true'] { display: none; }
.apps > button { min-width: 46px; }
.noticeHost { grid-column: 1 / -1; grid-row: 2; width: 0; min-width: 100%; overflow: hidden; transition: height 350ms ease; }
/* 旗鯖fork(2026-12-09 切断表示の作り直し): 旧 2 段の grid では、切断の帯はお知らせの段の下の段に横いっぱいで置く */
.apps > .connectionStrip { grid-column: 1 / -1; grid-row: 3; }
.mobileNoticeHost { display: none; width: 0; min-width: 100%; overflow: hidden; transition: height 350ms ease; }
.apps > button[aria-pressed=true], .apps > button[aria-current=page] { color: var(--on-accent, var(--MI_THEME-fgOnAccent)); font-weight: 800; }
.activePill { position: absolute; z-index: 0; left: 0; pointer-events: none; border-radius: var(--hg-button); background: var(--accent); transition: transform 280ms cubic-bezier(.22,1,.36,1), width 280ms cubic-bezier(.22,1,.36,1), height 280ms cubic-bezier(.22,1,.36,1), top 280ms cubic-bezier(.22,1,.36,1), border-radius 280ms cubic-bezier(.22,1,.36,1), opacity 120ms ease; }
.apps > button, .screenCapsule > button, .mobileNav > button { position: relative; z-index: 1; }
.screenCapsule > button[aria-current=page] { color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
:is(.screenNav, .mobileNav) > button[aria-current=page] { background: color-mix(in srgb, var(--accent) 14%, var(--surface)); color: var(--accent); font-weight: 800; }
.screenCapsule > button[aria-current=page], .mobileNav > button[aria-current=page] { background: transparent; color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.actions { display: flex; align-items: center; justify-content: flex-end; }
.actions > button { position: relative; }
.actions .createButton { background: var(--accent); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.actions .createButton > i { transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
/* 開いているあいだは＋が×になる（Hatask の見出しの＋と同じ） */
.actions .createButton[data-open='true'] > i { transform: rotate(45deg); }
.shell[data-motion='false'] .actions .createButton > i { transition: none; }
.shell[data-hatask-theme='kashin'] :is(.createButton, .mobileCreate) { color: #fff; }
.screenNav { position: relative; z-index: 5; isolation: isolate; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 2px 24px 14px; border-radius: min(var(--hg-case), 26px); }
.screenNav[data-hatady='true'] {
	display: grid;
	grid-auto-flow: column;
	grid-template-columns: minmax(0, 224px) 54px minmax(44px, 320px) minmax(96px, 232px);
	grid-auto-columns: 54px;
}
.screenNav[data-hatady='true'] > :not(.fallbackNoticeSurface) { grid-row: 1; }
.hatadyDate { flex: 0 1 auto; min-width: 0; }
.hatadyActions { display: flex; flex: 0 0 auto; min-width: 0; align-items: center; justify-content: flex-start; gap: 8px; }
.hatadyActions > button { flex-shrink: 0; }
.hatadyOverview { display: flex; align-items: center; }
.hatadyOverview:empty { display: none; }
.hatadyDate:empty, .hatadyActions:empty { display: none; }
.screenNav[data-hatady='true'] > .hatadyDate:empty { display: block; }
.screenNav[data-hatady='true'] > .hatadyActions:empty { display: flex; }
.screenNav[data-hatady='true'] .screenCapsuleSlot { width: 100%; min-width: 44px; }
.screenNav[data-hatady='true'] .screenCapsule { justify-content: safe center; }
.screenNav[data-hatady='true'] .screenCapsule > button { min-width: 44px; }
.screenNav[data-home='true'] { padding: 0; min-height: 0; }
.screenNav[data-home='true'] > :not(.fallbackNoticeSurface) { display: none; }
.screenCapsuleSlot { position: relative; height: 54px; min-width: 0; width: max-content; max-width: 100%; }
.mobileNoticeSurface { position: relative; isolation: isolate; display: flex; flex-direction: column; width: 100%; box-sizing: border-box; border: 1px solid var(--rule); border-radius: min(var(--hg-case), 26px); background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); }
.fallbackNoticeSurface { display: none; }
.screenCapsule { position: relative; min-width: 0; max-width: 100%; box-sizing: border-box; overflow-x: auto; display: flex; gap: 3px; padding: 4px; border: 0; border-radius: min(var(--hg-case), 26px); background: transparent; box-shadow: none; }
.screenCapsule > button { flex-shrink: 0; white-space: nowrap; min-width: 40px; font-weight: 700; font-size: 13px; }
/* Keep the capsule geometry fixed while giving transparent marks more room. */
.screenCapsule > button > [data-hata-feature], .apps > button > [data-hata-app-logo] { transform: scale(1.2); }
.screenCapsule > button:not([aria-current=page]) > [data-hata-feature], .apps > button:not([aria-current=page]):not([aria-pressed='true']) > [data-hata-app-logo] { transform: scale(1.4); }
.screenCapsule > button:not([aria-current=page]) > i { transform: scale(1.2); }
.screenCapsule .navLeave { left: 100%; top: 50%; white-space: nowrap; transform: translateY(-50%); }
.screenCapsule .navLeave.navHidden { transform: translate(8px, -50%); }
.screenCapsule .temporaryScreen { border: 1px dashed var(--accent); background: color-mix(in srgb, var(--accent) 8%, var(--surface)); }
.screenNav > :is(.navBack, .directoryButton, .staffButton) { flex: none; width: 54px; height: 54px; padding: 0; border: 1px solid var(--rule); border-radius: min(var(--hg-case), 26px); background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); }
.screenNav > .navBack { margin-right: 2px; }
.screenNav > .staffButton { color: var(--accent); }
.screenNav > .projectButton { max-width: 190px; overflow: hidden; white-space: nowrap; border: 1px solid var(--rule); background: var(--surface); }
.projectButton span { overflow: hidden; text-overflow: ellipsis; }
.badge { position: absolute; top: 0; right: 0; padding: 1px 4px; border-radius: 8px; font-size: 10px; background: var(--accent); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.body { position: relative; z-index: 0; display: flex; flex: 1; min-height: 0; }
.content { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; position: relative; }
.common, .appPane { flex: 1; min-height: 0; overflow: auto; }
/* 段階①b: PC で Hatask の画面を開いたときは、中身を1枚のパネルにする（キャンバス MergedPC の広がったパネル） */
/* デッキの窓では幅にかかわらず、アプリの切り替えを上部に置く。 */
.shell[data-window='true'] .mobileDock { display: none !important; }
/* 旗鯖fork(2026-11-18 利用者の指摘): デッキの窓は下のナビを出さないので、見出しが狭い配置（850px 以下）になっても
   アプリの切り替え（appsSlot）を消さない。前は Hatady・HataFeed を選ぶと消えたまま戻れなくなっていた。
   窓の中は HataFeed もスマホの「ロゴを真ん中に置く」見出し（data-centered-brand）にせず、Hatady と同じ1段（×・ロゴ・切り替え・ボタン）にする */
@container (max-width: 850px) {
	.shell[data-window='true'] .header .appsSlot { display: block; flex: 0 1 auto; min-width: 0; max-width: 100%; }
}
.shell[data-window='true'] .lookHeader { flex-wrap: nowrap; padding: 10px 14px 6px; }
.shell[data-window='true'] .lookCenter { order: 0; flex: 0 1 auto; }
.shell[data-window='true'] .content[data-panel='true'] { margin: 4px 12px 12px; }
.content[data-panel='true'] { margin: 4px 32px 16px; overflow: hidden; border: 1px solid var(--hl-line); border-radius: 20px; background: color-mix(in srgb, var(--hl-panel) var(--bambu-card-alpha, 100%), transparent); }
.panelBar { flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; padding: 6px 14px; border-bottom: 1px solid var(--hl-line); color: var(--hl-text); }
.panelActions { display: flex; align-items: center; gap: 6px; min-width: 0; }
/* 旗鯖fork(2026-11-19 利用者の指示): 題名の帯が太すぎたので細くする（73px → 47px。上下の余白 14px → 6px、← とホームのボタン 44px → 34px、題名 20px → 17px） */
.panelBar .lookIcon { width: 34px; height: 34px; }
.panelTitle { margin: 0; text-align: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 17px; letter-spacing: 0.02em; }
/* 旗鯖fork(2026-12-13): お正月の季節テーマでは、板の題名もほかの見出しと同じ明朝にする（上の Righteous が !important なので、ここでも !important で上書きする） */
.shell[data-season='shogatsu'] .panelTitle { font-family: 'Shippori Mincho B1', serif !important; font-weight: 800 !important; }
.homeScroll { container: hatagoes-home / size; }
.mobileNav { display: none; }
.mobileDock, .mobileCreate { display: none; }
.message { padding: 12px 20px; background: var(--surface); border-bottom: 1px solid var(--rule); }
.createMenu { width: min(480px, calc(100vw - 32px)); max-height: 80dvh; overflow: auto; padding: 20px; box-sizing: border-box; border-radius: 20px; background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); }
/* 旗鯖fork(2026-11-24): HataFeed の PC の＋メニュー（キャンバス HataFeedPC。幅 440px） */
.createMenu[data-feed='true'] { width: min(440px, calc(100vw - 32px)); max-height: calc(100vh - 130px); padding: 16px 20px 14px; border: 1px solid var(--hl-line2); border-radius: 20px; background: var(--hl-panel); color: var(--hl-text); box-shadow: 0 18px 44px rgb(0 0 0 / 30%); }
/* デッキの窓（キャンバス HataFeedDeck）は 600px まで */
.createMenu[data-feed='true'][data-window='true'] { max-height: min(600px, calc(100vh - 130px)); }
.createMenu[data-feed='true'][data-mobile='true'] { width: 100%; max-height: none; padding: 18px 14px 12px; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.createMenu[data-mobile='true'] { position: relative; inset: auto; width: 100%; max-height: none; overflow: visible; padding: 16px 18px 20px; border-radius: 0; background: transparent; color: var(--fg); }
.choiceMenu { width: min(420px, calc(100dvw - 32px)); max-height: calc(100dvh - 32px); overflow: auto; padding: 24px; box-sizing: border-box; border-radius: var(--hg-radius, 24px); background: var(--surface, var(--MI_THEME-panel)); box-shadow: 0 18px 48px #0004; }
.choiceMenu h2 { margin: 0 0 18px; font-size: 18px; line-height: 1.4; }
.exitChoiceTitle { display: flex; align-items: center; gap: 9px; }
.exitChoiceTitle i { color: var(--accent); font-size: 22px; }
.choiceActions { display: grid; gap: 10px; }
.choiceActions button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px; padding: 10px 16px; border: 1px solid var(--rule); border-radius: var(--hg-button, 999px); background: var(--surface); color: var(--fg, var(--MI_THEME-fg)); font: inherit; font-weight: 700; text-align: left; cursor: pointer; }
.choiceActions button i { flex: none; font-size: 20px; color: var(--accent); }
.choiceActions button span { min-width: 0; overflow-wrap: anywhere; }
.choiceActions .choicePrimary { border-color: var(--accent); background: var(--accent); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.choiceActions .choicePrimary i { color: inherit; }
.choiceActions .choiceCancel { color: var(--fg-2, var(--fg, var(--MI_THEME-fg))); }
.choiceActions button:hover { filter: brightness(.96); }
.choiceActions button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.createMenu header { display: flex; align-items: center; justify-content: space-between; }
.createMenu > header { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; }
.createMenu > header::before { content: ''; grid-column: 1; }
.createMenu > header h2 { grid-column: 2; text-align: center; }
.createMenu > header button { grid-column: 3; justify-self: end; }
.createMenu h2 { margin: 0 0 12px; }
.createMenu > header button, .createMenu > button, .createMenu > section button { min-height: 44px; padding: 10px 16px; margin: 4px; color: inherit; background: var(--MI_THEME-buttonBg); border: 0; border-radius: 12px; font: inherit; cursor: pointer; }
.createMenu details { padding: 12px 0; }
.createMenu summary { cursor: pointer; }
.createSurface:empty { display: none; }
.createSurface { margin-bottom: 16px; }
.appPins { margin-top: 16px; padding-top: 8px; border-top: 1px solid var(--rule); }
.appPins h3 { font-size: 15px; }
.appPinHeading { flex: 1; margin: 0; }
.appPinGrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.appPinGrid button { display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 8px; padding: 14px 5px; font-size: 11px; overflow-wrap: anywhere; border: 1px solid var(--rule); border-radius: var(--card-radius, 16px); margin: 0; }
.appPinGrid i { font-size: 24px; }
.quickGrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.quickGrid button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; margin: 0; border: 1px solid var(--rule); background: var(--surface); border-radius: var(--card-radius, 16px); font-size: 12px; }
.quickGrid i { font-size: 24px; color: var(--accent); }
.otherApps { margin-top: 20px; }
.otherApps .appDisclosure, .appPinHeading .appDisclosure { display: flex; align-items: center; gap: 10px; width: 100%; margin: 0; padding: 8px 4px; border-radius: 0; background: transparent; text-align: start; }
.otherApps .appDisclosure { padding-block: 14px; }
.appDisclosure i:last-child { margin-left: auto; transition: transform 160ms ease; }
.appDisclosure[aria-expanded=true] i:last-child { transform: rotate(180deg); }
.createOptions { display: grid; grid-template-rows: 1fr; }
.createOptions > div { min-height: 0; overflow: hidden; }
.disclosureActive { transition: grid-template-rows 160ms ease, opacity 160ms ease; }
.disclosureClosed { grid-template-rows: 0fr; opacity: 0; }
@media (max-width: 700px) { .createMenu { position: fixed; bottom: 0; left: 0; width: 100dvw; max-height: 85dvh; border-radius: 24px 24px 0 0; padding-bottom: max(20px, env(safe-area-inset-bottom)); } }
@container (min-width: 851px) and (max-width: 1100px) {
	.header { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 8px; }
	.brandGroup { grid-column: 1; grid-row: 1; }
	.actions { grid-column: 2; grid-row: 1; justify-self: end; }
	.appsSlot { grid-column: 1 / -1; grid-row: 2; justify-self: center; max-width: 100%; }
}
@container (max-width: 850px) {
	.header { display: flex; gap: 4px; padding: 8px 12px 4px; flex-wrap: wrap; }
	.header[data-mobile-hatady='true'] {
		--hg-hatady-control-width: clamp(36px, 10.5cqi, 44px);
		display: grid;
		grid-template-columns: repeat(3, var(--hg-hatady-control-width)) minmax(0, 1fr) repeat(3, var(--hg-hatady-control-width));
		gap: 2px;
		padding: 2px 6px;
	}
	.header[data-mobile-hatady='true'] .actions { display: contents; }
	.header[data-mobile-hatady='true'] .hatadyDate {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
		min-height: 44px;
		overflow: hidden;
		container: hatady-mobile-date / inline-size;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	.header[data-mobile-hatady='true'] :is(.brandGroup, .actions) button {
		box-sizing: border-box;
		width: var(--hg-hatady-control-width);
		min-width: 0;
		height: 44px;
		padding: 0;
	}
	.brandGroup .navBack { border: 1px solid var(--rule); background: var(--surface); }
	.header[data-home='true'] { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: 44px; gap: 4px; min-height: 0; padding: 8px 6px 4px; }
	.header[data-home='true'] .brandGroup { grid-column: 1; grid-row: 1; width: 100%; gap: 2px; }
	.header[data-home='true'] .brandGroup .iconButton { width: 32px; min-width: 32px; padding: 6px; }
	.header[data-home='true'] .brand { min-height: 44px; padding: 0 !important; }
	.header[data-home='true'] .actions { grid-column: 2; grid-row: 1; justify-self: end; position: relative; z-index: 1; max-width: 100%; }
	.header[data-home='true'] .actions button { min-width: 32px; padding: 6px; }
	.brand { gap: 4px !important; font-size: 22px !important; }
	.appsSlot { display: none; }
	.screenNav { padding: 2px 12px 8px; }
	.screenNav[data-hatady='true'] { display: flex; flex-wrap: nowrap; padding: 4px 6px; }
	.screenNav[data-hatady='true'] > .navBack { width: 44px; height: 44px; margin: 0; }
	.screenNav[data-hatady='true'] > .screenCapsuleSlot { flex: 0 1 320px; min-width: 0; width: auto; height: 50px; }
	.screenNav[data-hatady='true'] > .hatadyActions { gap: 4px; }
	.screenNav[data-hatady='true'] .screenCapsule { padding-block: 2px; }
	.screenCapsuleSlot { flex: 0 1 auto; }
	.mobileNoticeSurface { width: 100%; }
	.screenCapsule { width: 100%; }
	.mobileNoticeHost { display: block; }
	.fallbackNoticeSurface { position: absolute; display: block; top: 100%; left: 50%; transform: translateX(-50%); width: min(320px, calc(100% - 24px)); min-height: 54px; padding: 5px; border: 1px solid var(--rule); border-radius: min(var(--hg-case), 30px); background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); box-sizing: border-box; opacity: 0; visibility: hidden; pointer-events: none; transition: opacity 350ms ease, visibility 0s 350ms; }
	.fallbackNoticeSurface[data-notification='true'] { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity 350ms ease, visibility 0s; }
	.screenNav { flex-wrap: wrap; }
	.screenNav[data-mobile-hatask='true'] .screenCapsuleSlot { order: 1; flex: 0 0 100%; width: 100%; }
	.screenNav[data-mobile-hatask='true'] .screenCapsule { justify-content: safe center; }
	.screenCapsule { max-width: 100%; }
	.screenCapsule button { padding: 7px 9px; font-size: 12px; }
	.actions { margin-left: auto; }
	.header .actions button { padding: 8px; min-width: 36px; }
	.header .actions .createButton { display: none; }
	.header[data-centered-brand='true'] {
		--hg-header-control-width: clamp(32px, 10cqi, 44px);
		display: grid;
		grid-template-columns: repeat(3, var(--hg-header-control-width)) minmax(0, 1fr) repeat(3, var(--hg-header-control-width));
		grid-template-rows: 44px;
		gap: 2px;
		padding: 2px 6px;
	}
	.header[data-centered-brand='true'] :is(.brandGroup, .actions) { display: contents; }
	.header[data-centered-brand='true'] .brandGroup > button, .header[data-centered-brand='true'] .actions > button { grid-row: 1; }
	.header[data-centered-brand='true'] .brandGroup .iconButton, .header[data-centered-brand='true'] .actions > button { width: var(--hg-header-control-width); min-width: 0; height: 44px; padding: 0; }
	.header[data-centered-brand='true'] .brandGroup .iconButton { grid-column: 1; }
	.header[data-centered-brand='true'] .brand { grid-column: 4; justify-self: center; width: 100%; min-width: 0; gap: 3px !important; padding: 0 !important; font-size: min(4.5cqi, 1.375rem) !important; }
	.header[data-centered-brand='true'] [data-header-action='search'] { grid-column: 2; }
	.header[data-centered-brand='true'] [data-header-action='notifications'] { grid-column: 3; }
	.header[data-centered-brand='true'] [data-header-action='settings'] { grid-column: 5; }
	.header[data-centered-brand='true'] [data-header-action='refresh'] { grid-column: 6; }
	.screenNav { gap: 4px; }
	.screenNav > :is(.navBack, .directoryButton, .staffButton) { width: 44px; height: 54px; }
	.screenNav > .projectButton { flex: none; width: 44px; height: 54px; padding: 0; }
	.screenNav > .projectButton span, .screenNav > .projectButton i:last-child { display: none; }
	.mobileDock { position: relative; display: flex; flex-shrink: 0; align-items: stretch; gap: 0; margin: 8px 12px max(10px, env(safe-area-inset-bottom)); transition: margin-top 360ms cubic-bezier(.22,1,.36,1), gap 360ms cubic-bezier(.22,1,.36,1), background-color 360ms ease, border-radius 360ms cubic-bezier(.22,1,.36,1); }
	.mobileDock[data-create-layer='true'] { z-index: 7; }
	.mobileDock[data-create-expanded='true'] { margin-top: 0; border-radius: 0 0 min(var(--hg-case), 30px) min(var(--hg-case), 30px); }
	.mobileNav { position: relative; isolation: isolate; display: flex; flex: 1; min-width: 0; align-items: center; justify-content: space-around; gap: 4px; padding: 5px; border: 1px solid var(--rule); border-radius: min(var(--hg-case), 30px); background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); transition: border-radius 360ms cubic-bezier(.22,1,.36,1), border-color 360ms ease; }
	.mobileNav > .activePill { clip-path: inset(0 round var(--hg-pill-edge-radius)); }
	.mobileNav { --hg-pill-edge-radius: max(0px, calc(min(var(--hg-case), 30px) - 6px)); }
	.mobileNav:has(> button:first-of-type[aria-current='page']) > .activePill { border-top-left-radius: var(--hg-pill-edge-radius); border-bottom-left-radius: var(--hg-pill-edge-radius); }
	.mobileNav:has(> button:last-of-type[aria-current='page']) > .activePill { border-top-right-radius: var(--hg-pill-edge-radius); border-bottom-right-radius: var(--hg-pill-edge-radius); }
	.mobileDock[data-create-expanded='true'] .mobileNav { border-top-color: transparent; border-radius: 0 0 min(var(--hg-case), 30px) min(var(--hg-case), 30px); }
	.mobileDock[data-create-expanded='true'] .mobileNav:has(> button:first-of-type[aria-current='page']) > .activePill { border-top-left-radius: var(--hg-button); }
	.mobileDock[data-create-expanded='true'] .mobileNav:has(> button:last-of-type[aria-current='page']) > .activePill { border-top-right-radius: var(--hg-button); }
	.mobileNav button { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 8px 2px; min-height: 46px; }
	.mobileNav i { font-size: 23px; }
	.mobileNav button span { font-size: 10px; line-height: 1.2; }
	.mobileNav button[aria-current=page] { color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
	.mobileCreate { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 48px; width: 48px; height: 48px; align-self: center; border: 0; border-radius: min(var(--hg-case), 30px); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); background: var(--accent); box-shadow: var(--shadow); cursor: pointer; font-size: 24px; }
	.mobileNav .mobileCreate { flex: 0 0 48px; width: 48px; height: 48px; background: var(--accent); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
	.shell[data-hatask-theme='kashin'] .mobileNav .mobileCreate { background: var(--accent); color: #fff; }
	.mobileCreate i { transition: transform 300ms cubic-bezier(.22,1,.36,1); }
	.mobileCreate[data-open='true'] i { transform: rotate(45deg); }
}

/* 旗鯖fork: 段階6.5 シェルの新しい見た目。正本はキャンバス（Main / Mobile / HataskPC / HataskHome / NotificationsMobile）。
   色は新デザインのテーマ（--hl-*）だけ。動きは Hataskey の「動き」設定と prefers-reduced-motion で止まる（data-motion）。 */
.shell[data-look='true']:not(:global(.hatady-scope)), .overlayTheme[data-look='true']:not(:global(.hatady-scope)) {
	--bg: var(--hl-bg);
	/* 段階⑤: オーロラ系統のにじみ（ほかのテーマは none） */
	--bg-image: var(--hl-bg-image, none);
	--surface: var(--hl-panel);
	--fg: var(--hl-text);
	--fg-2: var(--hl-sub);
	--fg-3: var(--hl-muted);
	--rule: var(--hl-line);
	--accent: var(--hl-accent);
	--accent-ink: var(--hl-accent);
	--on-accent: var(--hl-on-accent);
	--fill: var(--hl-panel2);
	--fill-2: var(--hl-accent-soft);
	--shadow: 0 12px 32px -24px #0006;
	--card-radius: 22px;
	--case-radius: 999px;
	--control-radius: 999px;
}
.shell[data-look='true'] { background-attachment: fixed; transition: background-color 0.5s, color 0.5s, opacity 0.6s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.6s cubic-bezier(0.2, 0.75, 0.2, 1); }
.shell[data-exiting='true'] { opacity: 0; transform: scale(0.985); pointer-events: none; }

.lookHeader { position: relative; z-index: 6; flex-shrink: 0; box-sizing: border-box; display: flex; align-items: center; gap: 16px; width: 100%; max-width: none; min-height: 52px; margin: 0 auto; padding: 14px 32px 8px; color: var(--hl-text); }
.lookLeft { display: flex; flex: 1 1 0; align-items: center; gap: 12px; min-width: max-content; }
.lookRight { display: flex; flex: 1 1 0; align-items: center; justify-content: flex-end; gap: 8px; min-width: max-content; }
/* 左右はボタンの幅より縮めず、足りないときは真ん中の入れ物が縮んでタブを横に送る（重ならない） */
.lookCenter { position: relative; display: flex; flex: 0 1 auto; align-items: flex-start; gap: 8px; min-width: 0; height: 54px; }
.mobileComposeSlot { display: contents; }
/* 旗鯖fork(2026-11-19): Hatady・HataFeed から開いた通知の画面は、そのアプリの色（--hy-*）を新しいテーマの名前（--hl-*）に写して使う */
.noticeHy { --hl-bg: var(--hy-bg); --hl-panel: var(--hy-surface); --hl-panel2: var(--hy-soft); --hl-line: var(--hy-border); --hl-line2: var(--hy-border); --hl-text: var(--hy-ink); --hl-sub: var(--hy-ink); --hl-muted: var(--hy-muted); --hl-accent: var(--hy-accent); --hl-on-accent: var(--hy-on-accent); --hl-accent-soft: color-mix(in srgb, var(--hy-accent) 16%, transparent); --hl-accent-fill: var(--hy-accent); --hl-bg-image: none; background: var(--hy-bg); color: var(--hy-ink); }
.lookTitleBrand { display: inline-flex; align-items: center; justify-content: center; gap: 4px; overflow: visible; }
.lookTitleWord { font-size: inherit; }
.lookTitle { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-family: Righteous, sans-serif; font-weight: 400; font-synthesis: none; font-size: 19px; line-height: 1; letter-spacing: 0.02em; }
.lookIcon { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 44px; height: 44px; min-height: 0; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.25s, color 0.25s; }
.lookLeft .lookIcon { color: var(--hl-text); }
.lookRing { border: 1px solid var(--hl-line); }
.lookIcon:hover { background: var(--hl-accent-soft); color: var(--hl-text); }
.lookIcon:active, .lookTab:active, .lookNav > button:active, .lookCreate:active { transform: scale(0.95); }
.lookIcon[aria-current='page'] { color: var(--hl-accent); }
.lookIcon > i { font-size: 20px; }
.lookBadge { position: absolute; top: 4px; right: 2px; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; }
.lookPcCreate { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
.lookPcCreate:hover { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); opacity: 0.92; }
.lookPcCreate > :is(svg, i) { transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.lookPcCreate[data-open='true'] > :is(svg, i) { transform: rotate(45deg); }
/* 旗鯖fork(2026-11-19 利用者の指示): 見出しの左右のボタンは Hatady・HataFeed と同じ大きさ・太さ・間隔にそろえる
   （右は 50×44px のボタンを間を空けずに並べ、Tabler の 20px のアイコン、文字の色。左の ✕ ・← は枠なしの 36×44px） */
.lookHeader:not([data-narrow='true']) .lookRight { gap: 0; }
.lookHeader:not([data-narrow='true']) .lookRight > .lookIcon { width: 50px; height: 44px; color: var(--hl-text); }
.lookHeader:not([data-narrow='true']) .lookRight > .lookPcCreate { color: var(--hl-on-accent); }
.lookHeader .lookIcon > i { font-size: 20px; line-height: 1; }
.lookHeader .lookEdge { width: 36px; height: 44px; border: 0; color: var(--hl-text); }

/* 旗鯖fork(2026-11-24): HataFeed の PC の見出し（キャンバス HataFeedPC）。高さ 56px・左右 28px。左は間 10px、右のボタンは 44px・間 4px・線は sub。
   × は細い線の丸（44px）、プロジェクトは地のある丸い札（旗・名前・▼）。押すと少し縮む（キャンバスの .hg-press） */
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) { padding: 14px 28px 0; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) .lookLeft { gap: 10px; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookCenter { height: 56px; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookLeft > .lookRing { width: 44px; height: 44px; color: var(--hl-text); }
/* 旗鯖fork(2026-11-27 段階8g の実機): スマホの Hatady はロゴを × のすぐ右（キャンバス HatadyMobile）。真ん中に置くと右の4つ（横断検索・「…」・じぶん）に重なった（390px で 6px・320px で 40px） */
/* 見出しの列の割り振り（× ｜ ロゴ ｜ 右の4つ）は下の @container の中。ここは題名を左に寄せるだけ */
.lookHeader[data-mode='hatady'][data-narrow='true'] .lookTitle { min-width: 0; text-align: left; }
.lookHeader[data-mode='hatady'][data-narrow='true'] .dyActions { gap: 6px; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) .lookRight { gap: 4px; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookRight > .lookIcon { width: 44px; height: 44px; color: var(--hl-sub); }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookIcon { transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.25s, color 0.25s, opacity 0.25s; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookRight > .lookPcCreate { color: var(--hl-on-accent); }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookPcCreate > svg { transition: transform 0.3s cubic-bezier(0.2, 0.75, 0.2, 1); }
.lookCase:is([data-app='hatafeed'], [data-app='hatady']) { min-height: 56px; padding: 5px; border-radius: 28px; }
/* 旗鯖fork(2026-11-26 段階8): Hatady の PC（キャンバス HatadyPC）。左右は 56px の段の真ん中、真ん中のカプセルは2段目の分だけ下へ伸びる */
.lookHeader[data-mode='hatady']:not([data-narrow='true']) { align-items: flex-start; }
.lookHeader[data-mode='hatady']:not([data-narrow='true']) :is(.lookLeft, .lookRight) { height: 56px; }
.lookHeader[data-mode='hatady'] .lookCenter { height: auto; min-height: 56px; }
.lookCase[data-app='hatady'] { border-radius: 28px; }
.dyRow2 { display: block; }
.dyRow2:empty { display: none; }
.dyPop { position: absolute; inset: 0; z-index: 40; pointer-events: none; }
.dyPop > * { pointer-events: auto; }
.dyActions { display: flex; align-items: center; gap: 4px; }
.dyActions:empty { display: none; }
/* スマホの見出し（キャンバス HataFeedMobile）。題名は 19px の Righteous、検索は右から伸びて見出しを覆う */
.feedTitle { padding: 8px 4px; border: 0; border-radius: 10px; background: transparent; color: inherit; font: inherit; letter-spacing: inherit; cursor: pointer; }
.feedHeaderHost { display: flex; }
.feedSearchRoom { flex: none; width: 44px; height: 44px; }
.feedSearch { position: absolute; top: 10px; right: 54px; z-index: 3; box-sizing: border-box; width: 44px; height: 44px; display: flex; align-items: center; overflow: hidden; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--hl-sub); transition: width 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), opacity 0.3s; }
.feedSearch[data-open='true'] { width: calc(100% - 68px); border-color: var(--hl-accent); background: var(--hl-panel); box-shadow: 0 8px 24px rgb(0 0 0 / 25%); }
.feedSearch > input { flex: 1; min-width: 0; height: 42px; padding: 0 0 0 16px; border: 0; outline: none; background: transparent; color: var(--hl-text); font: inherit; font-size: 15px; }
.feedSearch > button { flex: none; width: 42px; height: 42px; padding: 0; margin-left: auto; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
:is(.feedTitle, .feedSearch > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
/* 入れ物は中身（2タブと「アクションが必要です」）の高さに合わせて伸び、下の本文も同じ速さで下がる */
.lookCaseRow[data-feed='true'] { height: auto; min-height: 50px; margin: 0 16px 8px; }
/* 旗鯖fork(2026-11-27 段階8g): スマホの Hatady の2段目。入れ物の地と枠は出さない（タブのカプセル・通知・＋がそれぞれ自分の形。キャンバス HatadyMobile）。閉じる確認のときはいつもの入れ物 */
.lookCaseRow[data-hatady='true'] { height: auto; min-height: 44px; margin: 0 10px 8px; }
.lookCaseRow[data-hatady='true'] > .lookMobileCase[data-mode='tabs'] { padding: 0; border-color: transparent; background: transparent; }
/* 旗鯖fork(2026-12-09 切断表示の作り直し): 地も枠も無い Hatady のタブの入れ物は、切断の帯を出すあいだだけ、お知らせの光の下地と同じ地・枠・余白を足す */
.lookCaseRow[data-hatady='true'] > .lookMobileCase { transition: border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.52s, background-color .3s ease, border-color .3s ease, padding .35s cubic-bezier(.22, 1, .36, 1); }
.lookCaseRow[data-hatady='true'] > .lookMobileCase[data-mode='tabs'][data-connection='true'] { padding: 4px; background: var(--hl-panel); border-color: var(--hl-line); }
.dyRowMobile { display: block; }
.lookCaseRow[data-feed='true'] > .lookMobileCase { transition: border-color 0.4s, border-radius 0.5s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.5s; }
.lookCaseRow[data-feed='true'] > .lookMobileCase[data-mode='tabs']:has([data-feed-action='open']) { border-color: var(--hl-accent); border-radius: 26px; box-shadow: 0 16px 40px rgb(0 0 0 / 30%); }
.feedOverlay { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
.feedProject { flex: none; display: inline-flex; align-items: center; gap: 8px; box-sizing: border-box; height: 44px; min-width: 0; padding: 0 12px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-text); font: inherit; cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }
.feedProject > b { font-size: 14px; white-space: nowrap; }
.feedProjectFlag { flex: none; color: var(--hl-accent); }
.feedProjectChevron { flex: none; color: var(--hl-muted); }
.feedNav { position: relative; display: flex; align-items: center; gap: 2px; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
.feedNav::-webkit-scrollbar { display: none; }
.feedApp { flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.25s, opacity 0.25s; }
.feedDivider { flex: none; width: 1px; height: 26px; margin: 0 6px; background: var(--hl-line2); }
.feedLogo { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 44px; color: var(--hl-accent); }
/* 画面タブ（キャンバスの .hf-tab）。選ぶと地が塗られ、左右の余白が開く（名前の出入りは HataTabLabel） */
.feedTab { position: relative; flex: none; display: flex; align-items: center; justify-content: center; box-sizing: border-box; height: 44px; min-width: 44px; padding: 0 11.5px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: background-color 0.4s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.4s, padding 0.45s cubic-bezier(0.2, 0.75, 0.2, 1), transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }
.feedTab[aria-current='page'] { padding: 0 18px 0 13px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
/* キャンバスの .hg-press：ホバーで少し薄く、押すと縮む（地の色は変えない） */
:is(.feedApp, .feedTab, .feedProject):hover, .lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookIcon:hover { opacity: 0.92; }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookIcon:not(.lookPcCreate):hover { background: transparent; color: var(--hl-sub); }
.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookLeft > .lookRing:hover { color: var(--hl-text); }
.feedApp:active, .feedTab:active, .feedProject:active { transform: scale(0.95); }
:is(.feedProject, .feedApp, .feedTab):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
.shell[data-motion='false'] :is(.feedTab, .feedApp, .feedProject) { transition: none; }
@media (prefers-reduced-motion: reduce) { :is(.feedTab, .feedApp, .feedProject) { transition: none; } }
:is(.lookIcon, .lookTab, .lookNav > button, .lookCreate, .lookConfirm button, .lookDayTabs > button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }

/* タブの入れ物。開いたときに Welcome で手を振り、通知が来ると下へ伸びる（キャンバスの .hg-case） */
.lookCase { position: relative; isolation: isolate; display: flex; flex-direction: column; box-sizing: border-box; flex: 0 1 auto; min-width: 0; min-height: 54px; padding: 4px; border: 1px solid var(--hl-line); border-radius: 27px; background: var(--hl-panel); transition: width 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.52s; }
.lookCase[data-notice='true'], .lookMobileCase[data-notice='true'], .lookMobileCase[data-mode='confirm'] { border-radius: 26px; box-shadow: 0 16px 36px #00000052; }
/* 旗鯖fork(2026-12-09 切断表示の作り直し): PC では、切断の帯を出すあいだ入れ物を帯の中身が入る幅にする */
.lookCase[data-connection='true'] { min-width: min(400px, 100%); }
/* 切断の帯の色は Hata Look の色。旧 2 段の入れ物（--hl-* が無い）は --rule に戻る。警告と成功の色は Misskey のテーマのまま */
.lookCase, .lookMobileCase, .apps, .mobileNoticeSurface {
	--hata-conn-fg: var(--hl-text);
	--hata-conn-muted: var(--hl-sub);
	--hata-conn-line: var(--hl-line, var(--rule));
	--hata-conn-line-strong: var(--hl-line2, var(--hl-line, var(--rule)));
	--hata-conn-hover: var(--hl-accent-soft);
}
.lookWelcome { display: flex; align-items: center; justify-content: center; gap: 10px; height: 44px; padding: 0 28px; font-family: Righteous, sans-serif; font-synthesis: none; font-size: 18px; letter-spacing: 0.03em; white-space: nowrap; }
.lookTabs { position: relative; isolation: isolate; display: flex; gap: 4px; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
.lookTabs > .activePill { z-index: -1; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); }
.lookTabs[data-pill-ready='true'] > .lookTab[aria-current='page'] { background: transparent; }
.shell[data-motion='false'] .activePill { transition: none; }
.apps > button > svg[data-shell-icon='apps'] { flex: none; transform: scale(1.4); }
.lookTabs::-webkit-scrollbar, .lookScreens::-webkit-scrollbar { display: none; }
.lookTab { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 7px; box-sizing: border-box; height: 44px; min-width: 44px; min-height: 0; padding: 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.4s, color 0.4s; }
.lookTab:hover { color: var(--hl-text); }
.lookTab[aria-current='page'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
/* アイコンだけのタブは44pxの正方形。選んでいるタブだけ名前を足して伸びる（Hatady・HataFeed の画面タブと同じ） */
.lookTab[aria-current='page'] { padding: 0 16px 0 12px; }
.lookTab > i { font-size: 18px; }
.lookTabs[aria-label='画面一覧'] { gap: 2px; }
.lookTabs[aria-label='画面一覧'] > .lookTab { padding: 0 9px; color: var(--hl-muted); }
.lookTabs[aria-label='画面一覧'] > .lookTab[aria-current='page'] { color: var(--hl-on-accent); padding: 0 15px 0 11px; }
.lookTabs[aria-label='画面一覧'] > .lookExtra { padding: 0 8px; color: var(--hl-accent); }
.lookWord { font-family: Righteous, sans-serif !important; font-weight: 400 !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; }
.lookTemporary:not([aria-current='page']) { outline: 1px dashed var(--hl-accent); outline-offset: -2px; }

/* スマホ：見出しの下の入れ物（ホームは Today / Timeline、Hatask は画面タブ。閉じる確認と通知もここ） */
.lookCaseRow { position: relative; z-index: 8; flex-shrink: 0; height: 54px; margin: 4px 16px 0; }
.appsCarouselRow { flex-shrink: 0; margin: 6px 16px 4px; }
.lookMobileCase { position: relative; isolation: isolate; box-sizing: border-box; padding: 4px; border: 1px solid var(--hl-line); border-radius: 25px; background: var(--hl-panel); color: var(--hl-text); transition: border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), box-shadow 0.52s; }
.lookMobileCase .lookWelcome { height: 40px; padding: 0; }
.lookConfirm { display: flex; flex-direction: column; gap: 10px; overflow: hidden; padding: 8px 6px 4px; }
.lookConfirm p { margin: 0; text-align: center; font-size: 15px; font-weight: 700; }
.lookConfirm > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.lookConfirm button { height: 44px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 14px; cursor: pointer; }
.lookConfirm .lookConfirmPrimary { border: 0; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); font-weight: 700; }
.lookDayTabs { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.lookDayPill { position: absolute; inset: 0 auto 0 0; width: 50%; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); transition: transform 0.5s cubic-bezier(0.2, 0.75, 0.2, 1); }
.lookDayPill:is([data-tab='timeline'], [data-tab='hataskey']) { transform: translateX(100%); }
.lookDayTabs > button { position: relative; z-index: 1; height: 40px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-family: Righteous, sans-serif !important; font-synthesis: none; font-size: 15px; letter-spacing: 0.02em; cursor: pointer; transition: color 0.45s; }
.lookDayTabs > button[aria-pressed='true'] { color: var(--hl-on-accent); }
.lookDayWord { position: relative; display: inline-flex; align-items: center; justify-content: center; min-width: 70px; height: 24px; }
.lookDayWide { min-width: 90px; }
/* アイコンのふだんの状態は「見えない」。動きが止まる環境でも文字に重ならない。 */
.lookIconPop { position: absolute; left: 50%; top: 2px; margin-left: -10px; }
.lookScreens { display: flex; gap: 4px; overflow: hidden; }
.lookScreens > .lookTab { flex: 1 1 0; min-width: 0; height: 40px; padding: 0; overflow: hidden; color: var(--hl-muted); transition: flex-grow 0.55s cubic-bezier(0.2, 0.75, 0.2, 1), background-color 0.4s, color 0.4s; }
.lookScreens > .lookTab[aria-current='page'] { flex-grow: 3.2; color: var(--hl-on-accent); }
.lookScreens > .lookTab > .lookWord { font-size: 14px; }
.lookScreens > .lookExtra { flex: 0 0 40px; color: var(--hl-accent); }

/* スマホ：下のナビ（ホーム・Hatask・＋・Hatady・HataFeed） */
.lookNav { position: relative; display: none; flex: 1; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); align-items: center; box-sizing: border-box; min-width: 0; padding: 6px 8px; border: 1px solid var(--hl-line); border-radius: 28px; background: var(--hl-panel); box-shadow: 0 -8px 28px #00000047; transition: border-radius 0.36s cubic-bezier(0.22, 1, 0.36, 1); }
.lookNav > button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; height: 56px; padding: 0; border: 0; border-radius: 16px; background: transparent; color: var(--hl-muted); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1), color 0.25s; }
.lookNav > button[aria-current='page'] { color: var(--hl-accent); }
.lookNav > button > .lookWord { font-size: 11px; }
.lookCreateSlot { display: flex; justify-content: center; }
.lookCreate { display: flex; align-items: center; justify-content: center; width: 52px; height: 52px; padding: 0; border: 0; border-radius: 999px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); cursor: pointer; transition: transform 0.18s cubic-bezier(0.2, 0.75, 0.2, 1); }
.lookCreate > svg { transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.lookCreate[data-open='true'] > svg { transform: rotate(45deg); }
/* 旗鯖fork(2026-11-20 利用者の指摘): 作成のケース・投稿欄とつながっているあいだは、ナビの上向きの影を消す（ケースの下端に暗い帯＝境目が出ていた） */
.mobileDock[data-feed='true'] { transition: margin 0.52s cubic-bezier(0.2, 0.75, 0.2, 1), border-radius 0.52s cubic-bezier(0.2, 0.75, 0.2, 1); }
.mobileDock[data-feed='true'][data-create-expanded='true'] { margin-inline: 8px; margin-bottom: max(8px, env(safe-area-inset-bottom)); }
.shell[data-motion='false'] :is(.mobileDock[data-feed='true'], .feedSearch) { transition: none; }
.mobileDock[data-create-expanded='true'] .lookNav { border-top-color: transparent; border-radius: 0 0 28px 28px; box-shadow: none; }
.mobileDock[data-compose-ring='true'] .lookNav { border-color: var(--hg-compose-ring-color); border-width: var(--hg-compose-ring-width); border-top-width: 0; }

/* 動き（data-motion が false のときは止める） */
.shell[data-motion='true'] .lookHeader { animation: lookFade 0.5s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] :is(.lookCase[data-welcome='true'], .lookMobileCase[data-mode='welcome']) { transform-origin: 50% 100%; animation: lookWelcome 1.5s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] .lookHand { transform-origin: 70% 90%; animation: lookHand 1.3s ease-in-out 0.15s both; }
.shell[data-motion='true'] :is(.lookTabs, .lookScreens, .lookDayTabs, .lookConfirm) { animation: lookSettle 0.45s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] .lookConfirm { animation: lookSettle 0.45s cubic-bezier(0.2, 0.75, 0.2, 1) both, lookOpen 0.52s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] .lookIconPop { animation: lookIconPop 1.1s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] .lookWordIn { animation: lookWordIn 0.8s cubic-bezier(0.2, 0.75, 0.2, 1) both; }
.shell[data-motion='true'] .lookDayWord .lookWordIn { animation-duration: 1.1s; }
.shell[data-motion='true'] .lookNav { animation: lookRise 0.72s cubic-bezier(0.2, 0.75, 0.2, 1) 0.2s both; }
.shell[data-motion='false'] :is(.lookCase, .lookMobileCase, .lookTab, .lookIcon, .lookDayPill, .lookDayTabs > button, .lookNav, .lookNav > button, .lookCreate, .lookCreate > svg, .lookPcCreate > svg) { transition: none; }
.shell[data-look='true'][data-motion='false'] { transition: none; }
@keyframes lookFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes lookRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes lookSettle { from { opacity: 0; transform: scale(0.96); filter: blur(2px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes lookOpen { from { max-height: 40px; } to { max-height: 120px; } }
/* 旗鯖fork(2026-11-26 利用者の指摘): 入れ物が左右に傾いて揺れる動き（±2.4°）は外し、ふわっと現れるだけにする。手の振り（lookHand）は残す */
@keyframes lookWelcome {
	0% { opacity: 0; transform: translateY(-8px) scale(0.9); }
	16% { opacity: 1; transform: translateY(0) scale(1.02); }
	30%, 100% { opacity: 1; transform: none; }
}
@keyframes lookHand {
	0%, 100% { transform: rotate(0deg); }
	15% { transform: rotate(20deg); }
	30% { transform: rotate(-10deg); }
	45% { transform: rotate(18deg); }
	60% { transform: rotate(-6deg); }
	75% { transform: rotate(10deg); }
}
@keyframes lookIconPop {
	0% { opacity: 0; transform: scale(0.3) rotate(-60deg); }
	30% { opacity: 1; transform: scale(1.15) rotate(0deg); }
	52% { opacity: 1; transform: scale(1); }
	72% { opacity: 0; transform: scale(0.55) translateY(-6px); }
	100% { opacity: 0; transform: scale(0.55) translateY(-6px); }
}
@keyframes lookWordIn {
	0%, 50% { opacity: 0; transform: translateY(8px); letter-spacing: 0.32em; filter: blur(3px); }
	100% { opacity: 1; transform: none; letter-spacing: 0.02em; filter: blur(0); }
}

@container (min-width: 851px) and (max-width: 1180px) {
	.lookHeader { gap: 8px; padding-inline: 16px; }
	.lookLeft, .lookRight { gap: 4px; }
}
@container (max-width: 820px) {
	.lookHeader[data-narrow='false'] { gap: 6px; padding-inline: 12px; }
	.lookHeader[data-narrow='false'] :is(.lookLeft, .lookRight) { gap: 2px; }
	.lookHeader[data-narrow='false'] .lookIcon { width: 36px; }
	.lookTabs > .lookTab { padding-inline: 7px; gap: 4px; }
	.lookTabs > .lookTab > svg { width: 20px; height: 20px; }
	.lookTabs > .lookTab > .lookWord { font-size: 13px; }
}
/* 旗鯖fork(2026-11-24): HataFeed の狭い見出し（キャンバス HataFeedDeck。デッキの窓と、狭い PC）。
   プロジェクトは旗と▼だけ（名前はカーソルを合わせると出る）、ボタンとタブは 40px、ナビの高さは 50px */
@container (max-width: 1000px) {
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) { gap: 10px; padding: 10px 12px 8px; }
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) .lookLeft { gap: 10px; }
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) .lookCenter { height: 50px; }
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']):not([data-narrow='true']) :is(.lookRight > .lookIcon, .lookLeft > .lookRing) { width: 40px; height: 40px; }
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookCase:is([data-app='hatafeed'], [data-app='hatady']) { min-height: 50px; padding: 4px; border-radius: 25px; }
	.lookHeader:is([data-mode='hatafeed'], [data-mode='hatady']) .lookCase:is([data-app='hatafeed'], [data-app='hatady'])[data-notice='true'] { border-radius: 26px; }
	.feedProject { height: 40px; padding: 0 10px; }
	.feedProject > b { display: none; }
	.feedApp { width: 40px; height: 40px; }
	.feedLogo { width: 32px; height: 40px; }
	.feedTab { height: 40px; min-width: 40px; padding: 0 9.5px; }
	.feedTab[aria-current='page'] { padding: 0 16px 0 11px; }
}
@container (max-width: 615px) {
	.shell[data-window='true'] .lookHeader { flex-wrap: wrap; }
	.shell[data-window='true'] .lookCenter { order: 1; flex: 1 0 100%; justify-content: center; }
	.shell[data-window='true'] .header { flex-wrap: wrap; }
	.shell[data-window='true'] .header .appsSlot { order: 1; flex: 1 0 100%; }
	.shell[data-window='true'] .appsSlot .apps { width: fit-content; margin-inline: auto; }
}
@container (max-width: 420px) {
	.lookTabs > .lookTab { flex-direction: column; gap: 0; padding-inline: 6px; font-size: 11px; }
	.lookTabs > .lookTab > .lookWord { font-size: 11px; }
	.shell[data-window='true'] .apps > button { flex-direction: column; min-width: 0; gap: 2px; padding: 4px 6px; font-size: 11px; }
}
@container (max-width: 850px) {
	.lookHeader[data-narrow='true'] { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 0; min-height: 0; padding: 10px 10px 4px; }
	.lookHeader[data-narrow='true'] :is(.lookLeft, .lookRight) { flex: none; gap: 0; }
	.lookHeader[data-narrow='true'] .lookRight { justify-self: end; }
	/* 旗鯖fork(2026-11-25): HataFeed は右が3つ・左が「!」を入れて2つ。狭いときは題名を寄せて、ボタンと重ねない */
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] { grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr); }
	/* 旗鯖fork(2026-11-27 段階8g の実機): スマホの Hatady はロゴを × のすぐ右（キャンバス HatadyMobile）。左右を同じ幅にして真ん中に置くと、右の4つに重なった（390px で 6px・320px で 40px） */
	.lookHeader[data-narrow='true'][data-mode='hatady'] { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 6px; }
	.mobileDock .lookNav { display: grid; }
}
/* 幅320px前後：HataFeed の見出しのボタンを 40px にして、題名と重ねない */
@container (max-width: 345px) {
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] :is(.lookLeft, .lookRight) > .lookIcon { width: 40px; }
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] .feedSearchRoom { width: 40px; }
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] .feedSearch:not([data-open='true']) { right: 50px; width: 40px; }
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] .feedSearch:not([data-open='true']) > button { width: 38px; }
	.lookHeader[data-narrow='true'][data-mode='hatafeed'] .feedHeaderHost > * { width: 40px; }
}
</style>
