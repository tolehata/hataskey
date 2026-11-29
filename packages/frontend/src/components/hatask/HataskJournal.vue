<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<section ref="journalRoot" :class="$style.root" :data-kind="kind" :data-motion="motion || (kind === 'meal' && goesMotion)" :data-hatagoes="goesMotion" :data-hatask-theme="theme" :aria-label="kind === 'mood' ? main.tabMood : main.tabMeal">
	<div v-show="!reviewing" :class="$style.captureAndSummary" :data-with-summary="fullMood && writable">
		<div :class="$style.captureArea" data-journal-capture>
			<header :class="$style.heading">
				<div><h2>{{ kind === 'mood' ? main.tabMood : main.tabMeal }}</h2><p>{{ kind === 'mood' ? copy.moodIntro : copy.mealIntro }}</p></div>
				<img v-if="illustration" :src="illustration" width="72" height="72" alt="" draggable="false">
				<button type="button" :class="$style.iconButton" :aria-label="kind === 'mood' ? main.aboutMoodRecords : main.aboutMealRecords" :title="kind === 'mood' ? main.aboutMoodRecords : main.aboutMealRecords" @click="emit('info')"><i class="ti ti-info-circle" aria-hidden="true"></i></button>
			</header>

			<div v-show="!mealInMenu" ref="composerEl" :class="$style.composer">
				<div v-if="editingId" :class="$style.editing"><span><i class="ti ti-pencil" aria-hidden="true"></i>{{ main.editRecord }}</span><button type="button" :disabled="busy" @click="cancelEdit">{{ main.cancel }}</button></div>
				<section v-if="kind === 'mood'" :class="$style.moodCapture" :data-hatask-theme="theme" :aria-labelledby="`${uid}-capture-heading`">
					<div :class="$style.captureHeading">
						<h3 :id="`${uid}-capture-heading`">{{ copy.moodPrompt }}</h3>
						<button type="button" :class="$style.iconButton" :title="main.reminderNotification" :aria-label="main.reminderNotification" @click="emit('reminders')"><i class="ti ti-bell" aria-hidden="true"></i></button>
					</div>
					<div :class="$style.moodChoices" role="group" :aria-label="main.recordMood">
						<button v-for="option in levelOptions" :key="option.value" type="button" :disabled="!writable || busy" :aria-pressed="draft.level === option.value" :data-mood-level="option.value" @click="draft.level = option.value">
							<i :class="option.icon" :style="moodColor(option.value)" aria-hidden="true"></i><span>{{ option.label }}</span>
						</button>
					</div>
					<label :class="$style.moodNote">
						<span>{{ main.optionalNote }}</span>
						<textarea ref="moodInput" v-model="draft.note" rows="2" :disabled="!writable || busy" :placeholder="main.moodNotePlaceholder" @keydown="onMoodKeydown"></textarea>
					</label>
					<div :class="$style.moodChips" role="group" :aria-label="planner.captureChips">
						<button v-for="chip in captureChips" :key="chip.id" type="button" :disabled="!writable || busy" :aria-label="chip.actionLabel" :aria-expanded="detail === chip.id" :aria-controls="detail === chip.id ? `${uid}-detail` : undefined" @click="toggleDetail(chip.id)">
							<i :class="chip.icon" aria-hidden="true"></i>{{ chip.label }}
						</button>
					</div>
				</section>
				<HataskQuickCapture
					v-else
					ref="capture"
					v-model="draft.note"
					:mode="kind"
					:theme="theme"
					leadingIcon="ti ti-bowl"
					:label="main.optionalNote"
					:placeholder="main.mealNotePlaceholder"
					:submitLabel="editingId ? main.update : main.record"
					:chipLabel="planner.captureChips"
					:toolLabel="planner.captureTools"
					:templateLabel="planner.templateLibrary"
					:templateDisabled="!templatesWritable"
					:hint="showCaptureHint ? copy.submitHint : undefined"
					:chips="captureChips"
					:disabled="!writable || busy"
					:detailOpen="detail !== null || editingId !== null"
					:state="state"
					multiline
					allowEmpty
					persistentChips
					@submit="submit"
					@chip="toggleDetail"
					@template="openCaptureTemplates"
					@collapse="detail = null"
				>
					<template #primary>
						<div :class="$style.choices" :data-kind="kind" role="group" :aria-label="main.howWasMeal">
							<button v-for="option in levelOptions" :key="option.value" type="button" :aria-pressed="draft.level === option.value" :data-selected="draft.level === option.value" :disabled="!writable || busy" @click="draft.level = option.value">
								<i :class="option.icon" aria-hidden="true"></i><span>{{ option.label }}</span>
							</button>
						</div>
					</template>
				</HataskQuickCapture>
				<Transition name="journal-detail" :css="kind === 'meal' || motion">
					<div v-if="detail" :id="`${uid}-detail`" ref="detailEl" :class="$style.detail">
						<div :class="$style.detailHeader"><strong>{{ detailLabel }}</strong><button type="button" :class="$style.iconButton" :aria-label="main.close" @click="detail = null"><i class="ti ti-x" aria-hidden="true"></i></button></div>
						<div v-if="detail === 'date' || detail === 'time'" :class="$style.dateFields">
							<label v-if="detail === 'date'"><span>{{ copy.recordDate }}</span><input type="date" :value="entryDate" :disabled="busy" @change="setDate(($event.target as HTMLInputElement).value)"></label>
							<label v-else><span>{{ copy.recordTime }}</span><input type="time" :value="entryTime" :disabled="busy" @change="setTime(($event.target as HTMLInputElement).value)"></label>
							<button type="button" :class="$style.textButton" :disabled="busy" @click="useNow">{{ copy.useNow }}</button>
						</div>
						<div v-else-if="detail === 'slot'" :class="$style.optionPills" role="group" :aria-label="main.whichMeal">
							<button v-for="slot in slots" :key="slot.value" type="button" :data-selected="draft.slot === slot.value" :aria-pressed="draft.slot === slot.value" :disabled="busy" @click="draft.slot = slot.value"><i :class="slot.icon" aria-hidden="true"></i>{{ slot.label }}</button>
						</div>
						<div v-else-if="detail === 'emoji'" :class="$style.optionPills" role="group" :aria-label="main.emoji">
							<button v-for="emoji in emojis" :key="emoji" type="button" :data-selected="draft.emoji === emoji" :aria-pressed="draft.emoji === emoji" :aria-label="emoji" :disabled="busy" @click="draft.emoji = draft.emoji === emoji ? '' : emoji"><HataskEmoji :emoji="emoji"/></button>
						</div>
						<template v-else-if="detail === 'tags'">
							<p :class="$style.helper">{{ copy.moodTagsHint }}</p>
							<button v-if="previousTags.length" type="button" :class="$style.previousTags" :disabled="!writable || busy" @click="draft.tags = [...previousTags]">
								<i class="ti ti-history" aria-hidden="true"></i>{{ copy.reuseMoodTags }} · {{ tagOptions(previousTags).map(tag => tag.label).join(' · ') }}
							</button>
							<div :class="$style.tagGrid" role="group" :aria-label="copy.moodTags">
								<button v-for="tag in MOOD_TAGS" :key="tag.id" type="button" :aria-pressed="draft.tags.includes(tag.id)" :disabled="!writable || busy" @click="toggleTag(tag.id)">
									<i class="ti" :class="tag.icon" aria-hidden="true"></i>{{ tag.label }}<i v-if="draft.tags.includes(tag.id)" class="ti ti-check" aria-hidden="true"></i>
								</button>
							</div>
						</template>
						<template v-else-if="detail === 'reasons'">
							<p :class="$style.helper">{{ copy.reasonsHint }}</p>
							<div :class="$style.optionPills" role="group" :aria-label="main.optionalMealReasons"><button v-for="reason in reasons" :key="reason.value" type="button" :data-selected="draft.reasons.includes(reason.value)" :aria-pressed="draft.reasons.includes(reason.value)" :disabled="busy" @click="toggleReason(reason.value)">{{ reason.label }}</button></div>
						</template>
					</div>
				</Transition>
				<template v-if="kind === 'mood'">
					<button type="button" :class="$style.moodSubmit" :aria-label="editingId ? main.update : main.record" :disabled="!writable || busy || draft.level === null" @click="submit">
						<i :class="state === 'success' ? 'ti ti-check' : state === 'saving' ? 'ti ti-loader-2' : 'ti ti-plus'" aria-hidden="true"></i>
						{{ editingId ? main.update : main.record }}
					</button>
					<p v-if="showCaptureHint" :class="$style.helper">{{ copy.submitHint }}</p>
				</template>
				<p v-if="!writable" :class="$style.status" role="status">{{ loading ? planner.loading : copy.readFailure }}</p>
				<p v-if="!mealInMenu && error" :class="$style.error" role="alert">{{ error }}</p>
				<p v-if="!mealInMenu && notice" :class="$style.status" role="status">{{ notice }}</p>
			</div>
			<template v-if="mealInMenu">
				<p v-if="error" :class="$style.error" role="alert">{{ error }}</p>
				<p v-if="notice" :class="$style.status" role="status">{{ notice }}</p>
			</template>
		</div>
		<HataskMoodQuickSummary v-if="fullMood && writable" :entries="allEntries" :today="today"/>
	</div>
	<button v-if="fullMood" v-show="!reviewing" ref="reviewLink" type="button" data-open-mood-details :class="$style.reviewLink" :disabled="busy" @click="openMoodReview()">
		<i class="ti ti-chart-line" aria-hidden="true"></i>{{ copy.openMoodDetails }}<i class="ti ti-arrow-right" aria-hidden="true"></i>
	</button>

	<section v-if="!captureOnly" v-show="!reviewing" :class="$style.board">
		<div :class="$style.toolbar">
			<div :class="$style.tabs" :data-mood-view="fullMood ? view : undefined" role="tablist" :aria-label="copy.views" @keydown="onTabKeydown">
				<button v-for="tab in tabs" :id="`${uid}-${tab.id}`" :key="tab.id" type="button" role="tab" :aria-label="tab.label" :title="tab.label" :aria-selected="view === tab.id" :aria-controls="view === tab.id ? `${uid}-panel-${tab.id}` : undefined" :tabindex="view === tab.id ? 0 : -1" :data-selected="view === tab.id" @click="selectView(tab.id)"><i :class="tab.icon" aria-hidden="true"></i><span>{{ tab.label }}</span></button>
			</div>
			<div v-if="view === 'today' || view === 'history'" :class="$style.toolbarActions">
				<button type="button" :class="$style.iconButton" :data-selected="searchOpen" :aria-label="main.search" :title="main.search" :aria-expanded="searchOpen" @click="toggleSearch"><i class="ti ti-search" aria-hidden="true"></i></button>
				<button type="button" :class="$style.iconButton" :aria-label="oldestFirst ? copy.oldestFirst : copy.newestFirst" :title="oldestFirst ? copy.oldestFirst : copy.newestFirst" @click="oldestFirst = !oldestFirst"><i :class="oldestFirst ? 'ti ti-sort-ascending' : 'ti ti-sort-descending'" aria-hidden="true"></i></button>
			</div>
		</div>

		<div v-if="searchOpen && (view === 'today' || view === 'history')" :class="$style.searchRow">
			<label :class="$style.searchField"><i class="ti ti-search" aria-hidden="true"></i><input ref="searchEl" v-model="query" type="search" :aria-label="kind === 'mood' ? copy.searchMoodRecords : copy.searchRecords" :placeholder="kind === 'mood' ? copy.searchMoodRecords : copy.searchRecords"></label>
			<label :class="$style.filterDate"><span>{{ copy.filterDate }}</span><input v-model="filterDate" type="date" @change="view = 'history'"></label>
			<button v-if="query || filterDate" type="button" :class="$style.iconButton" :aria-label="copy.clearFilters" :title="copy.clearFilters" @click="clearFilters"><i class="ti ti-filter-off" aria-hidden="true"></i></button>
		</div>

		<div :class="$style.panelFrame" :data-mood-view="fullMood ? view : undefined">
			<Transition name="journal-view" :css="kind === 'meal' || motion">
				<div :id="`${uid}-panel-${view}`" :key="view" role="tabpanel" :aria-labelledby="`${uid}-${view}`" :data-journal-view="view" :class="$style.panel" tabindex="0">
					<template v-if="view === 'today' || view === 'history'">
						<div v-if="kind === 'meal'" :class="$style.weekHeading"><button type="button" :class="$style.iconButton" :aria-label="copy.previousWeek" @click="weekOffset--"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><span>{{ weekLabel }}</span><button type="button" :class="$style.iconButton" :aria-label="copy.nextWeek" @click="weekOffset++"><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div>
						<div v-if="kind === 'meal'" :class="$style.week" :aria-label="copy.weekOverview">
							<button v-for="day in weekDays" :key="day.date" type="button" :data-selected="(view === 'today' ? today : filterDate) === day.date" :data-today="day.date === today" :aria-pressed="(view === 'today' ? today : filterDate) === day.date" :aria-label="`${day.label} · ${day.entries.length ? copyx.recordCount({ count: String(day.entries.length) }) : main.noRecordsYet}`" @click="chooseDay(day.date)"><span>{{ day.weekday }}</span><strong>{{ day.day }}</strong><i :class="day.icon" aria-hidden="true"></i></button>
						</div>
						<p v-if="kind === 'meal' && showSummary && view === 'today'" :class="$style.gentleNote"><i class="ti ti-leaf" aria-hidden="true"></i>{{ summary }}</p>
						<div v-if="undoEntry" :class="$style.undo" role="status"><span>{{ copy.recordDeleted }}</span><button type="button" :disabled="busy || !writable" @click="undoDelete"><i class="ti ti-arrow-back-up" aria-hidden="true"></i>{{ copy.undo }}</button><button type="button" :class="$style.iconButton" :aria-label="main.close" @click="undoEntry = null"><i class="ti ti-x" aria-hidden="true"></i></button></div>
						<p v-if="unreadableCount" :class="$style.status" role="status">{{ copy.unreadableRecords }}</p>
						<div v-if="!writable" :class="$style.empty"><i class="ti ti-cloud-off" aria-hidden="true"></i><strong>{{ loading ? planner.loading : copy.readFailure }}</strong></div>
						<div v-else-if="!filteredEntries.length" :class="$style.empty"><i :class="query || filterDate ? 'ti ti-search' : kind === 'mood' ? 'ti ti-mood-smile' : 'ti ti-bowl'" aria-hidden="true"></i><strong>{{ query || filterDate ? copy.noMatches : main.noRecordsYet }}</strong><p v-if="!mealInMenu">{{ copy.emptyHint }}</p><button v-if="query || filterDate" type="button" :class="$style.textButton" @click="clearFilters">{{ copy.clearFilters }}</button></div>
						<template v-else>
							<div v-for="group in entryGroups" :key="group.date" :class="$style.dayGroup">
								<h3>{{ dateLabel(group.date) }}<span>{{ copyx.recordCount({ count: String(group.entries.length) }) }}</span></h3>
								<TransitionGroup name="journal-record" tag="div" :class="$style.records">
									<article v-for="entry in group.entries" :key="entry.id" :class="$style.record" :data-journal-record="entry.id" :data-editing="editingId === entry.id">
										<div :class="$style.recordIcon" :style="kind === 'mood' ? moodColor(entry.level) : undefined" aria-hidden="true"><i :class="entryIcon(entry)"></i></div>
										<div :class="$style.recordBody"><div :class="$style.recordTitle"><strong>{{ entryLabel(entry) }}</strong><time :datetime="`${entry.date}T${entry.time}`">{{ entry.time }}</time></div><p v-if="entry.note && entry.note !== '（ひとことなし）'">{{ entry.note }}</p><div v-if="kind === 'mood' && tagOptions(entry.tags).length" :class="$style.tagPills"><span v-for="tag in tagOptions(entry.tags)" :key="tag.id"><i class="ti" :class="tag.icon" aria-hidden="true"></i>{{ tag.label }}</span></div><div v-if="entry.emoji && kind === 'mood'" :class="$style.recordEmoji"><HataskEmoji :emoji="entry.emoji"/></div><div v-if="kind === 'meal' && Array.isArray(entry.reasons) && entry.reasons.length" :class="$style.reasonTags"><span v-for="reason in entry.reasons" :key="reason">{{ reasonLabel(reason) }}</span></div></div>
										<button type="button" :class="$style.iconButton" :disabled="busy" :aria-label="`${copy.recordActions}: ${dateLabel(entry.date)} ${entry.time}`" :title="copy.recordActions" @click="openRecordMenu(entry, $event)"><i class="ti ti-dots" aria-hidden="true"></i></button>
									</article>
								</TransitionGroup>
							</div>
							<nav v-if="totalPages > 1" :class="$style.pager" :aria-label="copy.recordPages"><button type="button" :class="$style.iconButton" :disabled="page === 1" :aria-label="planner.previous" @click="page--"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><span>{{ page }} / {{ totalPages }}</span><button type="button" :class="$style.iconButton" :disabled="page === totalPages" :aria-label="planner.next" @click="page++"><i class="ti ti-chevron-right" aria-hidden="true"></i></button></nav>
						</template>
					</template>
					<template v-else-if="view === 'review' && kind === 'meal'">
						<div :class="$style.reviewHeading"><h3>{{ copy.mealReview }}</h3><p>{{ copy.mealReviewHint }}</p></div>
						<div :class="$style.mealReview"><section v-for="slot in slots" :key="slot.value"><h4><i :class="slot.icon" aria-hidden="true"></i>{{ slot.label }}</h4><template v-if="latestMealForSlot(slot.value)"><p>{{ latestMealForSlot(slot.value)?.note || entryLabel(latestMealForSlot(slot.value)!) }}</p><small>{{ dateLabel(latestMealForSlot(slot.value)!.date) }} · {{ latestMealForSlot(slot.value)?.time }}</small><button type="button" :class="$style.textButton" :disabled="!writable || busy" @click="reuseMeal(latestMealForSlot(slot.value)!)"><i class="ti ti-arrow-up" aria-hidden="true"></i>{{ copy.reuseRecord }}</button></template><p v-else>{{ main.noRecordsYet }}</p></section></div>
						<p :class="$style.gentleNote">{{ main.mealShortDisclaimer }}</p>
					</template>
					<template v-else-if="view === 'templates' && kind === 'meal'">
						<div :class="$style.reviewHeading"><h3>{{ copy.mealTemplates }}</h3><p>{{ copy.templateHint }}</p></div>
						<p v-if="!templatesWritable" :class="$style.status" role="status">{{ planner.templateReadFailure }}</p>
						<div v-else-if="!mealTemplates.length" :class="$style.empty"><i class="ti ti-template" aria-hidden="true"></i><strong>{{ planner.noTemplates }}</strong><p>{{ copy.templateHint }}</p></div>
						<TransitionGroup name="journal-record" tag="div" :class="$style.templateGrid">
							<article v-for="template in mealTemplates" :key="template.id" :class="$style.templateCard"><div :class="$style.templateTitle"><i class="ti ti-bookmark" aria-hidden="true"></i><h4>{{ template.name }}</h4><button type="button" :class="$style.iconButton" :disabled="busy || !templatesWritable" :aria-label="`${copy.recordActions}: ${template.name}`" @click="openTemplateMenu(template, $event)"><i class="ti ti-dots" aria-hidden="true"></i></button></div><span>{{ slotLabel(template.slot) }} · {{ levelLabel(template.level) }}</span><p>{{ template.note }}</p><button type="button" :class="$style.templateUse" :disabled="busy || !writable" @click="useTemplate(template)"><i class="ti ti-arrow-up" aria-hidden="true"></i>{{ planner.useTemplateAction }}</button></article>
						</TransitionGroup>
					</template>
				</div>
			</Transition>
		</div>
		<p v-if="kind === 'mood'" :class="$style.disclaimer">{{ main.moodShortDisclaimer }}</p>
	</section>
	<section v-if="reviewing" data-journal-view="review" :aria-labelledby="`${uid}-review-title`">
		<HataskMoodReview
			:entries="writable ? allEntries : []"
			:today="today"
			:initialDate="reviewPage?.savedDate"
			:showScores="showScores"
			:weekStart="weekStart"
			:motion="motion"
			:available="writable"
			@record="focusComposer"
		>
			<template #back>
				<button type="button" :class="$style.reviewBack" :aria-label="copy.backToMoodRecords" @click="backToJournal"><i class="ti ti-arrow-left" aria-hidden="true"></i><span>{{ copy.backToMoodRecords }}</span></button>
			</template>
			<template #title>
				<h2 :id="`${uid}-review-title`" ref="reviewTitle" :class="$style.reviewTitle" tabindex="-1">{{ i18n.ts._hata._hatask._moodReview.review }}</h2>
			</template>
			<template #settings>
				<button type="button" :class="$style.iconButton" :aria-label="i18n.ts.settings" :title="i18n.ts.settings" @click="emit('reviewSettings')"><i class="ti ti-settings" aria-hidden="true"></i></button>
			</template>
			<template #status>
				<p v-if="reviewPage?.savedDate" :class="$style.status" role="status"><i class="ti ti-check" aria-hidden="true"></i> {{ main.moodSaved }}</p>
				<p v-if="unreadableCount" :class="$style.status" role="status">{{ copy.unreadableRecords }}</p>
				<div v-if="!writable" :class="$style.empty"><i class="ti ti-cloud-off" aria-hidden="true"></i><strong>{{ loading ? planner.loading : copy.readFailure }}</strong></div>
			</template>
		</HataskMoodReview>
	</section>
