<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8b): Hatady の PC のホームの右の列「タイムライン」（キャンバス HatadyPC の hd-tl）。
見出しの右に 期間・ジャンプ と 活動の種類、その下に記録の範囲のカプセル（選んだものだけ名前）→ 活動カード → さらに読み込む。
範囲・種類・期間・読み込みは、ページの「記録」（タイムラインのタブ）と同じ状態を使う（ボードでも共通）。
-->
<template>
<!-- 旗鯖fork(2026-12-02): data-kyu-* はハタキュテーマの手描きの線・丸ゴシックの見出し・記号の印（components/hatakyu/hata-kyu-look.scss） -->
<section class="hfl-rise hatafeed-look-scope" :class="$style.column" data-kyu-card="after" data-kyu-static style="animation-delay: .14s" :aria-labelledby="`${uid}-tl`">
	<div :class="$style.head">
		<h2 :id="`${uid}-tl`" :class="$style.h2" data-kyu-heading><span :class="$style.h2Icon" data-kyu-mark><HatadyIcon name="timeline" :size="18" :stroke="2"/></span>{{ feedColCopy.timeline }}</h2>
		<button type="button" class="hfl-press" :class="$style.filter" :data-on="periodActive || panel === 'period'" :aria-label="feedColCopy.periodJump" :title="feedColCopy.periodJump" :aria-expanded="panel === 'period'" @click="toggle('period')"><HatadyIcon name="calendar" :size="20"/></button>
		<button type="button" class="hfl-press" :class="$style.filter" :data-on="kind !== 'all' || panel === 'kind'" :aria-label="feedColCopyX.kindWith({ label: kindDef.label })" :title="feedColCopyX.kindWith({ label: kindDef.label })" :aria-expanded="panel === 'kind'" @click="toggle('kind')"><HatadyIcon :name="kindDef.icon" :size="20"/></button>
	</div>
	<div :class="$style.scopeRow">
		<div role="radiogroup" :aria-label="feedColCopy.recordScope" :class="$style.scopes">
			<button v-for="option in scopes" :key="option.value" type="button" role="radio" class="hfl-press" :class="$style.scope" :aria-checked="option.value === scope" :aria-label="option.label" :title="option.label" @click="emit('update:scope', option.value)"><HatadyIcon :name="option.icon" :size="20"/><HataTabLabel :on="option.value === scope" :gap="5">{{ option.label }}</HataTabLabel></button>
		</div>
	</div>
	<div :class="$style.feed" data-hy-records-list :data-switching="switching || undefined" :aria-busy="switching || undefined">
		<div v-if="panel === 'period'" class="hfl-drop" :class="$style.panel">
			<HatadyLookPeriodForm :since="sinceDraft" :until="untilDraft" :jump="jumpDraft" :error="periodError" :clearLabel="feedColCopy.clear" @update:since="emit('update:sinceDraft', $event)" @update:until="emit('update:untilDraft', $event)" @update:jump="emit('update:jumpDraft', $event)" @apply="panel = null; emit('applyPeriod')" @clear="panel = null; emit('clearPeriod')" @preset="panel = null; emit('presetPeriod', $event)" @jump="panel = null; emit('jump')"/>
		</div>
		<div v-if="panel === 'kind'" role="radiogroup" :aria-label="feedColCopy.activityType" class="hfl-drop" :class="[$style.panel, $style.kinds]">
			<button v-for="item in kinds" :key="item.id" type="button" role="radio" class="hfl-press" :class="$style.kindChip" :aria-checked="item.id === kind" @click="panel = null; emit('update:kind', item.id)"><HatadyIcon :name="item.icon" :size="16" :stroke="2"/>{{ item.label }}</button>
		</div>
		<p v-if="periodActive" :class="$style.periodChip"><HatadyIcon name="calendar" :size="14" :stroke="2"/>{{ periodText }}<button type="button" class="hfl-press" :aria-label="feedColCopy.clearPeriod" @click="emit('clearPeriod')"><HatadyIcon name="close" :size="14" :stroke="2.2"/></button></p>
		<p v-if="error" role="alert" :class="$style.empty">{{ error }}</p>
		<p v-else-if="!loading && !activities.length" role="status" :class="$style.empty"><HataKyuArt name="dogSidewalk" night="stargazing" spot="empty" size="104px"/>{{ emptyText }}</p>
		<HatadyLookActivityCard
			v-for="activity in activities" :key="activity.id" :activity="activity" :showAuthor="scope !== 'mine'" :showKindChip="scope !== 'mine'"
			@openLog="emit('openLog', $event)" @openBook="emit('openBook', $event)" @openMedia="emit('openMedia', $event)" @openSession="(id, work) => emit('openSession', id, work)" @openProfile="emit('openProfile', $event)" @edit="emit('edit', $event)" @deleted="emit('deleted', activity)" @menu="(value, event) => emit('menu', value, event)"
		/>
		<button v-if="hasMore" type="button" class="hfl-press" :class="$style.more" :disabled="loading" @click="emit('loadMore')">{{ feedColCopy.loadMore }}</button>
	</div>
</section>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyLookActivityCard from '@/components/hatady/HatadyLookActivityCard.vue';
import HatadyLookPeriodForm from '@/components/hatady/HatadyLookPeriodForm.vue';
import HataTabLabel from '@/components/hatagoes/HataTabLabel.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import type { HatadyActivity } from '@/utility/hatady-media.js';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import { HATADY_LOOK_KINDS } from '@/utility/hatady-look.js';
import '@/components/hatafeed/hatafeed-look.css';
import { i18n } from '@/i18n.js';
const feedColCopy = i18n.ts._hata._hatady._feedColumn;
const feedColCopyX = i18n.tsx._hata._hatady._feedColumn;

