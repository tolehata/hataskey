<!--
SPDX-FileCopyrightText: hataskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" class="welcomeAppPreview" :data-motion="motion" :inert="!active">
	<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
		<button type="button" style="display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:6px 18px 6px 14px;border:0;border-radius:999px;background:var(--hk-tabActiveBg);color:var(--hk-fgStrong);font:inherit;font-weight:700;cursor:pointer" class="preview-state-0" @click="v.back"><i class="ti ti-arrow-left" style="font-size:18px"></i>{{ v.L.back }}</button>
		<WelcomeAppMark :app="v.brandApp" :size="32" :showName="true" :dark="v.dark"></WelcomeAppMark>
		<template v-if="v.hasVer"><span style="padding:2px 10px;border-radius:999px;background:var(--hk-accentBg);color:var(--hk-accentInk);font-size:.76rem;font-weight:700">{{ v.c.ver }}</span></template>
	</div>
	<div style="display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 24px">
		<h2 ref="heading" class="previewTitle" :data-title-motion="v.titleMotion" :aria-label="v.title" style="flex:1 1 300px;margin:0;font-family:'HkHead',sans-serif;font-size:clamp(1.3rem,6.4cqw,1.8rem);line-height:1.35;color:var(--hk-fgStrong);word-break:auto-phrase;line-break:strict"><template v-for="(sg, sgIndex) in v.titleSegs" :key="sgIndex"><span class="previewTitleSegment" aria-hidden="true"><span v-for="(character, characterIndex) in Array.from(sg)" :key="characterIndex" class="previewTitleChar" data-title-char>{{ character }}</span></span></template></h2>
		<p style="flex:1.3 1 300px;margin:0;font-size:.93rem;line-height:1.6;word-break:auto-phrase;line-break:strict"><template v-for="(sg, sgIndex) in v.leadSegs" :key="sgIndex"><span style="display:inline-block;max-width:100%">{{ sg }}</span></template></p>
	</div>

	<div ref="mockWrap" class="previewStage">
		<small style="flex:none;display:flex;align-items:center;gap:6px;color:var(--hk-muted)"><i class="ti ti-hand-click" style="font-size:16px"></i>{{ v.L.hint }}</small>
		<div ref="previewFrame" class="previewPalette" :data-home="v.isHome" :data-hatask-theme="v.isHome ? v.homeTheme : undefined" :data-hatask-mode="v.isHome ? v.dark ? 'dark' : 'light' : undefined" :style="v.palette">
			<div :style="`zoom:${v.zoom};width:${v.m.inner};height:${v.m.height};position:relative;display:flex;flex-direction:column;background:var(--bg-image,none),var(--bg);color:var(--fg);font-size:14px;line-height:1.55;transition:background 300ms ease,color 300ms ease`">
				<header class="previewShellHeader" :data-home="v.isHome" :data-narrow="v.narrow" :data-tablet="v.homeTablet" :style="`flex:none;display:grid;grid-template-columns:${v.m.headCols};align-items:center;gap:8px;padding:${v.m.headPad}`">
					<div style="display:flex;align-items:center;gap:4px;min-width:0">
						<button type="button" aria-label="終了" title="HataGoesを終了" style="flex:none;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--f2);font-size:20px;cursor:pointer" @click="v.back"><i class="ti ti-x"></i></button>
						<button type="button" :style="`display:flex;align-items:center;gap:7px;min-height:44px;padding:0;border:0;background:transparent;color:var(--fg);font-family:'HkBrand',Righteous,sans-serif;font-size:${v.m.brandSize};white-space:nowrap;cursor:pointer`" @click="v.goHome"><HataAppLogo :app="v.brandApp" :size="v.narrow ? 28 : 24" :monochrome="v.dark"/><HataAppWordmark :app="v.brandApp" :onDark="v.dark"/></button>
					</div>
					<template v-if="v.wide">
						<nav style="display:flex;align-items:center;gap:4px;padding:5px;border:1px solid var(--rule);border-radius:min(var(--kr),30px);background:var(--sf);box-shadow:var(--sh)">
							<template v-for="(sa, saIndex) in v.shellApps" :key="saIndex"><button type="button" :aria-pressed="sa.on" :style="`display:inline-flex;align-items:center;gap:7px;min-height:44px;padding:0 14px 0 10px;border:0;border-radius:min(var(--kr),999px);background:${sa.bg};color:${sa.fg};font-family:${sa.font};font-size:${sa.size};font-weight:${sa.weight};white-space:nowrap;cursor:pointer;transition:background-color 260ms cubic-bezier(.22,1,.36,1),color 260ms ease`" @click="sa.pick"><HataAppLogo bare :app="sa.mark" :size="20"/>{{ sa.label }}</button></template>
						</nav>
					</template>
					<div style="display:flex;align-items:center;justify-content:flex-end">
						<template v-if="v.wide"><span style="display:grid;place-items:center;width:40px;height:40px;margin-right:4px;border-radius:999px;background:var(--ac);color:var(--oa);font-size:20px"><i class="ti ti-plus"></i></span></template>
						<span style="display:grid;place-items:center;width:40px;height:40px;color:var(--f2);font-size:20px"><i class="ti ti-search"></i></span>
						<span style="position:relative;display:grid;place-items:center;width:40px;height:40px;color:var(--f2);font-size:20px"><i class="ti ti-bell"></i><span style="position:absolute;top:2px;right:2px;padding:1px 4px;border-radius:8px;background:var(--ac);color:var(--oa);font-size:10px;line-height:1.3">2</span></span>
						<button type="button" aria-label="設定" :aria-expanded="v.settingsOpen" :style="`display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:${v.settingsBg};color:var(--f2);font-size:20px;cursor:pointer`" @click="v.toggleSettings"><i class="ti ti-settings"></i></button>
						<button v-if="v.isHome" type="button" aria-label="再読み込み" title="再読み込み" style="display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--f2);font-size:20px;cursor:pointer" @click="v.goHome"><i class="ti ti-refresh" aria-hidden="true"></i></button>
					</div>
				</header>

				<div :style="`flex:none;display:grid;grid-template-rows:${v.settingsRows};transition:grid-template-rows 360ms cubic-bezier(.22,1,.36,1)`">
					<div :inert="!v.settingsOpen || v.isHatady || v.isHatafeed" style="min-height:0;overflow:hidden">
						<div :style="`display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:${v.m.setMargin};padding:10px 14px;border:1px solid var(--rule);border-radius:var(--cr);background:var(--sf)`">
							<strong style="margin-right:6px;font-size:12px">{{ v.isHome ? 'ホーム専用テーマ' : 'Hataskのテーマ' }}</strong>
							<template v-for="(tm, tmIndex) in v.themes" :key="tmIndex"><button type="button" :aria-pressed="tm.on" :style="`display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px 0 8px;border:1.5px solid ${tm.border};border-radius:999px;background:transparent;color:var(--fg);font:inherit;font-size:12px;font-weight:700;cursor:pointer`" @click="tm.pick"><span :style="`width:16px;height:16px;border-radius:999px;background:${tm.color}`"></span>{{ tm.name }}</button></template>
						</div>
					</div>
				</div>

				<template v-if="v.inApp">
					<nav :style="`flex:none;display:flex;align-items:center;justify-content:center;gap:8px;padding:${v.m.navPad}`">
						<button type="button" aria-label="戻る" style="flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--f2);font-size:20px;cursor:pointer" @click="v.goHome"><i class="ti ti-arrow-left"></i></button>
						<div style="min-width:0;display:flex;gap:3px;overflow-x:auto;scrollbar-width:none;padding:4px;border:1px solid var(--rule);border-radius:min(var(--kr),26px);background:var(--sf);box-shadow:var(--sh)">
							<template v-for="(s, sIndex) in v.screens" :key="sIndex"><button type="button" :aria-pressed="s.on" :style="`flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:0 12px;border:0;border-radius:min(var(--kr),999px);background:${s.bg};color:${s.fg};font:inherit;font-size:13px;font-weight:800;white-space:nowrap;cursor:pointer;transition:background-color 260ms cubic-bezier(.22,1,.36,1),color 260ms ease`" @click="s.pick"><i :class="s.icon" style="font-size:19px"></i><template v-if="s.show"><span>{{ s.label }}</span></template></button></template>
						</div>
						<template v-if="v.wide"><span style="flex:none;display:grid;place-items:center;width:52px;height:52px;border:1px solid var(--rule);border-radius:min(var(--kr),26px);background:var(--sf);box-shadow:var(--sh);color:var(--f2);font-size:20px"><i class="ti ti-layout-grid"></i></span></template>
					</nav>
				</template>

				<div ref="scroller" data-preview-scroll :style="`flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin;padding:${v.m.bodyPad}`">
					<WelcomeGoesHome v-show="v.isHome" :preview="v" :active="active && v.isHome"/>

					<template v-if="v.isHatask">
						<div :style="`display:flex;flex-direction:${v.m.bodyDir};gap:${v.m.taskGap};max-width:${v.taskMax};margin:0 auto`">
							<div style="flex:1;min-width:0">
								<template v-if="v.taskHome">
									<div>
										<p style="margin:0 0 16px;color:var(--f2)">今日は、少し余白のある一日。</p>
										<div style="display:flex;align-items:center;gap:2px;width:max-content;max-width:100%;margin:0 auto 12px;padding:4px 6px;border:1px solid var(--rule);border-radius:999px;background:var(--sf);box-shadow:var(--sh)">
											<template v-for="(fo, foIndex) in v.focusOpts" :key="foIndex"><button type="button" :style="`display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:7px 10px;border:0;border-radius:999px;background:${fo.bg};color:${fo.fg};font:inherit;font-size:13px;font-weight:700;white-space:nowrap;cursor:pointer;transition:background-color 200ms ease`" @click="fo.pick"><i :class="fo.icon" style="font-size:18px"></i><template v-if="fo.on"><span>{{ fo.label }}</span></template></button></template>
										</div>
									</div>
								</template>
								<div style="min-height:230px;padding:18px 20px;border:1px solid var(--rule);border-radius:var(--cr);background:var(--sf);box-shadow:var(--sh)">
									<header style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 12px;margin-bottom:16px"><h2 style="display:flex;align-items:center;gap:8px;margin:0;font-family:var(--fh);font-size:16px"><i :class="v.pane.icon" style="color:var(--ai)"></i>{{ v.pane.label }}</h2><span style="color:var(--f2);font-size:12.5px">{{ v.pane.reason }}</span></header>
									<template v-if="v.pane.isCal">
										<div>
											<h1 style="margin:0;font-family:var(--fh);font-size:27px;font-weight:700;line-height:1.16;letter-spacing:-.018em"><span style="display:block">つぎは</span><span style="display:block">作業の時間</span></h1>
											<p style="margin:12px 0 0;color:var(--f2);line-height:1.75">13:00–14:00 · 自分の予定</p>
											<h3 style="margin:22px 0 0;padding-bottom:8px;border-bottom:1px solid var(--rule);font-family:var(--fh);font-size:12px;font-weight:800;letter-spacing:.08em">このあと</h3>
											<div style="display:flex;align-items:center;gap:14px;padding:14px 0;border-bottom:1px solid var(--rule)"><span style="font-variant-numeric:tabular-nums;font-weight:700">16:30</span><span style="width:7px;height:7px;border-radius:50%;background:var(--a2)"></span><span style="flex:1;min-width:0">本を返しに図書館へ</span><i class="ti ti-chevron-right" style="color:var(--f2)"></i></div>
										</div>
									</template>
									<template v-if="v.pane.isTodo">
										<div><template v-for="(td, tdIndex) in v.todos" :key="tdIndex"><button type="button" style="width:100%;display:flex;align-items:center;gap:11px;min-height:48px;padding:6px 0;border:0;border-bottom:1px solid var(--rule);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer" @click="td.toggle"><i :class="td.icon" :style="`font-size:20px;color:${td.iconColor}`"></i><span :style="`flex:1;display:flex;flex-direction:column;text-decoration:${td.deco};opacity:${td.op}`"><strong>{{ td.text }}</strong><small style="color:var(--f2)">{{ td.tag }}</small></span></button></template></div>
									</template>
									<template v-if="v.pane.isMood">
										<div>
											<p style="margin:0 0 12px;color:var(--f2)">{{ v.moodStatus }}</p>
											<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px"><template v-for="(mc, mcIndex) in v.moodChoices" :key="mcIndex"><button type="button" :style="`display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:76px;padding:0;border:0;border-radius:16px;background:${mc.bg};color:${mc.fg};font:inherit;cursor:pointer;transition:background-color 200ms ease`" @click="mc.pick"><i :class="mc.icon" style="font-size:28px"></i><small>{{ mc.label }}</small></button></template></div>
										</div>
									</template>
									<template v-if="v.pane.isMeal">
										<div><template v-for="(ml, mlIndex) in v.meals" :key="mlIndex"><button type="button" style="width:100%;display:flex;align-items:center;gap:12px;min-height:56px;padding:6px 0;border:0;border-bottom:1px solid var(--rule);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer" @click="ml.toggle"><i :class="ml.icon" style="font-size:20px;color:var(--ai)"></i><span style="flex:1;display:flex;flex-direction:column"><strong>{{ ml.label }}</strong><small style="color:var(--f2)">{{ ml.note }}</small></span><span :style="`padding:3px 10px;border-radius:999px;background:${ml.chipBg};color:${ml.chipFg};font-size:11px;font-weight:800`">{{ ml.status }}</span></button></template></div>
									</template>
									<template v-if="v.pane.isFlower">
										<div style="display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center">
											<span :style="`display:grid;place-items:center;width:96px;height:96px;border-radius:50%;background:conic-gradient(var(--ac) 0 ${v.flower.pct},var(--faint) ${v.flower.pct} 100%);transition:background 400ms ease`"><span style="display:grid;place-items:center;width:78px;height:78px;border-radius:50%;background:var(--sf);color:var(--ai);font-size:40px"><i class="ti ti-flower"></i></span></span>
											<strong style="font-size:16px">ヒナギク</strong><small style="color:var(--f2)">成長 {{ v.flower.progress }}% · 花しずく {{ v.flower.drops }}個 · 24日連続</small>
											<button type="button" :style="`display:flex;align-items:center;justify-content:center;gap:8px;min-width:220px;min-height:48px;margin-top:10px;padding:0 18px;border:0;border-radius:999px;background:${v.flower.btnBg};color:${v.flower.btnFg};font:inherit;font-weight:800;cursor:pointer`" @click="v.water"><i class="ti ti-droplet"></i>{{ v.flower.label }}</button>
										</div>
									</template>
								</div>
								<template v-if="v.taskHome">
									<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;overflow:hidden;margin-top:16px;border:1px solid var(--rule);border-radius:min(var(--cr),28px);background:var(--rule)">
										<template v-for="(stt, sttIndex) in v.stats" :key="sttIndex"><div style="padding:14px 16px;background:var(--sf)"><span style="display:block;font-family:var(--fh);color:var(--f2);font-size:11px;font-weight:800;letter-spacing:.06em">{{ stt.label }}</span><span style="display:flex;align-items:baseline;gap:5px;margin-top:5px"><strong style="font-size:24px;font-variant-numeric:tabular-nums">{{ stt.value }}</strong>{{ stt.unit }}</span></div></template>
									</div>
								</template>
							</div>
							<template v-if="v.taskHome">
								<aside :style="`width:${v.m.sideW};flex:none;display:flex;flex-direction:column;gap:12px`">
									<section style="padding:14px;border:1px solid var(--rule);border-radius:var(--cr);background:var(--sf);box-shadow:var(--sh)"><h2 style="margin:0;padding-bottom:12px;font-family:var(--fh);font-size:12px;font-weight:800;letter-spacing:.08em">きろく</h2><div style="display:flex;justify-content:space-between;gap:4px"><template v-for="(wd, wdIndex) in v.week" :key="wdIndex"><span :style="`flex:1;min-height:44px;display:flex;align-items:center;flex-direction:column;gap:6px;padding:4px 0;border-radius:12px;background:${wd.bg};color:var(--ai);font-size:12px`"><span>{{ wd.label }}</span><i :class="wd.icon" style="font-size:18px"></i></span></template></div></section>
									<section style="padding:14px;border:1px solid var(--rule);border-radius:var(--cr);background:var(--sf);box-shadow:var(--sh)">
										<h3 style="margin:0 0 4px;font-family:var(--fh);font-size:12px;font-weight:800;letter-spacing:.08em">ToDo</h3>
										<template v-for="(td, tdIndex) in v.todos" :key="tdIndex"><button type="button" style="width:100%;display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 0;border:0;border-bottom:1px solid var(--rule);background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer" @click="td.toggle"><i :class="td.icon" :style="`font-size:19px;color:${td.iconColor}`"></i><span :style="`flex:1;text-decoration:${td.deco};opacity:${td.op}`">{{ td.text }}</span></button></template>
									</section>
								</aside>
							</template>
						</div>
					</template>

					<template v-if="v.isHatady">
						<div data-preview-hatady style="display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:14px">
							<template v-if="v.hy.home">
								<section :style="`grid-column:${v.m.s8};padding:18px 20px;border-radius:24px;background:var(--faint)`">
									<header style="display:flex;align-items:center;justify-content:space-between;min-height:44px;margin-top:-7px"><h2 style="display:flex;align-items:center;gap:8px;margin:0;font-size:15px"><i class="ti ti-sparkles"></i>おすすめ</h2><button type="button" aria-label="次のおすすめ" style="display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:999px;background:transparent;color:inherit;font-size:20px;cursor:pointer" @click="v.nextRec"><i class="ti ti-refresh"></i></button></header>
									<div style="display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:150px;padding:5px">
										<span style="display:flex;flex-direction:column;gap:6px;min-width:0"><small style="color:var(--f2)">{{ v.rec.reason }}</small><h3 :style="`margin:0;font-family:'HkHead',sans-serif;font-size:${v.m.recTitle};line-height:1.3`">{{ v.rec.title }}</h3><p style="margin:0;color:var(--f2)">{{ v.rec.desc }}</p><span style="display:flex;align-items:center;gap:8px;margin-top:10px;color:var(--ai);font-weight:700">公開コレクションをひらく<i class="ti ti-arrow-right"></i></span></span>
										<span :style="`flex:none;display:flex;flex-direction:column;justify-content:flex-end;width:92px;height:130px;padding:10px;border-radius:6px 12px 12px 6px;background:${v.rec.color};box-shadow:inset 6px 0 0 rgba(0,0,0,.12),0 14px 24px -16px rgba(0,0,0,.5);color:#fff;font-family:'HkHead',sans-serif;font-size:13px;line-height:1.35`">{{ v.rec.title }}</span>
									</div>
								</section>
							</template>
							<template v-if="v.hy.home">
								<section :style="`grid-column:${v.m.s4};display:flex;flex-direction:column;padding:18px 20px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)`">
									<h2 style="display:flex;align-items:center;gap:8px;margin:0;font-size:15px"><i class="ti ti-notebook"></i>最近30日</h2>
									<div style="display:flex;align-items:baseline;gap:4px;margin:10px 0"><strong style="font-size:40px;line-height:1;font-variant-numeric:tabular-nums">{{ v.hy.days }}</strong><small style="color:var(--f2)">日 記録しました</small></div>
									<div style="flex:1;display:flex;align-items:flex-end;justify-content:space-between;gap:8px;min-height:84px"><template v-for="(br, brIndex) in v.bars" :key="brIndex"><div style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px"><i :style="`display:block;width:100%;max-width:22px;height:${br.h};border-radius:8px;background:${br.bg};transition:height 400ms ease`"></i><small style="color:var(--f2);font-size:11px">{{ br.label }}</small></div></template></div>
									<small style="display:flex;align-items:center;gap:6px;margin-top:10px;color:var(--f2)"><i class="ti ti-clock"></i>{{ v.hy.total }}</small>
								</section>
							</template>
							<template v-if="v.hy.showRecords">
								<section :style="`grid-column:${v.hy.recCol};padding:18px 20px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)`">
									<header style="display:flex;align-items:center;justify-content:space-between;min-height:44px;margin-top:-7px"><h2 style="display:flex;align-items:center;gap:8px;margin:0;font-size:15px"><i class="ti ti-notebook"></i>{{ v.hy.recTitle }}</h2><button type="button" style="display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:0;border-radius:999px;background:var(--ac);color:var(--oa);font:inherit;font-size:13px;font-weight:800;cursor:pointer" @click="v.addRecord"><i class="ti ti-plus"></i>記録する</button></header>
									<template v-for="(r, rIndex) in v.hyRows" :key="rIndex"><div style="display:flex;align-items:center;gap:10px;min-height:55px;padding:7px 0;border-top:1px solid var(--rule)"><i :class="r.icon" style="display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:12px;background:var(--faint);color:var(--ai);font-size:19px"></i><span style="flex:1;min-width:0;display:flex;flex-direction:column"><strong>{{ r.title }}</strong><small style="color:var(--f2)">{{ r.tags }}</small></span><small style="color:var(--f2);font-variant-numeric:tabular-nums">{{ r.min }}分</small></div></template>
								</section>
							</template>
							<template v-if="v.hy.showBooks">
								<section :style="`grid-column:${v.hy.bookCol};padding:18px 20px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)`">
									<h2 style="display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:15px"><i class="ti ti-books"></i>コレクション</h2>
									<div :style="`display:flex;flex-wrap:${v.hy.bookWrap};gap:12px;overflow:hidden;padding:8px 0 4px`"><template v-for="(b, bIndex) in v.hyBooks" :key="bIndex"><div style="flex:none;width:78px;display:flex;flex-direction:column;gap:6px"><span :style="`display:flex;align-items:flex-end;height:108px;padding:8px;border-radius:5px 10px 10px 5px;background:${b.color};box-shadow:inset 5px 0 0 rgba(0,0,0,.12);color:#fff;font-family:'HkHead',sans-serif;font-size:11px;line-height:1.3`">{{ b.title }}</span><small style="color:var(--f2);font-size:11px">{{ b.status }}</small></div></template></div>
								</section>
							</template>
							<template v-if="v.hy.home">
								<section style="grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;gap:8px 18px;padding:14px 20px;border-radius:24px;background:color-mix(in srgb,var(--a2) 22%,var(--sf))">
									<h2 style="display:flex;align-items:center;gap:8px;margin:0;font-size:15px"><i class="ti ti-users"></i>みんなの記録</h2>
									<span style="display:flex;align-items:baseline;gap:4px"><strong style="font-size:28px;line-height:1">3</strong><small style="color:var(--f2)">人が今日記録しました</small></span>
									<span style="display:flex"><span style="display:grid;place-items:center;width:32px;height:32px;border-radius:999px;background:#f6cf4a;color:#1d1b1f;font-size:13px;font-weight:700">こ</span><span style="display:grid;place-items:center;width:32px;height:32px;margin-left:-8px;border-radius:999px;background:#9fdcc4;color:#1d1b1f;font-size:13px;font-weight:700">な</span><span style="display:grid;place-items:center;width:32px;height:32px;margin-left:-8px;border-radius:999px;background:#b9d7f2;color:#1d1b1f;font-size:13px;font-weight:700">あ</span></span>
								</section>
							</template>
							<template v-if="v.hy.profile">
								<section style="grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;gap:16px 28px;padding:20px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
									<span style="display:grid;place-items:center;width:64px;height:64px;border-radius:999px;background:var(--faint);color:var(--ai);font-size:30px"><i class="ti ti-user"></i></span>
									<span style="display:flex;flex-direction:column"><strong style="font-size:17px">ゲスト</strong><small style="color:var(--f2)">ログインすると、あなたの記録がここに並びます</small></span>
									<span style="margin-left:auto;display:flex;gap:24px"><span style="display:flex;flex-direction:column"><small style="color:var(--f2)">記録した日</small><strong style="font-size:22px">{{ v.hy.days }}</strong></span><span style="display:flex;flex-direction:column"><small style="color:var(--f2)">コレクション</small><strong style="font-size:22px">5</strong></span></span>
								</section>
							</template>
						</div>
					</template>

					<template v-if="v.isHatafeed">
						<div style="display:flex;flex-direction:column;gap:14px">
							<template v-if="v.feed.home">
								<div :style="`display:grid;grid-template-columns:repeat(${v.m.feedCols},minmax(0,1fr));gap:14px`">
									<section style="display:flex;flex-direction:column;gap:6px;padding:16px 18px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
										<h2 style="display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:15px"><i class="ti ti-route"></i>近々の修正・改善予定</h2>
										<template v-for="(pl, plIndex) in v.plans" :key="plIndex"><div style="display:flex;align-items:flex-start;gap:10px;padding:8px 0"><i :class="pl.icon" style="display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:999px;background:var(--faint);color:var(--ai);font-size:16px"></i><span style="display:flex;flex-direction:column"><strong>{{ pl.title }}</strong><small style="color:var(--f2)">{{ pl.status }} · #{{ pl.no }}</small></span></div></template>
										<button type="button" style="margin-top:auto;display:flex;align-items:center;gap:8px;min-height:40px;padding:0;border:0;background:transparent;color:var(--ai);font:inherit;font-size:13px;cursor:pointer" @click="v.goRoadmap"><i class="ti ti-arrow-right"></i>すべての予定</button>
									</section>
									<section style="display:flex;flex-direction:column;gap:6px;padding:16px 18px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
										<h2 style="display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:15px"><i class="ti ti-mood-smile"></i>あなたの絵文字申請</h2>
										<template v-for="(er, erIndex) in v.emojiReqs" :key="erIndex"><div style="display:flex;align-items:center;gap:10px;padding:6px 0"><span style="display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:12px;background:var(--faint);color:var(--ai);font-size:20px"><i :class="er.icon"></i></span><span style="display:flex;flex-direction:column;min-width:0"><strong>:{{ er.name }}:</strong><small style="display:flex;align-items:center;gap:4px;color:var(--f2)"><i :class="er.stIcon"></i>{{ er.status }}</small></span></div></template>
										<div style="display:flex;align-items:center;gap:10px;margin-top:auto;font-size:12px;color:var(--f2)"><span style="flex:1;height:6px;border-radius:999px;background:var(--faint)"><span style="display:block;width:60%;height:6px;border-radius:999px;background:var(--ac)"></span></span>残り 3 / 5</div>
									</section>
									<section style="display:flex;flex-direction:column;gap:6px;padding:16px 18px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
										<h2 style="display:flex;align-items:center;gap:8px;margin:0 0 4px;font-size:15px"><i class="ti ti-message-circle"></i>最近の動き</h2>
										<template v-for="(ac, acIndex) in v.activity" :key="acIndex"><div style="display:flex;align-items:flex-start;gap:10px;padding:6px 0"><span :style="`display:grid;place-items:center;flex:none;width:26px;height:26px;border-radius:999px;background:${ac.color};color:#1d1b1f;font-size:12px;font-weight:700`">{{ ac.initial }}</span><span style="display:flex;flex-direction:column;min-width:0"><span><strong>{{ ac.user }}</strong>{{ ac.verb }}</span><small style="color:var(--f2)">{{ ac.label }}</small></span></div></template>
									</section>
								</div>
							</template>
							<template v-if="v.feed.showList">
								<section style="padding:16px 18px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
									<header style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px"><h2 style="display:flex;align-items:baseline;gap:8px;margin:0;font-size:16px">イシュー<small style="color:var(--f2);font-weight:400">{{ v.issueCount }}</small></h2><template v-if="v.feed.home"><button type="button" style="display:flex;align-items:center;gap:8px;min-height:44px;padding:0;border:0;background:transparent;color:var(--ai);font:inherit;font-size:13px;cursor:pointer" @click="v.goIssues"><i class="ti ti-arrow-right"></i>一覧を見る</button></template></header>
									<div style="overflow:hidden;border:1px solid var(--rule);border-radius:18px">
										<template v-for="(is, isIndex) in v.issues" :key="isIndex">
											<div :style="`display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:${is.bt};opacity:${is.op}`">
												<i :class="is.icon" :style="`flex:none;font-size:19px;color:${is.iconColor}`"></i>
												<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px"><strong>{{ is.title }}</strong><span style="padding:1px 8px;border-radius:999px;background:var(--faint);color:var(--ai);font-size:11px;font-weight:700">{{ is.cat }}</span></div><small style="color:var(--f2)">#{{ is.no }} ・ {{ is.author }} ・ {{ is.status }}</small></div>
												<button type="button" :aria-pressed="is.agreed" aria-label="賛成" :style="`flex:none;display:inline-flex;align-items:center;gap:5px;min-width:56px;min-height:40px;justify-content:center;padding:0 10px;border:0;border-radius:999px;background:${is.agreeBg};color:${is.agreeFg};font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background-color 200ms ease`" @click="is.agreeToggle"><i :class="is.heart"></i>{{ is.agree }}</button>
											</div>
										</template>
									</div>
								</section>
							</template>
							<template v-if="v.feed.roadmap">
								<div :style="`display:grid;grid-template-columns:repeat(${v.m.feedCols},minmax(0,1fr));gap:14px`">
									<template v-for="(col, colIndex) in v.roadmap" :key="colIndex">
										<section style="display:flex;flex-direction:column;gap:8px;padding:16px 18px;border:1px solid var(--rule);border-radius:24px;background:var(--sf)">
											<h2 style="display:flex;align-items:center;gap:8px;margin:0;font-size:15px"><i :class="col.icon" style="color:var(--ai)"></i>{{ col.label }}</h2>
											<template v-for="(it, itIndex) in col.items" :key="itIndex"><div style="padding:10px 12px;border-radius:14px;background:var(--faint)"><strong style="display:block">{{ it.title }}</strong><small style="color:var(--f2)">#{{ it.no }} ・ {{ it.cat }}</small></div></template>
										</section>
									</template>
								</div>
							</template>
						</div>
					</template>
				</div>

				<template v-if="v.narrow">
					<nav class="previewMobileNav" :data-home="v.isHome" :style="`position:${v.isHome ? 'relative' : 'absolute'};left:${v.isHome ? 'auto' : '12px'};right:${v.isHome ? 'auto' : '12px'};bottom:${v.isHome ? 'auto' : '12px'};margin:${v.isHome ? '8px 12px 10px' : '0'};flex:none;display:flex;align-items:center;justify-content:space-around;gap:4px;padding:5px;border:1px solid var(--rule);border-radius:min(var(--kr),30px);background:var(--sf);box-shadow:var(--sh)`">
						<template v-for="(bn, bnIndex) in v.bottomNav" :key="bnIndex"><button type="button" :aria-label="bn.label" :aria-pressed="bn.on" :style="`flex:1;display:grid;place-items:center;min-height:48px;padding:0;border:0;border-radius:min(var(--kr),999px);background:${bn.bg};color:${bn.fg};font-size:22px;cursor:pointer;transition:background-color 260ms cubic-bezier(.22,1,.36,1)`" @click="bn.pick"><template v-if="bn.isApp"><HataAppLogo bare :app="bn.mark" :size="v.isHome || bn.on ? 28 : 32"/><span v-if="v.isHome || bn.on" class="previewDockLabel"><template v-if="bn.mark === 'hatagoes'">ホーム</template><HataAppWordmark v-else :app="bn.mark" inheritColor/></span></template><template v-if="bn.isPlus"><span style="display:grid;place-items:center;width:40px;height:40px;border-radius:999px;background:var(--ac);color:var(--oa)"><i class="ti ti-plus"></i></span></template></button></template>
					</nav>
				</template>
			</div>
		</div>
	</div>

	<ul class="previewFeatures">
		<template v-for="(f, fIndex) in v.c.feats" :key="fIndex">
			<li>
				<i :class="f.icon" class="previewFeatureIcon"></i>
				<span class="previewFeatureCopy"><strong>{{ f.title }}</strong><span>{{ f.body }}</span></span>
			</li>
		</template>
	</ul>
