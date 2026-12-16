<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: マスコット機能の設定UI(P3 段階2 / UI改善版)。
  - 未同意なら同意ダイアログ
  - 同意済みなら プレビュー + キャラ + 立ち絵 + 文言(表情をサムネで紐付け) を編集
  - 通常の保存はドライブ参照、書き出しは画像同梱。hata/mascot/update でサーバー検証
-->
<template>
<!-- 旗鯖fork: 設定画面の右ペインへ埋め込むときは、窓そのものを枠なしへ差し替える。
     ⚠️窓は position: fixed の重ね表示なので、CSSでペインの中へは収められない。
     ⚠️受け口(#header / 本体 / close())は同じ形なので、中身には手を触れない。 -->
<component :is="embedded ? SettingsEmbeddedWindow : MkModalWindow"
	ref="dialog"
	:width="1240"
	:height="800"
	:withOkButton="consented && canUseMascot"
	:okButtonDisabled="saving || transferBusy || !canSave"
	@ok="save"
	@close="dialog?.close()"
	@closed="emit('closed')"
>
	<template #header>
		<span :class="$style.headerInner">
			<span>{{ copy.settingsTitle }}</span>
			<MkButton v-if="canUseMascot" :class="$style.termsBtn" :disabled="loading || loadFailed" rounded small @click="termsOpen = true"><i class="ti ti-file-text"></i> {{ copy.termsButton }}</MkButton>
		</span>
	</template>

	<!-- 旗鯖fork(マスコットの吹き出し調整窓): data-fill = 窓(MkModalWindow)の中。広い画面で3列を窓の高さにそろえる -->
	<div :class="$style.root" :data-fill="!embedded">
		<div v-if="loading" :class="$style.loading">{{ copy.loading }}</div>

		<!-- 旗鯖fork: マスコット機能がロールで許可されていないユーザー向けの案内。設定内容は一切出さない。 -->
		<div v-else-if="!canUseMascot" :class="$style.consent">
			<div :class="$style.consentIcon"><i class="ti ti-lock"></i></div>
			<div :class="$style.consentTitle">{{ copy.unavailableTitle }}</div>
			<div :class="$style.consentBody">
				<p>{{ copy.unavailableBody }}</p>
			</div>
		</div>

		<div v-else-if="loadFailed" :class="$style.consent" role="alert">
			<span>{{ copy.fetchFailed }}</span>
			<MkButton @click="loadSettings">{{ i18n.ts.retry }}</MkButton>
		</div>

		<!-- 未同意: 同意ダイアログ -->
		<div v-else-if="!consented" :class="$style.consent">
			<div :class="$style.consentIcon"><i class="ti ti-mood-smile"></i></div>
			<div :class="$style.consentTitle">{{ copy.consentTitle }}</div>
			<div :class="$style.consentBody">
				<p>{{ copy.consentBody }}</p>
				<ul>
					<li v-for="(t, i) in terms" :key="i">{{ t }}</li>
				</ul>
			</div>
			<div :class="$style.consentBtns">
				<MkButton @click="dialog?.close()">{{ copy.decline }}</MkButton>
				<MkButton primary gradate @click="agree">{{ copy.agree }}</MkButton>
			</div>
		</div>

		<!-- 同意済み: 編集UI -->
		<template v-else>
			<!-- 旗鯖fork: 保存をブロックしている設定ミスの一覧。解消すると保存ボタンが押せるようになる。 -->
			<div v-if="validationErrors.length > 0" :class="$style.validationCard">
				<div :class="$style.validationHead"><i class="ti ti-alert-triangle"></i> {{ copy.validationSummary }}</div>
				<ul :class="$style.validationList">
					<li v-for="(err, i) in validationErrors" :key="i">{{ err }}</li>
				</ul>
			</div>
			<p v-if="transferBusy" role="status" aria-live="polite">{{ transferAction === 'export' ? copy.exporting : copy.importing }}</p>
			<div :class="$style.layout" :inert="transferBusy">
				<div :class="$style.colCharacters">
					<div v-if="activeChar" :class="$style.card">
						<div :class="$style.label">{{ copy.name }}</div>
						<input :class="$style.inp" :value="activeChar.name" maxlength="30" :placeholder="copy.namePlaceholder" @input="onName($event)"/>
						<button v-if="characters.length > 0" :class="$style.delBtn" @click="removeCharacter(activeCharIdx)"><i class="ti ti-trash"></i> {{ copy.deleteCharacter }}</button>
					</div>
					<div :class="$style.card">
						<div :class="$style.cardHead">
							<span :class="$style.label">{{ copy.characters }}</span>
							<span :class="$style.count">{{ characters.length }} / {{ limits.maxCharacters }}</span>
						</div>
						<div :class="$style.charTabs">
							<button v-for="(c,ci) in characters" :key="c.id" :class="[$style.charTab, activeCharIdx===ci && $style.charTabOn]" @click="selectChar(ci)">
								<img v-if="c.expressions[0]" :src="c.expressions[0].url" :class="$style.charTabThumb"/>
								<i v-else class="ti ti-user" :class="$style.charTabThumbIcon"></i>
								<span>{{ c.name || copy.unnamedParenthesized }}</span>
							</button>
							<button v-if="characters.length < limits.maxCharacters" :class="$style.charAdd" @click="addCharacter"><i class="ti ti-plus"></i> {{ copy.add }}</button>
						</div>
						<div :class="$style.ioRow">
							<button :class="$style.ioBtn" :disabled="!activeChar || transferBusy" @click="exportActiveCharacter"><i class="ti ti-download"></i> {{ copy.exportCharacter }}</button>
							<button :class="$style.ioBtn" :disabled="transferBusy || characters.length >= limits.maxCharacters" @click="importCharacterFromFile"><i class="ti ti-upload"></i> {{ copy.importFile }}</button>
						</div>
						<p :class="$style.ioDesc">
							{{ copy.ioDescription1 }}<br>
							{{ copy.ioDescription2 }}<br>
							{{ copy.ioDescription3 }}
						</p>
					</div>
				</div>
			<!-- ===== プレビュー(吹き出し位置をドラッグで調整) ===== -->
			<div :class="[$style.preview, $style.colPreview]">
				<!-- 旗鯖fork(マスコットの吹き出し調整窓): 「大きく開いて調整」の間だけ、プレビューと操作を丸ごと body 直下の大きな窓へ移す。
				     ⚠️Teleport の disabled 切替なので作り直さない(ドラッグ・目の追従・大きさの監視はそのまま動く)。
				     閉じている間の包みは display: contents で、今の並びを変えない。 -->
				<Teleport to="body" :disabled="!bubbleAdjustOpen">
				<div
					:class="bubbleAdjustOpen ? $style.adjustOverlay : $style.adjustInline"
					:style="bubbleAdjustOpen ? { zIndex: bubbleAdjustZ } : undefined"
					:role="bubbleAdjustOpen ? 'dialog' : undefined"
					:aria-modal="bubbleAdjustOpen ? 'true' : undefined"
					:aria-label="bubbleAdjustOpen ? copy.bubbleAdjustTitle : undefined"
					:data-bubble-adjust-window="bubbleAdjustOpen ? '' : undefined"
				>
				<div :class="bubbleAdjustOpen ? $style.adjustPanel : $style.adjustInline">
				<div v-if="bubbleAdjustOpen" :class="$style.adjustHead">
					<div :class="$style.adjustTitleWrap">
						<div :class="$style.adjustTitle"><i class="ti ti-arrows-move"></i> {{ copy.bubbleAdjustTitle }}</div>
						<div :class="$style.adjustHint">{{ copy.bubbleAdjustHint }}</div>
					</div>
					<div :class="$style.adjustActions">
						<button type="button" :class="$style.adjustCancel" data-bubble-adjust-cancel @click="cancelBubbleAdjust">{{ copy.bubbleAdjustCancel }}</button>
						<button type="button" :class="$style.adjustDone" data-bubble-adjust-done @click="finishBubbleAdjust">{{ copy.bubbleAdjustDone }}</button>
					</div>
				</div>
				<div :class="bubbleAdjustOpen ? $style.adjustBody : $style.adjustInline">
				<div ref="previewViewportEl" :class="$style.previewStageWrap">
					<!-- 旗鯖fork(マスコットの瞳の編集を落ち着かせる): プレビューの再生/一時停止(開いたときは止まっている) -->
					<button type="button" :class="$style.previewPauseBtn" data-preview-pause :aria-pressed="previewPaused" :aria-label="previewPaused ? copy.previewPlay : copy.previewPause" :title="previewPaused ? copy.previewPlay : copy.previewPause" @click="previewPaused = !previewPaused"><i :class="previewPaused ? 'ti ti-player-play' : 'ti ti-player-pause'"></i> {{ previewPaused ? copy.previewPlay : copy.previewPause }}</button>
					<div ref="stageWrapEl" :class="$style.previewStage" :style="{ transform: `scale(${previewScale})` }" data-preview-stage :data-preview-playing="String(previewPlaying)">
						<template v-if="previewExpression">
							<img ref="previewImgEl" :src="previewExpression.url" :style="{ '--htk-motion-i': String(previewExpression.motionIntensity ?? 1) }" :class="[$style.previewImg, previewMotionClass, previewPupils.some(p => p.order === 'back') && $style.previewImgOverEye]" :alt="previewExpression.label" draggable="false" @load="measurePreviewArt" />
							<!-- 旗鯖fork(マスコットの瞳を増やす): 瞳ごとに置いた瞳と可動域(瞳のある表情だけ。無い表情の DOM は今のまま)。
							     箱は立ち絵の枠と同じ大きさ・同じ動きで、瞳は箱に対する割合で置く(今までの1枚重ねは大きさ100%・真ん中)。 -->
							<template v-for="layer in pupilLayers" :key="layer">
								<div v-if="previewPupils.some(p => p.order === layer && p.url)" :class="[$style.previewPupil, layer === 'back' && $style.previewPupilBack, previewMotionClass]" :style="{ ...previewArtStyle, '--htk-motion-i': String(previewExpression.motionIntensity ?? 1) }">
									<template v-for="(p, i) in previewPupils" :key="i">
										<div v-if="p.order === layer && p.url" :class="$style.previewPupilItem" :style="previewPupilItemStyle(p, i)" data-mascot-pupil>
											<img :src="p.url" :style="p.flip ? { transform: 'scaleX(-1)' } : undefined" alt="" draggable="false"/>
										</div>
									</template>
								</div>
							</template>
							<!-- 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 瞳そのもの(四角)をつかんで動かす。選んでいる瞳を最後に描く＝重なったら上でつかまれる。
							     可動域の表示を消しても、つかむ所(透明の四角)は残す。 -->
							<svg v-if="previewPupils.length > 0" :class="$style.previewEyeGuide" :style="previewArtStyle" :viewBox="`0 0 ${Math.max(1, previewArtBox.width)} ${Math.max(1, previewArtBox.height)}`" aria-hidden="true">
								<g v-for="guide in pupilGuides" :key="guide.index" :class="guide.index === selectedPupilIndex ? $style.eyeGuideOn : $style.eyeGuideOff">
									<template v-if="eyeGuideShown">
										<rect :x="(guide.pupil.x - guide.pupil.size / 2) * previewArtBox.width" :y="(guide.pupil.y - guide.pupil.size / 2) * previewArtBox.height" :width="guide.pupil.size * previewArtBox.width" :height="guide.pupil.size * previewArtBox.height" :class="$style.eyeGuideBox"/>
										<ellipse :cx="pupilGaze(guide.pupil).cx * previewArtBox.width" :cy="pupilGaze(guide.pupil).cy * previewArtBox.height" :rx="Math.max(0.5, guide.pupil.rangeX * previewArtBox.width)" :ry="Math.max(0.5, guide.pupil.rangeY * previewArtBox.width)" :class="$style.eyeGuideRing"/>
										<path :d="`M${guide.pupil.x * previewArtBox.width - 4} ${guide.pupil.y * previewArtBox.height}h8M${guide.pupil.x * previewArtBox.width} ${guide.pupil.y * previewArtBox.height - 4}v8`" :class="$style.eyeGuideCross"/>
									</template>
									<rect :x="guide.pupil.x * previewArtBox.width - guide.hitW / 2" :y="guide.pupil.y * previewArtBox.height - guide.hitH / 2" :width="guide.hitW" :height="guide.hitH" :class="$style.eyeGuideHit" :data-pupil-handle="guide.index" @pointerdown="onPupilHandlePointerDown(guide.index, $event)"/>
								</g>
							</svg>
							<!-- 吹き出し(ドラッグで位置調整。位置は表情ごとに保存) -->
							<!-- 旗鯖fork(マスコットのパワーアップ): フローティングと同じ MkMascotBubble で描く(形・見た目・動きも同じに見える) -->
							<MkMascotBubble
								:class="draggingBubble && $style.previewBubbleDragging"
								:text="previewReplayHidden ? '' : (previewPhraseText || copy.phrase)"
								:placeholder="!previewPhraseText"
								:shape="previewBubbleShape"
								:tail="bubbleTail"
								:bubbleStyle="activeChar?.bubbleStyle ?? defaultBubbleStyle"
								:animate="previewBubbleAnimate"
								interactive
								:style="bubbleStyle"
								@pointerdown="onBubblePointerDown"
							>
								<span :class="$style.bubbleGrip" :title="copy.dragPositionTitle"><i class="ti ti-arrows-move"></i></span>
							</MkMascotBubble>
							<!-- ？小吹き出し(疑問トグルON時。ドラッグで位置調整) -->
							<div
								v-if="previewExpression.questionEnabled"
								:class="[$style.qBubble, draggingQBubble && $style.previewBubbleDragging]"
								:data-tail="qTail"
								:style="qBubbleStyle"
								@pointerdown="onQBubblePointerDown"
							><span :class="$style.qMark">?</span><span :class="$style.bubbleGrip" :title="copy.dragPositionTitle"><i class="ti ti-arrows-move"></i></span></div>
							<!-- ！小吹き出し(通知用プレビュー時、exclaimEnabled) -->
							<div
								v-if="(notifyPreviewMode || notify2PreviewMode) && previewExpression.exclaimEnabled"
								:class="[$style.qBubble, draggingEBubble && $style.previewBubbleDragging]"
								:data-tail="eTail"
								:style="eBubbleStyle"
								@pointerdown="onEBubblePointerDown"
							><span :class="$style.qMark">!</span><span :class="$style.bubbleGrip" :title="copy.dragPositionTitle"><i class="ti ti-arrows-move"></i></span></div>
						</template>
						<div v-else :class="$style.previewEmpty">
							<i class="ti ti-photo"></i>
							<span>{{ copy.previewEmpty }}</span>
						</div>
					</div>
				</div>
				<button v-if="!bubbleAdjustOpen && previewExpression" type="button" :class="$style.adjustOpenBtn" data-bubble-adjust-open @click="openBubbleAdjust"><i class="ti ti-arrows-maximize"></i> {{ copy.bubbleAdjustOpen }}</button>
				<div :class="$style.previewMeta">
					<div v-if="showName && activeChar?.name" :class="$style.previewName">{{ activeChar.name }}</div>
					<div v-if="previewExpression" :class="$style.previewHint">{{ copyx.previewHint({ label: previewExpression.label || copy.unnamed }) }}</div>
					<div v-if="previewExpression" :class="$style.bubbleControls">
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.bubblePosition }}</span>
							<div :class="$style.tailToggle" role="group" :aria-label="copy.bubblePosition">
								<button type="button" :class="$style.tailBtn" data-bubble-position="top" :data-active="(previewExpression.bubbleY ?? 0.1) < 0.5" :aria-pressed="(previewExpression.bubbleY ?? 0.1) < 0.5" @click="setBubblePosition('top')">{{ copy.top }}</button>
								<button type="button" :class="$style.tailBtn" data-bubble-position="bottom" :data-active="(previewExpression.bubbleY ?? 0.1) >= 0.5" :aria-pressed="(previewExpression.bubbleY ?? 0.1) >= 0.5" @click="setBubblePosition('bottom')">{{ copy.bottom }}</button>
							</div>
						</div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.bubbleSize }}</span>
							<input type="range" min="0.6" max="1.6" step="0.05" :value="previewExpression.bubbleScale ?? 1" @input="setBubbleScale($event)" :class="$style.bubbleRange" />
						</div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.tailDirection }}</span>
							<div :class="$style.tailToggle" role="group" :aria-label="copy.tailDirection">
								<button v-for="option in tailOptions" :key="option.value" type="button" :class="$style.tailBtn" :data-active="bubbleTail === option.value" :aria-pressed="bubbleTail === option.value" @click="setBubbleTail(option.value)">{{ option.label }}</button>
							</div>
						</div>
						<!-- 旗鯖fork(マスコットのパワーアップ): 吹き出しの形(表情ごと) -->
						<div :class="$style.bubbleCtrlRow" style="align-items:flex-start">
							<span :class="$style.bubbleCtrlLabel" style="padding-top:6px">{{ copy.bubbleShape }}</span>
							<div :class="$style.shapePick" role="group" :aria-label="copy.bubbleShape">
								<button v-for="option in shapeOptions" :key="option.value" type="button" :class="$style.shapeBtn" :data-bubble-shape="option.value" :aria-pressed="previewBubbleShape === option.value" @click="setBubbleShape(option.value)">
									<svg viewBox="-16 -14 76 50" aria-hidden="true"><g :class="$style.shapeIcon"><path :d="option.body"/><path :d="option.tail"/></g></svg>
									<span>{{ option.label }}</span>
								</button>
							</div>
						</div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel"></span>
							<button type="button" :class="$style.textBtn" data-apply-shape-all @click="applyShapeToAll">{{ copy.applyShapeToAll }}</button>
						</div>
						<div :class="$style.qDivider"></div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.questionBubble }}</span>
							<button :class="[$style.sw, previewExpression.questionEnabled && $style.swOn]" @click="toggleQuestion"></button>
						</div>
						<template v-if="previewExpression.questionEnabled">
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.questionSize }}</span>
								<input type="range" min="0.6" max="1.6" step="0.05" :value="previewExpression.qBubbleScale ?? 1" @input="setQBubbleScale($event)" :class="$style.bubbleRange" />
							</div>
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.questionTail }}</span>
								<div :class="$style.tailToggle" role="group" :aria-label="copy.questionTail">
									<button v-for="option in tailOptions" :key="option.value" type="button" :class="$style.tailBtn" :data-active="qTail === option.value" :aria-pressed="qTail === option.value" @click="setQBubbleTail(option.value)">{{ option.label }}</button>
								</div>
							</div>
							<div :class="$style.qHint">{{ copy.questionDragHint }}</div>
						</template>
						<!-- 旗鯖fork(マスコットのパワーアップ): 目の追従(通常の表情だけ。専用表情は正面のまま) -->
						<template v-if="previewIsExpression">
							<div :class="$style.qDivider"></div>
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.eyeFollow }}</span>
								<button :class="[$style.sw, previewPupils.length > 0 && $style.swOn]" data-eye-toggle :aria-pressed="previewPupils.length > 0" :aria-label="copy.eyeFollow" @click="toggleEye"></button>
							</div>
							<template v-if="selectedPupil">
								<!-- 旗鯖fork(マスコットの瞳を増やす): 瞳の一覧(選んだ瞳の値を下の操作で変える)と、コピー・追加・削除 -->
								<div :class="$style.bubbleCtrlRow" style="align-items:flex-start">
									<span :class="$style.bubbleCtrlLabel" style="padding-top:4px">{{ copy.pupilList }}</span>
									<div :class="$style.pupilTabs" role="group" :aria-label="copy.pupilList">
										<button v-for="(p, i) in previewPupils" :key="i" type="button" :class="$style.pupilTab" data-pupil-tab :aria-pressed="i === selectedPupilIndex" @click="selectedPupilIdx = i">
											<span :class="$style.pupilTabThumb"><img v-if="p.url" :src="p.url" :style="p.flip ? { transform: 'scaleX(-1)' } : undefined" alt=""/></span>
											{{ copyx.pupilNumber({ n: i + 1 }) }}
										</button>
									</div>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel"></span>
									<div :class="$style.pupilActions">
										<button type="button" :class="$style.tailBtn" data-pupil-copy="plain" :disabled="previewPupils.length >= maxPupils" @click="copySelectedPupil(false)"><i class="ti ti-copy"></i> {{ copy.pupilCopyPlain }}</button>
										<button type="button" :class="$style.tailBtn" data-pupil-copy="mirror" :disabled="previewPupils.length >= maxPupils" @click="copySelectedPupil(true)"><i class="ti ti-flip-vertical"></i> {{ copy.pupilCopyMirror }}</button>
										<button type="button" :class="$style.tailBtn" data-pupil-add :disabled="previewPupils.length >= maxPupils" @click="addPupil"><i class="ti ti-plus"></i> {{ copy.pupilAdd }}</button>
										<button type="button" :class="$style.tailBtn" data-pupil-remove :disabled="previewPupils.length <= 1" @click="removeSelectedPupil"><i class="ti ti-trash"></i> {{ copy.pupilRemove }}</button>
									</div>
								</div>
								<div :class="$style.qHint">{{ copyx.pupilLimitHint({ max: maxPupils }) }}</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeImage }}</span>
									<div :class="$style.eyePick">
										<div :class="$style.eyeThumb"><img v-if="selectedPupil.url" :src="selectedPupil.url" alt=""/></div>
										<button type="button" :class="$style.tailBtn" data-pupil-image @click="chooseEyeImage">{{ copy.chooseFromDrive }}</button>
									</div>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.pupilSize }}</span>
									<input type="range" min="0.02" max="1" step="0.01" :value="selectedPupil.size" data-pupil-size :class="$style.bubbleRange" @input="setEyeNumber('size', $event, 0.02, 1)"/>
									<span :class="$style.rangeVal">{{ Math.round(selectedPupil.size * 100) }}%</span>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.pupilFlip }}</span>
									<button :class="[$style.sw, selectedPupil.flip && $style.swOn]" data-pupil-flip :aria-pressed="selectedPupil.flip" :aria-label="copy.pupilFlip" @click="setEyeField('flip', !selectedPupil.flip)"></button>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeOrder }}</span>
									<div :class="$style.tailToggle" role="group" :aria-label="copy.eyeOrder">
										<button type="button" :class="$style.tailBtn" data-eye-order="front" :data-active="selectedPupil.order === 'front'" :aria-pressed="selectedPupil.order === 'front'" @click="setEyeField('order', 'front')">{{ copy.eyeOrderFront }}</button>
										<button type="button" :class="$style.tailBtn" data-eye-order="back" :data-active="selectedPupil.order === 'back'" :aria-pressed="selectedPupil.order === 'back'" @click="setEyeField('order', 'back')">{{ copy.eyeOrderBack }}</button>
									</div>
								</div>
								<div :class="$style.qHint">{{ selectedPupil.order === 'front' ? copy.eyeOrderFrontHint : copy.eyeOrderBackHint }}</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeRangeX }}</span>
									<input type="range" min="0" max="0.15" step="0.005" :value="selectedPupil.rangeX" data-eye-range="x" :class="$style.bubbleRange" @input="setEyeNumber('rangeX', $event, 0, 0.15)"/>
									<span :class="$style.rangeVal">{{ (selectedPupil.rangeX * 100).toFixed(1) }}%</span>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeRangeY }}</span>
									<input type="range" min="0" max="0.15" step="0.005" :value="selectedPupil.rangeY" data-eye-range="y" :class="$style.bubbleRange" @input="setEyeNumber('rangeY', $event, 0, 0.15)"/>
									<span :class="$style.rangeVal">{{ (selectedPupil.rangeY * 100).toFixed(1) }}%</span>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeSmooth }}</span>
									<input type="range" min="0" max="1" step="0.05" :value="selectedPupil.smooth" data-eye-smooth :class="$style.bubbleRange" @input="setEyeNumber('smooth', $event, 0, 1)"/>
									<span :class="$style.rangeVal">{{ selectedPupil.smooth <= 0.05 ? copy.eyeSmoothFast : selectedPupil.smooth >= 0.8 ? copy.eyeSmoothSlow : copy.eyeSmoothNormal }}</span>
								</div>
								<div :class="$style.bubbleCtrlRow">
									<span :class="$style.bubbleCtrlLabel">{{ copy.eyeShowGuide }}</span>
									<button :class="[$style.sw, eyeGuideShown && $style.swOn]" :aria-pressed="eyeGuideShown" :aria-label="copy.eyeShowGuide" @click="eyeGuideShown = !eyeGuideShown"></button>
								</div>
								<div :class="$style.qHint">{{ copy.pupilGuideHint }}</div>
							</template>
						</template>
					</div>
					<div v-if="(activeChar?.phrases?.length ?? 0) > 0 || activeChar?.notifyExpression || activeChar?.birthdayExpression" :class="$style.previewChipsWrap">
						<div :class="$style.previewChipsLabel"><i class="ti ti-eye"></i> {{ copy.previewPicker }}</div>
						<div :class="$style.previewChips">
							<button
								v-for="(p,pi) in (activeChar?.phrases ?? [])" :key="p.id"
								:class="[$style.previewChip, (!notifyPreviewMode && !notify2PreviewMode && !birthdayPreviewMode && !charBirthdayPreviewMode && previewPhraseIdx===pi) && $style.previewChipOn]"
								@click="selectPreviewPhrase(pi)"
							><i class="ti ti-message-2"></i> {{ p.text || copy.emptyPhrase }}</button>
							<button
								v-if="activeChar?.notifyExpression"
								:class="[$style.previewChip, notifyPreviewMode && $style.previewChipOn]"
								@click="selectNotifyPreview"
							><i class="ti ti-bell"></i> {{ copy.notificationChip }}</button>
							<button
								v-if="activeChar?.notifyExpression2"
								:class="[$style.previewChip, notify2PreviewMode && $style.previewChipOn]"
								@click="selectNotify2Preview"
							><i class="ti ti-bell"></i> {{ copy.notificationSecondChip }}</button>
							<button
								v-if="activeChar?.birthdayExpression"
								:class="[$style.previewChip, birthdayPreviewMode && $style.previewChipOn]"
								@click="selectBirthdayPreview"
							><i class="ti ti-cake"></i> {{ copy.birthdayChip }}</button>
							<button
								v-if="activeChar?.charBirthdayEnabled && activeChar?.charBirthdayExpression"
								:class="[$style.previewChip, charBirthdayPreviewMode && $style.previewChipOn]"
								@click="selectCharBirthdayPreview"
							>{{ copy.characterBirthdayChip }}</button>
						</div>
					</div>
				</div>
				</div>
				</div>
				</div>
				</Teleport>
			</div>

			<div :class="$style.colSettings">
			<!-- ===== 全体設定 ===== -->
			<div :class="$style.card">
				<div :class="$style.row"><span>{{ copy.showName }}</span><button :class="[$style.sw, showName && $style.swOn]" @click="showName=!showName"></button></div>
			</div>

			<!-- ===== マスコットが伝えること ===== -->
			<div :class="$style.card">
				<div :class="$style.label">{{ copy.thingsToTell }}</div>
				<div :class="$style.desc">{{ copy.thingsToTellDescription }}</div>
				<div :class="$style.row"><span>{{ copy.tellBirthday }}</span><button :class="[$style.sw, displaySettings.tellBirthday && $style.swOn]" @click="toggleDisplay('tellBirthday')"></button></div>
				<div :class="$style.row"><span>{{ copy.tellNotifications }}</span><button :class="[$style.sw, displaySettings.tellNotifications && $style.swOn]" @click="toggleDisplay('tellNotifications')"></button></div>
				<div :class="$style.row"><span>{{ copy.tellRandomPhrases }}</span><button :class="[$style.sw, displaySettings.tellRandomPhrases && $style.swOn]" @click="toggleDisplay('tellRandomPhrases')"></button></div>
				<div :class="$style.row"><span>{{ copy.tellUnreadOnLogin }}</span><button :class="[$style.sw, displaySettings.tellUnreadOnLogin && $style.swOn]" @click="toggleDisplay('tellUnreadOnLogin')"></button></div>
				<div :class="$style.row"><span>{{ copy.tellHataskNotifications }}</span><button :class="[$style.sw, displaySettings.tellHataskNotifications && $style.swOn]" @click="toggleDisplay('tellHataskNotifications')"></button></div>
				<div :class="$style.subDivider"></div>
				<div :class="$style.row"><span>{{ copy.suppressStandardToast }}</span><button :class="[$style.sw, displaySettings.suppressStandardToast && $style.swOn]" @click="toggleDisplay('suppressStandardToast')"></button></div>
				<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.suppressStandardToastDescription }}</div>
					<div :class="$style.subDivider"></div>
					<div :class="$style.row">
						<span>{{ copy.notificationDuration }}</span>
						<span :class="$style.durationCtrl">
							<input type="number" min="1" max="60" :value="displaySettings.notifyDurationSec" @input="setNotifyDuration($event)" :class="$style.durationInput" /> {{ copy.seconds }}
						</span>
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.notificationDurationDescription }}</div>
					<div :class="$style.subDivider"></div>
					<div :class="$style.row" style="flex-wrap:wrap;gap:6px">
						<span>{{ copy.rotationInterval }}</span>
						<span :class="$style.idlePresets">
							<button :class="[$style.idlePreset, isIdlePreset(3,8) && $style.idlePresetOn]" @click="setIdlePreset(3,8)">{{ copy.frequent }}</button>
							<button :class="[$style.idlePreset, isIdlePreset(5,12) && $style.idlePresetOn]" @click="setIdlePreset(5,12)">{{ copy.standard }}</button>
							<button :class="[$style.idlePreset, isIdlePreset(30,90) && $style.idlePresetOn]" @click="setIdlePreset(30,90)">{{ copy.subtle }}</button>
						</span>
					</div>
					<div :class="$style.row">
						<span :class="$style.idleManualLabel">{{ copy.manualSeconds }}</span>
						<span :class="$style.durationCtrl">
							{{ copy.minimum }} <input type="number" min="5" max="1800" :value="displaySettings.idleMinSec" @input="setIdleMin($event)" :class="$style.durationInput" />
							{{ copy.rangeSeparator }} {{ copy.maximum }} <input type="number" min="5" max="1800" :value="displaySettings.idleMaxSec" @input="setIdleMax($event)" :class="$style.durationInput" />
						</span>
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.rotationIntervalDescription }}</div>
					<div :class="$style.subDivider"></div>
					<div :class="$style.row"><span>{{ copy.floatingDesktop }}</span><button :class="[$style.sw, displaySettings.floatingEnabledDesktop && $style.swOn]" @click="toggleDisplay('floatingEnabledDesktop')"></button></div>
					<div :class="$style.row"><span>{{ copy.floatingMobile }}</span><button :class="[$style.sw, displaySettings.floatingEnabledMobile && $style.swOn]" @click="toggleDisplay('floatingEnabledMobile')"></button></div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.floatingDescription }}</div>
					<div :class="$style.subDivider"></div>
					<div :class="$style.row">
						<span>{{ copy.floatingBackdropOpacity }}</span>
						<span :class="$style.durationCtrl">
							<input type="range" min="0" max="1" step="0.05" :value="displaySettings.floatingBackdropOpacity" @input="setBackdropOpacity($event)" />
							<span :class="$style.backdropVal">{{ Math.round((displaySettings.floatingBackdropOpacity ?? 0) * 100) }}%</span>
						</span>
					</div>
					<div :class="$style.row">
						<span>{{ copy.floatingBackdropColor }}</span>
						<input type="color" :value="displaySettings.floatingBackdropColor || '#000000'" @input="setBackdropColor($event)" :class="$style.backdropColor" />
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.floatingBackdropDescription }}</div>
					<!-- 旗鯖fork(マスコットのパワーアップ): 立ち絵のくっきり縁(端末共通の表示設定。既定は太さ0＝無し) -->
					<div :class="$style.subDivider"></div>
					<div :class="$style.row">
						<span>{{ copy.outlineWidth }}</span>
						<span :class="$style.durationCtrl">
							<input type="range" min="0" max="6" step="0.5" :value="displaySettings.floatingOutlineWidth ?? 0" data-display="floatingOutlineWidth" @input="setDisplayNumber('floatingOutlineWidth', $event, 0, 6, 0)" />
							<span :class="$style.backdropVal">{{ displaySettings.floatingOutlineWidth ?? 0 }}px</span>
						</span>
					</div>
					<div :class="$style.row">
						<span>{{ copy.outlineColor }}</span>
						<input type="color" :value="displaySettings.floatingOutlineColor || '#ffffff'" data-display="floatingOutlineColor" :class="$style.backdropColor" @input="setDisplayColor('floatingOutlineColor', $event, '#ffffff')" />
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.outlineDescription }}</div>
				</div>

				<!-- 旗鯖fork(マスコットのパワーアップ): 目の追従(全体。端末共通の表示設定) -->
				<div :class="$style.card">
					<div :class="$style.label">{{ copy.eyeFollow }}</div>
					<div :class="$style.desc">{{ copy.eyeFollowCardDescription }}</div>
					<div :class="$style.row"><span>{{ copy.eyeFollowDesktop }}</span><button :class="[$style.sw, displaySettings.eyeFollowDesktop !== false && $style.swOn]" data-display="eyeFollowDesktop" :aria-pressed="displaySettings.eyeFollowDesktop !== false" @click="toggleDisplayDefaultOn('eyeFollowDesktop')"></button></div>
					<div :class="$style.row"><span>{{ copy.eyeFollowMobile }}</span><button :class="[$style.sw, displaySettings.eyeFollowMobile !== false && $style.swOn]" data-display="eyeFollowMobile" :aria-pressed="displaySettings.eyeFollowMobile !== false" @click="toggleDisplayDefaultOn('eyeFollowMobile')"></button></div>
					<div :class="$style.row">
						<span>{{ copy.eyeReturn }}</span>
						<span :class="$style.durationCtrl"><input type="number" min="1" max="30" :value="displaySettings.eyeReturnSec ?? 3" data-display="eyeReturnSec" :class="$style.durationInput" @input="setDisplayNumber('eyeReturnSec', $event, 1, 30, 3, true)" /> {{ copy.seconds }}</span>
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.eyeReducedMotionNote }}</div>
				</div>

			<template v-if="activeChar">
				<!-- 旗鯖fork(マスコットのパワーアップ): 吹き出しの見た目(キャラ共通) -->
				<div :class="$style.card">
					<div :class="$style.cardHead">
						<span :class="$style.label">{{ copy.bubbleLook }}</span>
						<button type="button" :class="$style.idlePreset" data-bubble-replay @click="replayPreviewMotion"><i class="ti ti-player-play"></i> {{ copy.replayMotion }}</button>
					</div>
					<div :class="$style.desc">{{ copy.bubbleLookDescription }}</div>
					<div :class="$style.row">
						<span>{{ copy.bubbleBorderWidth }}</span>
						<span :class="$style.durationCtrl">
							<input type="range" min="0" max="4" step="0.5" :value="activeChar.bubbleStyle.borderWidth" data-bubble-style="borderWidth" @input="setBubbleStyleNumber('borderWidth', $event, 0, 4)" />
							<span :class="$style.backdropVal">{{ activeChar.bubbleStyle.borderWidth }}px</span>
						</span>
					</div>
					<div v-for="key in (['borderColor', 'bgColor'] as const)" :key="key" :class="$style.row">
						<span>{{ key === 'borderColor' ? copy.bubbleBorderColor : copy.bubbleBgColor }}</span>
						<span :class="$style.colorRow" style="margin-top:0">
							<span v-if="!activeChar.bubbleStyle[key]" :class="$style.colorLabel">{{ copy.followTheme }}</span>
							<input type="color" :value="activeChar.bubbleStyle[key] || (key === 'borderColor' ? '#dfdfdf' : '#f6f9ff')" :data-bubble-style="key" :class="$style.colorInput" @input="setBubbleStyleColor(key, $event)" />
							<button v-if="activeChar.bubbleStyle[key]" :class="$style.colorClear" :data-bubble-style-clear="key" :title="copy.restoreDefault" @click="clearBubbleStyleColor(key)"><i class="ti ti-x"></i></button>
						</span>
					</div>
					<div :class="$style.row"><span>{{ copy.bubbleShadow }}</span><button :class="[$style.sw, activeChar.bubbleStyle.shadow && $style.swOn]" data-bubble-style="shadow" :aria-pressed="activeChar.bubbleStyle.shadow" @click="setBubbleStyle('shadow', !activeChar.bubbleStyle.shadow)"></button></div>
					<div :class="$style.subDivider"></div>
					<div :class="$style.row" style="flex-wrap:wrap;gap:6px">
						<span>{{ copy.bubbleEnter }}</span>
						<span :class="[$style.idlePresets, $style.idlePresetsWrap]">
							<button v-for="option in enterOptions" :key="option.value" :class="[$style.idlePreset, activeChar.bubbleStyle.enter === option.value && $style.idlePresetOn]" :data-bubble-enter="option.value" :aria-pressed="activeChar.bubbleStyle.enter === option.value" @click="setBubbleStyle('enter', option.value)">{{ option.label }}</button>
						</span>
					</div>
					<div :class="$style.row" style="flex-wrap:wrap;gap:6px">
						<span>{{ copy.bubbleExit }}</span>
						<span :class="[$style.idlePresets, $style.idlePresetsWrap]">
							<button v-for="option in exitOptions" :key="option.value" :class="[$style.idlePreset, activeChar.bubbleStyle.exit === option.value && $style.idlePresetOn]" :data-bubble-exit="option.value" :aria-pressed="activeChar.bubbleStyle.exit === option.value" @click="setBubbleStyle('exit', option.value)">{{ option.label }}</button>
						</span>
					</div>
					<div :class="$style.row" style="flex-wrap:wrap;gap:6px">
						<span>{{ copy.bubbleSpeed }}</span>
						<span :class="[$style.idlePresets, $style.idlePresetsWrap]">
							<button v-for="option in speedOptions" :key="option.value" :class="[$style.idlePreset, activeChar.bubbleStyle.speed === option.value && $style.idlePresetOn]" :data-bubble-speed="option.value" :aria-pressed="activeChar.bubbleStyle.speed === option.value" @click="setBubbleStyle('speed', option.value)">{{ option.label }}</button>
						</span>
					</div>
					<div :class="$style.desc" style="margin-top:6px;margin-bottom:0">{{ copy.bubbleMotionDescription }}</div>
				</div>

				<!-- 立ち絵 -->
				<div :class="$style.card">
					<div :class="$style.cardHead">
						<span :class="$style.label">{{ copy.expressions }}</span>
						<span :class="$style.count">{{ activeChar.expressions.length }} / {{ limits.maxExpressions }}</span>
					</div>
					<div :class="$style.desc">{{ copy.expressionsDescription }}</div>
					<div v-if="activeChar.expressions.length === 0" :class="$style.empty">{{ copy.noExpressions }}</div>
					<div v-else :class="$style.expGrid">
						<div v-for="(e,ei) in activeChar.expressions" :key="e.id" :class="$style.expItem">
							<img :src="e.url" :class="$style.expImg" :alt="e.label" />
							<input :class="$style.expLabel" :value="e.label" maxlength="30" @input="onExpLabel(ei,$event)" :placeholder="copy.labelPlaceholder" />
							<select :class="$style.expMotion" :value="e.motion ?? 'none'" @change="onExpMotion(ei,$event)">
								<option value="none">{{ copy.motionNone }}</option>
								<option value="bounce">{{ copy.motionBounce }}</option>
								<option value="shake">{{ copy.motionShake }}</option>
								<option value="sway">{{ copy.motionSway }}</option>
								<option value="spin">{{ copy.motionSpin }}</option>
							</select>
							<div v-if="e.motion && e.motion !== 'none' && e.motion !== 'spin'" :class="$style.expIntensity">
								<span :class="$style.expIntensityLabel">{{ copy.strength }}</span>
								<input type="range" min="0.3" max="2" step="0.1" :value="e.motionIntensity ?? 1" @input="onExpIntensity(ei,$event)" :class="$style.expIntensityRange" />
							</div>
							<div :class="$style.colorRow">
								<span :class="$style.colorLabel">{{ copy.textColor }}</span>
								<input type="color" :value="e.textColor || '#000000'" @input="setExpTextColor(ei,$event)" :class="$style.colorInput" />
								<button v-if="e.textColor" :class="$style.colorClear" @click="clearExpTextColor(ei)" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
							</div>
							<div v-if="e.questionEnabled" :class="$style.colorRow">
								<span :class="$style.colorLabel">{{ copy.questionColor }}</span>
								<input type="color" :value="e.qTextColor || '#000000'" @input="setExpQTextColor(ei,$event)" :class="$style.colorInput" />
								<button v-if="e.qTextColor" :class="$style.colorClear" @click="clearExpQTextColor(ei)" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
							</div>
							<button :class="$style.expDel" @click="removeExpression(ei)"><i class="ti ti-x"></i></button>
						</div>
					</div>
					<MkButton v-if="activeChar.expressions.length < limits.maxExpressions" rounded @click="addExpression"><i class="ti ti-photo-plus"></i> {{ copy.addExpression }}</MkButton>
				</div>

				<!-- 文言 -->
				<div :class="$style.card">
					<div :class="$style.cardHead">
						<span :class="$style.label">{{ copy.phrases }}</span>
						<span :class="$style.count">{{ activeChar.phrases.length }} / {{ limits.maxPhrases }}</span>
					</div>
					<div :class="$style.desc">{{ copy.phrasesDescription }}</div>
					<div v-if="activeChar.phrases.length === 0" :class="$style.empty">{{ copy.noPhrases }}</div>
					<div v-for="(p,pi) in activeChar.phrases" :key="p.id" :class="$style.phraseCard">
						<div :class="$style.phraseTop">
							<input :class="$style.inp" :value="p.text" maxlength="140" @input="onPhraseText(pi,$event)" :placeholder="copy.phraseInputPlaceholder" />
							<button :class="$style.phraseDel" @click="removePhrase(pi)"><i class="ti ti-trash"></i></button>
						</div>
						<!-- 立ち絵をサムネで選んで紐付け -->
						<div :class="$style.linkRow">
							<span :class="$style.linkLabel">{{ copy.expressionLabel }}</span>
							<button :class="[$style.linkThumb, !p.expressionId && $style.linkThumbOn]" @click="setPhraseExp(pi, null)" :title="copy.noExpression">
								<i class="ti ti-ban"></i>
							</button>
							<button
								v-for="e in activeChar.expressions" :key="e.id"
								:class="[$style.linkThumb, p.expressionId===e.id && $style.linkThumbOn]"
								:title="e.label || copy.unnamedParenthesized"
								@click="setPhraseExp(pi, e.id)"
							>
								<img :src="e.url" :class="$style.linkThumbImg" />
							</button>
							<span v-if="activeChar.expressions.length === 0" :class="$style.linkEmpty">{{ copy.addExpressionsFirst }}</span>
						</div>
					</div>
					<MkButton v-if="activeChar.phrases.length < limits.maxPhrases" rounded @click="addPhrase"><i class="ti ti-plus"></i> {{ copy.addPhrase }}</MkButton>
				</div>

				</template>
				</div><!-- /colSettings(中央) -->

				<div v-if="activeChar" :class="$style.colSpecial">
				<!-- ===== 旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾(キャラ専用の絵) ===== -->
				<div :class="$style.card">
					<div :class="$style.label">{{ copy.postFormDeco }}</div>
					<div :class="$style.desc">{{ copy.postFormDecoDescription }}</div>
					<template v-if="activeChar.postFormDeco">
						<div :class="$style.decoPick">
							<div :class="$style.expItem" style="width:104px;flex:none;">
								<img :src="activeChar.postFormDeco.url || ''" :class="$style.expImg" alt="" />
								<button :class="$style.expDel" data-deco-remove :title="copy.restoreDefault" @click="removePostFormDeco"><i class="ti ti-x"></i></button>
							</div>
							<div style="flex:1;min-width:0">
								<div :class="$style.row"><span>{{ copy.postFormDecoDesktop }}</span><button :class="[$style.sw, displaySettings.postFormDecoDesktop !== false && $style.swOn]" data-display="postFormDecoDesktop" :aria-pressed="displaySettings.postFormDecoDesktop !== false" @click="toggleDisplayDefaultOn('postFormDecoDesktop')"></button></div>
								<div :class="$style.row"><span>{{ copy.postFormDecoMobile }}</span><button :class="[$style.sw, displaySettings.postFormDecoMobile === true && $style.swOn]" data-display="postFormDecoMobile" :aria-pressed="displaySettings.postFormDecoMobile === true" @click="toggleDisplay('postFormDecoMobile')"></button></div>
							</div>
						</div>
						<div :class="$style.subDivider"></div>
						<div :class="$style.row" style="flex-wrap:wrap;gap:6px">
							<span>{{ copy.bubbleEnter }}</span>
							<span :class="[$style.idlePresets, $style.idlePresetsWrap]">
								<button v-for="option in decoEnterOptions" :key="option.value" :class="[$style.idlePreset, activeChar.postFormDeco.enter === option.value && $style.idlePresetOn]" :data-deco-enter="option.value" :aria-pressed="activeChar.postFormDeco.enter === option.value" @click="setPostFormDecoEnter(option.value)">{{ option.label }}</button>
							</span>
						</div>
						<div :class="$style.subDivider"></div>
						<div :class="$style.row"><span>{{ copy.decoPc }}</span><span :class="$style.readout" data-deco-readout="pc">{{ decoReadout(activeChar.postFormDeco.pc) }}</span></div>
						<div :class="$style.row"><span>{{ copy.decoSp }}</span><span :class="$style.readout" data-deco-readout="sp">{{ decoReadout(activeChar.postFormDeco.sp) }}</span></div>
						<div style="margin-top:10px"><MkButton primary rounded data-deco-adjust @click="openPostFormDecoAdjust"><i class="ti ti-arrows-move"></i> {{ copy.adjustOnPostForm }}</MkButton></div>
						<div :class="$style.desc" style="margin:8px 0 0">{{ copy.adjustOnPostFormDescription }}</div>
					</template>
					<MkButton v-else rounded data-deco-choose @click="choosePostFormDeco"><i class="ti ti-plus"></i> {{ copy.choosePostFormDeco }}</MkButton>
				</div>
				<!-- ===== 通知用の専用表情 ===== -->
				<div :class="$style.card">
					<div :class="$style.label">{{ copy.notificationExpression }}</div>
					<div :class="$style.desc">{{ copy.notificationExpressionDescription }}</div>
					<template v-if="activeChar.notifyExpression">
						<div :class="$style.expItem" style="max-width:140px;">
							<img :src="activeChar.notifyExpression.url || ''" :class="$style.expImg" />
							<button :class="$style.expDel" @click="clearNotify"><i class="ti ti-x"></i></button>
						</div>
						<input :class="$style.expLabel" :value="activeChar.notifyExpression.label" maxlength="30" @input="onNotifyField('label',$event)" :placeholder="copy.optionalLabelPlaceholder" style="margin-top:8px;" />
						<div :class="$style.desc" style="margin:8px 0 0">{{ copy.notificationPrefaceBefore }}<b>{{ copy.notificationPrefaceTerm }}</b>{{ copy.notificationPrefaceAfter }}</div>
						<input :class="$style.inp" :value="activeChar.notifyExpression.text" maxlength="140" @input="onNotifyField('text',$event)" :placeholder="copy.notificationTextExample" style="margin-top:6px;" />
						<div :class="$style.colorRow" style="margin-top:8px;">
							<span :class="$style.colorLabel">{{ copy.textColor }}</span>
							<input type="color" :value="activeChar.notifyExpression.textColor || '#000000'" @input="setNotifyTextColor($event)" :class="$style.colorInput" />
							<button v-if="activeChar.notifyExpression.textColor" :class="$style.colorClear" @click="clearNotifyTextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
						</div>
						<div :class="$style.bubbleCtrlRow" style="margin-top:8px;">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motion }}</span>
							<select :class="$style.expMotion" :value="activeChar.notifyExpression.motion" @change="onNotifyField('motion',$event)">
								<option value="none">{{ copy.motionNone }}</option>
								<option value="bounce">{{ copy.motionBounce }}</option>
								<option value="shake">{{ copy.motionShake }}</option>
								<option value="sway">{{ copy.motionSway }}</option>
								<option value="spin">{{ copy.motionSpin }}</option>
							</select>
						</div>
						<div v-if="activeChar.notifyExpression.motion !== 'none' && activeChar.notifyExpression.motion !== 'spin'" :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motionStrength }}</span>
							<input type="range" min="0.3" max="2" step="0.1" :value="activeChar.notifyExpression.motionIntensity" @input="onNotifyField('motionIntensity',$event)" :class="$style.bubbleRange" />
						</div>
						<div :class="$style.subDivider"></div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimBubble }}</span>
							<button :class="[$style.sw, activeChar.notifyExpression.exclaimEnabled && $style.swOn]" @click="toggleNotifyExclaim"></button>
						</div>
						<template v-if="activeChar.notifyExpression.exclaimEnabled">
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimSize }}</span>
								<input type="range" min="0.6" max="1.6" step="0.05" :value="activeChar.notifyExpression.eBubbleScale" @input="setNotifyEScale($event)" :class="$style.bubbleRange" />
							</div>
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimTail }}</span>
								<div :class="$style.tailToggle" role="group" :aria-label="copy.exclaimTail">
									<button v-for="option in tailOptions" :key="option.value" type="button" :class="$style.tailBtn" :data-active="activeChar.notifyExpression.eBubbleTail === option.value" :aria-pressed="activeChar.notifyExpression.eBubbleTail === option.value" @click="setNotifyETail(option.value)">{{ option.label }}</button>
								</div>
							</div>
							<div :class="$style.colorRow">
								<span :class="$style.colorLabel">{{ copy.exclaimColor }}</span>
								<input type="color" :value="activeChar.notifyExpression.eTextColor || '#000000'" @input="setNotifyETextColor($event)" :class="$style.colorInput" />
								<button v-if="activeChar.notifyExpression.eTextColor" :class="$style.colorClear" @click="clearNotifyETextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
							</div>
						</template>
						<div :class="$style.desc" style="margin:4px 0 0">{{ copy.notificationAdjustHint }}</div>
					</template>
					<MkButton v-else rounded @click="chooseNotifyImage"><i class="ti ti-plus"></i> {{ copy.chooseNotificationImage }}</MkButton>
				</div>

				<!-- ===== 通知用の専用表情(2つ目) ===== -->
				<div :class="$style.card">
					<div :class="$style.label">{{ copy.notificationExpressionSecond }}</div>
					<div :class="$style.desc">{{ copy.notificationExpressionSecondDescription }}</div>
					<template v-if="activeChar.notifyExpression2">
						<div :class="$style.expItem" style="max-width:140px;">
							<img :src="activeChar.notifyExpression2.url || ''" :class="$style.expImg" />
							<button :class="$style.expDel" @click="clearNotify2"><i class="ti ti-x"></i></button>
						</div>
						<input :class="$style.expLabel" :value="activeChar.notifyExpression2.label" maxlength="30" @input="onNotify2Field('label',$event)" :placeholder="copy.optionalLabelPlaceholder" style="margin-top:8px;" />
						<div :class="$style.desc" style="margin:8px 0 0">{{ copy.notificationPrefaceBefore }}<b>{{ copy.notificationPrefaceTerm }}</b>{{ copy.notificationPrefaceAfter }}</div>
						<input :class="$style.inp" :value="activeChar.notifyExpression2.text" maxlength="140" @input="onNotify2Field('text',$event)" :placeholder="copy.notificationTextExample" style="margin-top:6px;" />
						<div :class="$style.colorRow" style="margin-top:8px;">
							<span :class="$style.colorLabel">{{ copy.textColor }}</span>
							<input type="color" :value="activeChar.notifyExpression2.textColor || '#000000'" @input="setNotify2TextColor($event)" :class="$style.colorInput" />
							<button v-if="activeChar.notifyExpression2.textColor" :class="$style.colorClear" @click="clearNotify2TextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
						</div>
						<div :class="$style.bubbleCtrlRow" style="margin-top:8px;">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motion }}</span>
							<select :class="$style.expMotion" :value="activeChar.notifyExpression2.motion" @change="onNotify2Field('motion',$event)">
								<option value="none">{{ copy.motionNone }}</option>
								<option value="bounce">{{ copy.motionBounce }}</option>
								<option value="shake">{{ copy.motionShake }}</option>
								<option value="sway">{{ copy.motionSway }}</option>
								<option value="spin">{{ copy.motionSpin }}</option>
							</select>
						</div>
						<div v-if="activeChar.notifyExpression2.motion !== 'none' && activeChar.notifyExpression2.motion !== 'spin'" :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motionStrength }}</span>
							<input type="range" min="0.3" max="2" step="0.1" :value="activeChar.notifyExpression2.motionIntensity" @input="onNotify2Field('motionIntensity',$event)" :class="$style.bubbleRange" />
						</div>
						<div :class="$style.subDivider"></div>
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimBubble }}</span>
							<button :class="[$style.sw, activeChar.notifyExpression2.exclaimEnabled && $style.swOn]" @click="toggleNotify2Exclaim"></button>
						</div>
						<template v-if="activeChar.notifyExpression2.exclaimEnabled">
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimSize }}</span>
								<input type="range" min="0.6" max="1.6" step="0.05" :value="activeChar.notifyExpression2.eBubbleScale" @input="setNotify2EScale($event)" :class="$style.bubbleRange" />
							</div>
							<div :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.exclaimTail }}</span>
								<div :class="$style.tailToggle" role="group" :aria-label="copy.exclaimTail">
									<button v-for="option in tailOptions" :key="option.value" type="button" :class="$style.tailBtn" :data-active="activeChar.notifyExpression2.eBubbleTail === option.value" :aria-pressed="activeChar.notifyExpression2.eBubbleTail === option.value" @click="setNotify2ETail(option.value)">{{ option.label }}</button>
								</div>
							</div>
							<div :class="$style.colorRow">
								<span :class="$style.colorLabel">{{ copy.exclaimColor }}</span>
								<input type="color" :value="activeChar.notifyExpression2.eTextColor || '#000000'" @input="setNotify2ETextColor($event)" :class="$style.colorInput" />
								<button v-if="activeChar.notifyExpression2.eTextColor" :class="$style.colorClear" @click="clearNotify2ETextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
							</div>
						</template>
						<div :class="$style.desc" style="margin:4px 0 0">{{ copy.notificationSecondAdjustHint }}</div>
					</template>
					<MkButton v-else rounded @click="chooseNotifyImage2"><i class="ti ti-plus"></i> {{ copy.chooseNotificationSecondImage }}</MkButton>
				</div>

				<!-- ===== 誕生日用の専用表情 ===== -->
				<div :class="$style.card">
					<div :class="$style.label">{{ copy.birthdayExpression }}</div>
					<div :class="$style.desc">{{ copy.birthdayExpressionDescription }}</div>
					<template v-if="activeChar.birthdayExpression">
						<div :class="$style.expItem" style="max-width:140px;">
							<img :src="activeChar.birthdayExpression.url || ''" :class="$style.expImg" />
							<button :class="$style.expDel" @click="clearBirthday"><i class="ti ti-x"></i></button>
						</div>
						<input :class="$style.expLabel" :value="activeChar.birthdayExpression.label" maxlength="30" @input="onBirthdayField('label',$event)" :placeholder="copy.optionalLabelPlaceholder" style="margin-top:8px;" />
						<input :class="$style.inp" :value="activeChar.birthdayExpression.text" maxlength="140" @input="onBirthdayField('text',$event)" :placeholder="copy.birthdayPhrasePlaceholder" style="margin-top:8px;" />
						<div :class="$style.colorRow" style="margin-top:8px;">
							<span :class="$style.colorLabel">{{ copy.textColor }}</span>
							<input type="color" :value="activeChar.birthdayExpression.textColor || '#000000'" @input="setBirthdayTextColor($event)" :class="$style.colorInput" />
							<button v-if="activeChar.birthdayExpression.textColor" :class="$style.colorClear" @click="clearBirthdayTextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
						</div>
						<div :class="$style.bubbleCtrlRow" style="margin-top:8px;">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motion }}</span>
							<select :class="$style.expMotion" :value="activeChar.birthdayExpression.motion" @change="onBirthdayField('motion',$event)">
								<option value="none">{{ copy.motionNone }}</option>
								<option value="bounce">{{ copy.motionBounce }}</option>
								<option value="shake">{{ copy.motionShake }}</option>
								<option value="sway">{{ copy.motionSway }}</option>
								<option value="spin">{{ copy.motionSpin }}</option>
							</select>
						</div>
						<div v-if="activeChar.birthdayExpression.motion !== 'none' && activeChar.birthdayExpression.motion !== 'spin'" :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.motionStrength }}</span>
							<input type="range" min="0.3" max="2" step="0.1" :value="activeChar.birthdayExpression.motionIntensity" @input="onBirthdayField('motionIntensity',$event)" :class="$style.bubbleRange" />
						</div>
						<div :class="$style.desc" style="margin:4px 0 0">{{ copy.birthdayAdjustHint }}</div>
					</template>
					<MkButton v-else rounded @click="chooseBirthdayImage"><i class="ti ti-plus"></i> {{ copy.chooseBirthdayImage }}</MkButton>
				</div>

				<!-- ===== キャラ自身の誕生日 ===== -->
				<div :class="$style.card">
					<div :class="$style.cardHead">
						<span :class="$style.label">{{ copy.characterBirthday }}</span>
						<button :class="[$style.sw, activeChar.charBirthdayEnabled && $style.swOn]" @click="toggleCharBirthday"></button>
					</div>
					<div :class="$style.desc">{{ copy.characterBirthdayDescription }}</div>
					<template v-if="activeChar.charBirthdayEnabled">
						<div :class="$style.bubbleCtrlRow">
							<span :class="$style.bubbleCtrlLabel">{{ copy.birthday }}</span>
							<span :class="$style.durationCtrl">
								<input type="number" min="1" max="12" :value="activeChar.charBirthdayMonth ?? ''" @input="setCharBirthdayMonth($event)" :class="$style.durationInput" /> {{ copy.month }}
								<input type="number" min="1" max="31" :value="activeChar.charBirthdayDay ?? ''" @input="setCharBirthdayDay($event)" :class="$style.durationInput" /> {{ copy.day }}
							</span>
						</div>
						<div :class="$style.subDivider"></div>
						<template v-if="activeChar.charBirthdayExpression">
							<div :class="$style.expItem" style="max-width:140px;">
								<img :src="activeChar.charBirthdayExpression.url || ''" :class="$style.expImg" />
								<button :class="$style.expDel" @click="clearCharBirthday"><i class="ti ti-x"></i></button>
							</div>
							<input :class="$style.expLabel" :value="activeChar.charBirthdayExpression.label" maxlength="30" @input="onCharBirthdayField('label',$event)" :placeholder="copy.optionalLabelPlaceholder" style="margin-top:8px;" />
							<input :class="$style.inp" :value="activeChar.charBirthdayExpression.text" maxlength="140" @input="onCharBirthdayField('text',$event)" :placeholder="copy.characterBirthdayPhraseExample" style="margin-top:8px;" />
							<div :class="$style.bubbleCtrlRow" style="margin-top:8px;">
								<span :class="$style.bubbleCtrlLabel">{{ copy.motion }}</span>
								<select :class="$style.expMotion" :value="activeChar.charBirthdayExpression.motion" @change="onCharBirthdayField('motion',$event)">
									<option value="none">{{ copy.motionNone }}</option>
									<option value="bounce">{{ copy.motionBounce }}</option>
									<option value="shake">{{ copy.motionShake }}</option>
									<option value="sway">{{ copy.motionSway }}</option>
									<option value="spin">{{ copy.motionSpin }}</option>
								</select>
							</div>
							<div v-if="activeChar.charBirthdayExpression.motion !== 'none' && activeChar.charBirthdayExpression.motion !== 'spin'" :class="$style.bubbleCtrlRow">
								<span :class="$style.bubbleCtrlLabel">{{ copy.motionStrength }}</span>
								<input type="range" min="0.3" max="2" step="0.1" :value="activeChar.charBirthdayExpression.motionIntensity" @input="onCharBirthdayField('motionIntensity',$event)" :class="$style.bubbleRange" />
							</div>
							<div :class="$style.colorRow">
								<span :class="$style.colorLabel">{{ copy.textColor }}</span>
								<input type="color" :value="activeChar.charBirthdayExpression.textColor || '#000000'" @input="setCharBirthdayTextColor($event)" :class="$style.colorInput" />
								<button v-if="activeChar.charBirthdayExpression.textColor" :class="$style.colorClear" @click="clearCharBirthdayTextColor" :title="copy.restoreDefault"><i class="ti ti-x"></i></button>
							</div>
							<div :class="$style.desc" style="margin:4px 0 0">{{ copy.characterBirthdayAdjustHint }}</div>
						</template>
						<MkButton v-else rounded @click="chooseCharBirthdayImage"><i class="ti ti-plus"></i> {{ copy.chooseCharacterBirthdayImage }}</MkButton>
					</template>
				</div>
				</div><!-- /colSpecial(右) -->
			</div><!-- /layout -->
		</template>
	</div>
