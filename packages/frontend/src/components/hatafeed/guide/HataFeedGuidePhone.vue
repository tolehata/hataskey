<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のスマホの画面（キャンバス HataFeedGuideNewMobile・HataFeedGuideUpdateMobile）。大きさは 300×560。
ポータル（portal）だけは、モックのあとに足した、カスタム絵文字の管理の権限がある人の絵。
-->
<template>
<div class="hfg-sp" :class="{ 'hfg-cyc': scene === 'settings' }" :style="scene === 'settings' ? lookStyle : undefined">
	<template v-if="homeShown">
		<span class="hfg-sph"><span class="hfg-ic"><HataFeedIcon name="x" :size="16" :stroke="2"/></span><b lang="en">HataFeed</b><span class="hfg-sphr"><span class="hfg-ic"><HataFeedIcon name="bell" :size="16" :stroke="1.9"/><i class="hfg-badge">2</i></span><span class="hfg-ic"><HataFeedIcon name="search" :size="16" :stroke="1.9"/></span><span class="hfg-ic"><HataFeedIcon name="settings" :size="16" :stroke="1.9"/></span></span></span>
		<span class="hfg-spc"><span class="hfg-spt"><span :data-on="scene !== 'own' || undefined"><HataFeedIcon name="issue" :size="15" :stroke="2"/>{{ phoneCopy.issues }}</span><span :data-on="scene === 'own' || undefined"><HataFeedIcon name="smile" :size="15" :stroke="2"/>{{ phoneCopy.emoji }}</span></span><template v-if="scene === 'home'"><span class="hfg-need"><HataFeedIcon name="alertTriangle" :size="15" :stroke="2"/><b>{{ phoneCopy.actionNeeded }}</b><HataFeedIcon name="chevronUp" :size="14" :stroke="2"/></span><HataFeedGuideTodo icon="question" :label="phoneCopy.questionOn147" :button="phoneCopy.reply" buttonIcon="reply"/></template></span>
		<span v-if="scene === 'own'" class="hfg-spb"><HataFeedGuideCan :items="GUIDE_PHONE_REQUEST" :size="64"/><span class="hfg-sec1"><HataFeedIcon name="user" :size="14" :stroke="2"/>{{ phoneCopy.done }} <i class="hfg-n" data-line="true">4</i></span><HataFeedGuideOwn v-for="(emoji, index) in GUIDE_OWN.slice(0, 3)" :key="emoji.name" :emoji="emoji" :selected="index === 2"/></span>
		<span v-else class="hfg-spb"><span class="hfg-sec1"><HataFeedIcon name="sparkles" :size="14" :stroke="2"/>{{ phoneCopy.canDo }}</span><span class="hfg-cans"><HataFeedGuideCan :items="GUIDE_PHONE_CAN" :size="70"/></span><span class="hfg-sec1"><HataFeedIcon name="user" :size="14" :stroke="2"/>{{ phoneCopy.done }} <i class="hfg-n" data-line="true">3</i></span><span class="hfg-done"><b>{{ phoneCopy.sampleWeeklyCalendar }}</b><HataFeedGuidePill status="planned"/></span><span class="hfg-done"><b>{{ phoneCopy.samplePostDelay }}</b><HataFeedGuidePill status="resolved" line/></span></span>
		<template v-if="menuShown"><span class="hfg-scrim"></span><span class="hfg-sheet"><HataFeedGuideCreate :canManage="canManage"/></span></template>
		<template v-else-if="scene === 'own'"><span class="hfg-scrim" data-late="true"></span><span class="hfg-sheet" data-late="true"><span class="hfg-sum"><HataFeedGuideEmoji name="hmm" :size="40"/><span class="hfg-rt"><b>:hmm:</b><small><HataFeedGuidePill status="rejected" line/></small></span></span><span class="hfg-cm"><HataFeedGuideAvatar name="あおい" :size="22"/><span class="hfg-rt"><b>あおい</b><small>{{ phoneCopy.commentSample }}</small></span></span><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="refresh" :size="13" :stroke="2"/>{{ phoneCopy.fixResubmit }}</span></span></template>
	</template>

	<template v-else-if="scene === 'find'">
		<span class="hfg-ph"><HataFeedIcon name="chevronLeft" :size="17" :stroke="2"/><b>{{ phoneCopy.issues }}</b><span class="hfg-ic"><HataFeedIcon name="sort" :size="16" :stroke="2"/></span></span>
		<span class="hfg-spb"><span class="hfg-q"><HataFeedIcon name="search" :size="14" :stroke="2"/><i>{{ phoneCopy.searchSample }}</i></span><span class="hfg-filters"><span data-on="true"><HataFeedIcon name="list" :size="13" :stroke="2"/>{{ phoneCopy.all2 }}</span><span><HataFeedIcon name="clock" :size="13" :stroke="2"/></span><span><HataFeedIcon name="planned" :size="13" :stroke="2"/></span><span><HataFeedIcon name="done" :size="13" :stroke="2"/></span></span><span class="hfg-found"><span v-for="(issue, index) in GUIDE_FOUND" :key="issue.no" class="hfg-fc" :style="{ '--i': index }"><HataFeedGuidePill :status="issue.status" :line="issue.status === 'resolved'"/><b>{{ issue.title }}</b><small><span><i class="hfg-no">{{ issue.no }}</i> ・ {{ issue.category }}</span><span class="hfg-rs"><HataFeedIcon name="reply" :size="12" :stroke="2"/>{{ issue.comments }}<HataFeedIcon name="heart" :size="12" :stroke="2"/>{{ issue.hearts }}</span></small></span></span></span>
	</template>

	<template v-else-if="scene === 'request'"><span class="hfg-dh"><b>{{ phoneCopy.requestEmoji }}</b><HataFeedIcon name="x" :size="15" :stroke="2"/></span><HataFeedGuideWizard phone/></template>

	<template v-else-if="scene === 'portal'">
		<span class="hfg-ph"><HataFeedIcon name="chevronLeft" :size="17" :stroke="2"/><b lang="en">Emoji Portal</b><span class="hfg-ic"><HataFeedIcon name="dots" :size="16" :stroke="2.6"/></span></span>
		<span class="hfg-spc"><span class="hfg-spt" data-portal="true"><span data-on="true"><HataFeedIcon name="smile" :size="15" :stroke="2"/>{{ phoneCopy.customEmoji }}</span><span><HataFeedIcon name="globe" :size="15" :stroke="2"/></span></span></span>
		<span class="hfg-spb"><span class="hfg-pchips"><span v-for="(item, index) in GUIDE_CATEGORIES.slice(0, 4)" :key="item.label" :data-on="index === 0 || undefined">{{ item.label }} <i>{{ item.count }}</i></span></span><span class="hfg-tiles"><span v-for="(name, index) in GUIDE_PORTAL" :key="index" class="hfg-tile" :style="{ '--i': index }"><HataFeedGuideEmoji :name="name" :size="34"/></span></span></span>
		<span class="hfg-padd"><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="plus" :size="14" :stroke="2.4"/>{{ phoneCopy.addEmoji }}</span></span>
	</template>

	<template v-else-if="scene === 'news'">
		<span class="hfg-ph"><HataFeedIcon name="chevronLeft" :size="17" :stroke="2"/><b>{{ phoneCopy.notifications }}</b><span class="hfg-ic"><HataFeedIcon name="checks" :size="16" :stroke="2"/></span></span>
		<span class="hfg-spb"><span class="hfg-filters"><span>{{ phoneCopy.all }}</span><span>{{ phoneCopy.standard }}</span><span data-on="true">HataFeed</span></span><span class="hfg-card hfg-list"><HataFeedGuideActivity :items="GUIDE_ACTIVITY.slice(0, 4)"/></span><span class="hfg-sec1"><HataFeedIcon name="map" :size="14" :stroke="2"/>{{ phoneCopy.roadmap }}</span><HataFeedGuideRoadmap :items="GUIDE_ROADMAP.slice(0, 2)"/></span>
	</template>

	<template v-else-if="scene === 'settings'"><span class="hfg-dh"><b>{{ phoneCopy.hatafeedSettings }}</b><HataFeedIcon name="x" :size="15" :stroke="2"/></span><span class="hfg-spb"><HataFeedGuideSettings :themeName="lookName"/></span></template>

	<template v-else-if="scene === 'admin'">
		<span class="hfg-ph"><HataFeedIcon name="chevronLeft" :size="17" :stroke="2"/><b lang="en">Review</b><span class="hfg-ic"></span></span>
		<span class="hfg-spb"><span class="hfg-seg"><span data-on="true"><HataFeedIcon name="sparkles" :size="13" :stroke="2"/>{{ phoneCopy.newEmoji }} <i>3</i></span><span><HataFeedIcon name="refresh" :size="13" :stroke="2"/></span><span><HataFeedIcon name="reviewLog" :size="13" :stroke="2"/></span></span><span class="hfg-film"><HataFeedGuideEmoji v-for="item in GUIDE_REVIEWS" :key="item.name" :name="item.name" :size="30"/></span><span class="hfg-dtr"><b class="hfg-dt">:yatta:</b><HataFeedGuidePill status="pending"/><small>1 / 3</small></span><span class="hfg-prev" data-big="true"><span><HataFeedGuideEmoji name="yatta" :size="60"/></span><span data-dark="true"><HataFeedGuideEmoji name="yatta" :size="60"/></span></span><span class="hfg-say"><HataFeedGuideAvatar name="こまち" :size="20"/>{{ phoneCopy.loveIt }} <HataFeedGuideEmoji name="yatta" :size="18"/> {{ phoneCopy.isGreat }}</span><span class="hfg-card hfg-kv"><small>{{ phoneCopy.requester }}</small><b>みなと</b><small>{{ phoneCopy.source }}</small><b>{{ phoneCopy.drewMyself }}</b></span></span>
		<span class="hfg-rb hfg-foot"><span class="hfg-sec"><HataFeedIcon name="pause" :size="12" :stroke="2"/>{{ phoneCopy.hold }}</span><span class="hfg-sec"><HataFeedIcon name="ban" :size="12" :stroke="2"/>{{ phoneCopy.reject }}</span><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="done" :size="13" :stroke="2"/>{{ phoneCopy.approve }}</span></span>
	</template>

	<span v-if="navShown" class="hfg-spn" lang="en"><span><HataAppMark app="hatask" :size="20" cut="var(--cut)"/>Today</span><span><HataFeedIcon name="grid" :size="20" :stroke="1.8"/>Apps</span><span class="hfg-plus" :data-open="menuShown || undefined"><HataFeedIcon name="plus" :size="20" :stroke="2.2"/></span><span><HataAppMark app="hatady" :size="20" cut="var(--cut)"/>Hatady</span><span data-on="true"><HataAppMark app="hatafeed" :size="20" cut="var(--cut)"/>HataFeed</span></span>
	<span v-if="scene === 'issues'" class="hfg-panel"><span class="hfg-ph"><HataFeedIcon name="chevronLeft" :size="17" :stroke="2"/><b>#147</b><span class="hfg-ic"><HataFeedIcon name="dots" :size="16" :stroke="2.6"/></span></span><span class="hfg-pb"><HataFeedGuideDetail/></span><HataFeedGuideComposer/></span>