</section>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';
import HataskQuickCapture from './HataskQuickCapture.vue';
import HataskMoodReview from './HataskMoodReview.vue';
import HataskMoodQuickSummary from './HataskMoodQuickSummary.vue';
import type { HataskCaptureChip } from './HataskQuickCapture.vue';
import type { HataskPlannerTheme } from './hatask-planner-types.js';
import type { HataskJournalEntry, HataskJournalKind, HataskMealTemplate } from '@/utility/hatask-journal.js';
import type { MoodTagId } from '@/utility/hatask-mood-tags.js';
import HataskEmoji from '@/components/HataskEmoji.vue';
import { editableFocusOptions, focusEditable } from '@/utility/focus-editable.js';
import { isJournalEntry, isJournalDate, isJournalTime, isMealTemplate, journalLocalDateTime, mealTemplateFromEntry, selectJournalEntries } from '@/utility/hatask-journal.js';
import { MOOD_TAGS, moodTags } from '@/utility/hatask-mood-tags.js';
import { i18n } from '@/i18n.js';
import { versatileLang } from '@/utility/intl-const.js';
import { useHataGoesDialogs } from '@/utility/hatagoes-dialogs.js';
import { useHataGoesPopupMenu } from '@/utility/hatagoes-popup.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';

const dialogs = useHataGoesDialogs();
const popupMenu = useHataGoesPopupMenu();
const shellHost = inject(HATA_GOES_HOST, null);
const goesMotion = shellHost != null;