</component>
<Teleport v-if="termsOpen" to="body">
	<MkModalWindow ref="termsDialog" :width="520" :height="600" fitContent @close="termsDialog?.close()" @esc="termsDialog?.close()" @closed="termsOpen = false">
		<template #header>{{ copy.termsTitle }}</template>
		<ol class="_gaps_s _selectable" :class="$style.termsList">
			<li v-for="(term, index) in terms" :key="index">{{ term }}</li>
		</ol>
	</MkModalWindow>
</Teleport>
</template>

<script lang="ts" setup>
import { ref, shallowRef, computed, watch, nextTick, onMounted, onUnmounted, useCssModule } from 'vue';
import SettingsEmbeddedWindow from '@/components/SettingsEmbeddedWindow.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import MkMascotBubble from '@/components/MkMascotBubble.vue';
import { MASCOT_BUBBLE_SHAPES, bubbleShapePaths, normalizeMascotBubbleShape, normalizeMascotBubbleTail } from '@/utility/mascot-bubble.js';
import { MASCOT_BUBBLE_ENTERS, MASCOT_BUBBLE_EXITS, MASCOT_BUBBLE_SPEEDS, MASCOT_DECO_ENTERS, MAX_MASCOT_PUPILS, copyPupil, eyePupils, normalizeBubbleStyle, normalizeEye, normalizePostFormDeco, normalizePupil, pupilGaze } from '@/utility/mascot-options.js';
import { createEyeFollower, pupilFollowConfig } from '@/utility/mascot-eye.js';
import type { MascotBubbleShape } from '@/utility/mascot-bubble.js';
import type { MascotBubbleStyle, MascotDecoEnter, MascotDecoPlacement, MascotEye, MascotPostFormDeco, MascotPupil } from '@/utility/mascot-options.js';
import { exportMascotImages, importMascotImages, resolveMascotPreviewImages, MAX_HMTK_FILE_BYTES, MascotTransferError } from '@/utility/mascot-transfer.js';
import type { MascotBubbleTail } from '@/utility/mascot-bubble.js';
import type { MascotTransferAsset } from '@/utility/mascot-transfer.js';
import { createMascotTransferDeps } from '@/utility/mascot-transfer-client.js';
import MkMascotImportSelectDialog from '@/components/MkMascotImportSelectDialog.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { chooseDriveFile } from '@/utility/drive.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { mascotTermsLines } from '@/utility/mascot-terms.js';
import { displaySettings, loadDisplaySettings, saveDisplaySettings, loadMascot, type MascotDisplaySettings } from '@/utility/mascot-store.js';

