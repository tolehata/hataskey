<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" class="studio" :class="{ reduced: app?.reduced }" :data-mode="app?.mode" :data-room="app?.room">
	<p v-if="unsupported" class="fallback" role="alert">{{ copy.webgl }}</p>
	<canvas v-else ref="canvas" class="world" :aria-label="copy.workbench" :tabindex="app?.gpuReady && app.controls.camera ? 0 : -1" :data-tool="app?.tool" :inert="!app?.gpuReady || !!app.menu || app.controls.locked || !app?.controls.camera"></canvas>
	<div class="touchHints" aria-hidden="true"></div>
	<template v-if="app && feedback">
		<div class="hud" :hidden="app.mode !== 'studio'">
			<h1 class="wordmark"><span aria-hidden="true"><b></b></span>{{ copy.title }}</h1>
			<nav class="destinations porcelain" :aria-label="copy.menu" :inert="!!app.menu">
				<button class="games" @click="app.openGames()"><i aria-hidden="true" class="ti ti-device-gamepad-2"></i>{{ copy.games }}</button>
				<button class="gallery" @click="openGallery"><i aria-hidden="true" class="ti ti-library-photo"></i>{{ copy.gallery }}</button>
			</nav>
			<div class="utilities porcelain">
				<button v-for="item in menus" :key="item.id" :class="item.id" :aria-label="app.menu === item.id ? i18n.ts.close : item.label" :title="app.menu === item.id ? i18n.ts.close : item.label" :aria-expanded="app.menu === item.id" :aria-controls="app.menu === item.id ? uid + item.id : undefined" @click="app.toggleMenu(item.id)">
					<i aria-hidden="true" class="ti" :class="app.menu === item.id ? 'ti-x' : item.icon"></i>
				</button>
			</div>
		</div>
		<div class="tools porcelain" role="group" :hidden="!app.controls.play" :inert="!app.gpuReady || !!app.menu || app.controls.locked" :aria-label="copy.tools">
			<button v-for="item in tools" :key="item.id" :hidden="item.id === 'wet' && !app.controls.wet" :data-tool="item.id" :aria-pressed="app.tool === item.id" @click="app.setTool(item.id, true)">
				<i aria-hidden="true" class="ti" :class="item.icon"></i>{{ item.label }}
			</button>
		</div>
		<div class="actions" :inert="!!app.menu">
			<button class="photo porcelain" :hidden="app.mode !== 'studio'" @click="app.openEditor()"><i aria-hidden="true" class="ti ti-photo-plus"></i>{{ copy.photo }}</button>
			<div class="restore porcelain" :inert="!app.gpuReady" :hidden="!app.controls.play">
				<button class="center" :title="copy.center" :aria-label="copy.center" @click="app.center()"><i aria-hidden="true" class="ti ti-focus"></i><span>{{ copy.center }}</span></button>
				<button class="renew" :hidden="!app.controls.renew" :title="copy.renew" :aria-label="copy.renew" @click="app.renew()"><i aria-hidden="true" class="ti ti-refresh"></i><span>{{ copy.renew }}</span></button>
			</div>
		</div>
		<div v-if="app.menu" class="dismiss" @pointerdown.prevent @click="app.closeMenu()"></div>
		<section v-if="app.menu === 'settings'" :id="uid + 'settings'" class="preferences flyout" :aria-label="i18n.ts.settings">
			<h2>{{ i18n.ts.settings }}</h2>
			<label><i aria-hidden="true" class="ti ti-volume"></i>{{ copy.sound }}<input class="sound" type="checkbox" role="switch" :checked="feedback.sound" :disabled="!feedback.soundAvailable" :aria-describedby="uid + 'sound'" @change="feedback.toggleSound(!feedback.sound)"></label>
			<p :id="uid + 'sound'">{{ feedback.soundAvailable ? '' : copy.noSound }}</p>
			<label><i aria-hidden="true" class="ti ti-device-mobile-vibration"></i>{{ copy.vibration }}<input class="vibration" type="checkbox" role="switch" :checked="feedback.buzz" :disabled="!feedback.buzzAvailable" :aria-describedby="uid + 'buzz'" @change="feedback.toggleBuzz(!feedback.buzz)"></label>
			<p :id="uid + 'buzz'">{{ feedback.buzzStatus }}</p>
			<label><i aria-hidden="true" class="ti ti-device-mobile-rotated"></i>{{ copy.tilt }}<input class="tilt" type="checkbox" role="switch" :checked="feedback.tilt" :disabled="!feedback.tiltAvailable" :aria-describedby="uid + 'tilt'" @change="feedback.toggleTilt(!feedback.tilt)"></label>
			<p :id="uid + 'tilt'" role="status">{{ feedback.tiltStatus }}</p>
			<button v-if="feedback.ready" class="calibrate" @click="feedback.zero()"><i aria-hidden="true" class="ti ti-tilt-shift"></i>{{ copy.calibrate }}</button>
			<label><i aria-hidden="true" class="ti ti-sun"></i>{{ copy.flare }}<input v-model="app.flare" class="flare" type="checkbox" role="switch" @change="app.scene.flare = app.flare; app.requestRender()"></label>
			<label><i aria-hidden="true" class="ti ti-feather"></i>{{ copy.reduce }}<input v-model="app.reduced" class="reduce" type="checkbox" role="switch"></label>
		</section>
		<section v-if="app.menu === 'rooms'" :id="uid + 'rooms'" class="rooms flyout" role="radiogroup" :aria-label="copy.rooms">
			<label v-for="item in rooms" :key="item.id">
				<input type="radio" :name="uid + 'room'" :value="item.id" :checked="app.room === item.id" @change="chooseRoom(item.id)">
				<canvas ref="portraits" width="300" height="200" aria-hidden="true"></canvas>
				<span>{{ item.label }}<i v-if="app.room === item.id" aria-hidden="true" class="ti ti-check"></i></span>
			</label>
		</section>
		<section v-if="app.menu === 'help'" :id="uid + 'help'" tabindex="0" class="guide flyout" :aria-label="copy.help">
			<h2>{{ copy.help }}</h2>
			<dl>
				<template v-for="item in guide" :key="item.icon">
					<dt><i aria-hidden="true" class="ti" :class="item.icon"></i>{{ item.label }}</dt>
					<dd>{{ item.description }}</dd>
				</template>
			</dl>
		</section>
		<div v-if="app.notice" class="notice" role="status">{{ app.notice }}</div>
		<Gallery v-if="app.mode === 'gallery' || app.mode === 'view' || app.mode === 'try'" :app="app"/>
		<MiniGames v-if="app.game" v-show="app.mode === 'game'" :app="app"/>
		<PhotoEditor v-if="app.editor" :app="app" :pickDrive="$i ? pickDrive : undefined"/>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, useId, useTemplateRef, watch } from 'vue';
