<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader backPath="/games" :actions="guestActions">
	<div class="hataSpongeStudio">
		<Workbench v-if="Workbench && (active || started)" :inert="!ready" :aria-busy="!ready" @vue:mounted="started = true" @ready="ready = true" @failed="fail"/>
		<div v-if="failed" class="spongeLoadError" role="alert">
			<p>{{ i18n.ts.somethingHappened }}</p>
			<button type="button" @click="load">{{ i18n.ts.retry }}</button>
		</div>
		<Transition name="spongeSplash" :css="prefer.s.animation">
			<SpongeSplash v-if="!ready && !failed"/>
		</Transition>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { onActivated, onDeactivated, onMounted, ref, shallowRef } from 'vue';
import SpongeSplash from './SpongeSplash.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { prefer } from '@/preferences.js';
import { mainRouter } from '@/router.js';

const guestActions = $i ? undefined : [{ icon: 'ti ti-home', text: i18n.ts.home, handler: () => mainRouter.push('/') }];
const Workbench = shallowRef<typeof import('./Workbench.vue')['default']>();
const active = ref(true);
const started = ref(false);
const ready = ref(false);
const failed = ref(false);

function fail() {
	Workbench.value = undefined;
	started.value = false;
	failed.value = true;
}

// Three.js は工房に入ってから取得する。描画前に離れたペインでは WebGL を開始しない。
async function load() {
	failed.value = false;
	try {
		Workbench.value = (await import('./Workbench.vue')).default;
	} catch {
		fail();
	}
}

onMounted(load);
onActivated(() => active.value = true);
onDeactivated(() => active.value = false);

definePage(() => ({ title: i18n.locale._hata._games._sponge.title, icon: 'ti ti-droplet' }));
</script>

<style lang="scss" src="./studio.scss"></style>