const emit = defineEmits<{ (ev:'closed'):void }>();
/**
 * 旗鯖fork: 窓と埋め込みのどちらでも通る参照の型。
 * ⚠️片方の窓の型に固定すると、埋め込みへ差し替えたときに型が合わなくなる。
 *   実際に使うのは close() だけなので、そこだけを約束する。
 */
type SettingsWindowHandle = { close: () => void };
const dialog = shallowRef<SettingsWindowHandle>();
const copy = i18n.ts._hata._mascotSettings;
const copyx = i18n.tsx._hata._mascotSettings;

type Expression = { id: string; label: string; url: string; driveFileId: string | null; bubbleX?: number; bubbleY?: number; bubbleScale?: number; bubbleTail?: MascotBubbleTail; motion?: 'none' | 'bounce' | 'shake' | 'sway' | 'spin'; motionIntensity?: number; questionEnabled?: boolean; qBubbleX?: number; qBubbleY?: number; qBubbleScale?: number; qBubbleTail?: MascotBubbleTail; exclaimEnabled?: boolean; eBubbleX?: number; eBubbleY?: number; eBubbleScale?: number; eBubbleTail?: MascotBubbleTail; textColor?: string | null; qTextColor?: string | null; eTextColor?: string | null; bubbleShape: MascotBubbleShape; eye: MascotEye | null };
type Phrase = { id: string; text: string; expressionId: string | null };
type NotifyExpression = { url: string | null; driveFileId: string | null; label: string; text: string; motion: 'none' | 'bounce' | 'shake' | 'sway' | 'spin'; motionIntensity: number; bubbleX: number; bubbleY: number; bubbleScale: number; bubbleTail: MascotBubbleTail; exclaimEnabled: boolean; eBubbleX: number; eBubbleY: number; eBubbleScale: number; eBubbleTail: MascotBubbleTail; textColor?: string | null; eTextColor?: string | null; bubbleShape: MascotBubbleShape };
type BirthdayExpression = { url: string | null; driveFileId: string | null; label: string; text: string; motion: 'none' | 'bounce' | 'shake' | 'sway' | 'spin'; motionIntensity: number; bubbleX: number; bubbleY: number; bubbleScale: number; bubbleTail: MascotBubbleTail; textColor?: string | null; bubbleShape: MascotBubbleShape };
// 旗鯖fork(マスコットのパワーアップ): bubbleShape / eye / bubbleStyle / postFormDeco は読み込み時に正規化して必ず持たせる
//   (無い＝今と同じ動きの既定値)。保存・書き出しで落とさないこと。
type Character = { id: string; name: string; expressions: Expression[]; phrases: Phrase[]; notifyExpression: NotifyExpression | null; notifyExpression2: NotifyExpression | null; birthdayExpression: BirthdayExpression | null; charBirthdayEnabled: boolean; charBirthdayMonth: number | null; charBirthdayDay: number | null; charBirthdayExpression: BirthdayExpression | null; bubbleStyle: MascotBubbleStyle; postFormDeco: MascotPostFormDeco | null };

