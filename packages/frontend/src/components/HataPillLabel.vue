<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<template v-if="icon">
	<i :class="icon" aria-hidden="true"></i>
	<Transition :css="motion()" :duration="HATA_SLIDING_PILL_MS" :enterFromClass="$style.htkPillLabelHidden" :enterActiveClass="$style.htkPillLabelEnterActive" :leaveActiveClass="$style.htkPillLabelLeaveActive" :leaveToClass="$style.htkPillLabelHidden">
		<span v-if="active" :class="$style.htkPillLabel"><span><slot/></span></span>
	</Transition>
</template>
<span v-else><slot/></span>
</template>

<script setup lang="ts">
import { prefer } from '@/preferences.js';
import { HATA_SLIDING_PILL_MS, hataPrefersReducedMotion } from '@/utility/hata-sliding-pill.js';

defineProps<{ icon?: string; active: boolean }>();
const motion = () => !!prefer.s.animation && !hataPrefersReducedMotion();
</script>

<style module lang="scss">
// 旗鯖fork: ピルが滑る長さと曲線。字の幅が開く・閉じる動きも同じにする（utility/hata-sliding-pill.ts の HATA_SLIDING_PILL_MS・HATA_SLIDING_PILL_EASING と同じ値）
$htk-pill-motion: 320ms cubic-bezier(0.2, 0, 0, 1);

// 絵との間の 6px は margin で持つ（字の側の padding にすると、閉じても 6px が残って、字が消えた瞬間にタブが縮んで飛ぶ）
.htkPillLabel {
	display: inline-grid;
	grid-template-columns: 1fr;
	margin-left: 6px;
	overflow: hidden;

	> span {
		min-width: 0;
	}
}

// 字は、幅が開くのに少し遅れて浮かび、閉じるときは先に薄れる
.htkPillLabelEnterActive {
	transition: grid-template-columns $htk-pill-motion, margin-left $htk-pill-motion, opacity 200ms ease 100ms;
}

.htkPillLabelLeaveActive {
	transition: grid-template-columns $htk-pill-motion, margin-left $htk-pill-motion, opacity 140ms ease;
}

.htkPillLabelHidden {
	grid-template-columns: 0fr;
	margin-left: 0;
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.htkPillLabelEnterActive,
	.htkPillLabelLeaveActive {
		transition: none;
	}
}
</style>
