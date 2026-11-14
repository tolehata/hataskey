/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type WelcomePhase = 'morning' | 'day' | 'evening' | 'night' | 'midnight';
type Color = [number, number, number];
export type WelcomePalette = { sky: Color[]; waves: Color[] };

const DEFAULT_ACCENT = '#6ba5e3';

function hex(value: string): Color {
	const valid = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value.slice(1) : DEFAULT_ACCENT.slice(1);
	const expanded = valid.length === 3 ? [...valid].map(char => char + char).join('') : valid;
	return [0, 2, 4].map(index => parseInt(expanded.slice(index, index + 2), 16)) as Color;
}

function mix(accent: string, other: string, ratio: number): Color {
	const a = hex(accent), b = hex(other);
	return a.map((value, index) => Math.round(value + (b[index] - value) * ratio)) as Color;
}

function css(color: Color, alpha?: number): string {
	const channels = color.map(Math.round).join(',');
	return alpha === undefined ? `rgb(${channels})` : `rgba(${channels},${alpha})`;
}

export function getWelcomePhase(hour: number): WelcomePhase {
	const localHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
	return localHour < 5 ? 'midnight' : localHour < 10 ? 'morning' : localHour < 16 ? 'day' : localHour < 19 ? 'evening' : 'night';
}

export function createWelcomePalette(phase: WelcomePhase, accent: string): WelcomePalette {
	const m = (other: string, ratio: number) => mix(accent, other, ratio);
	switch (phase) {
		case 'morning': return { sky: [hex('#fff6ee'), hex('#ffffff')], waves: [m('#ffd9c2', 0.55), m('#ffffff', 0.5), m('#ffffff', 0.25)] };
		case 'day': return { sky: [hex('#ffffff'), m('#ffffff', 0.86)], waves: [m('#ffffff', 0.68), m('#ffffff', 0.48), m('#ffffff', 0.22)] };
		case 'evening': return { sky: [hex('#fff1e6'), hex('#ffd9c7')], waves: [m('#f2a04b', 0.6), m('#e0567a', 0.45), m('#3b2a55', 0.3)] };
		case 'night': return { sky: [hex('#0d1224'), hex('#161d38')], waves: [m('#0d1224', 0.72), m('#0d1224', 0.55), m('#0d1224', 0.36)] };
		case 'midnight': return { sky: [hex('#000000'), hex('#05060c')], waves: [m('#000000', 0.84), m('#000000', 0.72), m('#000000', 0.56)] };
	}
}

export function createWelcomeTokens(phase: WelcomePhase, accent: string): Record<`--hk-${string}`, string> {
	const dark = phase === 'night' || phase === 'midnight';
	const lightAccent = css(mix(accent, '#ffffff', 0.45));
	const values = dark ? {
		bg: '#05060c', panel: '#0b0d16', fg: '#dadada', fgStrong: '#f2f2f2', muted: '#a8a8a8',
		accent: lightAccent, accentFill: lightAccent, accentInk: lightAccent,
		accentBg: css(mix(accent, '#ffffff', 0.45), 0.16), divider: 'rgba(255,255,255,.12)', onAccent: '#10131f',
		tab: 'rgba(255,255,255,.4)', tabActiveBg: 'rgba(255,255,255,.1)', glass: 'rgba(16,18,28,.58)',
		shadow: 'rgba(0,0,0,.5)', noteTint: '18%', pageBg: 'rgba(8,10,18,.97)',
	} : {
		bg: '#ffffff', panel: '#ffffff', fg: '#555555', fgStrong: '#2e2e2e', muted: '#6b6b6b',
		accent: css(hex(accent)), accentFill: css(mix(accent, '#000000', 0.3)), accentInk: css(mix(accent, '#000000', 0.38)),
		accentBg: css(hex(accent), 0.16), divider: 'rgba(0,0,0,.1)', onAccent: '#ffffff',
		tab: 'rgba(0,0,0,.38)', tabActiveBg: 'rgba(0,0,0,.06)', glass: 'rgba(255,255,255,.62)',
		shadow: 'rgba(0,0,0,.14)', noteTint: '8%', pageBg: 'rgba(255,255,255,.97)',
	};
	return Object.fromEntries(Object.entries(values).map(([name, value]) => [`--hk-${name}`, value]));
}

