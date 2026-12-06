/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HatadyMediaKind, HatadyMediaSession, HatadyMediaSessionKind, HatadyMediaSuggestions } from '@/utility/hatady-media.js';
import type { HatadyFormField, HatadyFormPage, HatadyFormValues } from '@/utility/hatady-form.js';
import { HATADY_STAT_FIELDS, MEDIA_SESSION_DETAIL_KEYS, mediaSessionDetailsPayload, normalizeMediaList } from '@/utility/hatady-media.js';
import { formField as f, optionalPages } from '@/utility/hatady-form.js';
import { i18n } from '@/i18n.js';
const sessionCopy = i18n.ts._hata._hatady._sessionForm;

const listKeys = ['companions', 'achievements', 'weaponOrder', 'roundResults', 'branches', 'enemyTypes'];
const numberKeys = ['rating', 'bestOf', 'ratingBefore', 'ratingAfter', 'floor', 'runNumber', 'teamSize', 'opponentSize', 'waves', 'enemyCount'];
const booleanKeys = ['rewatch', 'overtime'];
export const SESSION_TYPE_OPTIONS = [
	{ value: 'game_play', label: sessionCopy.play, icon: 'ti ti-device-gamepad-2' },
	{ value: 'game_match', label: sessionCopy.match, icon: 'ti ti-swords' },
	{ value: 'game_pve', label: sessionCopy.coOpPve, icon: 'ti ti-users' },
	{ value: 'game_roguelike', label: sessionCopy.roguelike, icon: 'ti ti-dice' },
];
export function initialSessionDetails(source?: HatadyMediaSession | null): HatadyFormValues {
	const details = source?.details ?? {}, values: HatadyFormValues = {};
	for (const key of new Set(Object.values(MEDIA_SESSION_DETAIL_KEYS).flat())) {
		values[key] = listKeys.includes(key) ? normalizeMediaList(details[key]) : booleanKeys.includes(key) ? details[key] === true : details[key] ?? '';
	}
	// Retain every saved row and its unknown properties, including unnamed legacy totals.
	const rows = Array.isArray(details.weaponStats) ? details.weaponStats.filter(row => row && typeof row === 'object').map(row => ({ ...(row as object) })) : [];
	if (rows.length === 0 && HATADY_STAT_FIELDS.some(key => typeof details[key] === 'number')) rows.push({ weapon: String(details.weapon ?? ''), ...Object.fromEntries(HATADY_STAT_FIELDS.filter(key => typeof details[key] === 'number').map(key => [key, details[key]])) });
	values.weaponStats = rows;
	const used = HATADY_STAT_FIELDS.filter(key => rows.some(row => typeof (row as any)[key] === 'number'));
	values.statFields = Array.isArray(details.statFields) ? [...details.statFields] : used.length ? used : ['kills', 'deaths'];
	return values;
}

