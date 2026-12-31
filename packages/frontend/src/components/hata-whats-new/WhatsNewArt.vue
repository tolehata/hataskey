<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only

旗鯖fork: 「今回の更新内容」の箱に添える絵。並んだ箱と、開いた箱（large）の両方で使う
-->

<template>
<div v-if="id === 'tower'" :class="css.stack" aria-hidden="true">
	<!-- 絵の余白を測った値で、下のハタキュに載る位置に置く（単位は --wn-u） -->
	<img v-for="piece in tower" :key="piece.asset" :src="hatakyuAssetUrl(piece.asset)" alt="" :style="{ left: `calc(${piece.left} * var(--wn-u))`, bottom: `calc(${piece.bottom} * var(--wn-u))`, width: `calc(${piece.width} * var(--wn-u))`, rotate: `${piece.tilt}deg` }">
</div>
<div v-else-if="id === 'flowers'" :class="css.flowers" aria-hidden="true">
	<img v-for="flower in flowers" :key="flower" :src="getHataskFlowerImageSource({ speciesId: flower }, 'small') ?? undefined" alt="">
</div>
<div v-else-if="id === 'talk'" :class="css.say" aria-hidden="true"><span>{{ copy._talk.say1 }}</span><span>{{ copy._talk.say2 }}</span></div>
<div v-else-if="id === 'speed'" :class="css.bars" aria-hidden="true"><div>{{ copy._speed.before }}<i></i></div><div>{{ copy._speed.now }}<i></i></div></div>
<button v-else-if="id === 'sound'" type="button" :class="css.play" :aria-label="playLabel" :title="playLabel" :data-playing="playing" @click="emit('play')"><i :class="playing ? 'ti ti-player-stop' : 'ti ti-player-play'" aria-hidden="true"></i></button>
<div v-else :class="css.chips" aria-hidden="true"><i class="ti ti-bell"></i><i class="ti ti-search"></i><i class="ti ti-star"></i></div>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import css from './box.module.css';
import type { WhatsNewItemId } from './box-items.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import { getHataskFlowerImageSource } from '@/utility/hatask-flower-image.js';

const props = defineProps<{ id: WhatsNewItemId; playing: boolean }>();
const emit = defineEmits<{ play: [] }>();

const copy = i18n.ts._hata._whatsNew._box;
const tower = [
	{ asset: 'lyingDown', left: 34, bottom: -14, width: 124, tilt: 0 },
	{ asset: 'heartHug', left: 52, bottom: 40, width: 88, tilt: -3 },
	{ asset: 'dogRunning', left: 58, bottom: 110, width: 82, tilt: -9 },
] as const;
const flowers = ['sp9', 'su7', 'au1', 'wi1'];
const playLabel = computed(() => props.playing ? copy._sound.stop : copy._sound.play);
</script>