export function computeSink(bottom: number, edge: number, zone: number): { opacity: number; translate: number; scale: number } {
	const progress = zone > 0 ? Math.max(0, Math.min(1, (bottom - (edge - zone * 0.35)) / zone)) : 0;
	return { opacity: 1 - progress * progress, translate: progress * progress * 36, scale: 1 - 0.16 * progress };
}

type WaveOptions = {
	phase: () => WelcomePhase;
	accent: () => string;
	motion: () => boolean;
	/** A system reduced-motion change stops immediately; the pause button eases out. */
	reducedMotion?: () => boolean;
	onFrame?: (clock: number) => void;
	onTone?: (color: string) => void;
	toneElement?: () => HTMLElement | null;
	interactionTarget?: HTMLElement;
};

type WaveTouch = { x: number; y: number; strength: number };

function drawWaves(context: CanvasRenderingContext2D, width: number, height: number, palette: WelcomePalette, clock: number, dark: boolean, touches: WaveTouch[]): void {
	const sky = context.createLinearGradient(0, 0, 0, height);
	sky.addColorStop(0, css(palette.sky[0]));
	sky.addColorStop(1, css(palette.sky[1]));
	context.fillStyle = sky;
	context.fillRect(0, 0, width, height);
	const glowX = width * (0.5 + 0.26 * Math.sin(clock * 0.00007));
	const glowY = height * (0.2 + 0.05 * Math.cos(clock * 0.00009));
	const glow = context.createRadialGradient(glowX, glowY, 0, glowX, glowY, Math.max(width, height) * 0.6);
	glow.addColorStop(0, css(palette.waves[0], dark ? 0.34 : 0.46));
	glow.addColorStop(1, css(palette.waves[0], 0));
	context.fillStyle = glow;
	context.fillRect(0, 0, width, height);
	const radius = Math.max(90, Math.min(220, width * 0.23));
	const strengthScale = 1 / Math.max(1, touches.reduce((sum, touch) => sum + touch.strength, 0));
	for (const touch of touches) {
		const x = touch.x * width, y = touch.y * height;
		const light = context.createRadialGradient(x, y, 0, x, y, radius * 1.2);
		light.addColorStop(0, css(palette.waves[0], (dark ? 0.05 : 0.065) * touch.strength * strengthScale));
		light.addColorStop(1, css(palette.waves[0], 0));
		context.fillStyle = light;
		context.fillRect(0, 0, width, height);
	}
	for (let index = 0; index < 4; index++) {
		const blend = index / 3 * 2;
		const lower = Math.min(2, Math.floor(blend)), upper = Math.min(2, lower + 1), ratio = blend - Math.floor(blend);
		const color = palette.waves[lower].map((value, channel) => Math.round(value + (palette.waves[upper][channel] - value) * ratio)) as Color;
		const amplitude = height * 0.034 * (1 + index * 0.22);
		const frequency = (0.5 + index * 0.17) * Math.PI * 2 / Math.max(width, 900);
		const phase = (index % 2 ? -1 : 1) * clock * 0.00016 * (1 + index * 0.2) + index * 2.1;
		const base = height * (0.4 + 0.145 * index) + Math.sin(clock * 0.00011 + index * 1.9) * height * 0.018;
		context.beginPath();
		context.moveTo(0, height);
		for (let x = 0; x <= width + 6; x += 6) {
			const y = base + amplitude * Math.sin(x * frequency + phase) + amplitude * 0.34 * Math.sin(x * frequency * 1.7 - phase * 1.3);
			let bend = 0;
			for (const touch of touches) {
				const dx = (x - touch.x * width) / radius, dy = (y - touch.y * height) / radius;
				bend -= Math.min(7, height * 0.009) * touch.strength * strengthScale * Math.exp(-(dx * dx + dy * dy) * 0.5);
			}
			context.lineTo(x, y + bend);
		}
		context.lineTo(width + 6, height);
		context.closePath();
		const gradient = context.createLinearGradient(0, base - amplitude * 1.4, 0, height);
		gradient.addColorStop(0, css(color, 0.46));
		gradient.addColorStop(0.5, css(color, 0.22));
		gradient.addColorStop(1, css(color, 0.05));
		context.fillStyle = gradient;
		context.fill();
	}
}