const props = withDefaults(defineProps<{
	theme?: HataskPlannerTheme;
	kind: HataskJournalKind;
	entries: unknown[];
	writable: boolean;
	loading?: boolean;
	active?: boolean;
	motion?: boolean;
	captureOnly?: boolean;
	showCaptureHint?: boolean;
	illustration?: string;
	templates?: unknown[];
	templatesWritable?: boolean;
	summary?: string;
	showSummary?: boolean;
	showScores?: boolean;
	reviewAfterSave?: boolean;
	weekStart?: 'mon' | 'sun';
	save: (entry: HataskJournalEntry, existingId?: string) => Promise<void>;
	remove: (id: string) => Promise<void>;
	storeTemplate?: (template: HataskMealTemplate, existingId?: string) => Promise<void>;
	removeTemplate?: (id: string) => Promise<void>;
}>(), { theme: undefined, loading: false, active: true, motion: true, captureOnly: false, showCaptureHint: true, illustration: undefined, templates: () => [], templatesWritable: false, summary: '', showSummary: true, showScores: false, reviewAfterSave: true, weekStart: 'mon', storeTemplate: undefined, removeTemplate: undefined });
const emit = defineEmits<{ info: []; reminders: []; reviewSettings: [] }>();
const main = i18n.ts._hata._hatask._main;
const planner = i18n.ts._hata._hatask._planner;
const copy = i18n.ts._hata._hatask._journal;
const copyx = i18n.tsx._hata._hatask._journal;
const uid = useId();
type View = 'today' | 'history' | 'review' | 'templates';
type Detail = 'date' | 'time' | 'slot' | 'emoji' | 'reasons' | 'tags';
type Draft = { note: string; level: number | string | null; tags: MoodTagId[]; emoji: string; slot: string; reasons: string[]; date: string | null; time: string | null };
const clock = ref(new Date());
const today = computed(() => journalLocalDateTime(clock.value).date);

function emptyDraft(): Draft {
	const hour = new Date().getHours();
	return { note: '', level: props.kind === 'mood' ? null : 'ate', tags: [], emoji: '', slot: hour < 11 ? 'breakfast' : hour < 17 ? 'lunch' : 'dinner', reasons: [], date: null, time: null };
}

