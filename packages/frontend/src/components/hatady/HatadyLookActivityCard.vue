<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-26 段階8b): Hatady の新しいデザインの活動カード（キャンバス HatadyPC / HatadyMobile のタイムラインの article）。
書いた人（自分の記録の範囲では種類）・時刻・公開範囲 → 種類とタグ → 題 → 本文 → 分野と時間 → 作品 → リアクション・返信・編集と削除／通報。
押したときの動き（開く・編集・削除・通報）は今の HatadyActivityCard と同じイベントで親に渡す。リアクションは HatadyReactions を使い回す。
-->
<template>
<!-- 旗鯖fork(2026-11-26): Hataskey UI のすりガラス表示はノート用に `article`・`article > div` を上書きするので、そこでは div（role=article）で出す -->
<component :is="tag" :role="tag === 'article' ? undefined : 'article'" :class="$style.card">
	<header :class="$style.head">
		<button v-if="showAuthor && activity.user" type="button" class="hfl-press" :class="$style.author" :aria-label="cardCopyX.profileOf({ authorName })" @click="emit('openProfile', activity.user.id)">
			<MkAvatar :class="$style.avatar" :user="activity.user" aria-hidden="true"/>
			<b class="hfl-ell"><MkUserName :user="activity.user"/></b>
		</button>
		<span v-else :class="$style.kindLead"><HatadyIcon :name="kind.icon" :size="17" :stroke="2"/>{{ kind.label }}</span>
		<span :class="$style.stamp"><time :datetime="activity.occurredAt">{{ ago }}</time><span role="img" :aria-label="visibility.label" :title="visibility.label" :class="$style.vis"><HatadyIcon :name="visibility.icon" :size="14" :stroke="2"/></span></span>
	</header>
	<div v-if="chips.length" :class="$style.chips">
		<span v-for="chip in chips" :key="chip.key" :class="$style.chip" :data-strong="chip.strong"><HatadyIcon v-if="chip.svg" :name="chip.svg" :size="12" :stroke="2.2"/><i v-else :class="chip.icon" aria-hidden="true"></i>{{ chip.label }}</span>
	</div>
	<button type="button" class="hfl-press" :class="$style.title" @click="openRecord"><HatadyIcon :name="kind.icon" :size="17" :stroke="2"/><h3 class="hfl-ell">{{ title }}</h3></button>
	<details v-if="spoiler && text" :class="$style.spoiler"><summary>{{ activityCopy.spoilerRecord }}</summary><p :class="$style.text">{{ text }}</p></details>
	<p v-else-if="text" :class="$style.text">{{ text }}</p>
	<MkMediaList v-if="files.length" :mediaList="files" :user="activity.user"/>
	<div :class="$style.meta"><span v-if="meta">{{ meta }}</span><span v-if="seconds != null" :class="$style.duration"><HatadyIcon name="clock" :size="13" :stroke="2"/>{{ hatadyDuration(seconds) }}</span></div>
	<button v-if="study?.mediaWork" type="button" class="hfl-press" :class="$style.work" @click="emit('openMedia', study.mediaWork.id)"><HatadyIcon name="briefcase" :size="14" :stroke="2"/>{{ study.mediaWork.title }}</button>
	<button v-if="study?.book && study.title !== study.book.title" type="button" class="hfl-press" :class="$style.work" @click="emit('openBook', study.book.id)"><HatadyIcon name="book" :size="14" :stroke="2"/>{{ study.book.title }}</button>
	<footer v-if="showActions" :class="$style.foot">
		<div :class="$style.reactions">
			<HatadyReactions :target="study ? { logId: study.id } : { sessionId: media?.session?.id || activity.id }" :reactions="reactions" :myReaction="source.myReaction ?? null"/>
		</div>
		<span :class="$style.spacer"></span>
		<button type="button" class="hfl-press" :class="$style.iconButton" :aria-label="cardCopyX.openWithReplies({ comments })" :title="cardCopy.openReplies" @click="openRecord"><HatadyIcon name="message" :size="18"/>{{ comments }}</button>
		<template v-if="activity.isMine">
			<button type="button" class="hfl-press" :class="$style.iconButton" :aria-label="cardCopy.editRecord" :title="cardCopy.editRecord" :disabled="deleting" @click="emit('edit', activity)"><HatadyIcon name="pencil" :size="18"/></button>
			<button type="button" class="hfl-press" :class="$style.iconButton" :aria-label="cardCopy.deleteRecord" :title="cardCopy.deleteRecord" :disabled="deleting" :aria-busy="deleting" @click="deleteRecord"><HatadyIcon name="trash" :size="18"/></button>
		</template>
		<button v-else type="button" class="hfl-press" :class="$style.iconButton" :aria-label="cardCopy.report" :title="cardCopy.report" @click="emit('menu', activity, $event)"><HatadyIcon name="flag" :size="18"/></button>
	</footer>