</div>
</template>

<script lang="ts" setup>
import WelcomeAppMark from './WelcomeAppMark.vue';
import WelcomeGoesHome from './WelcomeGoesHome.vue';
import HataAppLogo from '@/components/HataAppLogo.vue';
import HataAppWordmark from '@/components/HataAppWordmark.vue';
import { useWelcomeAppPreview } from './welcome-app-page.js';
import type { WelcomeAppId } from './welcome-app-page.js';

const props = withDefaults(defineProps<{
	app: WelcomeAppId;
	lang: 'ja' | 'en';
	dark: boolean;
	active: boolean;
	motion?: boolean;
}>(), { motion: true });
const emit = defineEmits<{
	back: [];
	app: [app: WelcomeAppId];
}>();
const { model: v, root, heading, mockWrap, previewFrame, scroller } = useWelcomeAppPreview(props, () => emit('back'));
</script>

<style lang="scss" src="../../components/hatask/hatask-themes.scss"></style>

<style scoped>
.previewPalette {
	--faint: color-mix(in srgb, var(--fg) 7%, var(--sf));
	flex: 1;
	min-height: 0;
	overflow: hidden;
	background: var(--bg-image, none), var(--bg);
	color: var(--fg);
	border-radius: 20px;
	box-shadow: 0 0 0 1px var(--hk-divider), 0 30px 60px -36px var(--hk-shadow);
}
.previewPalette[data-home="true"] {
	--sf: var(--surface);
	--f2: var(--fg-2);
	--ac: var(--accent);
	--ai: var(--accent-ink, var(--accent));
	--oa: var(--on-accent);
	--a2: var(--accent2);
	--cr: var(--card-radius);
	--kr: var(--case-radius);
	--sh: var(--shadow);
	--fh: var(--htk-font-head, 'HkHead', sans-serif);
}
/* HataGoes owns its Akatsuki palette; Hatask's independent preview stays unchanged. */
.previewPalette[data-home="true"][data-hatask-theme="akatsuki"] {
	--bg: #fff3ec; --bg-image: linear-gradient(135deg, #ffede2, #f4effc);
	--surface: #fffaf7; --fg: #2b1f2c; --rule: #ead8df;
	--accent: #b02e56; --accent-ink: #b02e56; --fg-2: #66525d; --fg-3: #806c75;
	--on-accent: #fff; --card-radius: 24px; --case-radius: 999px; --control-radius: 999px;
	--shadow: 0 20px 40px -28px #5a32468c;
}
.previewPalette[data-home="true"][data-hatask-theme="akatsuki"][data-hatask-mode="dark"] {
	--bg: #211825; --bg-image: linear-gradient(135deg, #35212c, #211825);
	--surface: #302035; --fg: #f6ecf3; --fg-2: #d8c0d0; --fg-3: #bda3b4;
	--rule: #654052; --accent: #ff7fa3; --accent-ink: #ff7fa3; --on-accent: #211825;
}
.previewShellHeader[data-home="true"][data-tablet="true"] > nav { grid-column: 1 / -1; grid-row: 2; justify-self: center; }
.previewShellHeader[data-home="true"][data-tablet="true"] > div:last-child { grid-column: 2; grid-row: 1; }
.previewShellHeader[data-home="true"][data-narrow="true"] > div:first-child { gap: 2px !important; }
.previewShellHeader[data-home="true"][data-narrow="true"] > div:first-child > button:first-child,
.previewShellHeader[data-home="true"][data-narrow="true"] > div:last-child > :is(button, span) { width: 32px !important; min-width: 32px; }
.previewMobileNav > button { display: flex !important; flex-direction: column; justify-content: center; gap: 3px; padding: 8px 2px !important; min-height: 46px !important; }
.previewMobileNav > button[aria-label="作成"] { flex: 0 0 48px !important; }
.previewDockLabel { font-size: 10px; line-height: 1.2; }
.preview-state-0:hover{background:var(--hk-accentBg) !important;}
.welcomeAppPreview {
	container: welcome-app-preview / inline-size;
	display: grid;
	grid-template-rows: auto auto minmax(16rem, 1fr) auto;
	gap: 10px;
	width: 100%;
	height: 100%;
	min-height: 0;
	min-width: 0;
	max-width: 1180px;
	margin: 0 auto;
	color: var(--hk-fg);
}
.previewStage {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	min-height: 0;
}
.previewFeatures {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 0 20px;
	margin: 0;
	padding: 0;
	list-style: none;
}
.previewFeatures > li {
	display: grid;
	grid-template-columns: 32px minmax(0, 1fr);
	align-content: start;
	align-items: start;
	gap: 6px 8px;
	padding: 6px 0;
	border-top: 1px solid var(--hk-divider);
}
.previewFeatureIcon {
	display: grid;
	place-items: center;
	width: 32px;
	height: 32px;
	border-radius: 10px;
	background: var(--hk-accentBg);
	color: var(--hk-accentInk);
	font-size: 20px;
}
.previewFeatureCopy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.previewFeatureCopy > strong { color: var(--hk-fgStrong); }
.previewFeatureCopy > span { font-size: .86rem; line-height: 1.5; word-break: auto-phrase; line-break: strict; }
@container welcome-app-preview (max-width: 850px) {
	.previewFeatures { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; }
	.previewFeatures > li { align-items: center; }
	.previewFeatureCopy { display: contents; }
	.previewFeatureCopy > span { grid-column: 1 / -1; }
}
.previewTitle[data-title-motion="wipe"] {
	overflow: hidden;
	padding-bottom: .12em;
}
.previewTitleSegment {
	display: inline-block;
	max-width: 100%;
}
.previewTitleChar {
	display: inline-block;
	white-space: pre;
	transform-origin: center bottom;
}
.welcomeAppPreview :deep(*) {
	box-sizing: border-box;
}
.welcomeAppPreview button:focus-visible {
	outline: 2px solid var(--hk-accentInk);
	outline-offset: 3px;
}
.welcomeAppPreview[data-motion="false"] :deep(*) {
	animation: none !important;
	transition: none !important;
}
</style>