export function sessionDetailPages(workKind: HatadyMediaKind, suggestions: HatadyMediaSuggestions = {}): HatadyFormPage[] {
	const text = (key: string, label: string, maximum = 512) => f(key, label, { maxlength: maximum, suggestions: suggestions[key] ?? [] });
	const number = (key: string, label: string) => f(key, label, { type: 'number', min: key.startsWith('rating') ? -1000000000 : ['teamSize', 'opponentSize'].includes(key) ? 1 : 0, max: key.startsWith('rating') ? 1000000000 : ['teamSize', 'opponentSize'].includes(key) ? 100 : 1000000, step: key.startsWith('rating') ? 'any' : 1, suggestions: suggestions[key] ?? [] });
	const list = (key: string, label: string, ordered = false) => f(key, label, { type: 'list', ordered, maxItems: key === 'roundResults' ? 100 : 30, maxlength: key === 'roundResults' ? 512 : 256, suggestions: suggestions[key] ?? [] });
	const choice = (key: string, label: string, options: [string, string][]) => f(key, label, { type: 'select', options: [{ value: '', label: sessionCopy.notSet }, ...options.map(([value, name]) => ({ value, label: name }))] });
	const matchmaking = choice('matchmaking', sessionCopy.matchmaking, [['random', sessionCopy.random], ['solo', sessionCopy.solo], ['party', sessionCopy.party], ['specific', sessionCopy.chosenOpponent]]);
	const mood = choice('mood', sessionCopy.todaysCondition, [['great', sessionCopy.great], ['good', sessionCopy.good], ['neutral', sessionCopy.okay], ['tired', sessionCopy.tired], ['frustrated', sessionCopy.frustrated]]);
	const result = (match: boolean) => choice('result', sessionCopy.result, match ? [['win', sessionCopy.win], ['loss', sessionCopy.loss], ['draw', sessionCopy.draw]] : [['cleared', sessionCopy.cleared], ['failed', sessionCopy.failed], ['retired', sessionCopy.quitMidway]]);
	const group = (kind: HatadyMediaSessionKind, id: string, title: string, fields: HatadyFormField[], icon = 'ti ti-notes') => optionalPages(`${kind}-${id}`, title, fields, icon).map(page => ({ ...page, when: (values: HatadyFormValues) => values.sessionKind === kind }));
	if (workKind === 'movie') return [
		...group('movie_viewing', 'place', sessionCopy.whereHowWatched, [text('theaterName', sessionCopy.theaterPlaceWatched), text('screeningFormat', sessionCopy.screeningFormat), choice('viewingMode', sessionCopy.audioSubtitles, [['original', sessionCopy.original], ['subtitled', sessionCopy.subtitled], ['dubbed', sessionCopy.dubbed]])], 'ti ti-movie'),
		...group('movie_viewing', 'company', sessionCopy.whomHowManyTimes, [list('companions', sessionCopy.watched), f('rewatch', sessionCopy.rewatch, { type: 'checkbox' })], 'ti ti-users'),
	];
	const pages: HatadyFormPage[] = [];
	for (const kind of ['game_play', 'game_match', 'game_pve', 'game_roguelike'] as const) {
		if (kind === 'game_play') pages.push(...group(kind, 'progress', sessionCopy.howPlayedProgress, [choice('playMode', sessionCopy.howPlayed, [['single', sessionCopy.single], ['multi', sessionCopy.multiplayer]]), matchmaking, text('progress', sessionCopy.progress)], 'ti ti-device-gamepad-2'));
		if (kind !== 'game_play') pages.push(...group(kind, 'outcome', sessionCopy.recordResult, [result(kind === 'game_match'), ...(kind === 'game_roguelike' ? [text('cause', sessionCopy.whyEnded)] : [text('reason', sessionCopy.reasonResult), text('score', sessionCopy.score)])], 'ti ti-flag'));
		if (kind === 'game_match') pages.push(
			...group(kind, 'opponent', sessionCopy.opponent, [matchmaking, choice('opponentType', sessionCopy.opponentType, [['human', sessionCopy.human], ['cpu', 'CPU'], ['team', sessionCopy.team], ['other', sessionCopy.other]]), text('opponent', sessionCopy.opponent)], 'ti ti-swords'),
			...group(kind, 'teams', sessionCopy.playersRounds, [number('teamSize', sessionCopy.teammates), number('opponentSize', sessionCopy.opponents), number('bestOf', sessionCopy.best), list('roundResults', sessionCopy.roundResults, true), f('overtime', sessionCopy.overtime, { type: 'checkbox' })], 'ti ti-users'),
			...group(kind, 'rating', sessionCopy.rankRating, [text('rank', sessionCopy.rank), number('ratingBefore', sessionCopy.ratingStart), number('ratingAfter', sessionCopy.ratingEnd)], 'ti ti-chart-line'),
		);
		if (kind === 'game_pve') pages.push(...group(kind, 'enemies', sessionCopy.coOpEnemies, [number('teamSize', sessionCopy.players), number('waves', sessionCopy.waves), number('enemyCount', sessionCopy.enemyCount), list('enemyTypes', sessionCopy.enemyTypes), text('boss', sessionCopy.boss), text('rank', sessionCopy.rank)], 'ti ti-users'));
		if (kind === 'game_match' || kind === 'game_pve') pages.push(
			...group(kind, 'stage', sessionCopy.modeStage, [text('mode', sessionCopy.mode), text('map', sessionCopy.map)], 'ti ti-map'),
			...group(kind, 'stats', sessionCopy.statsWeapon, [f('weaponStats', sessionCopy.weaponsUsedStats, { type: 'weaponStats', suggestions: suggestions.weapon ?? [] })], 'ti ti-chart-bar'),
		);
		if (kind === 'game_roguelike') pages.push(...group(kind, 'run', sessionCopy.run, [text('seed', sessionCopy.seed), number('runNumber', sessionCopy.runNumber), number('floor', sessionCopy.floorReached), text('route', sessionCopy.route), list('branches', sessionCopy.branchesChosen, true), text('build', sessionCopy.build)], 'ti ti-route'));
		pages.push(...group(kind, 'equipment', sessionCopy.characterGear, [text('character', sessionCopy.character), text('weapon', sessionCopy.mainWeapon), list('weaponOrder', sessionCopy.weaponGearOrder, true)], 'ti ti-sword'));
		if (kind === 'game_play' || kind === 'game_pve') pages.push(...group(kind, 'achievements', sessionCopy.achievements, [list('achievements', sessionCopy.achievementsGoalsReached)], 'ti ti-trophy'));
		pages.push(...group(kind, 'condition', sessionCopy.setupCondition, [...(kind !== 'game_match' ? [text('difficulty', sessionCopy.difficulty)] : []), text('device', sessionCopy.devicePlayed), mood, ...(kind === 'game_play' ? [text('rank', sessionCopy.rank), number('rating', sessionCopy.rating)] : [])], 'ti ti-device-desktop'));
	}
	return pages;
}

