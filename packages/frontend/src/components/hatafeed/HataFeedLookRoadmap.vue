<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインの PC のロードマップ（キャンバス HataFeedPC の isRoadmap）。
縦の時系列：次のアップデート → 対応中 → 今後の予定 → 完了。中身は今と同じ「改善予定」のイシュー。
-->
<template>
<section class="hatafeed-look-scope" :class="[$style.roadmap, !plain && 'hfl-rise']" :data-plain="plain || undefined" :aria-label="roadmapCopy.roadmap">
	<div :class="$style.head">
		<span v-if="plain" :class="$style.grow"></span>
		<h2 v-else :class="$style.title"><span :class="$style.mark"><HataFeedIcon name="map" :size="18" :stroke="2"/></span>{{ roadmapCopy.roadmap }}</h2>
		<HataFeedExpandSearch v-model="search" :label="roadmapCopy.searchRoadmap" :placeholder="roadmapCopy.searchRoadmap"/>
		<button v-if="canAdd" type="button" class="hfl-press" :class="$style.add" :aria-label="roadmapCopy.addPlan" :title="roadmapCopy.addPlan" @click="emit('add')"><HataFeedIcon name="plus" :size="18" :stroke="2.2"/></button>
	</div>
	<div class="hfl-scroll" :class="$style.stages" :aria-busy="loading">
		<div v-if="!loading && !plans.length" :class="$style.empty" role="status">
			<!-- 旗鯖fork(2026-11-25 利用者の指示): 予定がまだ無いときは、犬と「?」（Tabler。Hatask のホームの空と同じ犬） -->
			<span v-if="!search.trim()" :class="$style.emptyMark" aria-hidden="true"><i class="ti ti-dog"></i><i class="ti ti-question-mark"></i></span>
			<span>{{ search.trim() ? roadmapCopy.nothingFound : roadmapCopy.noPublishedPlansYet }}</span>
		</div>
		<div v-for="(stage, index) in shownStages" v-else :key="stage.label" :class="$style.stage">
			<div :class="$style.side">
				<span :class="$style.rail"><span :class="$style.node" :data-kind="stage.kind"><HataFeedIcon :name="stage.icon" :size="22" :stroke="2"/></span><span v-if="index < shownStages.length - 1" :class="$style.line"></span></span>
				<span :class="$style.sideText"><b>{{ stage.label }}</b><span>{{ roadmapCopyX.itemsCount({ itemsCount: stage.items.length }) }}</span></span>
			</div>
			<div :class="$style.cards">
				<button v-for="plan in stage.items" :key="plan.id" type="button" class="hfl-press hfl-card" :class="$style.card" :data-kind="stage.kind" @click="emit('issue', plan.id)">
					<span :class="$style.cardTitle">{{ plan.title }}</span>
					<span :class="$style.cardMeta"><span :class="$style.chip">{{ categoryLabel[plan.category] }}</span><span :class="$style.no">#{{ plan.number }}</span><span :class="$style.spring"></span><span :class="$style.like"><HataFeedIcon name="heart" :size="13" :stroke="2" role="img" aria-hidden="false" :aria-label="roadmapCopy.likes"/>{{ plan.agreementsCount }}</span></span>
				</button>
			</div>
		</div>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import type { HataFeedStatus } from '@/utility/hatafeed.js';
import type { HataFeedHomeIssue } from '@/utility/hatafeed-home.js';
import type { HataFeedIconName } from '@/utility/hatafeed-icons.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataFeedExpandSearch from '@/components/hatafeed/HataFeedExpandSearch.vue';
import { categoryLabel } from '@/utility/hatafeed.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const roadmapCopy = i18n.ts._hata._hatafeed._lookRoadmap;
const roadmapCopyX = i18n.tsx._hata._hatafeed._lookRoadmap;

const props = withDefaults(defineProps<{
	projectId: string | null;
	active: boolean;
	canAdd: boolean;
	/** スマホの横から滑り込む面の中。見出しと枠は面が持つ */
	plain?: boolean;
}>(), { plain: false });

const emit = defineEmits<{ issue: [id: string]; add: [] }>();

/** 段（キャンバスの HF_STAGES）。次のアップデートと対応中は強調、完了は控えめ。 */
const STAGES: readonly { label: string; icon: HataFeedIconName; statuses: readonly HataFeedStatus[]; kind: 'hot' | 'plain' | 'done' }[] = [
	{ label: roadmapCopy.nextUpdate, icon: 'rocket', statuses: ['nextFixConfirmed', 'nextFixPlanned'], kind: 'hot' },
	{ label: roadmapCopy.progress, icon: 'progress', statuses: ['inProgress', 'monitoring'], kind: 'hot' },
	{ label: roadmapCopy.planned, icon: 'planned', statuses: ['open', 'planned'], kind: 'plain' },
	{ label: roadmapCopy.done, icon: 'done', statuses: ['resolved'], kind: 'done' },
];