const props = defineProps<{
	activities: HatadyActivity[];
	loading: boolean;
	/** 範囲・種別を切り替えて、新しい一覧を待っている間 */
	switching?: boolean;
	hasMore: boolean;
	error: string;
	scope: string;
	scopeOptions: readonly { value: string; label: string }[];
	kind: string;
	periodActive: boolean;
	periodText: string;
	periodError: string;
	sinceDraft: string;
	untilDraft: string;
	jumpDraft: string;
}>();
const emit = defineEmits<{
	'update:scope': [value: string];
	'update:kind': [value: string];
	'update:sinceDraft': [value: string];
	'update:untilDraft': [value: string];
	'update:jumpDraft': [value: string];
	applyPeriod: [];
	clearPeriod: [];
	presetPeriod: [value: string];
	jump: [];
	loadMore: [];
	openLog: [logId: string];
	openBook: [bookId: string];
	openMedia: [workId: string];
	openSession: [sessionId: string, workId: string];
	openProfile: [userId: string];
	edit: [activity: HatadyActivity];
	deleted: [activity: HatadyActivity];
	menu: [activity: HatadyActivity, event: MouseEvent];
}>();

const uid = useId();
const panel = ref<'period' | 'kind' | null>(null);
/** 記録の範囲のアイコン（ボードの scopeDefs） */
const SCOPE_ICONS: Record<string, HatadyIconName> = { mine: 'profile', recent: 'users', following: 'userCheck', all: 'shield' };
const scopes = computed(() => props.scopeOptions.map(option => ({ ...option, icon: SCOPE_ICONS[option.value] ?? 'records' })));
/** 活動の種類（ボードの TL_KINDS。今の Hatady で複数を選んだまま残っているときは「保存した絞り込み」） */
const kinds = computed(() => [{ id: 'all', label: feedColCopy.all, icon: 'records' as HatadyIconName }, ...HATADY_LOOK_KINDS, ...(props.kind === 'saved' ? [{ id: 'saved', label: feedColCopy.savedFilter, icon: 'filter' as HatadyIconName }] : [])]);
const kindDef = computed(() => kinds.value.find(item => item.id === props.kind) ?? kinds.value[0]);
const emptyText = computed(() => props.periodActive ? feedColCopy.noRecordsPeriod : props.kind !== 'all' ? feedColCopy.noRecordsMatchFilters : feedColCopy.noActivity);

function toggle(next: 'period' | 'kind'): void {
	panel.value = panel.value === next ? null : next;
}
</script>

<style module>
.column { box-sizing: border-box; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding: 14px 12px 8px 16px; border: 1px solid var(--hl-line); border-radius: 22px; background: var(--hl-panel); color: var(--hl-text); }
.head { display: flex; align-items: center; gap: 6px; }
.h2 { margin: 0; flex: 1; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700; line-height: 1.5; }
.h2Icon { flex: none; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 10px; background: var(--hl-accent-soft); color: var(--hl-accent); }
.filter { flex: none; display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 40px; height: 40px; padding: 0; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); color: var(--hl-sub); cursor: pointer; }
.filter[data-on='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.scopeRow { display: flex; }
.scopes { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; padding: 3px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel); }
/* 選んだ範囲は広がって名前が出る（タブと同じ動き。ボードの .hd-tab） */
.scope { flex: 0 0 40px; min-width: 40px; height: 40px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; transition: background-color .4s cubic-bezier(.2, .75, .2, 1), color .4s, padding .45s cubic-bezier(.2, .75, .2, 1); }
.scope > svg { flex: none; }
.scope[aria-checked='true'] { flex: 1 1 0; padding: 0 12px 0 9px; background: var(--hl-accent-fill, var(--hl-accent)); color: var(--hl-on-accent); }
.feed { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; padding-right: 4px; overflow-y: auto; scrollbar-width: none; transition: opacity .25s ease; }
/* 旗鯖fork(2026-11-26): 範囲・種別を切り替えて新しい一覧を待つ間は、前の一覧を薄く・触れないように（届いたら一覧だけ横に滑って差し替わる） */
.feed[data-switching] { opacity: .45; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .feed { transition: none; } }
.feed::-webkit-scrollbar { display: none; }
.panel { flex: none; padding: 12px; border: 1px solid var(--hl-line2); border-radius: 18px; background: var(--hl-panel); }
.kinds { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; }
.kindChip { display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 12px 0 10px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.kindChip[aria-checked='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-accent); }
.periodChip { flex: none; margin: 0; align-self: flex-start; display: flex; align-items: center; gap: 5px; height: 36px; padding: 0 2px 0 12px; border-radius: 999px; background: var(--hl-accent-soft); color: var(--hl-accent); font-size: 12px; font-weight: 700; }
.periodChip > button { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
.empty { flex: none; margin: 0; padding: 26px 14px; border: 1px dashed var(--hl-line2); border-radius: 18px; background: var(--hl-panel); text-align: center; font-size: 13px; color: var(--hl-muted); }
.more { flex: none; min-height: 44px; border: 1px solid var(--hl-line2); border-radius: 999px; background: transparent; color: var(--hl-text); font: inherit; font-size: 13px; cursor: pointer; }
.more:disabled { opacity: .6; cursor: default; }
:is(.filter, .scope, .kindChip, .periodChip > button, .more):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
:global([data-motion='false']) .scope { transition: none; }
@media (prefers-reduced-motion: reduce) { .scope { transition: none; } }
</style>
