<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 古い順に並んだ自分のノート。見られる相手と、自動で削除される分を、日付ごとに見せる -->
<template>
<div :class="$style.root">
	<MkAvatar v-if="me != null" :user="me" :class="$style.me"/>
	<ol :class="$style.notes">
		<li v-for="note in notes" :key="note.days" :class="$style.note" :data-state="note.state">
			<span :class="$style.card">
				<i v-if="note.favorite" class="ti ti-star" :class="$style.star" aria-hidden="true"></i>
				<span></span><span></span><span></span>
				<i :class="[$style.icon, note.icon]" aria-hidden="true"></i>
			</span>
			<span :class="$style.date">{{ note.label }}</span>
		</li>
	</ol>
	<span v-if="signin" :class="$style.signin" data-signin><i class="ti ti-login" aria-hidden="true"></i></span>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleMe } from './use-sample-me.js';
import { useSampleValue } from './use-sample-value.js';
import { i18n } from '@/i18n.js';

const DAY = 86400;
const now = Math.floor(Date.now() / 1000);

const me = useSampleMe();
const valueOf = useSampleValue();
const signin = computed(() => valueOf<boolean>('requireSignin'));

const samples = [
	{ days: 500, label: i18n.tsx._ago.yearsAgo({ n: '1' }) },
	{ days: 250, label: i18n.tsx._ago.monthsAgo({ n: '8' }), favorite: true },
	{ days: 62, label: i18n.tsx._ago.monthsAgo({ n: '2' }) },
	{ days: 8, label: i18n.tsx._ago.weeksAgo({ n: '1' }) },
	{ days: 0, label: i18n.ts._ago.justNow },
];

const icons = { deleted: 'ti ti-trash', private: 'ti ti-lock', followers: 'ti ti-users', public: 'ti ti-world' };

/** 負は経過した秒、0 以上は日時（past-notes.ts） */
function reaches(before: number | null, days: number): boolean {
	if (before == null) return false;
	return before < 0 ? days * DAY >= -before : now - days * DAY < before;
}

const notes = computed(() => samples.map(sample => {
	const limit = valueOf<number | null>('autoDelete');
	const state = limit != null && sample.days >= limit && !(sample.favorite && valueOf<boolean>('autoDeleteKeep')) ? 'deleted'
		: reaches(valueOf('pastPrivate'), sample.days) ? 'private'
		: reaches(valueOf('pastFollowers'), sample.days) ? 'followers' : 'public';
	return { ...sample, state, icon: icons[state] };
}));
</script>

<style lang="scss" module>
.root {
	position: relative;
	display: grid;
	justify-items: center;
	align-content: center;
	gap: 14px;
	zoom: var(--st-zoom, 1);
}

.me {
	width: 46px;
	height: 46px;
}

.notes {
	position: relative;
	display: flex;
	gap: 12px;
	margin: 0;
	padding: 0;
	list-style: none;
}

.note {
	display: grid;
	justify-items: center;
	gap: 8px;
	width: 82px;

	&[data-state='deleted'] {
		opacity: .55;
	}
}

.card {
	position: relative;
	display: grid;
	align-content: start;
	gap: 6px;
	box-sizing: border-box;
	width: 100%;
	height: 92px;
	padding: 14px 12px;
	border-radius: 16px;
	background: var(--hl-panel);

	> span {
		height: 6px;
		border-radius: 3px;
		background: var(--hl-line2);
	}

	> span:nth-of-type(3) {
		width: 60%;
	}

	[data-state='deleted'] > & {
		background: none;
		box-shadow: inset 0 0 0 2px var(--hl-line2);
	}
}

.star {
	position: absolute;
	top: -7px;
	right: -5px;
	color: var(--st-color);
	font-size: 20px;
}

.icon {
	position: absolute;
	bottom: 10px;
	left: 12px;
	color: var(--st-color);
	font-size: 22px;

	[data-state='public'] &,
	[data-state='deleted'] & {
		color: var(--hl-muted);
	}
}

.date {
	color: var(--hl-sub);
	font-size: 11px;
	font-weight: 700;
	white-space: nowrap;
}

.signin {
	position: absolute;
	top: 0;
	left: calc(50% + 30px);
	display: grid;
	place-items: center;
	width: 34px;
	height: 34px;
	border-radius: 12px;
	background: var(--st-color);
	color: var(--hl-on-accent);
	font-size: 20px;
}
</style>
