<!-- SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<div :class="$style.festival" :data-motion="animations ? 'on' : 'off'">
	<div :class="$style.heading">
		<div :class="$style.headingTitle">
			<button type="button" class="_button" :class="$style.helpButton" :aria-label="copy.help" :title="copy.help" :aria-expanded="helpOpen" :aria-controls="helpId" @click="helpOpen = !helpOpen" @keydown.esc="helpOpen = false">
				<i class="ti ti-info-circle" aria-hidden="true"></i>
			</button>
			<strong>{{ i18n.tsx._hata._hatask._flowerFestival.title({ season: seasonName }) }}</strong>
		</div>
		<span :class="$style.count">{{ festival.total.toLocaleString(versatileLang) }}<small> {{ i18n.tsx._hata._hatask._flowerFestival.goalDrops({ goal }) }}</small></span>
	</div>
	<dl v-show="helpOpen" :id="helpId" :class="$style.balloon">
		<dt>{{ copy.goalHeading }}</dt>
		<dd>{{ i18n.tsx._hata._hatask._flowerFestival.goalHelp({ goal, date: endDate }) }}</dd>
		<dt>{{ copy.rewardHeading }}</dt>
		<dd>{{ i18n.tsx._hata._hatask._flowerFestival.rewardHelp({ flower: rewardFlower }) }}</dd>
		<dt>{{ copy.carryHeading }}</dt>
		<dd>{{ copy.carryHelp }}</dd>
	</dl>
	<p v-if="boost" data-festival-boost :class="$style.boost">
		{{ boost.active
			? i18n.tsx._hata._hatask._flowerFestival.boostActive({ multiplier: String(boost.multiplier), end: formatDate(boost.endsAt) })
			: i18n.tsx._hata._hatask._flowerFestival.boostScheduled({ multiplier: String(boost.multiplier), start: formatDate(boost.startsAt), end: formatDate(boost.endsAt) }) }}
	</p>
	<div :class="$style.bar" role="progressbar" :aria-label="copy.label" :aria-valuenow="festival.total" :aria-valuemin="0" :aria-valuemax="festival.goal"><span :style="{ width: `${Math.min(100, festival.total / Math.max(1, festival.goal) * 100)}%` }"></span></div>
	<small :class="$style.summary"><template v-if="festival.bloomedAt">{{ copy.fullBloom }}<template v-if="festival.seedReceived">{{ i18n.tsx._hata._hatask._flowerFestival.seedReceived({ flower: rewardFlower }) }}</template></template><template v-else>{{ i18n.tsx._hata._hatask._flowerFestival.endSummary({ date: endDate, flower: rewardFlower }) }}</template></small>
	<div v-if="festival.recentParticipants.length" :class="$style.people">
		<span v-for="(person, index) in festival.recentParticipants.slice(0, 5)" :key="person.id" :class="$style.person">
			<span :class="$style.avatar" :style="{ background: colors[index] }" aria-hidden="true">{{ (person.name || person.username).slice(0, 1) }}</span>
			<I18n :src="copy.participantPoured" tag="span" textTag="span" :class="$style.personText">
				<template #name><Mfm :text="person.name || person.username" :plain="true" :nowrap="false" :enableEmojiMenu="false"/></template>
			</I18n>
		</span>
	</div>
</div>
</template>
<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import I18n from '@/components/global/I18n.vue';
import Mfm from '@/components/global/MkMfm.js';
import { useHataskFestivalBoost } from '@/composables/use-hatask-festival-boost.js';
import type { HataskFlowerFestival } from '@/utility/hatask-flower-v2.js';
import { i18n } from '@/i18n.js';
import { localizeFloraName } from '@/utility/hatask-flora.js';
import { versatileLang } from '@/utility/intl-const.js';
const props = defineProps<{ festival: HataskFlowerFestival; animations: boolean }>();
const copy = i18n.ts._hata._hatask._flowerFestival;
const helpOpen = ref(false);
const helpId = useId();
const boost = useHataskFestivalBoost(() => props.festival);
// 旗鯖fork(2026-11-20): 白い頭文字が 4.5:1 に届くよう、同じ色みのまま少し濃くした（前は 3.19〜4.28:1、今は 4.86〜6.00:1）
const colors = ['#c2385f', '#4a6fbf', '#3f6e3a', '#9a5a1c', '#7553c4'];
const seasonName = computed(() => copy[props.festival.season]);
const rewardFlower = computed(() => localizeFloraName(props.festival.rewardFlower ?? '月見草'));
const goal = computed(() => props.festival.goal.toLocaleString(versatileLang));
const festivalTime = new Intl.DateTimeFormat(versatileLang, {
	timeZone: 'Asia/Tokyo', timeZoneName: 'short', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
});
const formatDate = (iso: string) => festivalTime.format(new Date(iso));
const endDate = computed(() => formatDate(props.festival.endsAt));
</script>
<style lang="scss" module>
.festival {display:grid;gap:8px;margin-bottom:12px;padding:12px 14px;border-radius:16px;background:var(--fill);border:1px solid var(--rule);min-width:0;line-break:strict;overflow-wrap:anywhere;}
.heading {display:flex;align-items:center;gap:4px 10px;flex-wrap:wrap;min-width:0;} .heading strong {font:700 15px var(--htk-font-head);}
.headingTitle { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.helpButton {
	display: grid; place-items: center; flex: none; width: 32px; height: 32px;
	border-radius: 50%; color: var(--accent-ink); font-size: 18px;
	&:hover, &[aria-expanded='true'] { background: var(--fill-2); }
	&:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
}
.balloon {
	position: relative; margin: 0; padding: 12px 14px; border: 1px solid var(--rule);
	border-radius: 12px; background: var(--masthead); color: var(--fg); font-size: 13px; line-height: 1.6;
	&::before {
		content: ''; position: absolute; inset-block-start: -5px; inset-inline-start: 11px;
		width: 8px; height: 8px; border-top: 1px solid var(--rule); border-left: 1px solid var(--rule);
		background: inherit; transform: rotate(45deg);
	}
	dt { font-weight: 700; }
	dd { margin: 0; }
	dd + dt { margin-block-start: 8px; }
}
.count {margin-left:auto;font:800 18px Archivo,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;} .count small {font-size:12px;color:var(--fg-2);}
.bar {height:10px;border-radius:999px;background:var(--fill-2);overflow:hidden;} .bar span {display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#f2a04b,var(--accent));transition:width .6s cubic-bezier(.2,0,0,1);}
.summary {color:var(--fg-2);font-size:12px;line-height:1.6;}
.boost { margin: 0; color: var(--accent-ink); font-size: 13px; font-weight: 700; }
.people {display:flex;gap:6px;flex-wrap:wrap;min-width:0;}.person {display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:4px 10px 4px 4px;border-radius:999px;background:var(--masthead);font-size:12px;} .person>span:last-child {min-width:0;} .avatar {flex:none;width:22px;height:22px;display:grid;place-items:center;border-radius:999px;color:#fff;font-size:11px;font-weight:700;}
.personText > span {display:inline-block;max-width:100%;}
.festival[data-motion='off'] .bar span {transition:none;} @media(prefers-reduced-motion:reduce){.bar span{transition:none;}}
</style>