export function sessionDetailsPayload(workKind: HatadyMediaKind, kind: HatadyMediaSessionKind, values: HatadyFormValues, original: Record<string, unknown> = {}): Record<string, unknown> {
	const draft: Record<string, unknown> = {};
	for (const key of MEDIA_SESSION_DETAIL_KEYS[kind]) {
		const value = values[key];
		draft[key] = listKeys.includes(key) ? normalizeMediaList(value) : numberKeys.includes(key) ? value === '' || value == null ? null : Number(value) : typeof value === 'string' ? value.trim() || null : value;
	}
	if (kind === 'game_match' || kind === 'game_pve') {
		for (const key of HATADY_STAT_FIELDS) draft[key] = null;
		for (const row of values.weaponStats ?? []) for (const key of HATADY_STAT_FIELDS) if (typeof row[key] === 'number' && Number.isFinite(row[key])) draft[key] = Number(draft[key] ?? 0) + row[key];
		draft.weaponStats = (values.weaponStats ?? []).filter((row: HatadyFormValues) => String(row.weapon ?? '').trim() || (Array.isArray(original.weaponStats) && original.weaponStats.some(item => item && typeof item === 'object' && (item as Record<string, unknown>).weapon === ''))).map((row: HatadyFormValues) => ({ ...row, weapon: String(row.weapon ?? '').trim(), ...Object.fromEntries(HATADY_STAT_FIELDS.map(key => [key, row[key] ?? null])) }));
		draft.statFields = [...(values.statFields ?? [])];
	}
	const preserved = { ...original };
	for (const key of MEDIA_SESSION_DETAIL_KEYS[kind]) delete preserved[key];
	return { ...preserved, ...mediaSessionDetailsPayload(workKind, kind, draft) };
}