const loading = ref(true);
const consented = ref(false);
const saving = ref(false);
const transferAction = ref<'import' | 'export' | null>(null);
const transferBusy = computed(() => transferAction.value != null);
let transferController: AbortController | null = null;
let settingsClosed = false;
onUnmounted(() => { settingsClosed = true; transferController?.abort(); });
// 旗鯖fork: マスコット機能の利用可否(ロールポリシー)。未許可なら設定内容を出さない。
const canUseMascot = computed(() => $i?.policies?.canUseMascot === true);
// 同意前も見返すときも、同じ規約をプレーンテキストで表示する。
const terms = ref<string[]>([]);
const termsOpen = ref(false);
const termsDialog = shallowRef<SettingsWindowHandle>();
const loadFailed = ref(false);
const characters = ref<Character[]>([]);
const activeCharIdx = ref(0);
const showName = ref(false);
const limits = ref({ maxCharacters: 3, maxExpressions: 5, maxPhrases: 10 });

// プレビューで今表示している文言のインデックス
const previewPhraseIdx = ref(0);

const activeChar = computed<Character | null>(() => characters.value[activeCharIdx.value] ?? null);

// プレビュー: 選択中の文言と、それに紐づく表情(なければ先頭表情)
const previewPhrase = computed<Phrase | null>(() => activeChar.value?.phrases[previewPhraseIdx.value] ?? null);
const previewPhraseText = computed<string>(() => {
	if (notifyPreviewMode.value && activeChar.value?.notifyExpression) return activeChar.value.notifyExpression.text ?? '';
	if (notify2PreviewMode.value && activeChar.value?.notifyExpression2) return activeChar.value.notifyExpression2.text ?? '';
	if (birthdayPreviewMode.value && activeChar.value?.birthdayExpression) return activeChar.value.birthdayExpression.text ?? '';
	if (charBirthdayPreviewMode.value && activeChar.value?.charBirthdayExpression) return activeChar.value.charBirthdayExpression.text ?? '';
	return previewPhrase.value?.text ?? '';
});
const previewExpression = computed<Expression | null>(() => {
	const c = activeChar.value;
	if (!c) return null;
	// 通知用プレビュー時は通知用表情を返す(Expression互換として扱う)
	if (notifyPreviewMode.value && c.notifyExpression) {
		return { id: '__notify__', ...c.notifyExpression } as unknown as Expression;
	}
	if (notify2PreviewMode.value && c.notifyExpression2) {
		return { id: '__notify2__', ...c.notifyExpression2 } as unknown as Expression;
	}
	if (birthdayPreviewMode.value && c.birthdayExpression) {
		return { id: '__birthday__', ...c.birthdayExpression } as unknown as Expression;
	}
	if (charBirthdayPreviewMode.value && c.charBirthdayExpression) {
		return { id: '__charbirthday__', ...c.charBirthdayExpression } as unknown as Expression;
	}
	const linked = previewPhrase.value?.expressionId;
	if (linked) {
		const found = c.expressions.find(e => e.id === linked);
		if (found) return found;
	}
	return c.expressions[0] ?? null;
});

// ===== 吹き出し位置のドラッグ調整(表情ごとに保存) =====
// TL と同じ 200 × 150 の配置を全体ごと拡大する。文字・画像・余白の比率も揃える。
const previewViewportEl = ref<HTMLElement | null>(null);
const previewScale = ref(1);
const previewResizeObserver = new ResizeObserver(([entry]) => {
	if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
		previewScale.value = Math.min(entry.contentRect.width / 200, entry.contentRect.height / 150);
	}
});
watch(previewViewportEl, (element) => {
	previewResizeObserver.disconnect();
	if (element) previewResizeObserver.observe(element);
}, { flush: 'post' });
onUnmounted(() => { previewResizeObserver.disconnect(); });

// ===== 旗鯖fork(マスコットの吹き出し調整窓) =====
// プレビューを大きな窓へ移して位置を合わせる。窓の中の操作は今までと同じ実体へ書き込む。
// 「やめる」・Esc は、開いたときのキャラの中身へ丸ごと戻す(窓で触れるのは吹き出し・目・表情の切替だけ)。
const bubbleAdjustOpen = ref(false);
const bubbleAdjustZ = ref(0);
let bubbleAdjustSnapshot: { index: number; character: Character } | null = null;

function onBubbleAdjustKeydown(ev: KeyboardEvent) {
	if (ev.key !== 'Escape') return;
	// 設定の窓の Esc(＝設定画面ごと閉じる)まで届かせない
	ev.stopPropagation();
	ev.preventDefault();
	cancelBubbleAdjust();
}

function closeBubbleAdjust() {
	bubbleAdjustOpen.value = false;
	bubbleAdjustSnapshot = null;
	window.removeEventListener('keydown', onBubbleAdjustKeydown, true);
}

function openBubbleAdjust() {
	const c = activeChar.value;
	if (!c || bubbleAdjustOpen.value) return;
	bubbleAdjustSnapshot = { index: activeCharIdx.value, character: JSON.parse(JSON.stringify(c)) };
	// 設定の窓(MkModal)より後に取るので、その上に重なる。窓から開くドライブ選択はさらに後に取るので、この上に出る。
	bubbleAdjustZ.value = os.claimZIndex('low');
	bubbleAdjustOpen.value = true;
	window.addEventListener('keydown', onBubbleAdjustKeydown, true);
}

function finishBubbleAdjust() {
	closeBubbleAdjust();
}

function cancelBubbleAdjust() {
	const snapshot = bubbleAdjustSnapshot;
	if (snapshot && characters.value[snapshot.index]) characters.value[snapshot.index] = snapshot.character;
	closeBubbleAdjust();
}

onUnmounted(() => { window.removeEventListener('keydown', onBubbleAdjustKeydown, true); });

const stageWrapEl = ref<HTMLElement | null>(null);
const draggingBubble = ref(false);

// ドラッグ・スライダーの書き込み先。通知用プレビュー時は notifyExpression、
// それ以外は expressions 内の実体オブジェクトを返す(どちらも bubble系フィールドを持つ)。
function targetExpr(): any | null {
	const c = activeChar.value;
	if (!c) return null;
	if (notifyPreviewMode.value) return c.notifyExpression ?? null;
	if (notify2PreviewMode.value) return c.notifyExpression2 ?? null;
	if (birthdayPreviewMode.value) return c.birthdayExpression ?? null;
	if (charBirthdayPreviewMode.value) return c.charBirthdayExpression ?? null;
	const e = previewExpression.value;
	if (!e) return null;
	return c.expressions.find(x => x.id === e.id) ?? null;
}

// 現在の表情の吹き出し位置(0〜1)。未設定はデフォルト(上中央寄り)。
const bubbleStyle = computed(() => {
	const e = previewExpression.value;
	const x = (e?.bubbleX ?? 0.5);
	const y = (e?.bubbleY ?? 0.1);
	const scale = (typeof e?.bubbleScale === 'number' ? e.bubbleScale : 1);
	const s: Record<string, string> = {
		left: (x * 100) + '%',
		top: (y * 100) + '%',
		fontSize: (0.85 * scale) + 'rem',
	};
	if (e?.textColor) s.color = e.textColor;
	return s;
});
const bubbleTail = computed<MascotBubbleTail>(() => normalizeMascotBubbleTail(previewExpression.value?.bubbleTail));
// 旗鯖fork(マスコットのパワーアップ): プレビューの吹き出しの形と、動きを付けてよいか(動きを減らす設定なら付けない)
const previewBubbleShape = computed<MascotBubbleShape>(() => normalizeMascotBubbleShape(previewExpression.value?.bubbleShape));
const defaultBubbleStyle = normalizeBubbleStyle(null);
const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const previewMotionAllowed = ref(!reducedMotionQuery?.matches);
const onPreviewReducedMotion = () => { previewMotionAllowed.value = !reducedMotionQuery?.matches; };
reducedMotionQuery?.addEventListener?.('change', onPreviewReducedMotion);
onUnmounted(() => { reducedMotionQuery?.removeEventListener?.('change', onPreviewReducedMotion); });

function setBubbleScale(ev: Event) {
	const target = targetExpr();
	if (!target) return;
	const v = parseFloat((ev.target as HTMLInputElement).value);
	target.bubbleScale = Math.min(1.6, Math.max(0.6, v));
}

const tailOptions: { value: MascotBubbleTail; label: string }[] = [
	{ value: 'left', label: copy.left }, { value: 'right', label: copy.right },
	{ value: 'top', label: copy.top }, { value: 'bottom', label: copy.bottom },
];

function setBubblePosition(position: 'top' | 'bottom') {
	const target = targetExpr();
	if (!target) return;
	target.bubbleY = position === 'top' ? 0.1 : 0.9;
	target.bubbleTail = position === 'top' ? 'bottom' : 'top';
}

function setBubbleTail(tail: MascotBubbleTail) {
	const target = targetExpr();
	if (target) target.bubbleTail = tail;
}

// ===== ？小吹き出し =====
const draggingQBubble = ref(false);
const qBubbleStyle = computed(() => {
	const e = previewExpression.value;
	const x = (e?.qBubbleX ?? 0.7);
	const y = (e?.qBubbleY ?? 0.05);
	const scale = (typeof e?.qBubbleScale === 'number' ? e.qBubbleScale : 1);
	const s: Record<string, string> = { left: (x * 100) + '%', top: (y * 100) + '%', fontSize: (0.85 * scale) + 'rem' };
	if (e?.qTextColor) s.color = e.qTextColor;
	return s;
});
const qTail = computed<MascotBubbleTail>(() => normalizeMascotBubbleTail(previewExpression.value?.qBubbleTail));
function setQBubbleScale(ev: Event) {
	const target = targetExpr();
	if (!target) return;
	const v = parseFloat((ev.target as HTMLInputElement).value);
	target.qBubbleScale = Math.min(1.6, Math.max(0.6, v));
}