import { StudioScene } from './scene.js';
import { createStudio } from './studio.js';
import { rooms as scenery } from './rooms.js';
import MiniGames from './MiniGames.vue';
import Gallery from './Gallery.vue';
import PhotoEditor from './PhotoEditor.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { miLocalStorage } from '@/local-storage.js';
import { useHataGoesPickers } from '@/utility/hatagoes-pickers.js';

const emit = defineEmits<{ ready: []; failed: [] }>();
const copy = i18n.locale._hata._games._sponge;
const uid = useId();
const root = useTemplateRef('root');
const canvas = useTemplateRef('canvas');
const portraits = useTemplateRef('portraits');
const app = shallowRef<ReturnType<typeof createStudio>>();
const feedback = computed(() => app.value?.feedback);
const unsupported = ref(false);
const { selectDriveFiles: pickDrive } = useHataGoesPickers();
const menus = [
	{ id: 'rooms', icon: 'ti-wallpaper', label: copy.rooms },
	{ id: 'help', icon: 'ti-help', label: copy.help },
	{ id: 'settings', icon: 'ti-settings', label: i18n.ts.settings },
];
const roomNames: Record<string, string> = { bench: copy.roomBench, desk: copy.roomDesk, bath: copy.roomBath, porch: copy.roomPorch, night: copy.roomNight };
const rooms = scenery.map(({ id }) => ({ id, label: roomNames[id] }));
const tools = [
	{ id: 'hand', icon: 'ti-hand-finger', label: copy.hand },
	{ id: 'twist', icon: 'ti-spiral', label: copy.twist },
	{ id: 'tear', icon: 'ti-arrows-split', label: copy.tear },
	{ id: 'wet', icon: 'ti-droplet-plus', label: copy.wet },
];
const guide = [
	{ ...tools[0], description: copy.guideHand },
	{ icon: 'ti-hand-two-fingers', label: copy.twoFingers, description: copy.guideTwo },
	{ ...tools[1], label: copy.oneFinger, description: copy.guideOne },
	{ ...tools[3], description: copy.guideWet },
	{ icon: 'ti-rotate-3d', label: copy.view, description: copy.guideView },
	{ icon: 'ti-focus', label: copy.center, description: copy.guideCenter },
];

function chooseRoom(id: string) {
	app.value?.setRoom(id);
	miLocalStorage.setItem('hataSpongeRoom', id);
}

// 背景の絵は、板を開いたときの作品をそのまま背景ごとに描く。
watch(() => app.value?.menu, menu => {
	if (menu === 'rooms' && app.value?.gpuReady && portraits.value) app.value.scene.portraits(portraits.value);
}, { flush: 'post' });

function openGallery() {
	if (app.value?.mode !== 'studio' || !app.value.active || app.value.menu) return;
	app.value.enter('gallery', { wet: false, renew: false });
}

onMounted(() => {
	if (!canvas.value || !root.value) return;
	let scene: StudioScene;
	try {
		scene = new StudioScene(canvas.value);
	} catch {
		unsupported.value = true;
		emit('ready');
		return;
	}
	try {
		app.value = createStudio(root.value, scene, copy, (ok: boolean) => {
			if (ok) emit('ready');
			else emit('failed');
		});
		app.value.setRoom(miLocalStorage.getItem('hataSpongeRoom') ?? scenery[0].id, false);
	} catch {
		scene.dispose();
		emit('failed');
	}
});
onActivated(() => app.value?.activate(true));
onDeactivated(() => app.value?.activate(false));
onBeforeUnmount(() => app.value?.dispose());
</script>
