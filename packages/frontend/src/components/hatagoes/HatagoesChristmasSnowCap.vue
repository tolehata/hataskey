<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<span :class="$style.cap" data-christmas-snow-cap aria-hidden="true"><i v-for="index in 7" :key="index"></i></span>
</template>

<style lang="scss" module>
.cap {
	--winter-snow-top: #fffefa;
	--winter-snow-bottom: #dce8e9;
	--winter-snow-edge: #a5bbc65e;
	--winter-snow-shadow: #223e5038;
	position: absolute;
	z-index: 4;
	top: -8px;
	inset-inline: clamp(12px, 4%, 24px);
	height: 11px;
	display: block;
	pointer-events: none;
	user-select: none;
	filter: drop-shadow(0 2px 2px var(--winter-snow-shadow));
}
:global([data-hatask-mode='dark']) .cap {
	--winter-snow-top: #f5f9f5;
	--winter-snow-bottom: #c4d8df;
	--winter-snow-edge: #7192a578;
	--winter-snow-shadow: #020e226b;
}
.cap::before {
	content: '';
	position: absolute;
	inset-inline: 0;
	bottom: 1px;
	height: 5px;
	border-radius: 44% 58% 48% 42% / 75% 90% 35% 45%;
	background: linear-gradient(180deg, var(--winter-snow-top), var(--winter-snow-bottom));
	box-shadow: inset 0 1px 0 #ffffffc9, 0 1px 0 var(--winter-snow-edge);
}
.cap > i {
	position: absolute;
	bottom: 3px;
	display: block;
	border-radius: 52% 48% 38% 61% / 85% 75% 32% 35%;
	background: linear-gradient(175deg, var(--winter-snow-top) 15%, var(--winter-snow-top) 48%, var(--winter-snow-bottom));
	box-shadow: inset 0 1px 0 #ffffffc9;
}
.cap > i:nth-child(1) { left: 0; width: 17%; height: 7px; }
.cap > i:nth-child(2) { left: 12%; width: 24%; height: 12px; border-radius: 63% 42% 36% 43% / 95% 72% 30% 30%; }
.cap > i:nth-child(3) { left: 31%; width: 17%; height: 6px; }
.cap > i:nth-child(4) { left: 43%; width: 21%; height: 9px; border-radius: 43% 58% 45% 35% / 75% 90% 35% 35%; }
.cap > i:nth-child(5) { left: 60%; width: 15%; height: 5px; }
.cap > i:nth-child(6) { left: 71%; width: 21%; height: 11px; border-radius: 59% 41% 38% 56% / 76% 92% 34% 30%; }
.cap > i:nth-child(7) { right: 0; width: 13%; height: 6px; }
.cap::after {
	content: '';
	position: absolute;
	left: 18%;
	right: 11%;
	bottom: 1px;
	height: 3px;
	border-radius: 50%;
	background: linear-gradient(90deg, transparent, #fffefba8 15%, transparent 34%, transparent 57%, #fffefb8c 76%, transparent);
}
@container (max-width: 850px) { .cap { inset-inline: 14px; } }
</style>