const plans = ref<HataFeedHomeIssue[]>([]);
const loading = ref(true);
const search = ref('');
let generation = 0;

const shownStages = computed(() => STAGES.map(stage => ({ ...stage, items: plans.value.filter(plan => stage.statuses.includes(plan.status)) })).filter(stage => stage.items.length > 0 || !search.value.trim()));

async function load(): Promise<void> {
	const request = ++generation;
	if (props.projectId == null) { plans.value = []; loading.value = false; return; }
	loading.value = true;
	try {
		const query = search.value.trim();
		const rows = await misskeyApi('hata/feedback/issues', { projectId: props.projectId, category: 'improvement', includeClosed: true, sort: 'updated', limit: 100, ...(query ? { query } : {}) } as never) as unknown as HataFeedHomeIssue[];
		if (request === generation) plans.value = rows;
	} catch {
		if (request === generation) plans.value = [];
	} finally {
		if (request === generation) loading.value = false;
	}
}

watch(() => props.projectId, () => { void load(); });
watch(search, () => { void load(); });
watch(() => props.active, active => { if (active) void load(); });
onMounted(() => { void load(); });

defineExpose({ reload: load });
</script>

<style module>
.roadmap {
	flex: 1;
	min-height: 0;
	box-sizing: border-box;
	padding: 14px 18px 0;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border: 1px solid var(--hl-line);
	border-radius: 22px;
	background: var(--hl-panel);
	color: var(--hl-text);
}

.roadmap[data-plain='true'] { padding: 0 16px; border: 0; border-radius: 0; background: transparent; }

.head { display: flex; align-items: center; gap: 8px; }

.grow { flex: 1; }

.title { flex: 1; margin: 0; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; }

.mark { flex: none; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }

.add {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent-fill, var(--hl-accent));
	color: var(--hl-on-accent);
	cursor: pointer;
}

.stages { flex: 1; min-height: 0; padding-bottom: 18px; display: flex; flex-direction: column; }

.empty { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--hl-muted); font-size: 13px; }

.emptyMark { position: relative; width: 84px; height: 84px; display: flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); line-height: 1; }

.emptyMark > i:first-child { font-size: 44px; animation: dogTilt 0.9s cubic-bezier(0.2, 0.75, 0.2, 1) 0.15s both; }

.emptyMark > i:last-child { position: absolute; top: -2px; right: -6px; font-size: 26px; animation: questionIn 0.5s cubic-bezier(0.2, 0.75, 0.2, 1) 0.45s both; }

@keyframes dogTilt { 0% { transform: none; } 45%, 100% { transform: rotate(-8deg); } }

@keyframes questionIn { from { opacity: 0; transform: translateY(6px) scale(0.6); } to { opacity: 1; transform: none; } }

:global([data-motion='false']) .emptyMark > i { animation: none; }

@media (prefers-reduced-motion: reduce) { .emptyMark > i { animation: none; } }

.stage { flex: none; display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 18px; }

.side { display: flex; gap: 12px; }

.rail { display: flex; flex-direction: column; align-items: center; }

.node {
	flex: none;
	box-sizing: border-box;
	width: 44px;
	height: 44px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
}

.node[data-kind='hot'] { background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }

.node[data-kind='done'] { border: 1px solid var(--hl-line2); background: var(--hl-panel2); color: var(--hl-sub); }

.line { flex: 1; width: 2px; margin: 6px 0; background: var(--hl-line2); }

.sideText { padding-top: 6px; display: flex; flex-direction: column; gap: 2px; }

.sideText > b { font-size: 15px; }

.sideText > span { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 13px; color: var(--hl-muted); }

.cards { padding: 4px 0 22px; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); align-content: start; gap: 10px; }

.card {
	padding: 14px;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: 10px;
	border: 1px solid var(--hl-line);
	border-radius: 16px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font: inherit;
	text-align: left;
	cursor: pointer;
}

.card[data-kind='hot'] { border-color: var(--hl-line2); }

.card[data-kind='done'] { color: var(--hl-sub); }

.cardTitle { font-size: 14px; font-weight: 700; line-height: 1.5; }

.cardMeta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--hl-muted); }

.chip { padding: 1px 8px; border: 1px solid var(--hl-line2); border-radius: 999px; }

.no, .like { font-family: Righteous, sans-serif; font-synthesis: none; font-weight: 400; }

.spring { flex: 1; }

.like { display: flex; align-items: center; gap: 3px; font-size: 13px; color: var(--hl-sub); }

/* 狭いとき（スマホ）：左に丸と線、右に見出しとカードを縦に積む */
@container (max-width: 640px) {
	.stage { grid-template-columns: 44px minmax(0, 1fr); grid-template-areas: 'rail text' 'rail cards'; gap: 0 12px; }

	.side { display: contents; }

	.rail { grid-area: rail; }

	.sideText { grid-area: text; padding-bottom: 6px; }

	.cards { grid-area: cards; grid-template-columns: minmax(0, 1fr); }
}

:is(.add, .card):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
