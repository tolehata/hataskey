<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 設定の本文（position: relative）の中の下に重ねる -->
<template>
<div :class="$style.root">
	<!-- 読み上げの場所は先に置いておく。あとから中身ごと足すと、role="status" が読まれないことがある -->
	<div v-for="kind in kinds" :key="kind" :class="$style.region" :role="kind === 'failed' ? 'alert' : 'status'">
		<!-- 消えていく間もボタンは残り、Enter で押せる。そのとき notice はもう無いか、別の知らせになっている -->
		<Transition
			:enterActiveClass="$style.moving"
			:leaveActiveClass="[$style.moving, $style.leaving].join(' ')"
			:enterFromClass="$style.hidden"
			:leaveToClass="$style.hidden"
		>
			<div v-if="notice != null && notice.kind === kind" :class="$style.pill">
				<span :key="notice.id" :class="$style.message">
					<i :class="[$style.icon, kind === 'failed' ? 'ti ti-alert-triangle' : 'ti ti-check']" aria-hidden="true"></i>
					<span :class="kind === 'failed' || notice.message != null ? $style.text : $style.unseen">
						<span :class="$style.label">{{ notice.label }}</span>
						<b>{{ notice.message ?? (kind === 'failed' ? i18n.ts._hata._settingsHub._toast.failed : i18n.ts.saved) }}</b>
					</span>
				</span>
				<button v-if="notice.undo" type="button" class="_button" :class="$style.button" @click="act(notice?.undo)">
					<i class="ti ti-arrow-back-up" aria-hidden="true"></i>{{ i18n.ts._hata._settingsHub._toast.undo }}
				</button>
				<button v-if="notice.retry" type="button" class="_button" :class="$style.button" @click="act(notice?.retry)">
					<i class="ti ti-refresh" aria-hidden="true"></i>{{ i18n.ts.retry }}
				</button>
				<button v-if="kind === 'failed'" type="button" class="_button" :class="[$style.button, $style.close]" :aria-label="i18n.ts.close" :title="i18n.ts.close" @click="emit('dismiss')">
					<i class="ti ti-x" aria-hidden="true"></i>
				</button>
			</div>
		</Transition>
	</div>
</div>
</template>

<script lang="ts" setup>
import { i18n } from '@/i18n.js';
import type { SettingNotice } from '@/settings/change.js';

const props = defineProps<{
	notice: SettingNotice | null;
}>();

const emit = defineEmits<{
	dismiss: [];
	/** 「元に戻す」か「再試行」を押した。ボタンは消えるので、使う側がフォーカスを移す */
	acted: [key: string | undefined];
}>();

function act(action: (() => Promise<void>) | undefined): void {
	if (action == null) return;
	const key = props.notice?.key;
	action();
	emit('acted', key);
}

const kinds = ['saved', 'failed'] as const satisfies readonly SettingNotice['kind'][];
</script>

<style lang="scss" module>
@use '../../pages/settings-hub/settings-hub.scss' as hub;

.root {
	position: absolute;
	z-index: 20;
	right: 0;
	bottom: 24px;
	left: 0;
	display: grid;
	justify-items: center;
	padding: 0 12px;
	pointer-events: none;
}

.region {
	grid-area: 1 / 1;
	align-self: end;
	min-width: 0;
	max-width: 100%;
}

.pill {
	display: flex;
	align-items: center;
	gap: 4px;
	padding: 5px;
	border-radius: 26px;
	background: var(--hl-text);
	color: var(--hl-bg);
	pointer-events: auto;
}

.moving {
	transition: translate .42s cubic-bezier(.3, .7, .2, 1), opacity .42s;
}

.leaving {
	pointer-events: none;
}

.hidden {
	opacity: 0;
	translate: 0 90px;
}

.message {
	display: flex;
	align-items: center;
	min-width: 0;
}

.icon {
	flex: none;
	width: 36px;
	height: 36px;
	display: grid;
	place-items: center;
	font-size: 20px;
	line-height: 1;
	animation: pop .42s cubic-bezier(.3, 1.5, .5, 1);
}

.text {
	display: grid;
	min-width: 0;
	padding: 0 12px 0 2px;
	font-size: 13px;
	line-height: 1.35;
}

.label {
	overflow: hidden;
	font-size: 11.5px;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.unseen {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
}

.button {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	height: 40px;
	padding: 0 16px;
	border-radius: 20px;
	background: color-mix(in srgb, var(--hl-bg) 16%, transparent);
	color: inherit;
	font-size: 13px;
	font-weight: 700;

	&:focus-visible {
		outline: 2.5px solid currentColor;
		outline-offset: -4px;
	}
}

.close {
	width: 40px;
	justify-content: center;
	padding: 0;
	font-size: 18px;
}

@keyframes pop {
	from { scale: .5; }
}

@include hub.phone {
	.root {
		bottom: 20px;
	}

	// 「元に戻す」「再試行」「×」が並ぶと字の場所が無くなるので、字の下に折り返す
	.pill:has(> .button ~ .button ~ .button) {
		flex-wrap: wrap;
		justify-content: flex-end;

		> .message {
			flex: 1 0 100%;
		}
	}
}
</style>