/** The supplied v3 canvas, driven by real time-of-day and the instance accent. */
export function mountWelcomeWaves(canvas: HTMLCanvasElement, options: WaveOptions): { refresh: () => void; destroy: () => void } {
	const ownerDocument = canvas.ownerDocument;
	const view = ownerDocument.defaultView;
	if (!view) return { refresh: () => {}, destroy: () => {} };
	let context: CanvasRenderingContext2D | null = null;
	try { context = canvas.getContext('2d', { alpha: false }); } catch { /* The DOM animation clock remains available without canvas access. */ }
	let readable = true;
	let phase = options.phase(), accent = options.accent();
	let target = createWelcomePalette(phase, accent);
	let palette = createWelcomePalette(phase, accent);
	let clock = 40_000, speed = options.motion() && !options.reducedMotion?.() ? 1 : 0;
	let width = 1, height = 1, dpr = 1;
	let frame: number | undefined, lastTimestamp: number | undefined;
	let lastTone = -Infinity, lastColor: string | undefined;
	let destroyed = false;
	const initialVisibility = canvas.style.visibility;
	let rendererHidden = false;
	const interactionTarget = options.interactionTarget;
	const hover: WaveTouch = { x: 0.5, y: 0.5, strength: 0 };
	let hoverTarget: { x: number; y: number } | null = null;
	let pulse: { x: number; y: number; age: number } | null = null;
	let contact: { id: number; x: number; y: number; time: number } | null = null;
	const contacts = new Set<number>();
	let multiTouch = false;

	function interactive() {
		return context !== null && !destroyed && !ownerDocument.hidden && options.motion() && !options.reducedMotion?.();
	}

	function resetInteraction() {
		hoverTarget = null; hover.strength = 0; pulse = null; contact = null;
		contacts.clear(); multiTouch = false;
	}

	function disableRenderer() {
		context = null;
		resetInteraction();
		// Expose the page's existing background instead of an opaque partial bitmap.
		canvas.style.visibility = 'hidden';
		rendererHidden = true;
	}

	function pointerPosition(event: PointerEvent): { x: number; y: number } | null {
		const bounds = canvas.getBoundingClientRect();
		if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
		const x = (event.clientX - bounds.left) / bounds.width, y = (event.clientY - bounds.top) / bounds.height;
		return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
	}

	function pointerDown(event: PointerEvent) {
		if (!interactive()) return;
		if (!['mouse', 'pen', 'touch'].includes(event.pointerType) || event.button !== 0) return;
		if (event.pointerType === 'touch') hoverTarget = null;
		contacts.add(event.pointerId);
		if (contacts.size > 1 || !event.isPrimary) {
			multiTouch = true; contact = null; hoverTarget = null; pulse = null;
			return;
		}
		const point = pointerPosition(event);
		contact = point ? { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp } : null;
	}

	function pointerMove(event: PointerEvent) {
		if (!interactive()) return;
		if (contact?.id === event.pointerId && Math.hypot(event.clientX - contact.x, event.clientY - contact.y) > 10) contact = null;
		// Touch moves belong to scrolling/gestures. Only a completed tap reacts.
		if (event.pointerType === 'touch' || event.buttons !== 0 || !event.isPrimary || contacts.size || multiTouch) return;
		if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
		const point = pointerPosition(event);
		if (!point) { hoverTarget = null; return; }
		if (hover.strength < 0.001) { hover.x = point.x; hover.y = point.y; }
		hoverTarget = point;
		schedule();
	}

	function pointerUp(event: PointerEvent) {
		const candidate = contact;
		const single = !multiTouch && contacts.size === 1;
		contacts.delete(event.pointerId);
		if (candidate?.id === event.pointerId) contact = null;
		if (!contacts.size) multiTouch = false;
		if (!interactive() || !single || candidate?.id !== event.pointerId || !event.isPrimary || !interactionTarget?.contains(event.target as Node)) return;
		const duration = event.timeStamp - candidate.time;
		if (duration < 0 || duration > 350 || Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > 10) return;
		const point = pointerPosition(event);
		// Replacing this one pulse bounds repeated taps; they never accumulate.
		if (point) { pulse = { ...point, age: 0 }; schedule(); }
	}

	function pointerCancel(event: PointerEvent) {
		contacts.delete(event.pointerId);
		if (contact?.id === event.pointerId) contact = null;
		if (!contacts.size) multiTouch = false;
		hoverTarget = null; pulse = null;
	}

	function pointerLeave() { hoverTarget = null; contact = null; }

	function scrollInteraction() {
		contact = null; hoverTarget = null; pulse = null;
	}

	function blurInteraction() { resetInteraction(); }

	function updateInteraction(elapsed: number) {
		if (!interactive()) { resetInteraction(); return; }
		const amount = 1 - Math.exp(-elapsed / 180);
		if (hoverTarget) {
			hover.x += (hoverTarget.x - hover.x) * amount;
			hover.y += (hoverTarget.y - hover.y) * amount;
		}
		hover.strength += ((hoverTarget ? 0.55 : 0) - hover.strength) * amount;
		if (!hoverTarget && hover.strength < 0.001) hover.strength = 0;
		if (pulse) { pulse.age += elapsed; if (pulse.age >= 1080) pulse = null; }
	}

	function touches(): WaveTouch[] {
		const values: WaveTouch[] = hover.strength > 0 ? [{ ...hover }] : [];
		if (pulse) {
			const progress = pulse.age < 180 ? pulse.age / 180 : Math.max(0, (1080 - pulse.age) / 900);
			const strength = 0.85 * progress * progress * (3 - 2 * progress);
			if (strength > 0) values.push({ x: pulse.x, y: pulse.y, strength });
		}
		return values;
	}

	function resize() {
		if (!context) return;
		try {
			const bounds = canvas.getBoundingClientRect();
			width = Math.max(1, canvas.clientWidth || bounds.width || canvas.width / dpr);
			height = Math.max(1, canvas.clientHeight || bounds.height || canvas.height / dpr);
			dpr = Math.max(1, Math.min(2, view!.devicePixelRatio || 1));
			const pixelsWide = Math.round(width * dpr), pixelsHigh = Math.round(height * dpr);
			if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
				canvas.width = pixelsWide;
				canvas.height = pixelsHigh;
			}
			context.setTransform(dpr, 0, 0, dpr, 0, 0);
		} catch {
			disableRenderer();
		}
	}

	function readTarget() {
		const nextPhase = options.phase(), nextAccent = options.accent();
		if (nextPhase === phase && nextAccent === accent) return;
		phase = nextPhase;
		accent = nextAccent;
		target = createWelcomePalette(phase, accent);
	}

	function tone(timestamp: number, force: boolean) {
		if (!options.onTone || (!force && timestamp - lastTone < 400)) return;
		lastTone = timestamp;
		let color = phase === 'night' || phase === 'midnight' ? '#ffffff' : '#141414';
		if (context && readable) {
			// Sample the credit's actual position as the desktop spacing adapts.
			let left = width - 138, top = height - 62, sampleLogicalWidth = 110, sampleLogicalHeight = 40;
			const element = options.toneElement?.();
			if (element) {
				const bounds = element.getBoundingClientRect(), canvasBounds = canvas.getBoundingClientRect();
				if (canvasBounds.width > 0 && canvasBounds.height > 0 && bounds.width > 0 && bounds.height > 0) {
					left = (bounds.left - canvasBounds.left) * width / canvasBounds.width;
					top = (bounds.top - canvasBounds.top) * height / canvasBounds.height;
					sampleLogicalWidth = bounds.width * width / canvasBounds.width;
					sampleLogicalHeight = bounds.height * height / canvasBounds.height;
				}
			}
			const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(left * dpr)));
			const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(top * dpr)));
			const sampleWidth = Math.max(1, Math.min(canvas.width - x, Math.ceil((left + sampleLogicalWidth) * dpr) - x));
			const sampleHeight = Math.max(1, Math.min(canvas.height - y, Math.ceil((top + sampleLogicalHeight) * dpr) - y));
			try {
				const pixels = context.getImageData(x, y, sampleWidth, sampleHeight).data;
				let luminance = 0, samples = 0;
				for (let index = 0; index < pixels.length; index += 64) {
					luminance += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
					samples++;
				}
				if (samples) color = luminance / samples > 150 ? '#141414' : '#ffffff';
			} catch {
				// Keep drawing, but do not keep retrying a restricted readback.
				readable = false;
			}
		}
		if (color !== lastColor) {
			lastColor = color;
			options.onTone(color);
		}
	}

	function paint(timestamp: number, forceTone = false) {
		if (context) {
			try {
				drawWaves(context, width, height, palette, clock, phase === 'night' || phase === 'midnight', touches());
			} catch {
				// Disable only the failed renderer, preserving onFrame and lifecycle controls.
				disableRenderer();
			}
		}
		options.onFrame?.(clock);
		tone(timestamp, forceTone);
	}

	function schedule() {
		if (!destroyed && !ownerDocument.hidden && frame === undefined) frame = view!.requestAnimationFrame(tick);
	}

	function tick(timestamp: number) {
		frame = undefined;
		if (destroyed || ownerDocument.hidden) return;
		readTarget();
		const still = options.reducedMotion?.() === true;
		const running = options.motion() && !still;
		const elapsed = lastTimestamp === undefined ? 0 : Math.max(0, Math.min(50, timestamp - lastTimestamp));
		lastTimestamp = timestamp;
		let settled = true;
		for (const key of ['sky', 'waves'] as const) {
			palette[key].forEach((color, index) => color.forEach((value, channel) => {
				const delta = target[key][index][channel] - value;
				if (still || !context || Math.abs(delta) < 0.05) color[channel] = target[key][index][channel];
				else { color[channel] = value + delta * 0.035; settled = false; }
			}));
		}
		const targetSpeed = running ? 1 : 0;
		speed = still ? 0 : speed + (targetSpeed - speed) * 0.05;
		if (Math.abs(speed - targetSpeed) < 0.002) speed = targetSpeed;
		clock += elapsed * speed;
		updateInteraction(elapsed);
		paint(timestamp);
		if (running || speed > 0 || !settled) schedule();
		else lastTimestamp = undefined;
	}

	function refresh() {
		if (destroyed || ownerDocument.hidden) return;
		readTarget();
		resize();
		if (!interactive()) resetInteraction();
		if (options.reducedMotion?.()) {
			speed = 0;
			palette = createWelcomePalette(phase, accent);
		}
		paint(view!.performance.now(), true);
		schedule();
	}

	function visibilityChange() {
		if (frame !== undefined) view!.cancelAnimationFrame(frame);
		frame = undefined;
		lastTimestamp = undefined;
		resetInteraction();
		if (!ownerDocument.hidden) refresh();
	}

	if (!context) disableRenderer();
	const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : null;
	observer?.observe(canvas);
	view.addEventListener('resize', refresh);
	view.addEventListener('blur', blurInteraction);
	ownerDocument.addEventListener('visibilitychange', visibilityChange);
	interactionTarget?.addEventListener('pointerdown', pointerDown, { passive: true });
	interactionTarget?.addEventListener('pointermove', pointerMove, { passive: true });
	interactionTarget?.addEventListener('pointerleave', pointerLeave, { passive: true });
	interactionTarget?.addEventListener('scroll', scrollInteraction, { passive: true, capture: true });
	if (interactionTarget) {
		ownerDocument.addEventListener('pointerup', pointerUp, { passive: true });
		ownerDocument.addEventListener('pointercancel', pointerCancel, { passive: true });
	}
	refresh();
	return {
		refresh,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			resetInteraction();
			if (rendererHidden) canvas.style.visibility = initialVisibility;
			if (frame !== undefined) view.cancelAnimationFrame(frame);
			observer?.disconnect();
			view.removeEventListener('resize', refresh);
			view.removeEventListener('blur', blurInteraction);
			ownerDocument.removeEventListener('visibilitychange', visibilityChange);
			interactionTarget?.removeEventListener('pointerdown', pointerDown);
			interactionTarget?.removeEventListener('pointermove', pointerMove);
			interactionTarget?.removeEventListener('pointerleave', pointerLeave);
			interactionTarget?.removeEventListener('scroll', scrollInteraction, true);
			ownerDocument.removeEventListener('pointerup', pointerUp);
			ownerDocument.removeEventListener('pointercancel', pointerCancel);
		},
	};
}