</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataFeedGuideDeviceScene } from '@/utility/hatafeed-guide-samples.js';
import HataAppMark from '@/components/hatagoes/HataAppMark.vue';
import HataFeedGuideActivity from '@/components/hatafeed/guide/HataFeedGuideActivity.vue';
import HataFeedGuideAvatar from '@/components/hatafeed/guide/HataFeedGuideAvatar.vue';
import HataFeedGuideCan from '@/components/hatafeed/guide/HataFeedGuideCan.vue';
import HataFeedGuideComposer from '@/components/hatafeed/guide/HataFeedGuideComposer.vue';
import HataFeedGuideCreate from '@/components/hatafeed/guide/HataFeedGuideCreate.vue';
import HataFeedGuideDetail from '@/components/hatafeed/guide/HataFeedGuideDetail.vue';
import HataFeedGuideEmoji from '@/components/hatafeed/guide/HataFeedGuideEmoji.vue';
import HataFeedGuideOwn from '@/components/hatafeed/guide/HataFeedGuideOwn.vue';
import HataFeedGuidePill from '@/components/hatafeed/guide/HataFeedGuidePill.vue';
import HataFeedGuideRoadmap from '@/components/hatafeed/guide/HataFeedGuideRoadmap.vue';
import HataFeedGuideSettings from '@/components/hatafeed/guide/HataFeedGuideSettings.vue';
import HataFeedGuideTodo from '@/components/hatafeed/guide/HataFeedGuideTodo.vue';
import HataFeedGuideWizard from '@/components/hatafeed/guide/HataFeedGuideWizard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_ACTIVITY, GUIDE_CATEGORIES, GUIDE_FOUND, GUIDE_OWN, GUIDE_PHONE_CAN, GUIDE_PHONE_REQUEST, GUIDE_PORTAL, GUIDE_REVIEWS, GUIDE_ROADMAP } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';
const phoneCopy = i18n.ts._hata._hatafeed._guidePhone;

const props = defineProps<{
	scene: HataFeedGuideDeviceScene;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage: boolean;
	/** 設定の絵のテーマ */
	lookStyle: CSSProperties;
	lookName: string;
}>();

const menuShown = computed(() => props.scene === 'create' || props.scene === 'nav');
const homeShown = computed(() => menuShown.value || props.scene === 'home' || props.scene === 'issues' || props.scene === 'own');
const navShown = computed(() => homeShown.value || props.scene === 'find' || props.scene === 'news');
</script>