const draft = ref<Draft>(emptyDraft());
const suspendedDraft = ref<Draft | null>(null);
const editingId = ref<string | null>(null);
const capture = ref<InstanceType<typeof HataskQuickCapture> | null>(null);
const moodInput = ref<HTMLTextAreaElement | null>(null);
const composerEl = ref<HTMLElement | null>(null);
const detailEl = ref<HTMLElement | null>(null);
const searchEl = ref<HTMLInputElement | null>(null);
const detail = ref<Detail | null>(null);
const state = ref<'idle' | 'saving' | 'success' | 'error'>('idle');
const busy = computed(() => state.value === 'saving');
const SUCCESS_FEEDBACK_MS = 900;
let successTimer: number | undefined;
const error = ref('');
const notice = ref('');
const undoEntry = ref<HataskJournalEntry | null>(null);
const view = ref<View>('today');
const fullMood = computed(() => props.kind === 'mood' && !props.captureOnly);
const mealInMenu = computed(() => props.kind === 'meal' && !props.captureOnly && shellHost?.home != null && shellHost.wide?.value === false);
const reviewPage = ref<{ savedDate?: string } | null>(null);
const reviewing = computed(() => fullMood.value && reviewPage.value !== null);
const reviewTitle = ref<HTMLElement | null>(null);
const reviewLink = ref<HTMLButtonElement | null>(null);
let journalScrollTop = 0;
let journalFocus: HTMLElement | null = null;
watch(fullMood, full => { if (!full) reviewPage.value = null; });
const searchOpen = ref(false);
const query = ref('');
const filterDate = ref('');
const oldestFirst = ref(false);
const weekOffset = ref(0);
const page = ref(1);
const entryDate = computed(() => draft.value.date ?? today.value);
const entryTime = computed(() => draft.value.time ?? journalLocalDateTime(clock.value).time);
const dateFormatter = new Intl.DateTimeFormat(versatileLang, { month: 'short', day: 'numeric', weekday: 'short' });
const fullDateFormatter = new Intl.DateTimeFormat(versatileLang, { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' });
const weekdayFormatter = new Intl.DateTimeFormat(versatileLang, { weekday: 'short' });

function dateLabel(date: string): string { return isJournalDate(date) ? (date.slice(0, 4) === today.value.slice(0, 4) ? dateFormatter : fullDateFormatter).format(new Date(`${date}T12:00:00`)) : date; }

const slots = computed(() => [
	{ value: 'breakfast', icon: 'ti ti-sunrise', label: main.mealSlotBreakfast },
	{ value: 'lunch', icon: 'ti ti-sun', label: main.mealSlotLunch },
	{ value: 'dinner', icon: 'ti ti-moon', label: main.mealSlotDinner },
	{ value: 'snack', icon: 'ti ti-cookie', label: main.mealSlotSnack },
]);
const levelOptions = computed(() => props.kind === 'mood' ? [
	{ value: 1, icon: 'ti ti-mood-cry', label: main.moodLevelHard },
	{ value: 2, icon: 'ti ti-mood-sad', label: main.moodLevelUneasy },
	{ value: 3, icon: 'ti ti-mood-neutral', label: main.moodLevelNeutral },
	{ value: 4, icon: 'ti ti-mood-smile', label: main.moodLevelGood },
	{ value: 5, icon: 'ti ti-mood-heart', label: main.moodLevelGreat },
] : [
	{ value: 'ate', icon: 'ti ti-bowl-chopsticks', label: main.mealLevelAte },
	{ value: 'little', icon: 'ti ti-bowl-spoon', label: main.mealLevelLittle },
	{ value: 'none', icon: 'ti ti-cup', label: main.mealLevelNone },
]);
const emojis = ['☀️', '🌧️', '⚡', '🌈', '🍵', '🎵', '💪', '😴'];
// Keep the existing stored reason strings, independently of the display language.
const reasons = computed(() => [
	{ value: '食欲がなかった', label: main.mealReasonNoAppetite },
	{ value: '体調がよくなかった', label: main.mealReasonUnwell },
	{ value: '忙しくて時間がなかった', label: main.mealReasonBusy },
	{ value: '気分がのらなかった', label: main.mealReasonNotInMood },
	{ value: '用意できなかった', label: main.mealReasonCouldNotPrepare },
	{ value: 'なんとなく', label: main.mealReasonJustBecause },
]);

function reasonLabel(reason: string): string { return reasons.value.find(option => option.value === reason)?.label ?? reason; }

function slotLabel(slot: string): string { return slots.value.find(option => option.value === slot)?.label ?? slot; }

function levelLabel(level: number | string): string { return levelOptions.value.find(option => option.value === level)?.label ?? String(level); }

function entryLabel(entry: HataskJournalEntry): string { return props.kind === 'mood' ? levelLabel(entry.level) : `${slotLabel(entry.slot ?? '')} · ${levelLabel(entry.level)}`; }

function entryIcon(entry: HataskJournalEntry): string { return levelOptions.value.find(option => option.value === entry.level)?.icon ?? 'ti ti-circle'; }

const captureChips = computed<HataskCaptureChip[]>(() => [
	...(props.kind === 'meal' ? [{ id: 'slot', label: slotLabel(draft.value.slot), icon: slots.value.find(slot => slot.value === draft.value.slot)?.icon, actionLabel: main.whichMeal }] : []),
	{ id: 'date', label: entryDate.value === today.value ? planner.today : dateLabel(entryDate.value), icon: 'ti ti-calendar', actionLabel: copy.recordDate },
	{ id: 'time', label: entryTime.value, icon: 'ti ti-clock', actionLabel: copy.recordTime },
	...(props.kind === 'mood' ? [
		{ id: 'emoji', label: draft.value.emoji || main.emoji, icon: 'ti ti-mood-smile', actionLabel: main.emoji },
		{ id: 'tags', label: draft.value.tags.length ? `${copy.moodTags} · ${draft.value.tags.length}` : copy.moodTags, icon: 'ti ti-tags', actionLabel: copy.moodTags },
	] : []),
	...(props.kind === 'meal' && draft.value.level !== 'ate' ? [{ id: 'reasons', label: main.optionalMealReasons, icon: 'ti ti-message-circle', actionLabel: main.optionalMealReasons }] : []),
]);
const detailLabel = computed(() => ({ date: copy.recordDate, time: copy.recordTime, slot: main.whichMeal, emoji: main.emoji, reasons: main.optionalMealReasons, tags: copy.moodTagsPrompt })[detail.value ?? 'date']);

async function toggleDetail(id: string): Promise<void> {
	if (!props.writable || busy.value || !['date', 'time', 'slot', 'emoji', 'reasons', 'tags'].includes(id)) return;
	detail.value = detail.value === id ? null : id as Detail;
	await nextTick();
	focusEditable(detailEl.value?.querySelector<HTMLInputElement>('input'));
}

function tagOptions(value: unknown) {
	const ids = moodTags(value);
	return MOOD_TAGS.filter(tag => ids.includes(tag.id));
}

function toggleTag(id: MoodTagId): void {
	draft.value.tags = draft.value.tags.includes(id) ? draft.value.tags.filter(tag => tag !== id) : [...draft.value.tags, id];
}

function moodColor(level: number | string) {
	return { backgroundColor: `var(--mood-${level})`, color: `var(--mood-ink-${level})` };
}

function onMoodKeydown(event: KeyboardEvent): void {
	if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || !(event.ctrlKey || event.metaKey)) return;
	event.preventDefault();
	void submit();
}

function openCaptureTemplates(event: MouseEvent): void {
	if (props.kind !== 'meal' || busy.value || !props.writable || !props.templatesWritable) return;
	const choices = props.captureOnly
		? mealTemplates.value.map(template => ({ text: template.name, icon: 'ti ti-template', action: () => useTemplate(template) }))
		: [{ text: planner.useTemplates, icon: 'ti ti-template', action: () => { detail.value = null; selectView('templates'); } }];
	popupMenu([
		...choices,
		...(choices.length ? [] : [{ type: 'label' as const, text: planner.noTemplates }]),
		{ text: planner.saveTemplate, icon: 'ti ti-bookmark-plus', action: () => saveTemplate() },
	], event.currentTarget as HTMLElement, { motionPreset: 'postform' });
}

function setDate(date: string): void { draft.value.date = date; }

function setTime(time: string): void { draft.value.time = time; }

function useNow(): void { clock.value = new Date(); if (detail.value === 'date') draft.value.date = null; else draft.value.time = null; }

function toggleReason(reason: string): void { draft.value.reasons = draft.value.reasons.includes(reason) ? draft.value.reasons.filter(value => value !== reason) : [...draft.value.reasons, reason]; }

const tabs = computed<Array<{ id: View; label: string; icon: string }>>(() => [
	{ id: 'today', label: planner.today, icon: 'ti ti-calendar-event' },
	{ id: 'history', label: copy.history, icon: 'ti ti-history' },
	...(props.kind === 'meal' ? [
		{ id: 'review' as const, label: copy.review, icon: 'ti ti-notebook' },
		{ id: 'templates' as const, label: planner.templateLibrary, icon: 'ti ti-template' },
	] : []),
]);

function selectView(id: View): void {
	view.value = id;
	page.value = 1;
	if (id === 'today' || id === 'history') { filterDate.value = ''; weekOffset.value = 0; }
}

function onTabKeydown(event: KeyboardEvent): void {
	const current = tabs.value.findIndex(tab => tab.id === view.value);
	const next = event.key === 'ArrowRight' ? (current + 1) % tabs.value.length : event.key === 'ArrowLeft' ? (current + tabs.value.length - 1) % tabs.value.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.value.length - 1 : null;
	if (next == null) return;
	event.preventDefault();
	selectView(tabs.value[next].id);
	(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
}

async function toggleSearch(): Promise<void> { searchOpen.value = !searchOpen.value; if (searchOpen.value) { await nextTick(); searchEl.value?.focus(); } }

function clearFilters(): void { query.value = ''; filterDate.value = ''; view.value = 'history'; }

function chooseDay(date: string): void { filterDate.value = date; view.value = date === today.value ? 'today' : 'history'; page.value = 1; }

const allEntries = computed(() => selectJournalEntries(props.entries, props.kind));
// Registry inserts new records at the front, even when they are backdated.
const previousTags = computed(() => moodTags(props.entries.find((row): row is HataskJournalEntry => isJournalEntry(row, 'mood') && moodTags(row.tags).length > 0)?.tags));
const unreadableCount = computed(() => props.entries.length - allEntries.value.length);
const filteredEntries = computed(() => selectJournalEntries(props.entries, props.kind, {
	date: view.value === 'today' ? today.value : filterDate.value,
	query: query.value,
	oldestFirst: oldestFirst.value,
	text: entry => [entryLabel(entry), ...(props.kind === 'mood' ? tagOptions(entry.tags).map(tag => tag.label) : []), ...(Array.isArray(entry.reasons) ? entry.reasons.map(reasonLabel) : [])].join(' '),
}));
const totalPages = computed(() => Math.max(1, Math.ceil(filteredEntries.value.length / 20)));
const entryGroups = computed(() => {
	const groups: Array<{ date: string; entries: HataskJournalEntry[] }> = [];
	for (const entry of filteredEntries.value.slice((page.value - 1) * 20, page.value * 20)) {
		let group = groups[groups.length - 1];
		if (!group || group.date !== entry.date) { group = { date: entry.date, entries: [] }; groups.push(group); }
		group.entries.push(entry);
	}
	return groups;
});
watch([query, filterDate, oldestFirst], () => { page.value = 1; });
watch(totalPages, count => { page.value = Math.min(page.value, count); });

const weekDays = computed(() => {
	const start = new Date(`${today.value}T12:00:00`);
	start.setDate(start.getDate() - (start.getDay() + (props.weekStart === 'sun' ? 0 : 6)) % 7 + weekOffset.value * 7);
	return Array.from({ length: 7 }, (_, index) => {
		const day = new Date(start); day.setDate(day.getDate() + index);
		const date = journalLocalDateTime(day).date;
		const entries = allEntries.value.filter(entry => entry.date === date);
		return { date, day: day.getDate(), weekday: weekdayFormatter.format(day), label: dateLabel(date), entries, icon: entries.length ? entryIcon(entries[0]) : 'ti ti-minus' };
	});
});
const weekLabel = computed(() => `${dateLabel(weekDays.value[0].date)} – ${dateLabel(weekDays.value[6].date)}`);

function latestMealForSlot(slot: string): HataskJournalEntry | undefined { return allEntries.value.find(entry => entry.slot === slot); }

const mealTemplates = computed(() => props.kind === 'meal' ? props.templates.filter(isMealTemplate) : []);

function makeEntry(id: string = crypto.randomUUID()): HataskJournalEntry {
	const base = { id, date: entryDate.value, time: entryTime.value, note: draft.value.note.trim() };
	return props.kind === 'mood' ? { ...base, level: Number(draft.value.level), emoji: draft.value.emoji, ...(draft.value.tags.length || editingId.value ? { tags: [...draft.value.tags] } : {}), note: base.note || '（ひとことなし）' }
		: { ...base, level: String(draft.value.level), slot: draft.value.slot, reasons: draft.value.level === 'ate' ? [] : [...draft.value.reasons] };
}

function showSuccess(message: string): void {
	if (successTimer !== undefined) window.clearTimeout(successTimer);
	state.value = 'success';
	notice.value = message;
	successTimer = window.setTimeout(() => {
		successTimer = undefined;
		if (state.value === 'success') state.value = 'idle';
	}, SUCCESS_FEEDBACK_MS);
}

async function submit(): Promise<void> {
	if (busy.value || !props.writable || draft.value.level === null) return;
	clock.value = new Date();
	if (!isJournalDate(entryDate.value) || !isJournalTime(entryTime.value)) { error.value = copy.invalidDateTime; state.value = 'error'; return; }
	state.value = 'saving'; error.value = ''; notice.value = '';
	const id = editingId.value;
	const fromFullMood = fullMood.value;
	try {
		const entry = makeEntry(id ?? undefined);
		await props.save(entry, id ?? undefined);
		// Never clear the draft or announce success until persistence resolves.
		if (id) cancelEdit();
		else {
			draft.value = emptyDraft();
			if (props.kind === 'mood') detail.value = null;
			if (fromFullMood && view.value === 'today' && entry.date !== today.value) selectView('history');
		}
		showSuccess(id ? main.recordUpdated : props.kind === 'mood' ? main.moodSaved : main.mealRecorded);
		page.value = 1;
		if (!id && fromFullMood && props.reviewAfterSave) openMoodReview(entry.date);
	} catch { state.value = 'error'; error.value = copy.saveFailure; }
}

function openMoodReview(savedDate?: string): void {
	if (!props.active || !fullMood.value || reviewing.value || !journalRoot.value) return;
	const scroller = getScrollContainer(journalRoot.value) ?? window.document.scrollingElement;
	journalScrollTop = scroller?.scrollTop ?? 0;
	const active = window.document.activeElement;
	journalFocus = active instanceof HTMLElement && journalRoot.value.contains(active) ? active : null;
	reviewPage.value = { savedDate };
	void nextTick(() => {
		if (!reviewing.value || !props.active) return;
		if (scroller) scroller.scrollTop = 0;
		reviewTitle.value?.focus({ preventScroll: true });
	});
}

function backToJournal(): void {
	reviewPage.value = null;
	void nextTick(() => {
		if (!journalRoot.value || reviewing.value || !props.active) return;
		const scroller = getScrollContainer(journalRoot.value) ?? window.document.scrollingElement;
		if (scroller) scroller.scrollTop = journalScrollTop;
		const target = journalFocus?.isConnected && !journalFocus.matches(':disabled') ? journalFocus : reviewLink.value;
		target?.focus({ preventScroll: true });
	});
}

function focusComposer(): void {
	reviewPage.value = null;
	if (mealInMenu.value) {
		shellHost?.home?.create('hatask', 'meal');
		return;
	}
	void nextTick(() => {
		composerEl.value?.scrollIntoView({ block: 'nearest', behavior: props.motion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
		if (props.kind === 'mood') focusEditable(moodInput.value);
		else capture.value?.focus(editableFocusOptions());
	});
}

function draftFromEntry(entry: HataskJournalEntry): Draft {
	return { note: entry.note === '（ひとことなし）' ? '' : entry.note ?? '', level: entry.level, tags: moodTags(entry.tags), emoji: entry.emoji ?? '', slot: entry.slot ?? 'breakfast', reasons: Array.isArray(entry.reasons) ? [...entry.reasons] : [], date: entry.date, time: entry.time };
}

async function editEntry(entry: HataskJournalEntry): Promise<void> {
	if (busy.value || !props.writable) return;
	if (editingId.value && (await dialogs.confirm({ type: 'question', text: copy.replaceDraft })).canceled) return;
	if (!editingId.value) suspendedDraft.value = { ...draft.value, reasons: [...draft.value.reasons], tags: [...draft.value.tags] };
	editingId.value = entry.id; draft.value = draftFromEntry(entry); error.value = ''; notice.value = ''; detail.value = null; state.value = 'idle';
	focusComposer();
}

function cancelEdit(): void { editingId.value = null; draft.value = suspendedDraft.value ?? emptyDraft(); suspendedDraft.value = null; detail.value = null; error.value = ''; }

async function deleteEntry(entry: HataskJournalEntry): Promise<void> {
	if (busy.value || !props.writable || (await dialogs.confirm({ type: 'warning', text: main.confirmDeleteRecord })).canceled || busy.value) return;
	state.value = 'saving'; error.value = '';
	try { await props.remove(entry.id); undoEntry.value = entry; if (editingId.value === entry.id) cancelEdit(); state.value = 'idle'; } catch { state.value = 'error'; error.value = copy.saveFailure; }
}

async function undoDelete(): Promise<void> {
	if (busy.value || !props.writable || !undoEntry.value) return;
	state.value = 'saving'; error.value = '';
	try { await props.save(undoEntry.value); undoEntry.value = null; showSuccess(copy.recordRestored); } catch { state.value = 'error'; error.value = copy.saveFailure; }
}

function openRecordMenu(entry: HataskJournalEntry, event: MouseEvent): void {
	popupMenu([
		{ text: main.editRecord, icon: 'ti ti-pencil', action: () => editEntry(entry) },
		...(props.kind === 'meal' ? [{ text: copy.reuseRecord, icon: 'ti ti-arrow-up', action: () => reuseMeal(entry) }, { text: copy.saveMealTemplate, icon: 'ti ti-bookmark-plus', disabled: !props.templatesWritable, action: () => saveTemplate(entry) }] : []),
		{ type: 'divider' },
		{ text: main.delete, icon: 'ti ti-trash', danger: true, action: () => deleteEntry(entry) },
	], event.currentTarget as HTMLElement);
}

async function acceptReplacement(): Promise<boolean> {
	if (busy.value || !props.writable) return false;
	if ((draft.value.note.trim() || draft.value.reasons.length || draft.value.date || draft.value.time || draft.value.level !== 'ate' || editingId.value) && (await dialogs.confirm({ type: 'question', text: copy.replaceDraft })).canceled) return false;
	return !busy.value;
}

async function reuseMeal(entry: HataskJournalEntry): Promise<void> {
	if (props.kind !== 'meal' || !await acceptReplacement()) return;
	draft.value = { ...draftFromEntry(entry), date: null, time: null }; editingId.value = null; suspendedDraft.value = null;
	clock.value = new Date(); detail.value = null; error.value = ''; notice.value = copy.templateLoaded; state.value = 'idle'; focusComposer();
}

async function useTemplate(template: HataskMealTemplate): Promise<void> {
	if (props.kind !== 'meal' || !await acceptReplacement()) return;
	const date = editingId.value ? null : draft.value.date; const time = editingId.value ? null : draft.value.time;
	draft.value = { note: template.note, slot: template.slot, level: template.level, reasons: [...template.reasons], tags: [], emoji: '', date, time };
	editingId.value = null; suspendedDraft.value = null; detail.value = null; clock.value = new Date(); error.value = ''; notice.value = copy.templateLoaded; state.value = 'idle'; focusComposer();
}

async function saveTemplate(entry?: HataskJournalEntry): Promise<void> {
	if (props.kind !== 'meal' || busy.value || !props.templatesWritable || !props.storeTemplate) return;
	const source = entry ?? makeEntry();
	const { canceled, result } = await dialogs.inputText({ title: copy.saveMealTemplate, text: planner.templateNamePrompt, default: source.note || slotLabel(source.slot ?? ''), maxLength: 80 });
	if (canceled || !result?.trim() || busy.value) return;
	state.value = 'saving'; error.value = '';
	try { await props.storeTemplate(mealTemplateFromEntry(source, crypto.randomUUID(), result)); showSuccess(planner.templateSaved); } catch { state.value = 'error'; error.value = copy.saveFailure; }
}

function openTemplateMenu(template: HataskMealTemplate, event: MouseEvent): void {
	popupMenu([
		{ text: copy.renameTemplate, icon: 'ti ti-pencil', action: async () => {
			const { canceled, result } = await dialogs.inputText({ title: copy.renameTemplate, default: template.name, maxLength: 80 });
			if (canceled || !result?.trim() || busy.value || !props.storeTemplate) return;
			state.value = 'saving'; error.value = '';
			try { await props.storeTemplate({ ...template, name: result.trim() }, template.id); state.value = 'idle'; } catch { state.value = 'error'; error.value = copy.saveFailure; }
		} },
		{ text: main.delete, icon: 'ti ti-trash', danger: true, action: async () => {
			if ((await dialogs.confirm({ type: 'warning', text: copy.deleteTemplate })).canceled || busy.value || !props.removeTemplate) return;
			state.value = 'saving'; error.value = '';
			try { await props.removeTemplate(template.id); state.value = 'idle'; } catch { state.value = 'error'; error.value = copy.saveFailure; }
		} },
	], event.currentTarget as HTMLElement);
}

function focusFromHome(slot?: string, moodLevel?: number): void {
	if (busy.value) return;
	// 外部(Hataskey UI 3 の右ペイン)で選んだ気分は、書きかけの記録が無いときだけ選択済みにする。
	if (props.kind === 'mood' && moodLevel != null && Number.isInteger(moodLevel) && moodLevel >= 1 && moodLevel <= 5
		&& !editingId.value && draft.value.level === null && !draft.value.tags.length && !draft.value.note && !draft.value.date && !draft.value.time && !draft.value.emoji && state.value === 'idle') {
		draft.value.level = moodLevel;
	}
	// Empty capture may follow the selected meal; an existing or failed draft is never replaced.
	if (props.kind === 'meal' && slot && ['breakfast', 'lunch', 'dinner', 'snack'].includes(slot)
		&& !editingId.value && !draft.value.note && !draft.value.reasons.length && !draft.value.date
		&& !draft.value.time && !draft.value.emoji && draft.value.level === 'ate' && state.value === 'idle') {
		draft.value.slot = slot;
	}
	focusComposer();
}

const journalRoot = ref<HTMLElement | null>(null);

async function openById(id: string): Promise<boolean> {
	const entry = allEntries.value.find(item => item.id === id);
	if (!entry) return false;
	reviewPage.value = null;
	query.value = '';
	chooseDay(entry.date);
	await nextTick();
	const index = filteredEntries.value.findIndex(item => item.id === id);
	if (index < 0) return false;
	page.value = Math.floor(index / 20) + 1;
	await nextTick();
	const row = [...(journalRoot.value?.querySelectorAll<HTMLElement>('[data-journal-record]') ?? [])].find(item => item.dataset.journalRecord === id);
	row?.scrollIntoView({ block: 'center' });
	row?.setAttribute('tabindex', '-1');
	row?.focus({ preventScroll: true });
	return !!row;
}

defineExpose({ focusFromHome, openById });

watch(() => props.active, active => { if (active) clock.value = new Date(); });
let clockTimer: number | undefined;
onMounted(() => { clockTimer = window.setInterval(() => { if (props.active) clock.value = new Date(); }, 30000); });
onUnmounted(() => {
	if (clockTimer) window.clearInterval(clockTimer);
	if (successTimer !== undefined) window.clearTimeout(successTimer);
});
</script>

<style lang="scss" module>
.root { container-type: inline-size; display: grid; gap: 20px; min-width: 0; color: var(--fg); font-family: var(--htk-font-body, inherit); }
.captureArea { display: grid; gap: 20px; min-width: 0; }
.heading { display: flex; align-items: center; gap: 12px; color: var(--fg); padding: 4px 4px 0; }
.heading > div { flex: 1; min-width: 0; }
.heading h2 { margin: 0; font: 800 1.3rem/1.4 var(--htk-font-head, inherit); }
.heading p, .reviewHeading p { margin: 4px 0 0; color: var(--fg-2); font-size: .85rem; line-height: 1.65; text-wrap: pretty; }
.heading img { flex: none; object-fit: contain; }
.composer { display: grid; gap: 10px; width: 100%; max-width: 760px; margin-inline: auto; min-width: 0; scroll-margin-block: 24px; }
.choices { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; padding: 8px 4px; }
.choices[data-kind='meal'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.choices button { min-height: 64px; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 8px 4px; border: 1px solid transparent; border-radius: 18px; background: var(--fill); color: var(--fg-2); font: 650 .75rem/1.5 var(--htk-font-body, inherit); cursor: pointer; }
.choices i { font-size: 1.5rem; color: currentColor; }
.choices button[data-selected='true'] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
.choices button:not([data-selected='true']):hover { color: var(--fg); background: var(--fill-3); }
.root button { touch-action: manipulation; }
.root button:disabled { opacity: .45; cursor: default; }
.root button:focus-visible, .root input:focus-visible, .panel:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.root button { transition: background-color 160ms ease, color 160ms ease, opacity 140ms ease, transform 140ms ease; }
.root button:active:not(:disabled) { transform: scale(.97); }
.iconButton { display: inline-grid; place-items: center; flex: none; width: 44px; height: 44px; border: 0; border-radius: 50%; background: transparent; color: var(--fg-2); font: inherit; font-size: 1.05rem; cursor: pointer; }
.iconButton:hover:not(:disabled), .iconButton[data-selected='true'] { background: var(--fill-2); color: var(--fg); }
.detail { display: grid; gap: 12px; box-sizing: border-box; min-width: 0; max-width: 100%; padding: 12px 16px 16px; border: 1px solid var(--rule); border-radius: 20px; background: var(--surface); }
.detailHeader, .editing { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.detailHeader strong { font-size: .9rem; }
.dateFields { display: flex; align-items: end; gap: 12px; flex-wrap: wrap; min-width: 0; }
.dateFields label { flex: 1 1 160px; min-width: 0; display: grid; gap: 8px; color: var(--fg-2); font-size: .8rem; }
.dateFields input, .filterDate input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; max-width: 100%; border: 1px solid var(--rule); border-radius: 12px; padding: 8px 12px; color: var(--fg); background: var(--input-bg, var(--surface)); font: inherit; font-size: 16px; }
.optionPills { display: flex; flex-wrap: wrap; gap: 8px; }
.optionPills button, .textButton { min-height: 44px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid var(--rule); border-radius: 999px; padding: 8px 14px; background: var(--fill); color: var(--fg-2); font: 650 .8rem/1.5 var(--htk-font-body, inherit); cursor: pointer; }
.optionPills button[data-selected='true'] { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
.optionPills button:not([data-selected='true']):hover, .textButton:hover:not(:disabled) { background: var(--fill-3); color: var(--fg); }
.helper, .status { margin: 0; padding-inline: 8px; color: var(--fg-2); font-size: .8rem; line-height: 1.6; }
.error { margin: 0; padding: 12px 16px; border: 1px solid var(--rule); border-inline-start: 3px solid var(--accent); border-radius: 12px; background: var(--surface); color: var(--fg); font-size: .85rem; line-height: 1.6; }
.editing { padding: 0 12px; color: var(--fg-2); font-size: .8rem; }
.editing span { display: inline-flex; gap: 8px; align-items: center; }
.editing button, .undo button:not(.iconButton) { min-height: 44px; border: 0; border-radius: 999px; padding-inline: 12px; background: var(--fill-2); color: var(--fg); font: inherit; cursor: pointer; }
.board { min-width: 0; padding: 16px; border: var(--card-border); border-radius: max(var(--card-radius), 20px); background: var(--surface); box-shadow: var(--card-shadow); }
.toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
.tabs { display: flex; max-width: 100%; min-width: 0; padding: 4px; gap: 4px; border-radius: 999px; background: var(--fill-2); overflow-x: auto; scrollbar-width: none; }
.tabs button { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 7px; min-height: 44px; padding: 8px 16px; border: 0; border-radius: 999px; color: var(--fg-2); background: transparent; font: 700 .8rem/1.5 var(--htk-font-body, inherit); white-space: nowrap; cursor: pointer; }
.tabs button[data-selected='true'] { background: var(--surface); color: var(--fg); box-shadow: 0 2px 6px var(--hair); }
.tabs button:not([data-selected='true']):hover { background: var(--fill-2); color: var(--fg); }
.toolbarActions { display: flex; gap: 8px; margin-inline-start: auto; }
.searchRow { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; padding-block: 16px 4px; }
.searchField { display: flex; align-items: center; gap: 8px; flex: 1 1 180px; min-width: 0; min-height: 44px; padding-inline: 12px; border: 1px solid var(--rule); border-radius: 999px; color: var(--fg-2); background: var(--fill); }
.searchField input { box-sizing: border-box; width: 100%; min-width: 0; min-height: 44px; border: 0; outline: 0; padding: 8px 0; background: transparent; color: var(--fg); font: inherit; font-size: 16px; }
.searchField:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.filterDate { display: grid; flex: 0 1 180px; min-width: 0; gap: 4px; color: var(--fg-2); font-size: .75rem; }
.panelFrame { position: relative; min-width: 0; }
.panel { display: grid; gap: 16px; padding-top: 16px; min-width: 0; }
.weekHeading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: -12px; color: var(--fg-2); font-size: .8rem; }
.week { display: grid; grid-template-columns: repeat(7, minmax(44px, 1fr)); gap: 6px; overflow-x: auto; padding-block: 4px; scrollbar-width: thin; }
.week button { display: grid; justify-items: center; align-content: center; gap: 6px; min-height: 104px; min-width: 44px; border: 1px solid transparent; border-radius: 20px; padding: 10px 4px; color: var(--fg-2); background: var(--fill); font: inherit; cursor: pointer; }
.week button[data-today='true'] strong { text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 5px; }
.week button[data-selected='true'] { color: var(--fg); background: var(--fill-2); border-color: var(--accent); }
.week span { font-size: .7rem; }
.week strong { font-size: 1.1rem; }
.week i { font-size: 1.25rem; }
.gentleNote { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; margin: 0; border-radius: 16px; padding: 14px; color: var(--fg-2); background: var(--fill); font-size: .8rem; line-height: 1.7; text-align: center; text-wrap: pretty; }
.undo { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 8px; border: 1px solid var(--rule); border-radius: 16px; color: var(--fg); background: var(--fill); font-size: .8rem; }
.dayGroup h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 8px 4px 12px; font-size: .85rem; }
.dayGroup h3 span { color: var(--fg-2); font-size: .7rem; font-weight: 500; }
.records { position: relative; display: grid; gap: 8px; }
.record { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 12px; align-items: start; padding: 12px; border: 1px solid var(--rule); border-radius: 18px; background: var(--surface); }
.record[data-editing='true'] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 5%, var(--surface)); }
.recordIcon { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 15px; background: var(--fill-2); color: var(--fg); font-size: 1.5rem; }
.recordBody { min-width: 0; padding-block: 4px; }
.recordTitle { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; }
.recordTitle strong { font-size: .86rem; line-height: 1.5; }
.recordTitle time { color: var(--fg-2); font-size: .75rem; font-variant-numeric: tabular-nums; }
.recordBody p { margin: 8px 0 0; font-size: .88rem; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; line-break: strict; }
.recordEmoji { margin-top: 8px; font-size: 1.2rem; }
.reasonTags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.reasonTags span { border-radius: 999px; padding: 4px 8px; background: var(--fill); color: var(--fg-2); font-size: .7rem; }
.empty { display: grid; place-items: center; align-content: center; gap: 12px; min-height: 180px; padding: 20px; color: var(--fg-2); text-align: center; }
.empty > i { font-size: 2rem; }
.empty strong { color: var(--fg); font-size: .95rem; }
.empty p { max-width: 36em; margin: 0; font-size: .85rem; line-height: 1.7; text-wrap: pretty; }
.pager { display: flex; justify-content: center; align-items: center; gap: 16px; font-size: .8rem; font-variant-numeric: tabular-nums; }
.reviewHeading { display: grid; gap: 8px; padding: 8px 4px; }
.reviewHeading h3 { margin: 0; font: 800 1.1rem/1.5 var(--htk-font-head, inherit); }
.reviewHeading .textButton { justify-self: center; }
.mealReview, .templateGrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.mealReview section, .templateCard { display: grid; align-content: start; gap: 12px; min-width: 0; border: 1px solid var(--rule); border-radius: 20px; padding: 16px; }
.mealReview h4 { display: flex; gap: 8px; align-items: center; margin: 0; font-size: .95rem; }
.mealReview p, .templateCard p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--fg); font-size: .85rem; line-height: 1.7; }
.mealReview small, .templateCard > span { color: var(--fg-2); font-size: .75rem; }
.mealReview .textButton { justify-self: start; }
.templateTitle { display: flex; align-items: center; gap: 8px; }
.templateTitle h4 { flex: 1; min-width: 0; margin: 0; overflow-wrap: anywhere; font-size: .95rem; }
.templateUse { display: inline-flex; justify-content: center; align-items: center; gap: 8px; min-height: 44px; margin-top: 4px; padding: 8px 16px; border: 0; border-radius: 999px; color: var(--on-accent); background: var(--accent); font: 700 .82rem/1.5 var(--htk-font-body, inherit); cursor: pointer; }
:global(.journal-detail-enter-active), :global(.journal-detail-leave-active) { transition: opacity 140ms ease; }
:global(.journal-detail-enter-from), :global(.journal-detail-leave-to) { opacity: 0; }
:global(.journal-view-enter-active) { transition: opacity 180ms ease, transform 220ms cubic-bezier(.22, 1, .36, 1); }
:global(.journal-view-leave-active) { position: absolute; inset: 0; pointer-events: none; transition: opacity 120ms ease; }
:global(.journal-view-enter-from) { opacity: 0; transform: translateX(var(--journal-entry-offset, 6px)); }
:global(.journal-view-leave-to) { opacity: 0; }
:global(.journal-record-move), :global(.journal-record-enter-active), :global(.journal-record-leave-active) { transition: opacity 160ms ease, transform 220ms cubic-bezier(.22, 1, .36, 1); }
:global(.journal-record-enter-from), :global(.journal-record-leave-to) { opacity: 0; transform: translateX(6px); }
:global(.journal-record-leave-active) { position: absolute; inset-inline: 0; pointer-events: none; }
.root[data-motion='false'] *, .root[data-motion='false'] *::before, .root[data-motion='false'] *::after { animation: none !important; transition: none !important; }
@container (min-width: 760px) {
	.captureArea { grid-template-columns: minmax(260px, .38fr) minmax(0, 1fr); align-items: start; gap: 12px; padding: 10px; border: var(--card-border); border-radius: max(var(--card-radius), 24px); background: var(--surface); box-shadow: var(--card-shadow); }
	.heading { align-self: center; min-width: 0; padding: 10px 8px 10px 12px; border: 0; border-radius: 0; background: var(--surface); box-shadow: none; }
	.heading h2 { font-size: 1.08rem; }
	.heading p { font-size: .76rem; line-height: 1.55; }
	.heading img { width: 52px; height: 52px; }
	.composer { max-width: none; margin-inline: 0; }
	.toolbar { display: grid; grid-template-columns: minmax(96px, 1fr) auto minmax(96px, 1fr); }
	.tabs { grid-column: 2; justify-self: center; flex-wrap: wrap; justify-content: center; box-sizing: border-box; overflow-x: visible; }
	.tabs button { min-width: 44px; padding: 8px 12px; }
	.toolbarActions { grid-column: 3; justify-self: end; margin-inline-start: 0; }
	.tabs button:not([data-selected='true']) span { display: none; }
}
@container (max-width: 560px) {
	.tabs { width: 100%; }
	.tabs button { flex: 1 0 auto; padding-inline: 12px; }
	.heading img { width: 56px; height: 56px; }
	.board { padding: 12px; }
	.choices { gap: 4px; }
	.choices button { min-height: 76px; border-radius: 16px; font-size: .7rem; }
	.choices span { overflow-wrap: anywhere; }
	.record { gap: 8px; padding: 10px 8px; }
	.mealReview, .templateGrid { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .root:is([data-kind='mood'], :not([data-hatagoes='true'])) *, .root:is([data-kind='mood'], :not([data-hatagoes='true'])) *::before, .root:is([data-kind='mood'], :not([data-hatagoes='true'])) *::after { animation: none !important; transition: none !important; } }
.root[data-hatask-theme] {
	--accent: var(--accent-ink);
	--fg-3: var(--fg-2);
}
.root[data-hatask-theme] .captureArea {
	min-width: 0;
	padding: 20px;
	border: var(--card-border);
	border-radius: var(--card-radius);
	background: var(--surface);
	color: var(--fg);
	box-shadow: var(--card-shadow);
}
/* Keep the translucent surface on the outer card only, including the wide layout. */
.root[data-hatask-theme] .heading { padding: 0; background: transparent; }
.root[data-hatask-theme] .board { padding: 20px; }
.root[data-hatask-theme] .record { border-radius: 18px; background: var(--fill); }
.root[data-hatask-theme] .choices button { border-radius: 16px; }
@container (max-width:520px) {
	.root[data-hatask-theme] .captureArea, .root[data-hatask-theme] .board { padding: 12px; }
	/* 旗鯖fork: 選んでいないタブは名前を出さずアイコンだけ（全部出すと折り返して2段になる。実機で確認 2026-11-17） */
	.root[data-hatask-theme] .tabs { flex-wrap: nowrap; }
	.root[data-hatask-theme] .tabs button { padding-inline: 12px; }
	.root[data-hatask-theme] .tabs button:not([data-selected='true']) span { display: none; }
}

:global(.htk-root:not([data-theme='akatsuki'])) .board { border-radius: var(--card-radius); border-color: var(--rule); box-shadow: var(--shadow); }
:global(.htk-root:not([data-theme='akatsuki'])) :is(.tabs, .tabs button) { border-radius: var(--control-radius); }
.root:not([data-hatask-theme='akatsuki']) { --card-radius: inherit; --card-border: inherit; --card-shadow: inherit; --on-accent: var(--htk-on-ink); }
:global(.htk-root[data-theme='hatakyu']) .root[data-kind='mood'] .heading h2 { --hatakyu-heading: var(--hatakyu-mood); }
:global(.htk-root[data-theme='hatakyu']) .root[data-kind='meal'] .heading h2 { --hatakyu-heading: var(--hatakyu-meal); }
:global(.htk-root[data-theme='hatakyu']) .heading h2 { background: var(--hatakyu-heading) right center / auto 100% no-repeat; }

.moodCapture, .moodNote { min-width: 0; display: grid; gap: 12px; }
.captureHeading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.captureHeading h3 { margin: 0; font: 700 1.2rem/1.5 var(--htk-font-head, inherit); }
.moodChoices { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; }
.moodChoices button {
	display: grid; justify-items: center; align-content: start; gap: 7px; min-width: 0; min-height: 68px;
	padding: 6px 0; border: 0; border-radius: min(14px, var(--control-radius, 12px)); background: transparent;
	color: var(--fg); font: 550 .73rem/1.45 var(--htk-font-body, inherit); cursor: pointer;
}
.moodChoices i { display: grid; place-items: center; width: min(46px, 100%); aspect-ratio: 1; border-radius: 50%; font-size: 1.65rem; }
.moodChoices button[aria-pressed='true'] { font-weight: 800; background: var(--fill); }
.moodChoices button[aria-pressed='true'] i { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--fg); }
.moodNote { gap: 6px; color: var(--fg-2); font-size: .8rem; }
.moodNote textarea {
	box-sizing: border-box; min-width: 0; width: 100%; min-height: 72px; resize: vertical; padding: 10px 12px;
	border: 1px solid var(--rule); border-radius: min(14px, var(--control-radius, 12px));
	background: var(--input-bg, var(--surface)); color: var(--fg); font: inherit; font-size: 16px; line-height: 1.6;
}
.moodNote textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.moodChips, .tagPills { display: flex; flex-wrap: wrap; gap: 6px; }
.moodChips button, .tagGrid button, .previousTags {
	display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 44px; min-width: 44px;
	border: 1px solid var(--rule); border-radius: var(--control-radius, 12px); padding: 5px 10px;
	background: var(--surface); color: var(--fg-2); font: inherit; font-size: .78rem; cursor: pointer;
}
.moodChips button[aria-expanded='true'] { border-color: var(--fg); color: var(--fg); }
.tagGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(108px, 100%), 1fr)); gap: 6px; }
.tagGrid button[aria-pressed='true'], .moodSubmit { background: var(--accent-ink, var(--accent)); color: var(--htk-on-ink, var(--on-accent)); }
.tagGrid button[aria-pressed='true'] { border-color: var(--accent-ink, var(--accent)); font-weight: 700; }
.previousTags { justify-self: start; border-style: dashed; text-align: start; }
.moodSubmit { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; border: none; border-radius: var(--control-radius, 14px); font: inherit; font-weight: 700; cursor: pointer; }
.tagPills { margin-top: 7px; }
.tagPills span { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border: 1px solid var(--rule); border-radius: 999px; font-size: .75rem; color: var(--fg-2); }
.disclaimer { margin: 16px 0 0; font-size: .75rem; text-align: center; color: var(--fg-2); }
.root[data-kind='mood'] .record { border-radius: var(--card-radius, 16px); background: var(--surface); box-shadow: var(--card-shadow); }
.root[data-kind='mood'] .recordIcon { border-radius: 50%; }
.root[data-kind='mood'] .detail { background: var(--fill); border-radius: min(18px, var(--card-radius, 14px)); }
.root[data-kind='mood'] .board { border: 0; padding-inline: 0; background: transparent; box-shadow: none; }
.root[data-kind='mood'] .tabs { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: min(100%, 15rem); gap: 0; border-radius: 0; padding: 0; border-bottom: 1px solid var(--rule); background: transparent; }
.tabs[data-mood-view]::after { content: ''; position: absolute; inset-inline-start: 0; bottom: 0; width: 50%; height: 2px; background: var(--accent); pointer-events: none; transition: transform 240ms cubic-bezier(.22, 1, .36, 1); }
.tabs[data-mood-view='history']::after { transform: translateX(100%); }
.tabs[data-mood-view='history']:dir(rtl)::after { transform: translateX(-100%); }
.panelFrame[data-mood-view='today'] { --journal-entry-offset: -8px; }
.panelFrame[data-mood-view='history'] { --journal-entry-offset: 8px; }
.root[data-kind='mood'] .tabs button { border-radius: 0; border-bottom: 2px solid transparent; box-shadow: none; }
.root[data-kind='mood'] .tabs button[data-selected='true'] { color: var(--accent-ink, var(--accent)); background: transparent; }
.root[data-kind='mood'] .tabs button:not([data-selected='true']) span { display: inline; }
.captureAndSummary { display: grid; min-width: 0; gap: 20px; }
.reviewLink { display: grid; grid-template-columns: auto 1fr auto; align-items: center; justify-self: center; gap: 12px; box-sizing: border-box; width: min(100%, 21rem); min-height: 52px; padding: 10px 20px; border: 0; border-radius: var(--control-radius, 12px); background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 700; cursor: pointer; }
.reviewTitle { margin: 0; text-align: center; font-family: var(--htk-font-head, inherit); font-size: clamp(1.3rem, 3cqi, 1.65rem); font-weight: 700; line-height: 1.4; }
.reviewBack { display: inline-flex; align-items: center; justify-content: center; justify-self: start; gap: 6px; min-width: 44px; min-height: 44px; padding-inline: 8px; border: 0; border-radius: var(--control-radius, 8px); background: transparent; color: var(--accent-ink, var(--accent)); font: inherit; cursor: pointer; }
.reviewBack:hover { background: var(--fill); }
@container (min-width: 760px) {
	.captureAndSummary[data-with-summary='true'] { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 28px; }
	.captureAndSummary[data-with-summary='true'] .captureArea { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 480px) {
	.reviewLink { width: 100%; }
	.reviewBack span { display: none; }
}
@container (max-width: 400px) {
	.root[data-kind='mood'] .tabs button { gap: 4px; padding-inline: 7px; }
	.tagGrid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
