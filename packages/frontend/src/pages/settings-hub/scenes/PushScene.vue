<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- スマホの画面に届くプッシュ通知と、メールが届く時刻、まとめのメールの見本（オンにした種類が並ぶ）。オフなら通知は薄くなり、止まる -->
<template>
<div :class="$style.root">
	<div :class="$style.phone">
		<span :class="$style.time" aria-hidden="true">12:30</span>
		<div :class="$style.toast" :data-off="!push">
			<img :src="hatakyuAssetUrl('waving')" alt="">
			<span :class="$style.lines"><span></span><span></span></span>
		</div>
	</div>
	<div :class="$style.mail">
		<div :class="$style.when">
			<div :class="$style.times">
				<span v-for="slot in SLOTS" :key="slot" :data-now="slot === nowSlot ? '' : undefined"><i class="ti ti-clock" aria-hidden="true"></i>{{ slot }}:00</span>
			</div>
			<small :class="$style.schedule">{{ i18n.ts._hata._emailDigest.schedule }}</small>
		</div>
		<div :class="$style.card" :data-off="chips.length === 0">
			<div :class="$style.head">
				<span :class="$style.mailIcon"><i class="ti ti-mail" aria-hidden="true"></i></span>
				<b>{{ i18n.tsx._hata._emailDigest.sampleSubject({ n: total }) }}</b>
			</div>
			<div v-if="chips.length > 0" :class="$style.chips">
				<span v-for="chip in chips" :key="chip.key">{{ chip.label }} <b>{{ chip.count }}</b></span>
			</div>
			<div v-for="img in AVATARS" :key="img" :class="$style.row">
				<img :src="hatakyuAssetUrl(img)" alt="">
				<span :class="$style.bar"></span>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { useSampleValue } from './use-sample-value.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const types = i18n.ts._notification._types;
// 見本の件数。オンにした種類だけが、まとめのメールの見本に並ぶ
const MAILS = [
	{ key: 'mailMention', label: types.mention, count: 2 },
	{ key: 'mailReply', label: types.reply, count: 5 },
	{ key: 'mailQuote', label: types.quote, count: 1 },
	{ key: 'mailFollow', label: types.follow, count: 3 },
	{ key: 'mailFollowReq', label: types.receiveFollowRequest, count: 1 },
	{ key: 'mailGroup', label: types.groupInvited, count: 1 },
];
const AVATARS = ['readingBook', 'wateringFlower'] as const;

// 送る時刻（日本時間）。今の回に当たる時刻を目立たせる
const SLOTS = [8, 12, 20];
const jstHour = (new Date().getUTCHours() + 9) % 24;
const nowSlot = SLOTS.findLast(hour => hour <= jstHour) ?? SLOTS[SLOTS.length - 1];

const valueOf = useSampleValue();
const push = computed(() => valueOf<boolean>('push'));
const chips = computed(() => MAILS.filter(mail => valueOf<boolean>(mail.key)));
const total = computed(() => chips.value.reduce((sum, chip) => sum + chip.count, 0));
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 20px 28px;
	zoom: var(--st-zoom, 1);
}

.phone {
	box-sizing: border-box;
	display: grid;
	align-content: start;
	justify-items: center;
	gap: 10px;
	width: 96px;
	height: 158px;
	padding: 12px 8px;
	border: 2px solid var(--hl-line2);
	border-radius: 18px;
	background: var(--hl-panel);
}

.time {
	font-size: 15px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.toast {
	display: flex;
	align-items: center;
	gap: 5px;
	box-sizing: border-box;
	width: 100%;
	height: 30px;
	padding: 0 6px;
	border-radius: 9px;
	background: var(--hl-bg);
	outline: 1.5px solid var(--st-color);
	transition: opacity .2s;

	&[data-off='true'] {
		opacity: .35;
		outline-color: transparent;
	}

	> img {
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		object-fit: cover;
	}
}

.lines {
	display: grid;
	flex: 1;
	gap: 4px;

	> span {
		height: 4px;
		border-radius: 2px;
		background: var(--hl-line2);

		&:last-child {
			width: 60%;
		}
	}
}

.mail {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 18px;
}

.when {
	display: grid;
	justify-items: start;
	gap: 8px;
	max-width: 150px;
}

.schedule {
	color: var(--hl-muted);
	font-size: 11px;
	line-height: 1.5;
	text-wrap: pretty;
	word-break: auto-phrase;
}

.times {
	display: grid;
	gap: 6px;

	> span {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 4px 10px 4px 8px;
		border-radius: 999px;
		background: var(--hl-panel);
		color: var(--hl-sub);
		font-size: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;

		&[data-now] {
			background: var(--hl-accent-soft);
			color: var(--hl-accent);
		}

		> i {
			font-size: 14px;
		}
	}
}

.card {
	display: grid;
	gap: 8px;
	width: 210px;
	padding: 12px 14px;
	border-radius: 16px;
	background: var(--hl-panel);
	color: var(--hl-text);
	transition: opacity .2s;

	&[data-off='true'] {
		opacity: .6;
	}
}

.head {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;

	> b {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12.5px;
	}
}

.mailIcon {
	display: grid;
	flex: none;
	place-items: center;
	width: 26px;
	height: 26px;
	border-radius: 9px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	font-size: 16px;
}

.chips {
	display: flex;
	flex-wrap: wrap;
	gap: 5px;

	> span {
		padding: 3px 8px;
		border-radius: 999px;
		background: var(--hl-panel2);
		color: var(--hl-sub);
		font-size: 11px;
		font-weight: 600;
	}

	b {
		color: var(--hl-accent);
		font-variant-numeric: tabular-nums;
	}
}

.row {
	display: flex;
	align-items: center;
	gap: 8px;

	> img {
		flex: none;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--hl-panel2);
		object-fit: cover;
	}
}

.bar {
	flex: 1;
	height: 4px;
	border-radius: 2px;
	background: var(--hl-line2);

	.row:last-child > & {
		flex: none;
		width: 60%;
	}
}
</style>
