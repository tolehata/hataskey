<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本の PC の画面（キャンバス HataFeedGuideNewPC・HataFeedGuideUpdatePC）。大きさは 640×600。
ポータル（portal）だけは、モックのあとに足した、カスタム絵文字の管理の権限がある人の絵。
-->
<template>
<div class="hfg-pc" :class="{ 'hfg-cyc': scene === 'settings' }" :style="scene === 'settings' ? lookStyle : undefined">
	<div class="hfg-h">
		<span class="hfg-hl"><span class="hfg-ring"><HataFeedIcon name="x" :size="15" :stroke="2"/></span><span class="hfg-proj"><HataFeedIcon name="flag" :size="14" :stroke="2"/><b>Hataskey</b><HataFeedIcon name="chevronDown" :size="12" :stroke="2"/></span></span>
		<span class="hfg-cap" :data-cycle="scene === 'nav' || undefined"><span class="hfg-app"><HataAppMark app="hatask" :size="20" cut="var(--cut)"/></span><span class="hfg-app"><HataAppMark app="hatady" :size="20" cut="var(--cut)"/></span><span class="hfg-div"></span><span class="hfg-app" data-on="true"><HataAppMark app="hatafeed" :size="20" cut="var(--cut)"/></span><span v-for="(tab, index) in GUIDE_TABS" :key="tab.label" class="hfg-tab" :style="{ '--n': index }" :data-on="scene !== 'nav' && index === TAB_OF[scene] || undefined"><HataFeedIcon :name="tab.icon" :size="17" :stroke="1.9"/><span class="hfg-tl"><b>{{ tab.label }}</b></span></span></span>
		<span class="hfg-hr"><span class="hfg-plus" :data-open="menuShown || undefined"><HataFeedIcon name="plus" :size="16" :stroke="2.2"/></span><span class="hfg-ic"><HataFeedIcon name="search" :size="16" :stroke="1.9"/></span><span class="hfg-ic"><HataFeedIcon name="bell" :size="16" :stroke="1.9"/><i class="hfg-badge">2</i></span><span class="hfg-ic"><HataFeedIcon name="settings" :size="16" :stroke="1.9"/></span></span>
	</div>

	<div v-if="scene === 'home'" class="hfg-hg">
		<div class="hfg-col">
			<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><HataFeedGuideHead icon="todoList" :label="deskCopy.needsAction" accent><i class="hfg-n">2</i></HataFeedGuideHead><span class="hfg-2"><HataFeedGuideTodo icon="question" :label="deskCopy.questionOn147" :sub="deskCopy.fromAoi" :button="deskCopy.reply"/><HataFeedGuideTodo icon="pause" :label="deskCopy.hmmHeld" :sub="deskCopy.checkReason" :button="deskCopy.view"/></span></div>
			<div class="hfg-mid">
				<div class="hfg-col">
					<div class="hfg-card hfg-rise" :style="{ '--d': '.12s' }"><HataFeedGuideHead icon="sparkles" :label="deskCopy.canDo"/><span class="hfg-cans"><HataFeedGuideCan :items="can" :size="78"/></span></div>
					<div class="hfg-card hfg-rise" :style="{ '--d': '.18s' }"><HataFeedGuideHead icon="route" :label="deskCopy.history"/><span v-for="item in GUIDE_TRAIL" :key="item.label" class="hfg-tr"><span class="hfg-trr"><span class="hfg-trn"><HataFeedIcon :name="item.icon" :size="14" :stroke="2"/>{{ item.label }}</span><span v-for="stat in item.stats" :key="stat.label" class="hfg-st" :data-tone="stat.accent ? 'accent' : undefined"><span><b>{{ stat.count }}</b>{{ deskCopy.countUnit }}</span><small>{{ stat.label }}</small></span></span><span class="hfg-bar"><i :style="{ '--w': item.rate }"></i></span></span></div>
				</div>
				<div class="hfg-card hfg-rise" :style="{ '--d': '.16s' }"><HataFeedGuideHead icon="issue" :label="deskCopy.issues"><i class="hfg-n" data-line="true">4</i><span class="hfg-all">{{ deskCopy.all }} <HataFeedIcon name="chevronRight" :size="11" :stroke="2"/></span></HataFeedGuideHead><span class="hfg-list"><HataFeedGuideIssue v-for="(issue, index) in GUIDE_ISSUES" :key="issue.no" :issue="issue" :index="index"/></span></div>
			</div>
		</div>
		<div class="hfg-card hfg-rise" :style="{ '--d': '.22s' }"><HataFeedGuideHead icon="monitoring" :label="deskCopy.activity"/><span class="hfg-list"><HataFeedGuideActivity :items="GUIDE_ACTIVITY"/></span></div>
	</div>

	<template v-else-if="menuShown"><span class="hfg-ghost"><span v-for="area in GHOST" :key="area" :style="{ gridArea: area }"></span></span><div class="hfg-menu" :data-late="scene === 'nav' || undefined"><HataFeedGuideCreate :canManage="canManage"/></div></template>

	<div v-else-if="scene === 'issues'" class="hfg-ig">
		<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><span class="hfg-filters"><span data-on="true"><HataFeedIcon name="list" :size="13" :stroke="2"/>{{ deskCopy.all7 }}</span><span><HataFeedIcon name="clock" :size="13" :stroke="2"/></span><span><HataFeedIcon name="planned" :size="13" :stroke="2"/></span><span><HataFeedIcon name="done" :size="13" :stroke="2"/></span><em></em><span class="hfg-ib"><HataFeedIcon name="search" :size="13" :stroke="2"/></span><span class="hfg-ib"><HataFeedIcon name="sort" :size="13" :stroke="2"/></span><span class="hfg-ib"><HataFeedIcon name="tag" :size="13" :stroke="2"/></span></span><span class="hfg-list"><HataFeedGuideIssue v-for="(issue, index) in GUIDE_ISSUES_LONG" :key="issue.no" :issue="issue" :index="index" :selected="index === 1"/></span></div>
		<div class="hfg-card hfg-det hfg-in" :style="{ '--d': '.35s' }"><HataFeedGuideDetail/><em></em><HataFeedGuideComposer/></div>
	</div>

	<div v-else-if="scene === 'find'" class="hfg-ig">
		<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><span class="hfg-filters"><span data-on="true"><HataFeedIcon name="list" :size="13" :stroke="2"/>{{ deskCopy.all2 }}</span><span><HataFeedIcon name="clock" :size="13" :stroke="2"/></span><em></em><span class="hfg-q"><HataFeedIcon name="search" :size="14" :stroke="2"/><i>{{ deskCopy.searchSample }}</i></span></span><span class="hfg-list hfg-found"><HataFeedGuideIssue v-for="(issue, index) in GUIDE_FOUND" :key="issue.no" :issue="issue" :index="index" :selected="index === 0"/></span></div>
		<div class="hfg-card hfg-det hfg-in" :style="{ '--d': '1.9s' }"><HataFeedGuideDetail/><em></em><HataFeedGuideComposer/></div>
	</div>

	<template v-else-if="scene === 'request' || scene === 'settings'"><span class="hfg-ghost"><span v-for="area in GHOST" :key="area" :style="{ gridArea: area }"></span></span><div class="hfg-dlg"><span class="hfg-dh"><b>{{ scene === 'request' ? deskCopy.requestEmoji : deskCopy.hatafeedSettings }}</b><HataFeedIcon name="x" :size="15" :stroke="2"/></span><HataFeedGuideWizard v-if="scene === 'request'"/><HataFeedGuideSettings v-else :themeName="lookName"/></div></template>

	<div v-else-if="scene === 'own'" class="hfg-og">
		<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><span class="hfg-fan"><HataFeedGuideEmoji name="tea_time" :size="40"/><HataFeedGuideEmoji name="yatta" :size="54"/><HataFeedGuideEmoji name="nemui" :size="40"/></span><span class="hfg-pri"><HataFeedIcon name="plus" :size="13" :stroke="2.2"/>{{ deskCopy.requestEmoji }}</span><span class="hfg-3"><span v-for="stat in GUIDE_OWN_STATS" :key="stat.label" class="hfg-st" :data-tone="stat.accent ? 'accent' : undefined"><span><b>{{ stat.count }}</b>{{ deskCopy.countUnit }}</span><small>{{ stat.label }}</small></span></span></div>
		<div class="hfg-card hfg-rise" :style="{ '--d': '.12s' }"><span class="hfg-filters"><span data-on="true"><HataFeedIcon name="list" :size="13" :stroke="2"/>{{ deskCopy.all4 }}</span><span><HataFeedIcon name="clock" :size="13" :stroke="2"/></span><span><HataFeedIcon name="done" :size="13" :stroke="2"/></span><em></em><span class="hfg-ib"><HataFeedIcon name="search" :size="13" :stroke="2"/></span></span><span class="hfg-list"><HataFeedGuideOwn v-for="(emoji, index) in GUIDE_OWN" :key="emoji.name" :emoji="emoji" :selected="index === 2"/></span></div>
		<div class="hfg-card hfg-in" :style="{ '--d': '.3s' }"><span class="hfg-prev"><span><HataFeedGuideEmoji name="hmm" :size="46"/></span><span data-dark="true"><HataFeedGuideEmoji name="hmm" :size="46"/></span></span><b class="hfg-dt">:hmm:</b><HataFeedGuideSteps :steps="GUIDE_EMOJI_STEPS" :at="2"/><span class="hfg-cm"><HataFeedGuideAvatar name="あおい" :size="22"/><span class="hfg-rt"><b>あおい</b><small>{{ deskCopy.commentSample }}</small></span></span><em></em><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="refresh" :size="13" :stroke="2"/>{{ deskCopy.fixResubmit }}</span></div>
	</div>

	<template v-else-if="scene === 'portal'">
		<span class="hfg-pbar"><span class="hfg-seg"><span><HataFeedIcon name="user" :size="13" :stroke="2"/></span><span data-on="true"><HataFeedIcon name="grid" :size="13" :stroke="2"/>{{ deskCopy.portal }}</span></span><span class="hfg-seg"><span data-on="true"><HataFeedIcon name="smile" :size="13" :stroke="2"/>{{ deskCopy.customEmoji }}</span><span><HataFeedIcon name="globe" :size="13" :stroke="2"/></span></span><em></em><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="plus" :size="13" :stroke="2.2"/>{{ deskCopy.addEmoji }}</span></span>
		<div class="hfg-eg">
			<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><small class="hfg-ml">{{ deskCopy.category }}</small><span class="hfg-cats"><span v-for="(item, index) in GUIDE_CATEGORIES" :key="item.label" :data-on="index === 0 || undefined"><HataFeedIcon :name="index === 0 ? 'grid' : 'folder'" :size="13" :stroke="1.9"/><b>{{ item.label }}</b><i>{{ item.count }}</i></span></span></div>
			<div class="hfg-card hfg-rise" :style="{ '--d': '.12s' }"><span class="hfg-filters"><span class="hfg-ib"><HataFeedIcon name="search" :size="13" :stroke="2"/></span><em></em><span class="hfg-ib"><HataFeedIcon name="select" :size="13" :stroke="2"/></span><span class="hfg-ib"><HataFeedIcon name="table" :size="13" :stroke="2"/></span></span><span class="hfg-tiles"><span v-for="(name, index) in GUIDE_PORTAL" :key="index" class="hfg-tile" :style="{ '--i': index }" :data-sel="index === 1 || undefined"><HataFeedGuideEmoji :name="name" :size="34"/></span></span></div>
			<div class="hfg-card hfg-in" :style="{ '--d': '.3s' }"><b class="hfg-dt">:yatta:</b><span class="hfg-prev"><span><HataFeedGuideEmoji name="yatta" :size="44"/></span><span data-dark="true"><HataFeedGuideEmoji name="yatta" :size="44"/></span></span><HataFeedGuideField :label="deskCopy.name" value="yatta"/><HataFeedGuideField :label="deskCopy.category" :value="deskCopy.mood"/><HataFeedGuideField :label="deskCopy.tags"><i class="hfg-tagx">{{ deskCopy.tagYay }}</i><i class="hfg-tagx">{{ deskCopy.tagHappy }}</i></HataFeedGuideField><em></em><span class="hfg-pri"><HataFeedIcon name="check" :size="13" :stroke="2.4"/>{{ deskCopy.save }}</span></div>
		</div>
	</template>

	<div v-else-if="scene === 'news'" class="hfg-ng">
		<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><HataFeedGuideHead icon="bell" :label="deskCopy.notifications"><i class="hfg-n">2</i></HataFeedGuideHead><span class="hfg-filters"><span>{{ deskCopy.all }}</span><span>{{ deskCopy.standard }}</span><span data-on="true">HataFeed</span></span><span class="hfg-list"><HataFeedGuideActivity :items="GUIDE_ACTIVITY"/></span></div>
		<div class="hfg-card hfg-rise" :style="{ '--d': '.14s' }"><HataFeedGuideHead icon="map" :label="deskCopy.roadmap"/><HataFeedGuideRoadmap :items="GUIDE_ROADMAP"/><span class="hfg-beta"><HataFeedIcon name="flask" :size="16" :stroke="1.8"/><span class="hfg-rt"><b>{{ deskCopy.beta }}</b><small>{{ deskCopy.betaHint }}</small></span></span></div>
	</div>

	<template v-else-if="scene === 'admin'">
		<span class="hfg-seg"><span data-on="true"><HataFeedIcon name="shield" :size="13" :stroke="2"/>{{ deskCopy.review }} <i>3</i></span><span><HataFeedIcon name="sparkles" :size="13" :stroke="2"/>{{ deskCopy.newEmoji }}</span><span><HataFeedIcon name="refresh" :size="13" :stroke="2"/></span><span><HataFeedIcon name="reviewLog" :size="13" :stroke="2"/></span></span>
		<div class="hfg-ag">
			<div class="hfg-card hfg-rise" :style="{ '--d': '.05s' }"><span v-for="(item, index) in GUIDE_REVIEWS" :key="item.name" class="hfg-own" :data-sel="index === 0 || undefined"><HataFeedGuideEmoji :name="item.name" :size="28"/><span class="hfg-rt"><b>:{{ item.name }}:</b><small>{{ item.who }}</small></span></span></div>
			<div class="hfg-card hfg-rise" :style="{ '--d': '.12s' }"><span class="hfg-prev" data-big="true"><span v-for="dark in [false, true]" :key="String(dark)" :data-dark="dark || undefined"><HataFeedGuideEmoji name="yatta" :size="74"/><HataFeedGuideEmoji name="yatta" :size="22"/></span></span><span class="hfg-say"><HataFeedGuideAvatar name="こまち" :size="20"/>{{ deskCopy.loveIt }} <HataFeedGuideEmoji name="yatta" :size="18"/> {{ deskCopy.isGreat }}</span><span class="hfg-cm"><HataFeedGuideAvatar name="みなと" :size="22"/><span class="hfg-rt"><b>みなと</b><small>{{ deskCopy.drewMyself }}</small></span></span></div>
			<div class="hfg-card hfg-rise" :style="{ '--d': '.18s' }"><b class="hfg-st1">{{ deskCopy.submittedDetails }}</b><HataFeedGuideField :label="deskCopy.name" value="yatta"/><HataFeedGuideField :label="deskCopy.category" :value="deskCopy.mood"/><HataFeedGuideField :label="deskCopy.tags" :value="deskCopy.tagsValue"/><HataFeedGuideSwitch :label="deskCopy.serverOnly"/><em></em><span class="hfg-rb"><span class="hfg-sec"><HataFeedIcon name="pause" :size="12" :stroke="2"/>{{ deskCopy.hold }}</span><span class="hfg-sec"><HataFeedIcon name="ban" :size="12" :stroke="2"/>{{ deskCopy.reject }}</span></span><span class="hfg-pri" data-pulse="true"><HataFeedIcon name="done" :size="13" :stroke="2"/>{{ deskCopy.approveNext }}</span></div>
		</div>
	</template>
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
import HataFeedGuideField from '@/components/hatafeed/guide/HataFeedGuideField.vue';
import HataFeedGuideHead from '@/components/hatafeed/guide/HataFeedGuideHead.vue';
import HataFeedGuideIssue from '@/components/hatafeed/guide/HataFeedGuideIssue.vue';
import HataFeedGuideOwn from '@/components/hatafeed/guide/HataFeedGuideOwn.vue';
import HataFeedGuideRoadmap from '@/components/hatafeed/guide/HataFeedGuideRoadmap.vue';
import HataFeedGuideSettings from '@/components/hatafeed/guide/HataFeedGuideSettings.vue';
import HataFeedGuideSteps from '@/components/hatafeed/guide/HataFeedGuideSteps.vue';
import HataFeedGuideSwitch from '@/components/hatafeed/guide/HataFeedGuideSwitch.vue';
import HataFeedGuideTodo from '@/components/hatafeed/guide/HataFeedGuideTodo.vue';
import HataFeedGuideWizard from '@/components/hatafeed/guide/HataFeedGuideWizard.vue';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { GUIDE_ACTIVITY, GUIDE_CATEGORIES, GUIDE_EMOJI_STEPS, GUIDE_FOUND, GUIDE_ISSUES, GUIDE_ISSUES_LONG, GUIDE_OWN, GUIDE_OWN_STATS, GUIDE_PORTAL, GUIDE_REVIEWS, GUIDE_ROADMAP, GUIDE_TABS, GUIDE_TRAIL, guideCanItems } from '@/utility/hatafeed-guide-samples.js';
import { i18n } from '@/i18n.js';
const deskCopy = i18n.ts._hata._hatafeed._guideDesk;

const props = defineProps<{
	scene: HataFeedGuideDeviceScene;
	/** 絵文字を直接追加できる（カスタム絵文字の管理の権限） */
	canManage: boolean;
	/** 設定の絵のテーマ */
	lookStyle: CSSProperties;
	lookName: string;
}>();

/** 見出しで選んでいるタブ */
const TAB_OF: Record<HataFeedGuideDeviceScene, number> = { home: 0, create: 0, nav: 0, settings: 0, issues: 1, find: 1, news: 2, request: 3, own: 3, portal: 3, admin: 3 };
const GHOST = ['a', 'b', 'c', 'd'] as const;

const menuShown = computed(() => props.scene === 'create' || props.scene === 'nav');
const can = computed(() => guideCanItems(props.canManage));
</script>