</component>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import HatadyIcon from '@/components/hatady/HatadyIcon.vue';
import HatadyReactions from '@/components/HatadyReactions.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import type { HatadyIconName } from '@/utility/hatady-look-icons.js';
import type { HatadyActivity } from '@/utility/hatady-media.js';
import { activityKind } from '@/utility/hatady-home.js';
import { HATADY_LOOK_VISIBILITY, hatadyActivityCounts, hatadyAgo, hatadyLookKind } from '@/utility/hatady-look.js';
import { HATADY_RECORD_TAGS, hatadyDuration, hatadySeconds } from '@/utility/hatady-ui.js';
import { confirmHatadyRecordDeletion } from '@/utility/hatady-record-delete.js';
import { useHataGoesPopup } from '@/utility/hatagoes-popup.js';
import { i18n } from '@/i18n.js';
import '@/components/hatafeed/hatafeed-look.css';
const cardCopy = i18n.ts._hata._hatady._activityCard;
const cardCopyX = i18n.tsx._hata._hatady._activityCard;

const props = withDefaults(defineProps<{ activity: HatadyActivity; showAuthor?: boolean; showKindChip?: boolean; showActions?: boolean; tag?: 'article' | 'div' }>(), { showAuthor: true, showKindChip: true, showActions: true, tag: 'article' });
const emit = defineEmits<{
	(ev: 'openLog', logId: string): void;
	(ev: 'openBook', bookId: string): void;
	(ev: 'openMedia', workId: string): void;
	(ev: 'openProfile', userId: string): void;
	(ev: 'edit', activity: HatadyActivity): void;
	(ev: 'deleted'): void;
	(ev: 'openSession', sessionId: string, workId: string): void;
	(ev: 'menu', activity: HatadyActivity, event: MouseEvent): void;
}>();

const activityCopy = i18n.ts._hata._hatady._activityCard;
const popup = useHataGoesPopup();
const deleting = ref(false);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 記録の形は種類ごとに違う（今の HatadyActivityCard と同じ読み方）
const study = computed<any>(() => props.activity.study ?? null);
const media = computed(() => props.activity.media ?? null);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const source = computed<any>(() => study.value || media.value?.session || props.activity);
const kind = computed(() => hatadyLookKind(activityKind(props.activity)));
const authorName = computed(() => props.activity.user?.name || props.activity.user?.username || '');
const ago = computed(() => hatadyAgo(props.activity.occurredAt));
const visibility = computed(() => HATADY_LOOK_VISIBILITY[props.activity.visibility] ?? HATADY_LOOK_VISIBILITY.public);
const title = computed(() => String(study.value?.title || media.value?.work?.title || source.value.workSnapshot?.title || source.value.title || kind.value.label));
const text = computed(() => String(study.value ? study.value.body || '' : media.value?.session ? media.value.session.note || '' : source.value.body || source.value.note || ''));
const spoiler = computed(() => study.value ? study.value.details?.spoiler === true : media.value?.session?.noteSpoiler === true);
const files = computed(() => Array.isArray(study.value?.files) ? study.value.files : []);
const meta = computed(() => {
	if (study.value) return [study.value.subject, study.value.details?.calories != null ? `${study.value.details.calories} kcal` : ''].filter(Boolean).join(' ・ ');
	if (media.value) return (media.value.work?.genres ?? []).join(' · ');
	return String(source.value.subject || source.value.genre || '');
});
const seconds = computed(() => hatadySeconds(source.value));
const tags = computed<string[]>(() => Array.isArray(source.value.tags) ? source.value.tags : source.value.tag ? [source.value.tag] : []);
/** 種類（自分の記録の範囲では出さない）と、今の Hatady の記録タグ */
const chips = computed(() => [
	...(props.showKindChip ? [{ key: 'kind', label: kind.value.label, svg: kind.value.icon as HatadyIconName | null, icon: '', strong: true }] : []),
	...tags.value.map(tag => {
		const def = HATADY_RECORD_TAGS.find(item => item.value === tag);
		return { key: tag, label: def?.label ?? tag, svg: null, icon: def?.icon ?? 'ti ti-tag', strong: false };
	}),
]);
const reactions = computed<Record<string, number>>(() => {
	const value = source.value.reactions;
	return Array.isArray(value) ? Object.fromEntries(value.map((item: { reaction: string; count: number }) => [item.reaction, item.count])) : value || {};
});
const comments = computed(() => hatadyActivityCounts(props.activity).comments);