function setQBubbleTail(tail: MascotBubbleTail) {
	const target = targetExpr();
	if (target) target.qBubbleTail = tail;
}
function toggleQuestion() {
	const target = targetExpr();
	if (target) target.questionEnabled = !target.questionEnabled;
}
function onQBubblePointerDown(ev: PointerEvent) {
	const e = previewExpression.value;
	const wrap = stageWrapEl.value;
	if (!e || !wrap) return;
	ev.preventDefault();
	draggingQBubble.value = true;
	(ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
	const move = (mv: PointerEvent) => {
		const rect = wrap.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;
		const x = Math.min(1, Math.max(0, (mv.clientX - rect.left) / rect.width));
		const y = Math.min(1, Math.max(0, (mv.clientY - rect.top) / rect.height));
		const target = targetExpr();
		if (target) { target.qBubbleX = Math.round(x * 1000) / 1000; target.qBubbleY = Math.round(y * 1000) / 1000; }
	};
	const up = () => {
		draggingQBubble.value = false;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
	};
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
}

// ===== ！小吹き出し(通知用) =====
const draggingEBubble = ref(false);
const eBubbleStyle = computed(() => {
	const e = previewExpression.value as any;
	const x = (typeof e?.eBubbleX === 'number' ? e.eBubbleX : 0.7);
	const y = (typeof e?.eBubbleY === 'number' ? e.eBubbleY : 0.05);
	const scale = (typeof e?.eBubbleScale === 'number' ? e.eBubbleScale : 1);
	const s: Record<string, string> = { left: (x * 100) + '%', top: (y * 100) + '%', fontSize: (0.85 * scale) + 'rem' };
	if (e?.eTextColor) s.color = e.eTextColor;
	return s;
});
const eTail = computed<MascotBubbleTail>(() => normalizeMascotBubbleTail(previewExpression.value?.eBubbleTail));
function onEBubblePointerDown(ev: PointerEvent) {
	const wrap = stageWrapEl.value;
	if (!wrap) return;
	ev.preventDefault();
	draggingEBubble.value = true;
	(ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
	const move = (mv: PointerEvent) => {
		const rect = wrap.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;
		const x = Math.min(1, Math.max(0, (mv.clientX - rect.left) / rect.width));
		const y = Math.min(1, Math.max(0, (mv.clientY - rect.top) / rect.height));
		const target = targetExpr();
		if (target) { target.eBubbleX = Math.round(x * 1000) / 1000; target.eBubbleY = Math.round(y * 1000) / 1000; }
	};
	const up = () => {
		draggingEBubble.value = false;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
	};
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
}

function onBubblePointerDown(ev: PointerEvent) {
	const e = previewExpression.value;
	const wrap = stageWrapEl.value;
	if (!e || !wrap) return;
	ev.preventDefault();
	draggingBubble.value = true;
	(ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);

	const move = (mv: PointerEvent) => {
		const rect = wrap.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;
		const x = Math.min(1, Math.max(0, (mv.clientX - rect.left) / rect.width));
		const y = Math.min(1, Math.max(0, (mv.clientY - rect.top) / rect.height));
		// 現在表情に書き込む(キャラ配列内の実体を更新)
		const target = targetExpr();
		if (target) { target.bubbleX = Math.round(x * 1000) / 1000; target.bubbleY = Math.round(y * 1000) / 1000; }
	};
	const up = () => {
		draggingBubble.value = false;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
	};
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
}

// キャラ切替や文言削除で範囲外になったらプレビューをリセット
watch([activeCharIdx, () => activeChar.value?.phrases.length], () => {
	const len = activeChar.value?.phrases.length ?? 0;
	if (previewPhraseIdx.value >= len) previewPhraseIdx.value = Math.max(0, len - 1);
});

function genId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

onMounted(loadSettings);

async function loadSettings() {
	loading.value = true;
	loadFailed.value = false;
	try {
		await loadDisplaySettings();
		const res = await misskeyApi('hata/mascot/get', {});
		terms.value = mascotTermsLines(res.terms);
		consented.value = res.consented === true;
		limits.value = {
			maxCharacters: res.limits?.maxCharacters ?? 3,
			maxExpressions: res.limits?.maxExpressions ?? 5,
			maxPhrases: res.limits?.maxPhrases ?? 10,
		};
		const data = res.data ?? {};
		characters.value = Array.isArray(data.characters) ? data.characters.map((c:any) => ({
			id: c.id ?? genId(),
			name: c.name ?? '',
			expressions: Array.isArray(c.expressions) ? c.expressions.map((e:any) => ({ id: e.id ?? genId(), label: e.label ?? '', url: e.url ?? '', driveFileId: e.driveFileId ?? null, bubbleX: typeof e.bubbleX === 'number' ? e.bubbleX : 0.5, bubbleY: typeof e.bubbleY === 'number' ? e.bubbleY : 0.1, bubbleScale: typeof e.bubbleScale === 'number' ? e.bubbleScale : 1, bubbleTail: normalizeMascotBubbleTail(e.bubbleTail), motion: e.motion ?? 'none', motionIntensity: typeof e.motionIntensity === 'number' ? e.motionIntensity : 1, questionEnabled: e.questionEnabled === true, qBubbleX: typeof e.qBubbleX === 'number' ? e.qBubbleX : 0.7, qBubbleY: typeof e.qBubbleY === 'number' ? e.qBubbleY : 0.05, qBubbleScale: typeof e.qBubbleScale === 'number' ? e.qBubbleScale : 1, qBubbleTail: normalizeMascotBubbleTail(e.qBubbleTail), textColor: e.textColor ?? null, qTextColor: e.qTextColor ?? null, bubbleShape: normalizeMascotBubbleShape(e.bubbleShape), eye: normalizeEye(e.eye) })) : [],
			phrases: Array.isArray(c.phrases) ? c.phrases.map((p:any) => ({ id: p.id ?? genId(), text: p.text ?? '', expressionId: p.expressionId ?? null })) : [],
			// 旗鯖fork(マスコットのパワーアップ)
			bubbleStyle: normalizeBubbleStyle(c.bubbleStyle),
			postFormDeco: normalizePostFormDeco(c.postFormDeco),
			notifyExpression: c.notifyExpression ? {
				url: c.notifyExpression.url ?? null,
				driveFileId: c.notifyExpression.driveFileId ?? null,
				label: c.notifyExpression.label ?? '',
				text: c.notifyExpression.text ?? '',
				motion: c.notifyExpression.motion ?? 'none',
				motionIntensity: typeof c.notifyExpression.motionIntensity === 'number' ? c.notifyExpression.motionIntensity : 1,
				bubbleX: typeof c.notifyExpression.bubbleX === 'number' ? c.notifyExpression.bubbleX : 0.5,
				bubbleY: typeof c.notifyExpression.bubbleY === 'number' ? c.notifyExpression.bubbleY : 0.1,
				bubbleScale: typeof c.notifyExpression.bubbleScale === 'number' ? c.notifyExpression.bubbleScale : 1,
				bubbleTail: normalizeMascotBubbleTail(c.notifyExpression.bubbleTail),
				exclaimEnabled: c.notifyExpression.exclaimEnabled === true,
				eBubbleX: typeof c.notifyExpression.eBubbleX === 'number' ? c.notifyExpression.eBubbleX : 0.7,
				eBubbleY: typeof c.notifyExpression.eBubbleY === 'number' ? c.notifyExpression.eBubbleY : 0.05,
				eBubbleScale: typeof c.notifyExpression.eBubbleScale === 'number' ? c.notifyExpression.eBubbleScale : 1,
				eBubbleTail: normalizeMascotBubbleTail(c.notifyExpression.eBubbleTail),
				textColor: c.notifyExpression.textColor ?? null,
				eTextColor: c.notifyExpression.eTextColor ?? null,
				bubbleShape: normalizeMascotBubbleShape(c.notifyExpression.bubbleShape),
			} : null,
			notifyExpression2: c.notifyExpression2 ? {
				url: c.notifyExpression2.url ?? null,
				driveFileId: c.notifyExpression2.driveFileId ?? null,
				label: c.notifyExpression2.label ?? '',
				text: c.notifyExpression2.text ?? '',
				motion: c.notifyExpression2.motion ?? 'none',
				motionIntensity: typeof c.notifyExpression2.motionIntensity === 'number' ? c.notifyExpression2.motionIntensity : 1,
				bubbleX: typeof c.notifyExpression2.bubbleX === 'number' ? c.notifyExpression2.bubbleX : 0.5,
				bubbleY: typeof c.notifyExpression2.bubbleY === 'number' ? c.notifyExpression2.bubbleY : 0.1,
				bubbleScale: typeof c.notifyExpression2.bubbleScale === 'number' ? c.notifyExpression2.bubbleScale : 1,
				bubbleTail: normalizeMascotBubbleTail(c.notifyExpression2.bubbleTail),
				exclaimEnabled: c.notifyExpression2.exclaimEnabled === true,
				eBubbleX: typeof c.notifyExpression2.eBubbleX === 'number' ? c.notifyExpression2.eBubbleX : 0.7,
				eBubbleY: typeof c.notifyExpression2.eBubbleY === 'number' ? c.notifyExpression2.eBubbleY : 0.05,
				eBubbleScale: typeof c.notifyExpression2.eBubbleScale === 'number' ? c.notifyExpression2.eBubbleScale : 1,
				eBubbleTail: normalizeMascotBubbleTail(c.notifyExpression2.eBubbleTail),
				textColor: c.notifyExpression2.textColor ?? null,
				eTextColor: c.notifyExpression2.eTextColor ?? null,
				bubbleShape: normalizeMascotBubbleShape(c.notifyExpression2.bubbleShape),
			} : null,
			birthdayExpression: c.birthdayExpression ? {
				url: c.birthdayExpression.url ?? null,
				driveFileId: c.birthdayExpression.driveFileId ?? null,
				label: c.birthdayExpression.label ?? '',
				text: c.birthdayExpression.text ?? '',
				motion: c.birthdayExpression.motion ?? 'none',
				motionIntensity: typeof c.birthdayExpression.motionIntensity === 'number' ? c.birthdayExpression.motionIntensity : 1,
				bubbleX: typeof c.birthdayExpression.bubbleX === 'number' ? c.birthdayExpression.bubbleX : 0.5,
				bubbleY: typeof c.birthdayExpression.bubbleY === 'number' ? c.birthdayExpression.bubbleY : 0.1,
				bubbleScale: typeof c.birthdayExpression.bubbleScale === 'number' ? c.birthdayExpression.bubbleScale : 1,
				bubbleTail: normalizeMascotBubbleTail(c.birthdayExpression.bubbleTail),
				textColor: c.birthdayExpression.textColor ?? null,
				bubbleShape: normalizeMascotBubbleShape(c.birthdayExpression.bubbleShape),
			} : null,
			charBirthdayEnabled: c.charBirthdayEnabled === true,
			charBirthdayMonth: typeof c.charBirthdayMonth === 'number' ? c.charBirthdayMonth : null,
			charBirthdayDay: typeof c.charBirthdayDay === 'number' ? c.charBirthdayDay : null,
			charBirthdayExpression: c.charBirthdayExpression ? {
				url: c.charBirthdayExpression.url ?? null,
				driveFileId: c.charBirthdayExpression.driveFileId ?? null,
				label: c.charBirthdayExpression.label ?? '',
				text: c.charBirthdayExpression.text ?? '',
				motion: c.charBirthdayExpression.motion ?? 'none',
				motionIntensity: typeof c.charBirthdayExpression.motionIntensity === 'number' ? c.charBirthdayExpression.motionIntensity : 1,
				bubbleX: typeof c.charBirthdayExpression.bubbleX === 'number' ? c.charBirthdayExpression.bubbleX : 0.5,
				bubbleY: typeof c.charBirthdayExpression.bubbleY === 'number' ? c.charBirthdayExpression.bubbleY : 0.1,
				bubbleScale: typeof c.charBirthdayExpression.bubbleScale === 'number' ? c.charBirthdayExpression.bubbleScale : 1,
				bubbleTail: normalizeMascotBubbleTail(c.charBirthdayExpression.bubbleTail),
				textColor: c.charBirthdayExpression.textColor ?? null,
				bubbleShape: normalizeMascotBubbleShape(c.charBirthdayExpression.bubbleShape),
			} : null,
		})) : [];
		showName.value = data.showName === true;
		const ai = characters.value.findIndex(c => c.id === data.activeCharacterId);
		activeCharIdx.value = ai >= 0 ? ai : 0;
	} catch {
		loadFailed.value = true;
	} finally {
		loading.value = false;
	}
}

async function agree() {
	if (loading.value || loadFailed.value || !canUseMascot.value || !terms.value.length) return;
	try {
		await misskeyApi('hata/consent/update', { type: 'mascot', agree: true });
		consented.value = true;
		if (characters.value.length === 0) addCharacter();
	} catch {
		os.alert({ type: 'error', text: copy.consentRecordFailed });
	}
}

function selectChar(ci:number) { activeCharIdx.value = ci; previewPhraseIdx.value = 0; }

function addCharacter() {
	if (characters.value.length >= limits.value.maxCharacters) return;
	characters.value.push({ id: genId(), name: '', expressions: [], phrases: [], notifyExpression: null, notifyExpression2: null, birthdayExpression: null, charBirthdayEnabled: false, charBirthdayMonth: null, charBirthdayDay: null, charBirthdayExpression: null, bubbleStyle: normalizeBubbleStyle(null), postFormDeco: null });
	activeCharIdx.value = characters.value.length - 1;
	previewPhraseIdx.value = 0;
}
async function removeCharacter(idx:number) {
	const { canceled } = await os.confirm({ type: 'warning', text: copy.confirmDeleteCharacter });
	if (canceled) return;
	characters.value.splice(idx, 1);
	if (activeCharIdx.value >= characters.value.length) activeCharIdx.value = Math.max(0, characters.value.length - 1);
}
function onName(ev:Event) { if (activeChar.value) activeChar.value.name = (ev.target as HTMLInputElement).value; }

async function addExpression() {
	const c = activeChar.value;
	if (!c || c.expressions.length >= limits.value.maxExpressions) return;
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) {
		os.alert({ type: 'warning', text: copy.chooseImageFile });
		return;
	}
	// フロントでも事前にサイズを弾く(サーバーでも検証される)
	if (typeof f.size === 'number' && f.size > 500 * 1024) {
		os.alert({ type: 'warning', text: copy.imageTooLarge500kb });
		return;
	}
	c.expressions.push({ id: genId(), label: '', url: f.url, driveFileId: f.id, bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left', motion: 'none', motionIntensity: 1, questionEnabled: false, qBubbleX: 0.7, qBubbleY: 0.05, qBubbleScale: 1, qBubbleTail: 'left', textColor: null, qTextColor: null, bubbleShape: 'round', eye: null });
}
function onExpLabel(ei:number, ev:Event) { const c = activeChar.value; if (c) c.expressions[ei].label = (ev.target as HTMLInputElement).value; }
// 文字色(表情ごと)。空/未指定はテーマ既定色。
function setExpTextColor(ei:number, ev:Event) { const c = activeChar.value; if (c) c.expressions[ei].textColor = (ev.target as HTMLInputElement).value; }
function setExpQTextColor(ei:number, ev:Event) { const c = activeChar.value; if (c) c.expressions[ei].qTextColor = (ev.target as HTMLInputElement).value; }
function clearExpTextColor(ei:number) { const c = activeChar.value; if (c) c.expressions[ei].textColor = null; }
function clearExpQTextColor(ei:number) { const c = activeChar.value; if (c) c.expressions[ei].qTextColor = null; }
function setNotifyTextColor(ev:Event) { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.textColor = (ev.target as HTMLInputElement).value; }
function setNotifyETextColor(ev:Event) { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.eTextColor = (ev.target as HTMLInputElement).value; }
function clearNotifyTextColor() { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.textColor = null; }
function clearNotifyETextColor() { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.eTextColor = null; }
function setBirthdayTextColor(ev:Event) { const c = activeChar.value; if (c && c.birthdayExpression) c.birthdayExpression.textColor = (ev.target as HTMLInputElement).value; }
function clearBirthdayTextColor() { const c = activeChar.value; if (c && c.birthdayExpression) c.birthdayExpression.textColor = null; }
function onExpMotion(ei:number, ev:Event) { const c = activeChar.value; if (c) c.expressions[ei].motion = (ev.target as HTMLSelectElement).value as any; }
function onExpIntensity(ei:number, ev:Event) { const c = activeChar.value; if (c) c.expressions[ei].motionIntensity = Math.min(2, Math.max(0.3, parseFloat((ev.target as HTMLInputElement).value))); }
function removeExpression(ei:number) {
	const c = activeChar.value; if (!c) return;
	const removed = c.expressions[ei];
	c.expressions.splice(ei, 1);
	c.phrases.forEach(p => { if (p.expressionId === removed.id) p.expressionId = null; });
}

function addPhrase() { const c = activeChar.value; if (!c || c.phrases.length >= limits.value.maxPhrases) return; c.phrases.push({ id: genId(), text: '', expressionId: null }); }
function onPhraseText(pi:number, ev:Event) { const c = activeChar.value; if (c) c.phrases[pi].text = (ev.target as HTMLInputElement).value; }
function setPhraseExp(pi:number, expId:string|null) { const c = activeChar.value; if (c) c.phrases[pi].expressionId = expId; }
function removePhrase(pi:number) { const c = activeChar.value; if (c) c.phrases.splice(pi, 1); }

// ===== 通知用の専用表情 =====
const notifyPreviewMode = ref(false);
const notify2PreviewMode = ref(false);
const birthdayPreviewMode = ref(false);
const charBirthdayPreviewMode = ref(false);
async function chooseNotifyImage() {
	const c = activeChar.value;
	if (!c) return;
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) { os.alert({ type: 'warning', text: copy.chooseImageFile }); return; }
	if (typeof f.size === 'number' && f.size > 500 * 1024) { os.alert({ type: 'warning', text: copy.imageTooLarge500kb }); return; }
	c.notifyExpression = {
		url: f.url, driveFileId: f.id, label: '', text: '',
		motion: 'none', motionIntensity: 1,
		bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left',
		exclaimEnabled: false, eBubbleX: 0.7, eBubbleY: 0.05, eBubbleScale: 1, eBubbleTail: 'left',
		textColor: null, eTextColor: null, bubbleShape: 'round',
	};
	notifyPreviewMode.value = true;
}
function clearNotify() { const c = activeChar.value; if (c) { c.notifyExpression = null; notifyPreviewMode.value = false; } }
function onNotifyField(key: string, ev: Event) {
	const c = activeChar.value;
	if (!c || !c.notifyExpression) return;
	const t = ev.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
	if (key === 'motionIntensity') { (c.notifyExpression as any)[key] = Math.min(2, Math.max(0.3, parseFloat(t.value))); }
	else { (c.notifyExpression as any)[key] = t.value; }
}
function toggleNotifyExclaim() { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.exclaimEnabled = !c.notifyExpression.exclaimEnabled; }
function setNotifyEScale(ev: Event) { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.eBubbleScale = Math.min(1.6, Math.max(0.6, parseFloat((ev.target as HTMLInputElement).value))); }

function setNotifyETail(tail: MascotBubbleTail) { const c = activeChar.value; if (c && c.notifyExpression) c.notifyExpression.eBubbleTail = tail; }
// ===== 通知用表情(2つ目) =====
async function chooseNotifyImage2() {
	const c = activeChar.value;
	if (!c) return;
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) { os.alert({ type: 'warning', text: copy.chooseImageFile }); return; }
	if (typeof f.size === 'number' && f.size > 500 * 1024) { os.alert({ type: 'warning', text: copy.imageTooLarge500kb }); return; }
	c.notifyExpression2 = {
		url: f.url, driveFileId: f.id, label: '', text: '',
		motion: 'none', motionIntensity: 1,
		bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left',
		exclaimEnabled: false, eBubbleX: 0.7, eBubbleY: 0.05, eBubbleScale: 1, eBubbleTail: 'left',
		textColor: null, eTextColor: null, bubbleShape: 'round',
	};
	notify2PreviewMode.value = true;
	notifyPreviewMode.value = false; birthdayPreviewMode.value = false; charBirthdayPreviewMode.value = false;
}
function clearNotify2() { const c = activeChar.value; if (c) { c.notifyExpression2 = null; notify2PreviewMode.value = false; } }
function onNotify2Field(key: string, ev: Event) {
	const c = activeChar.value;
	if (!c || !c.notifyExpression2) return;
	const t = ev.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
	if (key === 'motionIntensity') { (c.notifyExpression2 as any)[key] = Math.min(2, Math.max(0.3, parseFloat(t.value))); }
	else { (c.notifyExpression2 as any)[key] = t.value; }
}
function setNotify2TextColor(ev:Event) { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.textColor = (ev.target as HTMLInputElement).value; }
function setNotify2ETextColor(ev:Event) { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.eTextColor = (ev.target as HTMLInputElement).value; }
function clearNotify2TextColor() { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.textColor = null; }
function clearNotify2ETextColor() { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.eTextColor = null; }
function toggleNotify2Exclaim() { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.exclaimEnabled = !c.notifyExpression2.exclaimEnabled; }
function setNotify2EScale(ev: Event) { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.eBubbleScale = Math.min(1.6, Math.max(0.6, parseFloat((ev.target as HTMLInputElement).value))); }

function setNotify2ETail(tail: MascotBubbleTail) { const c = activeChar.value; if (c && c.notifyExpression2) c.notifyExpression2.eBubbleTail = tail; }
function selectNotify2Preview() { notifyPreviewMode.value = false; birthdayPreviewMode.value = false; charBirthdayPreviewMode.value = false; notify2PreviewMode.value = true; }
function selectNotifyPreview() { notify2PreviewMode.value = false; birthdayPreviewMode.value = false; charBirthdayPreviewMode.value = false; notifyPreviewMode.value = true; }
function selectPreviewPhrase(pi: number) { notifyPreviewMode.value = false; notify2PreviewMode.value = false; birthdayPreviewMode.value = false; charBirthdayPreviewMode.value = false; previewPhraseIdx.value = pi; }

// ===== 誕生日用の専用表情(！なし) =====
async function chooseBirthdayImage() {
	const c = activeChar.value;
	if (!c) return;
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) { os.alert({ type: 'warning', text: copy.chooseImageFile }); return; }
	if (typeof f.size === 'number' && f.size > 500 * 1024) { os.alert({ type: 'warning', text: copy.imageTooLarge500kb }); return; }
	c.birthdayExpression = {
		url: f.url, driveFileId: f.id, label: '', text: '',
		motion: 'none', motionIntensity: 1,
		bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left',
		textColor: null, bubbleShape: 'round',
	};
	notifyPreviewMode.value = false;
	birthdayPreviewMode.value = true;
}
function clearBirthday() { const c = activeChar.value; if (c) { c.birthdayExpression = null; birthdayPreviewMode.value = false; } }
function onBirthdayField(key: string, ev: Event) {
	const c = activeChar.value;
	if (!c || !c.birthdayExpression) return;
	const t = ev.target as HTMLInputElement | HTMLSelectElement;
	if (key === 'motionIntensity') { (c.birthdayExpression as any)[key] = Math.min(2, Math.max(0.3, parseFloat(t.value))); }
	else { (c.birthdayExpression as any)[key] = t.value; }
}
function selectBirthdayPreview() { notifyPreviewMode.value = false; notify2PreviewMode.value = false; charBirthdayPreviewMode.value = false; birthdayPreviewMode.value = true; }

// ===== キャラ自身の誕生日 =====
function toggleCharBirthday() { const c = activeChar.value; if (c) c.charBirthdayEnabled = !c.charBirthdayEnabled; }
function setCharBirthdayMonth(ev: Event) { const c = activeChar.value; if (!c) return; const v = parseInt((ev.target as HTMLInputElement).value, 10); c.charBirthdayMonth = (Number.isFinite(v) && v >= 1 && v <= 12) ? v : null; }
function setCharBirthdayDay(ev: Event) { const c = activeChar.value; if (!c) return; const v = parseInt((ev.target as HTMLInputElement).value, 10); c.charBirthdayDay = (Number.isFinite(v) && v >= 1 && v <= 31) ? v : null; }
async function chooseCharBirthdayImage() {
	const c = activeChar.value;
	if (!c) return;
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) { os.alert({ type: 'warning', text: copy.chooseImageFile }); return; }
	if (typeof f.size === 'number' && f.size > 500 * 1024) { os.alert({ type: 'warning', text: copy.imageTooLarge500kb }); return; }
	c.charBirthdayExpression = {
		url: f.url, driveFileId: f.id, label: '', text: '',
		motion: 'none', motionIntensity: 1,
		bubbleX: 0.5, bubbleY: 0.1, bubbleScale: 1, bubbleTail: 'left',
		textColor: null, bubbleShape: 'round',
	};
	notifyPreviewMode.value = false;
	birthdayPreviewMode.value = false;
	charBirthdayPreviewMode.value = true;
}
function clearCharBirthday() { const c = activeChar.value; if (c) { c.charBirthdayExpression = null; charBirthdayPreviewMode.value = false; } }
function onCharBirthdayField(key: string, ev: Event) {
	const c = activeChar.value;
	if (!c || !c.charBirthdayExpression) return;
	const t = ev.target as HTMLInputElement | HTMLSelectElement;
	if (key === 'motionIntensity') { (c.charBirthdayExpression as any)[key] = Math.min(2, Math.max(0.3, parseFloat(t.value))); }
	else { (c.charBirthdayExpression as any)[key] = t.value; }
}
function setCharBirthdayTextColor(ev:Event) { const c = activeChar.value; if (c && c.charBirthdayExpression) c.charBirthdayExpression.textColor = (ev.target as HTMLInputElement).value; }
function clearCharBirthdayTextColor() { const c = activeChar.value; if (c && c.charBirthdayExpression) c.charBirthdayExpression.textColor = null; }
function selectCharBirthdayPreview() { notifyPreviewMode.value = false; notify2PreviewMode.value = false; birthdayPreviewMode.value = false; charBirthdayPreviewMode.value = true; }

// ===== 旗鯖fork(マスコットのパワーアップ): 吹き出しの形 =====
const shapeLabels: Record<MascotBubbleShape, string> = {
	round: copy.shapeRound, oval: copy.shapeOval, square: copy.shapeSquare, cloud: copy.shapeCloud, burst: copy.shapeBurst, wavy: copy.shapeWavy,
};
const shapeOptions = MASCOT_BUBBLE_SHAPES.map(value => ({ value, label: shapeLabels[value], ...bubbleShapePaths(value, 44, 22, 'bottom') }));

function setBubbleShape(shape: MascotBubbleShape) {
	const target = targetExpr();
	if (target) target.bubbleShape = shape;
}

// プレビュー中の形を、このキャラの全部の吹き出し(通常の表情・専用表情)に使う
function applyShapeToAll() {
	const c = activeChar.value;
	if (!c) return;
	const shape = previewBubbleShape.value;
	for (const e of c.expressions) e.bubbleShape = shape;
	for (const special of [c.notifyExpression, c.notifyExpression2, c.birthdayExpression, c.charBirthdayExpression]) {
		if (special) special.bubbleShape = shape;
	}
}

// ===== 旗鯖fork(マスコットのパワーアップ): 吹き出しの見た目(キャラ共通) =====
const enterOptions = MASCOT_BUBBLE_ENTERS.map(value => ({ value, label: { none: copy.motionNoneShort, fade: copy.enterFade, pop: copy.enterPop, rise: copy.enterRise, stretch: copy.enterStretch, type: copy.enterType }[value] }));
const exitOptions = MASCOT_BUBBLE_EXITS.map(value => ({ value, label: { none: copy.motionNoneShort, fade: copy.exitFade, shrink: copy.exitShrink, float: copy.exitFloat }[value] }));
const speedOptions = MASCOT_BUBBLE_SPEEDS.map(value => ({ value, label: { slow: copy.speedSlow, normal: copy.speedNormal, fast: copy.speedFast }[value] }));

function setBubbleStyle<K extends keyof MascotBubbleStyle>(key: K, value: MascotBubbleStyle[K]) {
	const c = activeChar.value;
	if (c) c.bubbleStyle = normalizeBubbleStyle({ ...c.bubbleStyle, [key]: value });
}

function setBubbleStyleNumber(key: 'borderWidth', ev: Event, min: number, max: number) {
	const v = parseFloat((ev.target as HTMLInputElement).value);
	setBubbleStyle(key, Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 1);
}

function setBubbleStyleColor(key: 'borderColor' | 'bgColor', ev: Event) {
	setBubbleStyle(key, (ev.target as HTMLInputElement).value);
}

function clearBubbleStyleColor(key: 'borderColor' | 'bgColor') {
	setBubbleStyle(key, null);
}

// 「動きを再生」: いったん吹き出しを消して出し直す(退場→登場が見える)
// 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 一時停止中でも、押したときの1回だけは動かす(はっきり頼まれた動き)。
const previewReplayHidden = ref(false);
const previewReplayActive = ref(false);
let previewReplayTimer: number | null = null;

function replayPreviewMotion() {
	previewReplayHidden.value = true;
	previewReplayActive.value = true;
	window.setTimeout(() => { previewReplayHidden.value = false; }, 450);
	if (previewReplayTimer != null) window.clearTimeout(previewReplayTimer);
	// 退場(〜450ms)と登場(ゆっくり・一文字ずつでも数秒)が終わるまで
	previewReplayTimer = window.setTimeout(() => { previewReplayActive.value = false; previewReplayTimer = null; }, 4000);
}

onUnmounted(() => { if (previewReplayTimer != null) window.clearTimeout(previewReplayTimer); });

// ===== 旗鯖fork(マスコットの瞳の編集を落ち着かせる): プレビューの一時停止 =====
// 編集中に立ち絵が揺れたり瞳が追ったりすると酔うので、止められるようにする。開いたときはいつも止まっている。
// 止めるもの: 立ち絵の動き・瞳の追従・吹き出しの登場/退場(「動きを再生」を押したときの1回は除く)。
const previewPaused = ref(true);
const previewPlaying = computed(() => !previewPaused.value && previewMotionAllowed.value);
const previewBubbleAnimate = computed(() => previewMotionAllowed.value && (!previewPaused.value || previewReplayActive.value));
// 瞳をドラッグしている間は、再生中でも瞳を追わせない(つかんだ瞳が手元から逃げないように)
const draggingPupil = ref(false);

