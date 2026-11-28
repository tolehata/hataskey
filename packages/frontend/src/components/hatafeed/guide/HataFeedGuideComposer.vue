<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): 案内の見本のコメント欄。書いたぶんだけ広がる。
-->
<template>
<span class="hfg-comp"><span class="hfg-type"><i>わたしも週で見たいです</i><i>月曜はじまりだとうれしいです</i></span><span class="hfg-cbar"><HataFeedIcon name="smile" :size="15" :stroke="1.9"/><HataFeedIcon name="photo" :size="15" :stroke="1.9"/><HataFeedIcon name="eye" :size="15" :stroke="1.9"/><span class="hfg-send"><HataFeedIcon name="up" :size="13" :stroke="2.2"/></span></span></span>
</template>

<script setup lang="ts">
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
</script>