function openRecord(): void {
	if (study.value) emit('openLog', study.value.id);
	else if (media.value?.session) emit('openSession', media.value.session.id, media.value.work?.id || '');
	else emit('openSession', source.value.id, source.value.workId || '');
}

async function deleteRecord(): Promise<void> {
	if (deleting.value) return;
	deleting.value = true;
	try {
		if (await confirmHatadyRecordDeletion(props.activity, 'hatady', popup)) emit('deleted');
	} finally { deleting.value = false; }
}
</script>

<style module>
.card { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 12px 12px 8px 14px; border: 1px solid var(--hl-line); border-radius: 18px; background: var(--hl-panel); color: var(--hl-text); }
.head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.author { min-width: 0; min-height: 36px; display: flex; align-items: center; gap: 8px; padding: 0; border: 0; background: transparent; color: var(--hl-text); font: inherit; cursor: pointer; }
.author > b { font-size: 13px; }
.avatar { flex: none; width: 32px; height: 32px; }
.kindLead { min-height: 36px; display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 700; color: var(--hl-accent); }
.stamp { margin-left: auto; flex: none; display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--hl-muted); }
.vis { display: inline-flex; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; }
.chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px; border: 1px solid var(--hl-line2); border-radius: 999px; color: var(--hl-sub); font-size: 11px; font-weight: 700; }
.chip > i { font-size: 12px; }
.chip[data-strong='true'] { border-color: transparent; background: var(--hl-accent-soft); color: var(--hl-accent); }
.title { min-width: 0; display: flex; align-items: center; gap: 6px; padding: 0; border: 0; background: transparent; color: var(--hl-text); font: inherit; text-align: left; cursor: pointer; }
.title > svg { flex: none; color: var(--hl-accent); }
.title > h3 { margin: 0; min-width: 0; font-size: 15px; font-weight: 700; line-height: 1.5; }
.text { margin: 0; font-size: 13px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.spoiler > summary { cursor: pointer; font-size: 13px; color: var(--hl-sub); }
.meta { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--hl-muted); }
.meta:empty { display: none; }
.duration { display: flex; align-items: center; gap: 3px; }
.work { align-self: flex-start; display: flex; align-items: center; gap: 5px; height: 34px; padding: 0 12px 0 9px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-sub); font: inherit; font-size: 12px; cursor: pointer; }
.foot { display: flex; align-items: center; gap: 2px; padding-top: 6px; border-top: 1px solid var(--hl-line); }
.reactions { min-width: 0; display: flex; }
.reactions > span { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
/* リアクション（ボードの ♡ のピル：36px・輪郭・panel2）と、リアクションする（44px の丸・mood-plus 19px） */
.reactions button { flex: none; display: flex; align-items: center; gap: 5px; box-sizing: border-box; height: 36px; padding: 0 12px 0 10px; border: 1px solid var(--hl-line); border-radius: 999px; background: var(--hl-panel2); color: var(--hl-sub); font-family: Righteous, sans-serif; font-size: 13px; cursor: pointer; }
.reactions button:last-child { min-width: 44px; height: 44px; padding: 0 8px; border: 0; background: transparent; justify-content: center; }
.reactions button:last-child > i { font-size: 19px; }
.spacer { flex: 1; }
.iconButton { flex: none; display: flex; align-items: center; justify-content: center; gap: 4px; min-width: 44px; height: 44px; padding: 0 8px; border: 0; border-radius: 999px; background: transparent; color: var(--hl-sub); font-family: Righteous, sans-serif; font-size: 13px; cursor: pointer; }
.iconButton:disabled { opacity: .5; cursor: default; }
:is(.author, .title, .work, .iconButton, .reactions button):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
</style>