// ===== 旗鯖fork(マスコットのパワーアップ): 目の追従(通常の表情だけ) =====
// 旗鯖fork(マスコットの瞳を増やす): 瞳は最大4つ。瞳ごとに絵・位置・大きさ・左右反転・重ね順・可動域・なめらかさを持つ。
//   今までの1枚重ねの瞳は「大きさ100%・真ん中・元の目線の基準」の瞳1つとして見せ、触ったときに新しい形へ移す
//   (触らなければ今の形のまま保存する＝互換性)。
const cssModule = useCssModule();
const previewIsExpression = computed(() => !notifyPreviewMode.value && !notify2PreviewMode.value && !birthdayPreviewMode.value && !charBirthdayPreviewMode.value);
const previewPupils = computed<MascotPupil[]>(() => previewIsExpression.value ? eyePupils(normalizeEye(previewExpression.value?.eye)) : []);
const maxPupils = MAX_MASCOT_PUPILS;
const pupilLayers = ['back', 'front'] as const;
const selectedPupilIdx = ref(0);
const selectedPupilIndex = computed(() => previewPupils.value.length === 0 ? -1 : Math.min(selectedPupilIdx.value, previewPupils.value.length - 1));
const selectedPupil = computed<MascotPupil | null>(() => previewPupils.value[selectedPupilIndex.value] ?? null);
watch(() => previewExpression.value?.id, () => { selectedPupilIdx.value = 0; });
// 瞳をつかむ所。選んでいる瞳を最後に(＝上に)描く。小さい瞳でもつかめるよう、つかむ所は最低 12(拡大前の座標)。
const pupilGuides = computed(() => {
	const width = previewArtBox.value.width;
	const height = previewArtBox.value.height;
	const guides = previewPupils.value.map((pupil, index) => ({ pupil, index, hitW: Math.max(12, pupil.size * width), hitH: Math.max(12, pupil.size * height) }));
	const selected = selectedPupilIndex.value;
	return [...guides.filter(g => g.index !== selected), ...guides.filter(g => g.index === selected)];
});
const eyeGuideShown = ref(true);
const previewMotionClass = computed(() => {
	// 立ち絵の動きは今までどおり「動きを減らす」では止めない(動きの種類を選ぶための見本)。一時停止だけで止める。
	if (previewPaused.value) return '';
	const m = previewExpression.value?.motion;
	return m === 'bounce' ? cssModule.motionBounce : m === 'shake' ? cssModule.motionShake : m === 'sway' ? cssModule.motionSway : m === 'spin' ? cssModule.motionSpin : '';
});

// 瞳の画像を選ぶ(500KB以下・画像のみ。サーバーでも検証される)
async function pickMascotImage(): Promise<{ url: string; id: string } | null> {
	const files = await chooseDriveFile({ multiple: false }).catch(() => []);
	if (files.length === 0) return null;
	const f = files[0];
	if (!f.type || !f.type.startsWith('image/')) { os.alert({ type: 'warning', text: copy.chooseImageFile }); return null; }
	if (typeof f.size === 'number' && f.size > 500 * 1024) { os.alert({ type: 'warning', text: copy.imageTooLarge500kb }); return null; }
	return { url: f.url, id: f.id };
}

function expressionTarget(): Expression | null {
	return previewIsExpression.value ? targetExpr() : null;
}

/** 瞳の一覧を書き換える(今までの形の瞳もここで新しい形に移る)。 */
function editPupils(mutate: (pupils: MascotPupil[]) => void) {
	const target = expressionTarget();
	if (!target?.eye) return;
	const pupils = eyePupils(normalizeEye(target.eye)).map(p => ({ ...p }));
	mutate(pupils);
	target.eye = normalizeEye({ pupils });
}

async function toggleEye() {
	const target = expressionTarget();
	if (!target) return;
	if (target.eye) { target.eye = null; return; }
	const picked = await pickMascotImage();
	if (!picked) return;
	target.eye = normalizeEye({ pupils: [{ url: picked.url, driveFileId: picked.id }] });
	selectedPupilIdx.value = 0;
}

async function chooseEyeImage() {
	const index = selectedPupilIndex.value;
	if (index < 0) return;
	const picked = await pickMascotImage();
	if (picked) editPupils(pupils => { if (pupils[index]) pupils[index] = { ...pupils[index], url: picked.url, driveFileId: picked.id }; });
}

function setEyeField<K extends 'order' | 'flip' | 'size' | 'rangeX' | 'rangeY' | 'smooth'>(key: K, value: MascotPupil[K]) {
	const index = selectedPupilIndex.value;
	if (index >= 0) editPupils(pupils => { if (pupils[index]) pupils[index] = { ...pupils[index], [key]: value }; });
}

function setEyeNumber(key: 'size' | 'rangeX' | 'rangeY' | 'smooth', ev: Event, min: number, max: number) {
	const v = parseFloat((ev.target as HTMLInputElement).value);
	if (Number.isFinite(v)) setEyeField(key, Math.min(max, Math.max(min, v)));
}

function copySelectedPupil(mirror: boolean) {
	const index = selectedPupilIndex.value;
	if (index < 0 || previewPupils.value.length >= MAX_MASCOT_PUPILS) return;
	editPupils(pupils => { pupils.push(copyPupil(pupils[index], mirror)); });
	selectedPupilIdx.value = previewPupils.value.length - 1;
}

async function addPupil() {
	if (previewPupils.value.length === 0 || previewPupils.value.length >= MAX_MASCOT_PUPILS) return;
	const picked = await pickMascotImage();
	if (!picked) return;
	editPupils(pupils => {
		const added = normalizePupil({ url: picked.url, driveFileId: picked.id });
		if (added && pupils.length < MAX_MASCOT_PUPILS) pupils.push(added);
	});
	selectedPupilIdx.value = previewPupils.value.length - 1;
}

function removeSelectedPupil() {
	const index = selectedPupilIndex.value;
	if (index < 0 || previewPupils.value.length <= 1) return;
	editPupils(pupils => { pupils.splice(index, 1); });
	selectedPupilIdx.value = Math.max(0, Math.min(index, previewPupils.value.length - 1));
}

// プレビューの立ち絵の枠(拡大前の座標)。瞳と可動域の輪をここに重ねる。
const previewImgEl = shallowRef<HTMLImageElement | null>(null);
const previewArtBox = ref({ left: 0, top: 0, width: 0, height: 0 });

function measurePreviewArt() {
	const el = previewImgEl.value;
	if (el) previewArtBox.value = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
}

watch([previewExpression, () => previewPupils.value.length], () => nextTick(measurePreviewArt), { flush: 'post' });
const previewArtStyle = computed(() => ({
	left: `${previewArtBox.value.left}px`, top: `${previewArtBox.value.top}px`,
	width: `${previewArtBox.value.width}px`, height: `${previewArtBox.value.height}px`,
}));
const finePointer = window.matchMedia?.('(pointer: fine)')?.matches !== false;
// 瞳を追わせるのは、再生中で、瞳をドラッグしていないときだけ(止めている間は瞳は正面で静止)
const previewEyeFollowing = computed(() => previewPupils.value.some(p => !!p.url) && previewPlaying.value && !draggingPupil.value);
const previewEyeFollower = createEyeFollower({
	active: () => previewEyeFollowing.value,
	configs: () => previewPupils.value.map(pupilFollowConfig),
	image: () => previewImgEl.value,
	flip: () => false,
	mode: () => finePointer ? 'pointer' : 'tap',
	returnMs: () => {
		const s = displaySettings.value.eyeReturnSec;
		return (typeof s === 'number' && Number.isFinite(s) ? Math.min(30, Math.max(1, s)) : 3) * 1000;
	},
	restartOn: [previewScale, previewArtBox],
});
onUnmounted(() => { previewEyeFollower.dispose(); });

function previewPupilItemStyle(p: MascotPupil, index: number) {
	const offset = previewEyeFollowing.value ? previewEyeFollower.offsets.value[index] : null;
	const shift = offset ? ` translate(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px)` : '';
	return {
		left: `${p.x * 100}%`, top: `${p.y * 100}%`,
		width: `${p.size * 100}%`, height: `${p.size * 100}%`,
		transform: `translate(-50%, -50%)${shift}`,
	};
}

// 瞳(点線の四角)をドラッグして、その瞳を目の位置へ動かす(動かした瞳は自分の中心から見る)
// 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 四角のどこをつかんでも瞳が手元へ飛ばないよう、つかんだ所と瞳の中心のずれを保つ。
//   ドラッグ中は瞳の追従を止める。
function onPupilHandlePointerDown(index: number, ev: PointerEvent) {
	const el = previewImgEl.value;
	const pupil = previewPupils.value[index];
	if (!el || !pupil) return;
	ev.preventDefault();
	ev.stopPropagation();
	selectedPupilIdx.value = index;
	draggingPupil.value = true;
	const start = el.getBoundingClientRect();
	const grab = start.width > 0 && start.height > 0
		? { x: (ev.clientX - start.left) / start.width - pupil.x, y: (ev.clientY - start.top) / start.height - pupil.y }
		: { x: 0, y: 0 };
	const move = (mv: PointerEvent) => {
		const rect = el.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) return;
		const x = Math.round(Math.min(1, Math.max(0, (mv.clientX - rect.left) / rect.width - grab.x)) * 1000) / 1000;
		const y = Math.round(Math.min(1, Math.max(0, (mv.clientY - rect.top) / rect.height - grab.y)) * 1000) / 1000;
		editPupils(pupils => { if (pupils[index]) pupils[index] = { ...pupils[index], x, y, gx: null, gy: null }; });
	};
	const up = () => {
		draggingPupil.value = false;
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
	};
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
}

// ===== 旗鯖fork(マスコットのパワーアップ): 投稿フォーム用の装飾 =====
const decoEnterOptions = MASCOT_DECO_ENTERS.map(value => ({ value, label: { none: copy.motionNoneShort, peek: copy.decoEnterPeek, pop: copy.decoEnterPop }[value] }));

async function choosePostFormDeco() {
	const c = activeChar.value;
	if (!c) return;
	const picked = await pickMascotImage();
	if (!picked) return;
	// 位置は残す(絵だけ差し替えたとき、合わせた位置を失わない)
	c.postFormDeco = normalizePostFormDeco({ ...(c.postFormDeco ?? {}), url: picked.url, driveFileId: picked.id });
}

function removePostFormDeco() {
	const c = activeChar.value;
	if (c) c.postFormDeco = null;
}

function setPostFormDecoEnter(enter: MascotDecoEnter) {
	const c = activeChar.value;
	if (c?.postFormDeco) c.postFormDeco = { ...c.postFormDeco, enter };
}

// 本物の投稿フォームを位置調整モードで開く。保存は作業中のデータに戻すだけ(サーバーへはこの画面の保存ボタンで)。
// Hataskey UI の通常表示だけ(装飾を出すのもそこだけなので、他の UI では本物のフォームで合わせられない)。
async function openPostFormDecoAdjust() {
	const c = activeChar.value;
	if (!c?.postFormDeco) return;
	const [{ miLocalStorage }, { prefer }, { deviceKind }, { mascotDecoAdjustSession }] = await Promise.all([
		import('@/local-storage.js'), import('@/preferences.js'), import('@/utility/device-kind.js'), import('@/utility/mascot-postform-deco.js'),
	]);
	if (miLocalStorage.getItem('ui') !== 'simple' || prefer.s['simpleUi.deckMode'] === true) {
		os.alert({ type: 'info', text: copy.adjustOnlyHataskeyUi });
		return;
	}
	const characterId = c.id;
	mascotDecoAdjustSession.value = {
		deco: JSON.parse(JSON.stringify(c.postFormDeco)),
		device: deviceKind === 'desktop' ? 'pc' : 'sp',
		done: (next) => {
			if (!next || settingsClosed) return;
			const target = characters.value.find(x => x.id === characterId);
			if (!target?.postFormDeco) return;
			// 調整中に絵が差し替えられていても、位置だけを戻す
			target.postFormDeco = normalizePostFormDeco({ ...target.postFormDeco, pc: next.pc, sp: next.sp });
			os.toast(copy.decoSavedToSettings);
		},
	};
	// Hatask・HataGoes のホームなどは os.post を自前の投稿欄へ横取りするので、必ず標準の投稿フォームを開く
	//(横取りされると位置調整の状態だけが残り、次の普通の投稿で急に調整モードになってしまう)
	void os.postDirect({});
}

function decoReadout(p: MascotDecoPlacement): string {
	return copyx.decoReadout({ size: p.size, x: p.x, y: p.y, layer: p.layer === 'front' ? copy.decoLayerFront : copy.decoLayerClip }) + (p.flip ? copy.decoReadoutFlip : '');
}

// ===== 旗鯖fork(マスコットのパワーアップ): 表示設定(端末共通)の数値・色・既定オンの切替 =====
function setDisplayNumber(key: 'floatingOutlineWidth' | 'eyeReturnSec', ev: Event, min: number, max: number, fallback: number, round = false) {
	const raw = parseFloat((ev.target as HTMLInputElement).value);
	const v = Number.isFinite(raw) ? Math.min(max, Math.max(min, round ? Math.round(raw) : raw)) : fallback;
	saveDisplaySettings({ ...displaySettings.value, [key]: v });
}

