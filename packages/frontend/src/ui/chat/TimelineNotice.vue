<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.notice">
	<MkNotification v-if="toast.source === 'local'" :notification="toast.notification" :contentVisibilityAuto="false" :full="false" withTime/>
	<MkA v-else-if="toast.source === 'external'" to="/my/external-notifications">
		<i class="ti ti-bell"></i> {{ toast.host }} · {{ i18n.ts.notifications }}
	</MkA>
	<MkA v-else-if="toast.source === 'concrnt'" to="/my/notifications">
		<i class="ti ti-bell"></i> Concrnt · {{ toast.notification.authorName }}
	</MkA>
</div>
</template>

<script setup lang="ts">
import type { HataskeyToast } from '@/utility/hataskey-notification-toast.js';
import MkNotification from '@/components/MkNotification.vue';
import { i18n } from '@/i18n.js';

defineProps<{ toast: HataskeyToast }>();
</script>

<style lang="scss" module>
.notice {
	margin-block: 10px;
	font-size: .94em;
	color: var(--hl-sub);
	border-inline-start: 2px solid var(--hl-line2);
	overflow-wrap: anywhere;
}
.notice > a { display: block; padding: 6px 14px; }
</style>
