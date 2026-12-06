<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-24): HataFeed の新しいデザインのスマホで、何も無いときの表示（キャンバス HataFeedMobile。犬のアイコンと英字）。
-->
<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、犬のアイコンのかわりにハタキュ（ふだんは走る犬、イシューの一覧は抱きしめる子） -->
<template>
<div role="status" :class="$style.box"><HataKyuArt :name="kyu" spot="empty" size="96px"><HataFeedIcon name="dog" :size="46" :stroke="1.5"/></HataKyuArt><span lang="en">{{ label }}</span></div>
</template>

<script setup lang="ts">
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import type { HatakyuAssetKey } from '@/utility/hatakyu-assets.js';

withDefaults(defineProps<{ label: string; kyu?: HatakyuAssetKey }>(), { kyu: 'dogRunning' });
</script>

<style module>
.box { padding: 28px 16px 26px; display: flex; flex-direction: column; align-items: center; gap: 8px; border: 1px dashed var(--hl-line2); border-radius: 18px; background: var(--hl-panel); color: var(--hl-muted); }

.box > span { font-family: Righteous, sans-serif; font-synthesis: none; font-size: 15px; letter-spacing: 0.04em; }
</style>