function setDisplayColor(key: 'floatingOutlineColor', ev: Event, fallback: string) {
	const v = (ev.target as HTMLInputElement).value;
	saveDisplaySettings({ ...displaySettings.value, [key]: /^#[0-9a-f]{6}$/i.test(v) ? v : fallback });
}

// 既定がオンの項目(古い保存データには項目自体が無い＝オン扱い)
function toggleDisplayDefaultOn(key: 'eyeFollowDesktop' | 'eyeFollowMobile' | 'postFormDecoDesktop') {
	saveDisplaySettings({ ...displaySettings.value, [key]: displaySettings.value[key] === false });
}

function toggleDisplay(key: keyof MascotDisplaySettings) {
	const next = { ...displaySettings.value, [key]: !displaySettings.value[key] };
	saveDisplaySettings(next);
}
function setNotifyDuration(ev: Event) {
	const v = parseInt((ev.target as HTMLInputElement).value, 10);
	const sec = Number.isFinite(v) ? Math.min(60, Math.max(1, v)) : 3;
	saveDisplaySettings({ ...displaySettings.value, notifyDurationSec: sec });
}
function clampIdle(v: number, fallback: number): number {
	return Number.isFinite(v) ? Math.min(1800, Math.max(5, Math.round(v))) : fallback;
}
function setIdlePreset(min: number, max: number) {
	saveDisplaySettings({ ...displaySettings.value, idleMinSec: min, idleMaxSec: max });
}
function isIdlePreset(min: number, max: number): boolean {
	return displaySettings.value.idleMinSec === min && displaySettings.value.idleMaxSec === max;
}
function setIdleMin(ev: Event) {
	const v = clampIdle(parseInt((ev.target as HTMLInputElement).value, 10), 5);
	saveDisplaySettings({ ...displaySettings.value, idleMinSec: v });
}
function setIdleMax(ev: Event) {
	const v = clampIdle(parseInt((ev.target as HTMLInputElement).value, 10), 12);
	saveDisplaySettings({ ...displaySettings.value, idleMaxSec: v });
}
function setBackdropOpacity(ev: Event) {
	const v = parseFloat((ev.target as HTMLInputElement).value);
	const o = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.25;
	saveDisplaySettings({ ...displaySettings.value, floatingBackdropOpacity: o });
}
function setBackdropColor(ev: Event) {
	const v = (ev.target as HTMLInputElement).value;
	const color = /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000';
	saveDisplaySettings({ ...displaySettings.value, floatingBackdropColor: color });
}

// 旗鯖fork: 保存前バリデーション。マスコットを動かす上で支障が出る設定ミスを検出する。
// エラーが1件でもあれば保存ボタンをグレアウトし、理由を画面に表示する。
function hasImage(x: { url?: string | null; driveFileId?: string | null } | null | undefined): boolean {
	return !!(x && ((typeof x.url === 'string' && x.url !== '') || (typeof x.driveFileId === 'string' && x.driveFileId !== '')));
}
const validationErrors = computed<string[]>(() => {
	const errors: string[] = [];
	// 旗鯖fork: 読み込み中は characters.value が空配列のため for ループが回らず errors=[] となり
	// canSave=true で保存ボタンが押せてしまう (= 空データを backend に送って保存失敗 or 空保存) という
	// race condition を防ぐ。読み込み完了するまで保存ボタンを無効化する。
	if (loading.value) {
		errors.push(copy.loadingValidation);
		return errors;
	}
	// 旗鯖fork: キャラクターが 0 体だと立ち絵の検証ループが回らず canSave=true になり
	// 「マスコット未設定で保存できる→フローティング ON だけが立って通知が消える」原因に。
	// 最低 1 体のキャラクターを要求する。
	if (characters.value.length === 0) {
		errors.push(copy.addCharacterRequired);
		return errors;
	}
	for (const c of characters.value) {
		const who = c.name && c.name !== '' ? copyx.quotedName({ name: c.name }) : copy.unnamedCharacter;
		// 表情が1つも無い
		if (c.expressions.length === 0) {
			errors.push(copyx.characterNoExpression({ character: who }));
		}
		// 各表情に画像実体が無い
		for (const e of c.expressions) {
			if (!hasImage(e)) {
				const label = e.label && e.label !== '' ? copyx.quotedName({ name: e.label }) : copy.untitled;
				errors.push(copyx.expressionMissingImage({ character: who, expression: label }));
			}
		}
		// 通知用表情: 設定枠があるのに画像が無い
		if (c.notifyExpression != null && !hasImage(c.notifyExpression)) {
			errors.push(copyx.notificationImageMissing({ character: who }));
		}
		if (c.notifyExpression2 != null && !hasImage(c.notifyExpression2)) {
			errors.push(copyx.notificationSecondImageMissing({ character: who }));
		}
		// 誕生日表示
		if (c.birthdayExpression != null && !hasImage(c.birthdayExpression)) {
			errors.push(copyx.birthdayImageMissing({ character: who }));
		}
		// キャラ誕生日: 有効なのに月日が未入力
		if (c.charBirthdayEnabled) {
			if (c.charBirthdayMonth == null || c.charBirthdayDay == null) {
				errors.push(copyx.characterBirthdayDateMissing({ character: who }));
			}
			if (c.charBirthdayExpression != null && !hasImage(c.charBirthdayExpression)) {
				errors.push(copyx.characterBirthdayImageMissing({ character: who }));
			}
		}
	}
	return errors;
});
const canSave = computed<boolean>(() => validationErrors.value.length === 0);

async function save() {
	if (transferBusy.value) return;
	// 旗鯖fork: 保険。UI上はボタンをグレアウトしているが、万一すり抜けても設定ミスは保存させない。
	if (!canSave.value) {
		os.alert({ type: 'error', text: validationErrors.value[0] ?? copy.invalidSettings });
		return;
	}
	saving.value = true;
	try {
		await misskeyApi('hata/mascot/update', {
			characters: characters.value.map(c => ({
				id: c.id,
				name: c.name,
				expressions: c.expressions.map(e => ({ id: e.id, label: e.label, url: e.url, driveFileId: e.driveFileId, bubbleX: e.bubbleX, bubbleY: e.bubbleY, bubbleScale: e.bubbleScale, bubbleTail: e.bubbleTail, motion: e.motion, motionIntensity: e.motionIntensity, questionEnabled: e.questionEnabled, qBubbleX: e.qBubbleX, qBubbleY: e.qBubbleY, qBubbleScale: e.qBubbleScale, qBubbleTail: e.qBubbleTail, textColor: e.textColor ?? null, qTextColor: e.qTextColor ?? null, bubbleShape: e.bubbleShape, eye: e.eye })),
				phrases: c.phrases.map(p => ({ id: p.id, text: p.text, expressionId: p.expressionId })),
				// 旗鯖fork(マスコットのパワーアップ)
				bubbleStyle: c.bubbleStyle,
				postFormDeco: c.postFormDeco,
				notifyExpression: c.notifyExpression && (c.notifyExpression.url || c.notifyExpression.driveFileId) ? c.notifyExpression : null,
				notifyExpression2: c.notifyExpression2 && (c.notifyExpression2.url || c.notifyExpression2.driveFileId) ? c.notifyExpression2 : null,
				birthdayExpression: c.birthdayExpression && (c.birthdayExpression.url || c.birthdayExpression.driveFileId) ? c.birthdayExpression : null,
				charBirthdayEnabled: c.charBirthdayEnabled,
				charBirthdayMonth: c.charBirthdayMonth,
				charBirthdayDay: c.charBirthdayDay,
				charBirthdayExpression: c.charBirthdayExpression && (c.charBirthdayExpression.url || c.charBirthdayExpression.driveFileId) ? c.charBirthdayExpression : null,
			})),
			activeCharacterId: activeChar.value?.id ?? null,
			showName: showName.value,
		});
		await loadMascot(true);
		os.toast(copy.saved);
	} catch (err:any) {
		const code = err?.code ?? err?.id;
		os.alert({ type: 'error', text: code ? copyx.saveFailedWithCode({ code }) : copy.saveFailed });
	} finally {
		saving.value = false;
	}
}

// ===== .hmtk インポート/エクスポート =====
// 1キャラ単位で画像を同梱して書き出し、読み込み先のドライブ画像へ復元する。
// v1のURL参照形式も、元の画像を取得できる場合は読み込める。
const HMTK_FORMAT = 'hmtk';
const HMTK_VERSION = 2;
type HmtkFile = {
	format: typeof HMTK_FORMAT;
	version: number;
	exportedAt: number;
	character: Character;
	assets?: MascotTransferAsset[];
	floating: {
		floatingBackdropOpacity: number; floatingBackdropColor: string;
		floatingEnabledDesktop: boolean; floatingEnabledMobile: boolean;
		idleMinSec: number; idleMaxSec: number;
	};
	showName: boolean;
};

// 色文字列を #rgb / #rrggbb のみ許容(それ以外は null)。サーバーの sanitizeColor と整合させる。
function sanitizeColorOrNull(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : null;
}
// インポートされた画像URLを検証する。表示時に <img src> として使われるため、
// javascript:/data:/vbscript:/file: などの危険スキームや、文字列でない値を弾く。
// 許可するのは http(s) の絶対URL と、ドライブが返す '/' 始まりの相対パスのみ。
// 不正・空の場合は '' を返す(画像なし扱い。インポートが失敗するのではなく、その画像だけ無効化される)。
function sanitizeImageUrl(v: unknown): string {
	if (typeof v !== 'string') return '';
	const s = v.trim();
	if (s === '' || s.length > 2048) return '';
	// 相対パス(ドライブの /files/... 等)は許可
	if (s.startsWith('/') && !s.startsWith('//')) return s;
	try {
		const u = new URL(s);
		return (u.protocol === 'http:' || u.protocol === 'https:') ? s : '';
	} catch {
		// 絶対URLとしてパースできない(スキーム無しの裸文字列など)は弾く
		return '';
	}
}
// driveFileId は表示時に url のフォールバックキーになるだけだが、無制限の文字列を保持する必要はない。
// 文字列でなければ null、長すぎるものも null に矯正する。
function sanitizeDriveFileId(v: unknown): string | null {
	if (typeof v !== 'string') return null;
	const s = v.trim();
	return (s !== '' && s.length <= 256) ? s : null;
}
function clampNum(v: unknown, min: number, max: number, fallback: number): number {
	const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
	return Math.min(max, Math.max(min, n));
}
function asMotion(v: unknown): 'none' | 'bounce' | 'shake' | 'sway' | 'spin' {
	return (v === 'bounce' || v === 'shake' || v === 'sway' || v === 'spin') ? v : 'none';
}

function asTail(v: unknown): MascotBubbleTail {
	return normalizeMascotBubbleTail(v);
}

// インポートしたキャラを内部の Character 型に正規化する(未知フィールド除去・型矯正・id振り直し)。
// keepExprKeys/keepPhraseKeys が渡されたら、その元index(文字列)に該当する表情/文言だけを採用する。
// 表情の id は振り直すが、文言→表情の紐付け(expressionId)は旧id→新idの対応表で復元する。
function normalizeImportedCharacter(raw: any, keepExprKeys?: string[], keepPhraseKeys?: string[]): Character {
	const rawExprs: any[] = Array.isArray(raw?.expressions) ? raw.expressions : [];
	const rawPhrases: any[] = Array.isArray(raw?.phrases) ? raw.phrases : [];

	// 採用する元indexの集合(未指定なら先頭から上限ぶん)。
	const exprKeep = keepExprKeys ?? rawExprs.slice(0, limits.value.maxExpressions).map((_, i) => String(i));
	const phraseKeep = keepPhraseKeys ?? rawPhrases.slice(0, limits.value.maxPhrases).map((_, i) => String(i));
	const exprKeepSet = new Set(exprKeep);
	const phraseKeepSet = new Set(phraseKeep);

	// 旧expressionId -> 新id の対応表(紐付け復元用)。採用された表情のみ登録する。
	const idMap = new Map<string, string>();
	const expressions: Expression[] = [];
	rawExprs.forEach((e: any, i: number) => {
		if (!exprKeepSet.has(String(i))) return;
		if (expressions.length >= limits.value.maxExpressions) return;
		const newId = genId();
		if (typeof e?.id === 'string') idMap.set(e.id, newId);
		expressions.push({
			id: newId, label: typeof e?.label === 'string' ? e.label : '', url: sanitizeImageUrl(e?.url), driveFileId: sanitizeDriveFileId(e?.driveFileId),
			bubbleX: clampNum(e?.bubbleX, 0, 1, 0.5), bubbleY: clampNum(e?.bubbleY, 0, 1, 0.1), bubbleScale: clampNum(e?.bubbleScale, 0.1, 5, 1), bubbleTail: asTail(e?.bubbleTail),
			motion: asMotion(e?.motion), motionIntensity: clampNum(e?.motionIntensity, 0, 5, 1),
			questionEnabled: e?.questionEnabled === true, qBubbleX: clampNum(e?.qBubbleX, 0, 1, 0.7), qBubbleY: clampNum(e?.qBubbleY, 0, 1, 0.05), qBubbleScale: clampNum(e?.qBubbleScale, 0.1, 5, 1), qBubbleTail: asTail(e?.qBubbleTail),
			textColor: sanitizeColorOrNull(e?.textColor), qTextColor: sanitizeColorOrNull(e?.qTextColor),
			bubbleShape: normalizeMascotBubbleShape(e?.bubbleShape), eye: normalizeImportedEye(e?.eye),
		});
	});

	// 文言は採用分だけ。expressionId は対応表で張り直す。対象表情が破棄された場合は null に落とす。
	const phrases: Phrase[] = [];
	rawPhrases.forEach((p: any, i: number) => {
		if (!phraseKeepSet.has(String(i))) return;
		if (phrases.length >= limits.value.maxPhrases) return;
		const mapped = typeof p?.expressionId === 'string' ? (idMap.get(p.expressionId) ?? null) : null;
		phrases.push({ id: genId(), text: typeof p?.text === 'string' ? p.text : '', expressionId: mapped });
	});

	const normNotify = (n: any): NotifyExpression | null => {
		if (!n) return null;
		const url = sanitizeImageUrl(n.url);
		const driveFileId = sanitizeDriveFileId(n.driveFileId);
		// サニタイズの結果、有効な画像参照が一つも残らなければ通知表情は保持しない(既存の意図を維持)
		if (url === '' && driveFileId === null) return null;
		return {
			url: url !== '' ? url : null, driveFileId,
			label: typeof n.label === 'string' ? n.label : '', text: typeof n.text === 'string' ? n.text : '',
			motion: asMotion(n.motion), motionIntensity: clampNum(n.motionIntensity, 0, 5, 1),
			bubbleX: clampNum(n.bubbleX, 0, 1, 0.5), bubbleY: clampNum(n.bubbleY, 0, 1, 0.1), bubbleScale: clampNum(n.bubbleScale, 0.1, 5, 1), bubbleTail: asTail(n.bubbleTail),
			exclaimEnabled: n.exclaimEnabled === true, eBubbleX: clampNum(n.eBubbleX, 0, 1, 0.7), eBubbleY: clampNum(n.eBubbleY, 0, 1, 0.05), eBubbleScale: clampNum(n.eBubbleScale, 0.1, 5, 1), eBubbleTail: asTail(n.eBubbleTail),
			textColor: sanitizeColorOrNull(n.textColor), eTextColor: sanitizeColorOrNull(n.eTextColor),
			bubbleShape: normalizeMascotBubbleShape(n.bubbleShape),
		};
	};
	const normBirthday = (b: any): BirthdayExpression | null => {
		if (!b) return null;
		const url = sanitizeImageUrl(b.url);
		const driveFileId = sanitizeDriveFileId(b.driveFileId);
		if (url === '' && driveFileId === null) return null;
		return {
			url: url !== '' ? url : null, driveFileId,
			label: typeof b.label === 'string' ? b.label : '', text: typeof b.text === 'string' ? b.text : '',
			motion: asMotion(b.motion), motionIntensity: clampNum(b.motionIntensity, 0, 5, 1),
			bubbleX: clampNum(b.bubbleX, 0, 1, 0.5), bubbleY: clampNum(b.bubbleY, 0, 1, 0.1), bubbleScale: clampNum(b.bubbleScale, 0.1, 5, 1), bubbleTail: asTail(b.bubbleTail),
			textColor: sanitizeColorOrNull(b.textColor),
			bubbleShape: normalizeMascotBubbleShape(b.bubbleShape),
		};
	};
	const bMonth = typeof raw?.charBirthdayMonth === 'number' ? Math.min(12, Math.max(1, Math.round(raw.charBirthdayMonth))) : null;
	const bDay = typeof raw?.charBirthdayDay === 'number' ? Math.min(31, Math.max(1, Math.round(raw.charBirthdayDay))) : null;
	return {
		id: genId(),
		name: typeof raw?.name === 'string' ? raw.name.slice(0, 50) : '',
		expressions, phrases,
		notifyExpression: normNotify(raw?.notifyExpression),
		notifyExpression2: normNotify(raw?.notifyExpression2),
		birthdayExpression: normBirthday(raw?.birthdayExpression),
		charBirthdayEnabled: raw?.charBirthdayEnabled === true,
		charBirthdayMonth: bMonth, charBirthdayDay: bDay,
		charBirthdayExpression: normBirthday(raw?.charBirthdayExpression),
		// 旗鯖fork(マスコットのパワーアップ)
		bubbleStyle: normalizeBubbleStyle(raw?.bubbleStyle),
		postFormDeco: normalizeImportedImage(raw?.postFormDeco, normalizePostFormDeco),
	};
}

// 旗鯖fork(マスコットのパワーアップ): 取り込む瞳・装飾の画像参照も表情と同じく検証してから正規化する
//   (危険なスキームの URL・長すぎる ID は画像なし＝その機能を使わない扱い)。
function normalizeImportedImage<T>(raw: unknown, normalize: (value: unknown) => T | null): T | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const value = raw as Record<string, unknown>;
	return normalize({ ...value, url: sanitizeImageUrl(value.url), driveFileId: sanitizeDriveFileId(value.driveFileId) });
}

// 旗鯖fork(マスコットの瞳を増やす): 瞳を増やした形なら、瞳ごとの画像参照も同じく検証する
function normalizeImportedEye(raw: unknown): MascotEye | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const value = raw as Record<string, unknown>;
	if (!Array.isArray(value.pupils)) return normalizeImportedImage(raw, normalizeEye);
	return normalizeEye({ pupils: value.pupils.map(p => normalizeImportedImage(p, normalizePupil)) });
}

function transferImageName(error: MascotTransferError): string {
	if (error.label) return error.label;
	switch (error.slot) {
		case 'notifyExpression': return copy.notificationChip;
		case 'notifyExpression2': return copy.notificationSecondChip;
		case 'birthdayExpression': return copy.birthdayChip;
		case 'charBirthdayExpression': return copy.characterBirthdayChip;
		case 'postFormDeco': return copy.postFormDeco;
		default: return error.slot.includes('.eye') ? copy.eyeImage : copy.unnamed;
	}
}

// 現在アクティブなキャラと全表情画像を .hmtk としてダウンロードする。
async function exportActiveCharacter() {
	if (transferBusy.value) return;
	const c = activeChar.value;
	if (!c) { os.alert({ type: 'warning', text: copy.noCharacterToExport }); return; }
	transferAction.value = 'export';
	transferController = new AbortController();
	try {
		const ds = { ...displaySettings.value };
		const exported = await exportMascotImages(c, createMascotTransferDeps(transferController.signal));
		if (settingsClosed) return;
		const payload: HmtkFile = {
			format: HMTK_FORMAT, version: HMTK_VERSION, exportedAt: Date.now(),
			character: exported.character, assets: exported.assets,
			floating: {
				floatingBackdropOpacity: ds.floatingBackdropOpacity, floatingBackdropColor: ds.floatingBackdropColor,
				floatingEnabledDesktop: ds.floatingEnabledDesktop, floatingEnabledMobile: ds.floatingEnabledMobile,
				idleMinSec: ds.idleMinSec, idleMaxSec: ds.idleMaxSec,
			},
			showName: showName.value,
		};
		const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
		if (blob.size > MAX_HMTK_FILE_BYTES) throw new MascotTransferError('TOTAL_TOO_LARGE');
		const url = URL.createObjectURL(blob);
		const a = window.document.createElement('a');
		const safeName = (c.name || 'mascot').replace(/[\\/:*?"<>|\s]/g, '_').slice(0, 40);
		a.href = url;
		a.download = `${safeName}.hmtk`;
		window.document.body.appendChild(a);
		a.click();
		window.document.body.removeChild(a);
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		os.toast(copy.exported);
	} catch (error) {
		if (!settingsClosed) os.alert({ type: 'error', text: error instanceof MascotTransferError
			? copyx.imageTransferFailed({ image: transferImageName(error) }) : copy.exportFailed });
	} finally {
		transferAction.value = null;
		transferController = null;
	}
}

// ローカルの .hmtk を選んでキャラとして新規追加し、floating/showName も復元する。
async function importCharacterFromFile() {
	if (transferBusy.value) return;
	if (characters.value.length >= limits.value.maxCharacters) {
		os.alert({ type: 'warning', text: copyx.characterLimitReached({ limit: limits.value.maxCharacters }) });
		return;
	}
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = '.hmtk,application/json';
	input.onchange = async () => {
		const file = input.files?.[0];
		if (!file || transferBusy.value || settingsClosed) return;
		if (file.size > MAX_HMTK_FILE_BYTES) { os.alert({ type: 'error', text: copyx.fileTooLarge({ limit: MAX_HMTK_FILE_BYTES / 1024 / 1024 }) }); return; }
		transferAction.value = 'import';
		transferController = new AbortController();
		try {
			const text = await file.text();
			const data = JSON.parse(text) as Partial<HmtkFile>;
			if (data?.format !== HMTK_FORMAT || !data?.character || typeof data.character !== 'object' || Array.isArray(data.character) || (data.version === 2 && !Array.isArray(data.assets))) {
				os.alert({ type: 'error', text: copy.invalidHmtk });
				return;
			}
			if (typeof data.version === 'number' && data.version > HMTK_VERSION) {
				const go = await os.confirm({ type: 'warning', text: copy.newerVersionConfirm });
				if (go.canceled) return;
			}

			// 読み込み先ロールの上限を超える場合は、残す表情/文言を選ばせる。
			const rawExprs: any[] = Array.isArray(data.character.expressions) ? data.character.expressions : [];
			const rawPhrases: any[] = Array.isArray(data.character.phrases) ? data.character.phrases : [];
			const exprOver = rawExprs.length > limits.value.maxExpressions;
			const phraseOver = rawPhrases.length > limits.value.maxPhrases;

			let keepExprKeys: string[] | undefined;
			let keepPhraseKeys: string[] | undefined;
			const deps = createMascotTransferDeps(transferController.signal);
			if (exprOver || phraseOver) {
				type Selection = { canceled: true } | { canceled: false; expressionIds: string[]; phraseIds: string[] };
				const images = rawExprs.map(e => ({ url: sanitizeImageUrl(e?.url), driveFileId: sanitizeDriveFileId(e?.driveFileId) }));
				const previews = resolveMascotPreviewImages(images, data.assets, deps.origin);
				const objectUrls = new Map<Blob, string>();
				const releasePreviews = () => {
					for (const objectUrl of objectUrls.values()) URL.revokeObjectURL(objectUrl);
					objectUrls.clear();
				};
				const signal = transferController.signal;
				let abortSelection = () => {};
				const onAbort = () => abortSelection();
				signal.addEventListener('abort', onAbort, { once: true });
				try {
					const expressions = rawExprs.map((e: any, i: number) => {
						const blob = previews[i];
						if (blob && !objectUrls.has(blob)) objectUrls.set(blob, URL.createObjectURL(blob));
						return { key: String(i), label: typeof e?.label === 'string' ? e.label : '', url: blob ? objectUrls.get(blob)! : images[i].url };
					});
					const result = await new Promise<Selection>((resolve) => {
						let settled = false;
						let dispose = () => {};
						const finish = (selection: Selection) => {
							if (settled) return;
							settled = true;
							releasePreviews();
							resolve(selection);
						};
						abortSelection = () => { finish({ canceled: true }); dispose(); };
						if (signal.aborted) { abortSelection(); return; }
						dispose = os.popup(MkMascotImportSelectDialog, {
							expressions,
							phrases: rawPhrases.map((p: any, i: number) => ({ key: String(i), text: typeof p?.text === 'string' ? p.text : '' })),
							maxExpressions: limits.value.maxExpressions,
							maxPhrases: limits.value.maxPhrases,
						}, {
							done: finish,
							closed: () => { finish({ canceled: true }); dispose(); },
						}).dispose;
					});
					if (result.canceled || settingsClosed) return;
					keepExprKeys = result.expressionIds;
					keepPhraseKeys = result.phraseIds;
				} finally {
					signal.removeEventListener('abort', onAbort);
					releasePreviews();
				}
			}

			const normalized = normalizeImportedCharacter(data.character, keepExprKeys, keepPhraseKeys);
			const imported = await importMascotImages(normalized, data.assets, deps);
			if (settingsClosed) return;

			// 表示設定を復元する。画面上の座標はこの端末の位置を保つ。
			if (data.floating) {
				const f = data.floating;
				const next: MascotDisplaySettings = {
					...displaySettings.value,
					floatingBackdropOpacity: clampNum(f.floatingBackdropOpacity, 0, 1, displaySettings.value.floatingBackdropOpacity),
					floatingBackdropColor: sanitizeColorOrNull(f.floatingBackdropColor) ?? displaySettings.value.floatingBackdropColor,
					floatingEnabledDesktop: typeof f.floatingEnabledDesktop === 'boolean' ? f.floatingEnabledDesktop : displaySettings.value.floatingEnabledDesktop,
					floatingEnabledMobile: typeof f.floatingEnabledMobile === 'boolean' ? f.floatingEnabledMobile : displaySettings.value.floatingEnabledMobile,
					idleMinSec: clampNum(f.idleMinSec, 5, 1800, displaySettings.value.idleMinSec),
					idleMaxSec: clampNum(f.idleMaxSec, 5, 1800, displaySettings.value.idleMaxSec),
				};
				await saveDisplaySettings(next);
			}
			if (settingsClosed) return;
			characters.value.push(imported);
			activeCharIdx.value = characters.value.length - 1;
			if (typeof data.showName === 'boolean') showName.value = data.showName;

			os.toast(copy.importedReview);
		} catch (error) {
			if (!settingsClosed) os.alert({ type: 'error', text: error instanceof MascotTransferError
				? copyx.importImagesFailed({ image: transferImageName(error) }) : copy.importFailed });
		} finally {
			transferAction.value = null;
			transferController = null;
		}
	};
	input.click();
}

/** 旗鯖fork: true なら窓の枠を持たず、設定画面の右ペインの中身として描く。 */
defineProps<{ embedded?: boolean }>();
</script>

<style lang="scss" module>
.root { container: mascot-settings / inline-size; display:flex; flex-direction:column; gap:14px; padding:18px 20px 22px; }
/* 旗鯖fork: ヘッダー内のタイトルと利用規約ボタンの配置。タイトル左・ボタン右。
   親(.title)が pointer-events:none のため、ボタン側で auto に戻す。 */
.headerInner { display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; padding-right:16px; box-sizing:border-box; }
/* 旗鯖fork: 規約ボタンは MkButton 本体で形を作るため、ここでは配置の補正だけに留める。
   親(.title)が pointer-events:none のため、ボタン側で auto に戻す必要がある。 */
.termsBtn { pointer-events:auto; white-space:nowrap; }
.loading { padding:40px 0; text-align:center; opacity:.6; }
/* 旗鯖fork: 同意ウィンドウ / 利用不可の案内。中央揃え・中央寄せで表示する。 */
.consent { display:flex; flex-direction:column; align-items:center; text-align:center; gap:10px; padding:24px 20px; max-width:560px; margin:0 auto; }
.consentIcon { font-size:2.4rem; opacity:.85; }
.consentTitle { font-size:1.1rem; font-weight:700; }
.consentBody { text-align:left; font-size:.88rem; line-height:1.7; opacity:.9; }
.termsList { margin: 0; padding: 20px 24px 20px 42px; line-height: 1.7; }
.termsList, .consentBody { overflow-wrap: anywhere; }
.consentBody ul { margin:8px 0 0; padding-left:1.3em; }
.consentBtns { display:flex; justify-content:center; gap:12px; flex-wrap:wrap; margin-top:8px; }
.card { background: var(--MI_THEME-panel); border:1px solid var(--MI_THEME-divider); border-radius:14px; padding:14px 16px; }
.card > button { max-width:100%; }
.validationCard { background: var(--MI_THEME-infoWarnBg, rgba(226,86,109,.1)); border:1px solid var(--MI_THEME-error, #e2566d); border-radius:12px; padding:12px 16px; }
.validationHead { display:flex; align-items:center; gap:6px; font-weight:700; font-size:.9rem; color: var(--MI_THEME-error, #e2566d); margin-bottom:6px; }
.validationList { margin:0; padding-left:1.4em; font-size:.83rem; line-height:1.7; }
.cardHead { display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; }
.label { font-size:.95rem; font-weight:700; }
.count { font-size:.8rem; opacity:.6; font-variant-numeric:tabular-nums; }
.desc { font-size:.8rem; opacity:.65; line-height:1.6; margin-bottom:10px; }
.empty { font-size:.83rem; opacity:.55; text-align:center; padding:14px; border:1px dashed var(--MI_THEME-divider); border-radius:10px; margin-bottom:10px; }
.row { display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:.9rem; padding:7px 0; }
.row + .row { border-top:1px solid var(--MI_THEME-divider); }
/* 同じフォームを設定の右ペインとモーダルの両方で使う。 */
.layout {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	grid-template-areas: "characters" "preview" "settings" "special";
	align-items: start;
	gap: 14px;
	overflow-wrap: anywhere;
}
.colCharacters, .colSettings, .colSpecial { display:flex; flex-direction:column; gap:14px; }
.colCharacters { grid-area: characters; }
.colPreview { grid-area: preview; }
.colSettings { grid-area: settings; }
.colSpecial { grid-area: special; }
@container mascot-settings (min-width: 800px) {
	.layout {
		grid-template-columns: 420px minmax(0, 1fr);
		grid-template-areas: "characters characters" "preview settings" "special special";
	}
}
@container mascot-settings (min-width: 1100px) {
	.layout {
		grid-template-columns: 420px repeat(2, minmax(0, 1fr));
		grid-template-rows: max-content 1fr;
		grid-template-areas: "preview settings characters" "preview settings special";
	}
	/* 旗鯖fork(マスコットの吹き出し調整窓): 窓の中では3列の長さがそろわず、短い列の下が空いていた。
	   窓の本体(MkModalWindow の .body は container-type: size)の高さにそろえ、列ごとにスクロールする。
	   40px = .root の上下の余白(18px + 22px)。埋め込み(設定画面の右ペイン)は今のまま。 */
	.root[data-fill="true"] .layout {
		height: calc(100cqh - 40px);
		grid-template-rows: minmax(0, max-content) minmax(0, 1fr);
	}
	.root[data-fill="true"] .colPreview, .root[data-fill="true"] .colSettings, .root[data-fill="true"] .colCharacters, .root[data-fill="true"] .colSpecial {
		/* プレビュー列は内側の余白(16px)を持つので、余白ごと枠に収める */
		box-sizing: border-box;
		min-height: 0;
		max-height: 100%;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
	}
}
.inp { width:100%; box-sizing:border-box; background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); border:1px solid var(--MI_THEME-divider); border-radius:8px; padding:8px 12px; font-family:inherit; font-size:.9rem; }
.footer { display:flex; justify-content:flex-end; gap:8px; padding-top:4px; }

/* ===== プレビュー ===== */
.preview { display:flex; flex-direction:column; gap:14px; background:linear-gradient(135deg, var(--MI_THEME-panel), var(--MI_THEME-bg)); border:1px solid var(--MI_THEME-divider); border-radius:16px; padding:16px; }
.previewStageWrap { position:relative; flex-shrink:0; width:100%; aspect-ratio:4/3; max-height:440px; display:flex; align-items:center; justify-content:center; overflow:hidden; border-radius:12px; }
.previewStage { position:relative; width:200px; height:150px; flex:none; display:flex; align-items:center; justify-content:center; }
.previewImg { max-width:55%; max-height:80%; object-fit:contain; filter:drop-shadow(0 4px 12px rgba(0,0,0,.25)); user-select:none; -webkit-user-drag:none; }
/* 旗鯖fork(マスコットの吹き出し調整窓): 閉じている間の包みは並びに関わらない */
.adjustInline { display:contents; }
.adjustOpenBtn { align-self:center; flex-shrink:0; display:inline-flex; align-items:center; gap:6px; padding:6px 14px; border-radius:999px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-panel); color: var(--MI_THEME-accent); font:inherit; font-size:.82rem; font-weight:700; cursor:pointer; }
.adjustOpenBtn:hover { border-color: var(--MI_THEME-accent); }
.adjustOverlay { position:fixed; inset:0; display:flex; padding:24px; box-sizing:border-box; background:rgba(0,0,0,.5); color: var(--MI_THEME-fg); font-size:.9rem; }
.adjustPanel { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; gap:14px; padding:16px 18px 18px; box-sizing:border-box; background: var(--MI_THEME-panel); border:1px solid var(--MI_THEME-divider); border-radius:16px; box-shadow:0 12px 40px rgba(0,0,0,.35); }
.adjustHead { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.adjustTitleWrap { display:flex; flex-direction:column; gap:2px; min-width:0; }
.adjustTitle { font-weight:700; font-size:1rem; display:flex; align-items:center; gap:6px; }
.adjustHint { font-size:.78rem; opacity:.7; }
.adjustActions { display:flex; gap:8px; }
.adjustCancel, .adjustDone { padding:7px 18px; border-radius:999px; font:inherit; font-size:.85rem; font-weight:700; cursor:pointer; white-space:nowrap; }
.adjustCancel { border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); }
.adjustDone { border:none; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent, #fff); }
.adjustBody { flex:1; min-height:0; display:grid; grid-template-columns:minmax(0, 1fr) 360px; gap:16px; }
.adjustOverlay .previewStageWrap { width:auto; height:auto; min-height:0; aspect-ratio:auto; max-height:none; background:linear-gradient(135deg, var(--MI_THEME-panel), var(--MI_THEME-bg)); border:1px solid var(--MI_THEME-divider); }
.adjustOverlay .previewMeta { min-height:0; overflow-y:auto; overscroll-behavior:contain; padding-right:4px; scrollbar-width:thin; }
@media (max-width: 760px) {
	.adjustOverlay { padding:8px; }
	.adjustPanel { padding:12px; }
	.adjustBody { grid-template-columns:minmax(0, 1fr); grid-template-rows:minmax(0, 52%) minmax(0, 1fr); }
}
.previewEmpty { width:100%; height:100%; display:flex; flex-direction:column; gap:8px; align-items:center; justify-content:center; border:1px dashed var(--MI_THEME-divider); border-radius:12px; opacity:.5; font-size:.75rem; text-align:center; i{ font-size:1.8rem; } }
.previewMeta { display:flex; flex-direction:column; gap:8px; flex-shrink:0; }
.previewName { font-weight:700; font-size:.9rem; }
/* 文言の吹き出しは MkMascotBubble.vue(フローティングと同じ部品・同じ値)。left/top は bubbleStyle で指定 */
.bubbleControls { display:flex; flex-direction:column; gap:8px; margin-top:4px; }
.bubbleCtrlRow { display:flex; align-items:center; gap:12px; }
.colorRow { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:6px; }
.colorLabel { font-size:.78rem; opacity:.75; min-width:3.5em; }
.durationCtrl { display:flex; flex-wrap:wrap; align-items:center; gap:6px; min-width:0; font-size:.85rem; }
.durationCtrl input[type="range"] { max-width:100%; }
.durationInput { width:54px; box-sizing:border-box; background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); border:1px solid var(--MI_THEME-divider); border-radius:6px; padding:4px 8px; font-family:inherit; font-size:.85rem; text-align:right; }
.backdropVal { min-width:42px; text-align:right; opacity:.8; }
.backdropColor { width:42px; height:28px; padding:0; border:1px solid var(--MI_THEME-divider); border-radius:6px; background:none; cursor:pointer; }
.idlePresets { display:flex; gap:6px; }
.idlePreset { padding:4px 12px; border:1px solid var(--MI_THEME-divider); border-radius:999px; background:var(--MI_THEME-bg); color:var(--MI_THEME-fg); cursor:pointer; font-size:.85rem; }
.idlePreset:hover { background:var(--MI_THEME-buttonHoverBg); }
.idlePresetOn { background:var(--MI_THEME-accentedBg); border-color:var(--MI_THEME-accent); color:var(--MI_THEME-accent); font-weight:700; }
.idleManualLabel { opacity:.85; }
.colorInput { width:36px; height:24px; padding:0; border:1px solid var(--MI_THEME-divider); border-radius:6px; background:none; cursor:pointer; }
.colorClear { width:24px; height:24px; display:flex; align-items:center; justify-content:center; border:1px solid var(--MI_THEME-divider); border-radius:6px; background:var(--MI_THEME-bg); color:var(--MI_THEME-fg); cursor:pointer; font-size:.7rem; }
.bubbleCtrlLabel { font-size:.78rem; opacity:.7; min-width:84px; }
.bubbleRange { flex:1; min-width:0; accent-color: var(--MI_THEME-accent); }
.tailToggle { display:flex; flex-wrap:wrap; gap:4px; min-width:0; }
.tailBtn { padding:4px 14px; border-radius:8px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); cursor:pointer; font-size:.8rem; }
.tailBtnOn, .tailBtn[data-active="true"] { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); border-color: var(--MI_THEME-accent); }
.previewBubbleDragging { outline:2px solid var(--MI_THEME-accent); opacity:.9; }
/* ？小吹き出し */
.qBubble { position:absolute; transform:translate(-50%,-50%); min-width:1.6em; height:1.6em; display:flex; align-items:center; justify-content:center; background: var(--MI_THEME-panel); border:1px solid var(--MI_THEME-divider); border-radius:50%; font-weight:700; color: var(--MI_THEME-accent); cursor:grab; box-shadow:0 2px 8px rgba(0,0,0,.2); touch-action:none; }
.qMark { line-height:1; }
.qBubble:active { cursor:grabbing; }
.qBubble::after { content:''; position:absolute; top:60%; width:0; height:0; border-style:solid; }
.qBubble[data-tail="left"]::after { right:100%; transform:translateY(-50%); border-width:6px 9px 6px 0; border-color:transparent var(--MI_THEME-panel) transparent transparent; margin-right:-2px; }
.qBubble[data-tail="right"]::after { left:100%; transform:translateY(-50%); border-width:6px 0 6px 9px; border-color:transparent transparent transparent var(--MI_THEME-panel); margin-left:-2px; }

.qBubble[data-tail="top"]::after { top:auto; bottom:100%; left:50%; transform:translateX(-50%); border-width:0 6px 9px; border-color:transparent transparent var(--MI_THEME-panel); margin-bottom:-2px; }
.qBubble[data-tail="bottom"]::after { top:100%; left:50%; transform:translateX(-50%); border-width:9px 6px 0; border-color:var(--MI_THEME-panel) transparent transparent; margin-top:-2px; }
.qDivider { height:1px; background: var(--MI_THEME-divider); opacity:.5; margin:2px 0; }
.qHint { font-size:.7rem; opacity:.5; }
.bubbleGrip { position:absolute; right:-8px; bottom:-8px; width:20px; height:20px; border-radius:999px; background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); display:flex; align-items:center; justify-content:center; font-size:.6rem; }
.previewHint { font-size:.72rem; opacity:.55; }
.previewChipsWrap { display:flex; flex-direction:column; gap:6px; margin-top:10px; padding-top:10px; border-top:1px solid var(--MI_THEME-divider); }
.previewChipsLabel { font-size:.78rem; opacity:.7; display:flex; align-items:center; gap:5px; }
.previewChips { display:flex; flex-wrap:wrap; gap:6px; }
.previewChip { display:inline-flex; align-items:center; gap:5px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:7px 14px; border-radius:10px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); cursor:pointer; font-size:.8rem; transition:background .15s, border-color .15s; }
.previewChip:hover { border-color: var(--MI_THEME-accent); }
.previewChipOn { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); border-color: var(--MI_THEME-accent); }

/* ===== キャラタブ ===== */
.charTabs { display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
.charTab { display:flex; align-items:center; gap:6px; padding:5px 12px 5px 6px; border-radius:999px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); cursor:pointer; font-size:.85rem; }
.charTabOn { background: var(--MI_THEME-accent); color: var(--MI_THEME-fgOnAccent); border-color: var(--MI_THEME-accent); }
.charTabThumb { width:24px; height:24px; border-radius:50%; object-fit:cover; }
.charTabThumbIcon { width:24px; height:24px; display:flex; align-items:center; justify-content:center; opacity:.5; }
.charAdd { display:flex; align-items:center; gap:4px; padding:6px 12px; border-radius:999px; border:1px dashed var(--MI_THEME-divider); background:none; color: var(--MI_THEME-fg); cursor:pointer; font-size:.82rem; }
.ioRow { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
.ioBtn { display:flex; align-items:center; gap:5px; padding:7px 13px; border-radius:8px; border:1px solid var(--MI_THEME-divider); background:none; color: var(--MI_THEME-fg); cursor:pointer; font-size:.82rem; }
.ioBtn:disabled { opacity:.4; cursor:not-allowed; }
.ioDesc { font-size:.75rem; opacity:.6; line-height:1.6; margin:8px 0 0; }
.delBtn { margin-top:10px; background:none; border:1px solid var(--MI_THEME-divider); color: var(--MI_THEME-error, #e2566d); border-radius:8px; padding:6px 12px; font-size:.8rem; cursor:pointer; }

/* ===== 立ち絵グリッド ===== */
.expGrid { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(110px,100%),1fr)); gap:10px; margin-bottom:10px; }
.expItem { position:relative; display:flex; flex-direction:column; gap:6px; padding:8px; background: var(--MI_THEME-bg); border:1px solid var(--MI_THEME-divider); border-radius:10px; }
.expImg { width:100%; aspect-ratio:1; object-fit:contain; border-radius:6px; background: var(--MI_THEME-panelHighlight, rgba(128,128,128,.1)); }
.expLabel { width:100%; box-sizing:border-box; background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); border:1px solid var(--MI_THEME-divider); border-radius:6px; padding:4px 8px; font-size:.78rem; font-family:inherit; }
.expMotion { width:100%; box-sizing:border-box; background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); border:1px solid var(--MI_THEME-divider); border-radius:6px; padding:4px 8px; font-size:.74rem; font-family:inherit; }
.expIntensity { display:flex; align-items:center; gap:6px; }
.expIntensityLabel { font-size:.7rem; opacity:.6; flex-shrink:0; }
.expIntensityRange { flex:1; min-width:0; accent-color: var(--MI_THEME-accent); }
/* 立ち絵の動き */
.motionBounce { animation: htkMascotBounce 1s ease-in-out infinite; }
.motionShake { animation: htkMascotShake .35s linear infinite; }
.motionSway { animation: htkMascotSway 2s ease-in-out infinite; }
.motionSpin { animation: htkMascotSpin 3s linear infinite; }
:global {
	@keyframes htkMascotBounce { 0%,100%{ transform:translateY(0); } 50%{ transform:translateY(calc(-8% * var(--htk-motion-i, 1))); } }
	@keyframes htkMascotShake { 0%,100%{ transform:translateX(0); } 25%{ transform:translateX(calc(-4px * var(--htk-motion-i, 1))); } 75%{ transform:translateX(calc(4px * var(--htk-motion-i, 1))); } }
	@keyframes htkMascotSway { 0%,100%{ transform:rotate(calc(-4deg * var(--htk-motion-i, 1))); } 50%{ transform:rotate(calc(4deg * var(--htk-motion-i, 1))); } }
	@keyframes htkMascotSpin { from{ transform:rotate(0); } to{ transform:rotate(360deg); } }
}
.expDel { position:absolute; top:4px; right:4px; width:22px; height:22px; border-radius:999px; border:none; background:rgba(0,0,0,.5); color:#fff; cursor:pointer; font-size:.7rem; display:flex; align-items:center; justify-content:center; }

/* ===== 文言カード ===== */
.phraseCard { background: var(--MI_THEME-bg); border:1px solid var(--MI_THEME-divider); border-radius:12px; padding:12px; margin-bottom:10px; }
.phraseTop { display:flex; gap:8px; align-items:center; }
.phraseTop .inp { flex:1; min-width:0; }
.phraseDel { width:36px; height:36px; flex-shrink:0; border-radius:8px; border:1px solid var(--MI_THEME-divider); background:none; color: var(--MI_THEME-error, #e2566d); cursor:pointer; }
.linkRow { display:flex; align-items:center; gap:6px; margin-top:10px; flex-wrap:wrap; }
.linkLabel { font-size:.78rem; opacity:.7; margin-right:2px; }
.linkThumb { width:40px; height:40px; border-radius:8px; border:2px solid var(--MI_THEME-divider); background: var(--MI_THEME-panel); color: var(--MI_THEME-fg); cursor:pointer; padding:0; overflow:hidden; display:flex; align-items:center; justify-content:center; opacity:.7; }
.linkThumbOn { border-color: var(--MI_THEME-accent); opacity:1; box-shadow:0 0 0 2px var(--MI_THEME-accent) inset; }
.linkThumbImg { width:100%; height:100%; object-fit:cover; }
.linkEmpty { font-size:.76rem; opacity:.5; }

/* ===== スイッチ ===== */
.sw { width:44px; height:24px; background: var(--MI_THEME-divider); border-radius:12px; cursor:pointer; position:relative; transition:background .3s; border:1px solid var(--MI_THEME-divider); flex-shrink:0; }
.sw::after { content:''; position:absolute; width:18px; height:18px; background:#fff; border-radius:50%; top:2px; left:2px; transition:left .25s cubic-bezier(0.34,1.56,0.64,1); box-shadow:0 1px 3px rgba(0,0,0,.2); }
.swOn { background: var(--MI_THEME-accent); border-color: var(--MI_THEME-accent); }
.swOn::after { left:22px; }
.subDivider { height:1px; background: var(--MI_THEME-divider); margin:10px 0; opacity:.6; }

/* ===== 旗鯖fork(マスコットのパワーアップ) ===== */
.shapePick { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:4px; flex:1; min-width:0; }
.shapeBtn { display:flex; flex-direction:column; align-items:center; gap:2px; padding:5px 2px 4px; border-radius:8px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); cursor:pointer; font-size:.64rem; white-space:nowrap; }
.shapeBtn svg { width:100%; max-width:46px; height:28px; overflow:visible; }
.shapeBtn[aria-pressed="true"] { border-color: var(--MI_THEME-accent); box-shadow:0 0 0 1px var(--MI_THEME-accent) inset; color: var(--MI_THEME-accent); font-weight:700; }
.shapeIcon { fill: var(--MI_THEME-panel); stroke: currentColor; stroke-width:1.6; stroke-linejoin:round; }
.textBtn { border:0; background:none; padding:0; color: var(--MI_THEME-accent); cursor:pointer; font-size:.74rem; text-decoration:underline; }
.rangeVal { min-width:44px; text-align:right; font-size:.78rem; opacity:.8; font-variant-numeric:tabular-nums; }
.eyePick { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.eyeThumb { width:56px; height:56px; border-radius:8px; border:1px solid var(--MI_THEME-divider); background: repeating-conic-gradient(rgba(128,128,128,.18) 0% 25%, transparent 0% 50%) 50% / 12px 12px; display:grid; place-items:center; overflow:hidden; flex:none; }
.eyeThumb img { max-width:100%; max-height:100%; object-fit:contain; }
/* プレビューの瞳(立ち絵と同じ枠に重ねる)。重ね順「下」のときは立ち絵を上に出す */
.previewImgOverEye { position:relative; z-index:1; }
.previewPupil { position:absolute; z-index:2; pointer-events:none; }
.previewPupilBack { z-index:0; }
.previewPupil img { display:block; width:100%; height:100%; object-fit:contain; user-select:none; -webkit-user-drag:none; }
.previewEyeGuide { position:absolute; z-index:3; overflow:visible; pointer-events:none; }
.eyeGuideRing { fill: rgba(43,123,214,.18); stroke:#2b7bd6; stroke-width:1.2; stroke-dasharray:3 2; }
.eyeGuideCross { stroke:#2b7bd6; stroke-width:1.6; fill:none; }
.eyeGuideHandle { fill:transparent; pointer-events:auto; cursor:move; touch-action:none; }
/* 旗鯖fork(マスコットの瞳の編集を落ち着かせる): 瞳をつかむ透明の四角と、プレビューの再生/一時停止 */
.eyeGuideHit { fill:transparent; stroke:none; pointer-events:all; cursor:move; touch-action:none; }
.previewPauseBtn { position:absolute; top:8px; right:8px; z-index:5; display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:999px; border:1px solid var(--MI_THEME-divider); background: color-mix(in srgb, var(--MI_THEME-panel) 88%, transparent); color: var(--MI_THEME-fg); font:inherit; font-size:.75rem; font-weight:700; cursor:pointer; white-space:nowrap; }
.previewPauseBtn[aria-pressed="false"] { color: var(--MI_THEME-accent); }
/* 旗鯖fork(マスコットの瞳を増やす): 瞳ごとの箱と、選んでいる瞳・ほかの瞳の見分け */
.previewPupilItem { position:absolute; }
.eyeGuideBox { fill:none; stroke:#2b7bd6; stroke-width:1; stroke-dasharray:2 2; }
.eyeGuideOff { opacity:.45; }
.eyeGuideOn .eyeGuideRing { fill: rgba(43,123,214,.26); }
.eyeGuideOn .eyeGuideBox { stroke-width:1.4; stroke-dasharray:none; }
.pupilTabs { display:flex; flex-wrap:wrap; gap:6px; }
.pupilTab { display:inline-flex; align-items:center; gap:6px; padding:3px 10px 3px 4px; border-radius:999px; border:1px solid var(--MI_THEME-divider); background: var(--MI_THEME-bg); color: var(--MI_THEME-fg); font:inherit; font-size:.8rem; cursor:pointer; white-space:nowrap; }
.pupilTab[aria-pressed="true"] { border-color: var(--MI_THEME-accent); background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-bg)); color: var(--MI_THEME-accent); font-weight:700; }
.pupilTabThumb { width:22px; height:22px; border-radius:50%; background: repeating-conic-gradient(rgba(128,128,128,.18) 0% 25%, transparent 0% 50%) 50% / 8px 8px; display:grid; place-items:center; overflow:hidden; flex:none; }
.pupilTabThumb img { max-width:100%; max-height:100%; object-fit:contain; }
.pupilActions { display:flex; flex-wrap:wrap; gap:6px; }
.pupilActions button { white-space:nowrap; }
.pupilActions button:disabled { opacity:.45; cursor:default; }
.decoPick { display:flex; gap:12px; align-items:flex-start; margin-bottom:8px; }
.readout { font-size:.78rem; text-align:right; font-variant-numeric:tabular-nums; opacity:.85; }
/* 選択肢が多い行(登場・退場・速さ・装飾の登場)は、列が狭いとき折り返す。ボタンの中の文字は折らない */
.idlePresetsWrap { flex-wrap:wrap; }
.idlePresetsWrap .idlePreset { white-space:nowrap; }
</style>
