/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { categoryKeys, categoryLabel, editableStatusKeys, priorityLabel, statusKeys, statusLabel } from '@/utility/hatafeed.js';
import type { HataFeedCategory, HataFeedPriority, HataFeedStatus } from '@/utility/hatafeed.js';
import { ask, contains, copy, detail, digest, duplicates, mutation, named, result, similarity } from './core.js';
import { browse } from './browse.js';
import { canFeed } from './apps.js';
import { invalidated, listing, report } from './records.js';
import { yes } from './library.js';
import type { Intent, Link, Resolution, ResolveContext, Resolver } from './types.js';

type Project = { id: string; name: string; updatedAt: string; description: string; genre?: string; isOfficial: boolean; suspended: boolean };
type Issue = {
	id: string; number: number; title: string; category: HataFeedCategory; priority: HataFeedPriority; description: string;
	createdAt: string; updatedAt: string; status: string; closed: boolean; pinned: boolean; isAgreed: boolean; projectId: string;
	agreementsCount: number; commentsCount: number; createdBy?: { id: string };
};
type IssueView = { issue: Issue; canManage: boolean };

const links = [{ label: 'HataFeed', path: '/hatafeed?tab=issues' }];
const issueLink = (t: Issue): Link => ({ label: '#' + t.number + ' ' + t.title, path: '/hatafeed/' + t.id });
const label = (t: Issue) => (t.closed ? statusLabel.closed : statusLabel[t.status]) || t.status;
const version = (t: Issue) => digest([t.id, t.updatedAt, t.projectId, t.description, t.status, t.closed, t.title, t.priority, t.category, t.pinned, t.isAgreed]);

function priority(value = ''): HataFeedPriority {
	if (/^(?:高|high)$/.test(value)) return 'high';
	if (/^(?:低|low)$/.test(value)) return 'low';
	return 'normal';
}

function issueCategory(value = ''): HataFeedCategory | undefined {
	if (/^(?:不具合|バグ|bug)$/.test(value)) return 'bug';
	if (/^(?:改善|新機能の提案|機能要望|featureRequest)$/.test(value)) return 'featureRequest';
	if (/^(?:その他|other)$/.test(value)) return 'other';
	if (value === 'adoptionRequest' || value === 'unresolved' || value === 'betaFeature') return value;
	return undefined;
}

async function projects(mine = false, signal?: AbortSignal) {
	return await misskeyApi('hata/feedback/projects', { mine, limit: 100 }, undefined, signal) as Project[];
}

async function manageProject(d: Intent, all: Project[], staff: boolean): Promise<Resolution> {
	if (d.verb === 'list') {
		return listing(copy.project, [copy.name, copy.genre, copy.memo], all.map(t => [t.name, t.genre || '—', t.description]), links);
	}
	if (!staff) return result(copy.notAllowed, { links });
	if (!['create', 'edit', 'delete'].includes(d.verb || '')) return result(copy.unsupported);
	if (d.verb === 'create') {
		const similar = duplicates(all, d);
		if (similar) return similar;
	}
	const id = d.verb !== 'create' ? named(all, d) : undefined;
	if (id && typeof id !== 'string') return id;
	const old = all.find(t => t.id === id);
	if (old?.isOfficial && d.verb === 'delete') return result(copy.openInApp, { links });
	const title = d.title || (d.verb === 'delete' ? old?.name : undefined);
	if (!title) return ask(copy.whichTitle, 'title');
	if (title.length > 128) return result(copy.invalidValue);
	const verb = d.verb!;
	const view = report(copy.project, verb, title, [[copy.name, old?.name, title], [copy.memo, old?.description, d.description ?? old?.description]], links);
	return mutation('project.' + verb, { id, name: title, description: d.description }, view.preview, async () => {
		if (old) {
			const current = (await projects()).find(t => t.id === old.id);
			if (!current || current.updatedAt !== old.updatedAt) throw invalidated();
			if (verb === 'delete') await misskeyApi('hata/feedback/projects/delete', { projectId: old.id });
			else await misskeyApi('hata/feedback/projects/update', { projectId: old.id, name: title, description: d.description });
			return { id: old.id, answer: view.answer };
		}
		const created = await misskeyApi('hata/feedback/projects/create', { name: title, description: d.description }) as Project;
		return { id: created.id, answer: view.answer };
	}, { confirm: true, danger: verb === 'delete' });
}

async function show(d: Pick<Intent, 'targetId' | 'number'>, signal?: AbortSignal): Promise<IssueView> {
	return await misskeyApi('hata/feedback/issues/show', d.number ? { number: d.number } : { issueId: d.targetId }, undefined, signal) as IssueView;
}

function issueList(rows: Issue[], d: Intent) {
	const response = listing(copy.issue, ['#', copy.name, copy.category, copy.status, copy.priority], rows.map(t => [
		t.number, t.title, categoryLabel[t.category], label(t), priorityLabel[t.priority],
	]), [...rows.slice(0, 6).map(issueLink), ...links], rows.length === 1 ? { ...d, targetId: rows[0].id, list: true } : d);
	if (rows.length === 1) {
		const t = rows[0];
		response.answer.summary = response.answer.text;
		response.answer.text = '#' + t.number + ' ' + t.title + (t.description ? '\n' + t.description.slice(0, 1000) : '');
	}
	return response;
}

async function createIssue(d: Intent, ctx: ResolveContext, project: Project, all: Project[]): Promise<Resolution> {
	const title = d.title?.trim();
	if ((title?.length ?? 0) > 256 || (d.description?.length ?? 0) > 8192) return result(copy.invalidValue);
	if (title && !d.separate) {
		ctx.phase(copy.searching, true);
		const batches = await Promise.all([undefined, title.slice(0, 100)].map(query =>
			misskeyApi('hata/feedback/issues', { projectId: project.id, query, includeClosed: true, limit: 100, order: 'recent' }, undefined, ctx.signal)));
		const candidates = Array.from(new Map((batches.flat() as unknown as Issue[]).map(t => [t.id, t])).values());
		const existing = duplicates(candidates.map(t => ({ id: t.id, name: t.title, label: '#' + t.number + ' ' + t.title + ' · ' + label(t) })), { ...d, title });
		if (existing) return existing;
	}
	const category = issueCategory(d.category);
	const level = priority(d.priority);
	return result(copy.finishIssue, {
		table: detail([[copy.project, project.name], [copy.name, title], [copy.category, category && categoryLabel[category]],
			[copy.priority, d.priority && priorityLabel[level]], [copy.memo, d.description]]),
		form: {
			label: copy.issueWizard,
			open: async (done, closed) => {
				const [os, { default: wizard }] = await Promise.all([import('@/os.js'), import('@/components/HataFeedIssueWizard.vue')]);
				const { dispose } = os.popup(wizard, {
					projectId: project.id, projects: all, initialCategory: category, initialPriority: level,
					initialTitle: title, initialDescription: d.description,
				}, { done, closed: () => { dispose(); closed(); } });
			},
		},
	});
}

async function existingIssue(d: Intent, ctx: ResolveContext, staff: boolean, view: IssueView): Promise<Resolution> {
	const { issue, canManage } = view;
	const issueId = issue.id;
	const verb = d.list ? 'list' : d.verb || 'list';
	const link = [issueLink(issue)];
	if (verb === 'list') return issueList([issue], d);
	if (verb === 'immutable' || ctx.previous?.kind === 'issue.create' && d.title) return result(copy.immutable, { links: link });
	const before = await version(issue);
	if (ctx.previous?.version && ctx.previous.version !== before) return result(copy.stale, { links: link });

	async function recheck(manage = false) {
		const current = await show({ targetId: issueId });
		if (await version(current.issue) !== before || manage && !current.canManage) throw invalidated();
	}

	const title = '#' + issue.number + ' ' + issue.title;
	if (['comments', 'replyComment', 'deleteComment', 'markComment', 'reactComment'].includes(verb)) {
		return (await import('./feed-comments.js')).handleComments(d, ctx, { issueId, title, link, canManage, closed: issue.closed, recheck });
	}
	if (verb === 'comment' || verb === 'agree') {
		if (verb === 'comment' && issue.closed) return result(copy.closed, { links: link });
		const text = d.comment?.trim();
		if (text && text.length > 8192) return result(copy.invalidValue);
		if (verb === 'comment' && !text) return ask(copy.whatComment, 'comment', undefined, 'textarea', { links: link });
		if (verb === 'agree' && issue.isAgreed === d.on) return result(copy.noChanges, { links: link });
		const views = report(copy.issue, verb, title, verb === 'agree' ? [[copy.agreeIssue, yes(issue.isAgreed), yes(d.on)]] : [[copy.comment, null, text]], link);
		return mutation('issue.' + verb, { issueId, text, on: d.on }, views.preview, async () => {
			await recheck();
			if (verb === 'comment') {
				await misskeyApi('hata/feedback/comments/create', { issueId, text: text! });
			} else {
				const state = await misskeyApi('hata/feedback/agree', { issueId });
				if (state.isAgreed !== d.on) return { id: issueId, answer: { text: copy.stale, links: link } };
			}
			return { id: issueId, answer: views.answer };
		}, { confirm: true });
	}
	if (verb === 'delete' ? !staff : !canManage) return result(copy.notAllowed, { links: link });
	if (!['complete', 'reopen', 'delete', 'edit'].includes(verb)) return result(copy.unsupported);
	const status = editableStatusKeys.find(s => s === d.status);
	const nextPriority = d.priority ? priority(d.priority) : undefined;
	const category = issueCategory(d.category);
	const closed = verb === 'complete' || verb !== 'reopen' && issue.closed;
	const payload = { issueId, status, priority: nextPriority, category, pinned: d.pinned };
	if (verb === 'edit' && !status && !nextPriority && !category && d.pinned == null) return result(copy.immutable, { links: link });
	if (verb !== 'edit' && verb !== 'delete' && closed === issue.closed) return result(copy.noChanges, { links: link });
	const views = report(copy.issue, verb, title, [
		[copy.name, title, title], [copy.status, label(issue), closed ? statusLabel.closed : statusLabel[status || issue.status]],
		[copy.priority, priorityLabel[issue.priority], priorityLabel[nextPriority ?? issue.priority]],
		[copy.category, categoryLabel[issue.category], categoryLabel[category || issue.category]],
		[copy.pinned, yes(issue.pinned), yes(d.pinned ?? issue.pinned)],
	], link);
	return mutation('issue.' + verb, { ...payload, closed }, views.preview, async () => {
		await recheck(verb !== 'delete');
		if (verb === 'delete') await misskeyApi('hata/feedback/issues/delete', { issueId });
		else if (verb === 'complete' || verb === 'reopen') await misskeyApi('hata/feedback/issues/close', { issueId, close: closed });
		else await misskeyApi('hata/feedback/issues/update', payload);
		return { id: issueId, answer: verb === 'delete' ? { ...views.answer, links } : views.answer };
	}, { confirm: true, danger: verb === 'delete' });
}

// 一覧と同じ定義から「対応中」の内訳と担当未定の対象を決める。
async function queryIssues(d: Intent, ctx: ResolveContext): Promise<Resolution> {
	const { hataFeedIssueParams, HATAFEED_ISSUE_SORTS } = await import('@/utility/hatafeed-issue-list.js');
	const { HATAFEED_STATUS_TABS } = await import('@/utility/hatafeed-look.js');
	const { HATAFEED_ACTIVE_STATUSES } = await import('@/utility/hatafeed-home-data.js');
	const tab = HATAFEED_STATUS_TABS.find(t => t.id === d.status)?.id ?? 'all';
	const sort = HATAFEED_ISSUE_SORTS.find(t => t.id === d.how) ?? HATAFEED_ISSUE_SORTS[0];
	const category = categoryKeys.find(t => t === d.category) ?? null;
	const limit = d.limit ?? 20;
	if (!Number.isInteger(limit) || limit < 1 || limit > 20) return result(copy.issueLimit);
	const page = d.page ?? 1;
	if (!Number.isInteger(page) || page < 1 || (page - 1) * limit > 100000) return result(copy.invalidValue);
	let projectId: string | null = null;
	if (d.project || d.projectId) {
		const all = await projects(false, ctx.signal);
		const matches = all.filter(t => d.projectId ? t.id === d.projectId : t.name === d.project);
		if (matches.length !== 1) {
			if (!all.length || d.projectId) return result(copy.noMatch, { links });
			return ask(copy.whichProject, undefined, (matches.length ? matches : all).map(t => ({ label: t.name, patch: { projectId: t.id } })));
		}
		projectId = matches[0].id;
	}
	const params = hataFeedIssueParams({
		projectId, tab, sort: sort.id, category, includeClosed: !!d.all, createdById: d.by === 'me' ? $i!.id : null,
		query: d.query || '', unassigned: d.field === 'unassigned', page: page - 1, pageSize: limit,
	});
	const statuses = d.status === 'active' ? [...HATAFEED_ACTIVE_STATUSES] :
		tab === 'all' && statusKeys.some(key => key === d.status) ? statusKeys.filter(key => key === d.status) : params.statuses as HataFeedStatus[] | undefined;
	const shared = {
		projectId, query: d.query, category: category ?? undefined, createdById: d.by === 'me' ? $i!.id : undefined,
		assignment: d.field === 'unassigned' ? 'unassigned' as const : undefined, answered: d.option === 'answered', includeClosed: params.includeClosed === true,
	};
	ctx.phase(copy.searching, true);
	if (d.countOnly) {
		const counts = await misskeyApi('hata/feedback/issues/status-counts', shared, undefined, ctx.signal);
		const total = statuses ? statuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0) : counts.total;
		const rows = (statuses ?? statusKeys).filter(key => counts[key] > 0).map(key => [statusLabel[key], counts[key]]);
		return result('HataFeed · ' + copy.issue, { links, table: {
			columns: [copy.status, copy.countLabel], rows: [[copy.totalLabel, total], ...rows], barColumn: 1,
		} });
	}
	const rows = await misskeyApi('hata/feedback/issues', { ...shared, statuses, sort: sort.id, offset: (page - 1) * limit, limit: limit + 1 }, undefined, ctx.signal) as Issue[];
	const items = rows.slice(0, limit);
	const context: Intent = { ...d, page, projectId: projectId ?? undefined };
	const resultList = issueList(items, context);
	// 1件表示でも、ページ送りで特定のイシューの操作に切り替えない。
	resultList.context = context;
	if (rows.length > limit || page > 1) {
		const heading = i18n.tsx._hata._hatabo.issuePage({ page: String(page) });
		resultList.answer.text = [heading, sort.label, !items.length ? copy.noMatch : rows.length > limit ? copy.issueMore : null].filter(Boolean).join(' · ');
		resultList.answer.summary = resultList.answer.text;
		resultList.answer.resultPages = {
			previous: page > 1 ? { ...context, page: page - 1 } : undefined,
			next: rows.length > limit && page * limit <= 100000 ? { ...context, page: page + 1 } : undefined,
		};
	}
	if (resultList.answer.table) {
		if (sort.id === 'comments' || sort.id === 'agreements') {
			resultList.answer.table.columns.push(sort.id === 'comments' ? copy.comment : copy.agreeIssue);
			resultList.answer.table.rows.forEach((row, i) => row.push(sort.id === 'comments' ? items[i].commentsCount : items[i].agreementsCount));
		}
	}
	return resultList;
}

const roadmapCopy = i18n.ts._hata._hatafeed._lookRoadmap;

// HataFeedLookRoadmap と同じ並び。対象外のステータスはロードマップに含めない。
const stages = [
	{ key: 'next', label: roadmapCopy.nextUpdate, statuses: ['nextFixConfirmed', 'nextFixPlanned'] },
	{ key: 'active', label: roadmapCopy.progress, statuses: ['inProgress', 'monitoring'] },
	{ key: 'planned', label: roadmapCopy.planned, statuses: ['open', 'planned'] },
	{ key: 'done', label: roadmapCopy.done, statuses: ['resolved'] },
];

async function roadmap(d: Intent, ctx: ResolveContext, staff: boolean): Promise<Resolution> {
	const account = $i?.id;
	if (!account || d.action === 'new' && !staff) return result(copy.notAllowed);
	const { hataFeedProjectId } = await import('@/utility/hatafeed-ui.js');
	const all = (await projects(false, ctx.signal)).filter(t => !t.suspended);
	const matches = all.filter(t => d.projectId ? t.id === d.projectId : t.name === d.project);
	const project = d.projectId || d.project ? matches.length === 1 ? matches[0] : undefined :
		all.find(t => t.id === hataFeedProjectId.value) ?? all[0];
	if (!project) {
		if (d.projectId) return result(copy.stale);
		if (!all.length) return result(copy.noMatch);
		return ask(copy.whichProject, undefined, (matches.length ? matches : all).map(t => ({ label: t.name, patch: { projectId: t.id } })));
	}
	const title = [project.name, roadmapCopy.roadmap].join(' · ');
	if (d.action === 'new') return result(copy.finishInForm, {
		table: detail([[copy.project, project.name], [copy.name, d.title]]),
		form: {
			label: roadmapCopy.roadmap + ' · ' + roadmapCopy.addPlan,
			open: async (done, closed) => {
				if ($i?.id !== account || !canFeed()) throw invalidated();
				const access = await misskeyApi('hata/feedback/available', {});
				if (!access.available || !access.isStaff) throw invalidated();
				const fresh = (await projects()).find(t => t.id === project.id && !t.suspended);
				if (!fresh || fresh.name !== project.name || fresh.isOfficial !== project.isOfficial) throw invalidated();
				const [os, { default: wizard }] = await Promise.all([import('@/os.js'), import('@/components/HataFeedRoadmapWizard.vue')]);
				if ($i?.id !== account || !canFeed()) throw invalidated();
				const { dispose } = os.popup(wizard, { projectId: fresh.id, isInitialProject: fresh.isOfficial }, {
					done, closed: () => { dispose(); closed(); },
				});
			},
		},
	});
	const directory: Link = { label: title, path: '/hatafeed?tab=roadmap', preparePath: () => {
		if (!canFeed() || $i?.id !== account) throw invalidated();
		hataFeedProjectId.value = project.id;
		return '/hatafeed?tab=roadmap';
	} };
	const rows = await misskeyApi('hata/feedback/issues', {
		projectId: project.id, category: 'improvement', includeClosed: true, sort: 'updated', limit: 100, query: d.query,
	}, undefined, ctx.signal) as Issue[];
	if ($i?.id !== account || !canFeed()) return result(copy.notAllowed);
	const groups = stages.filter(stage => !d.status || d.status === stage.key).map(stage => ({
		label: stage.label,
		items: rows.filter(t => t.category === 'improvement' && (!t.projectId || t.projectId === project.id) && stage.statuses.includes(t.status)),
	}));
	const heading = [title, d.status && groups[0]?.label, rows.length >= 100 && copy.recentOnly].filter(Boolean).join(' · ');
	if (d.countOnly) return result(heading, {
		table: { columns: [copy.status, copy.countLabel], rows: groups.map(g => [g.label, g.items.length]), barColumn: 1 }, links: [directory],
	});
	const items = groups.flatMap(group => group.items.map(t => ({
		id: t.id, title: issueLink(t).label, path: '/hatafeed/' + t.id, detail: group.label + ' · ' + label(t),
	})));
	return browse({ ...d, projectId: project.id }, heading, { items }, directory);
}

export const feed: Resolver = async (d, ctx) => {
	const access = await misskeyApi('hata/feedback/available', {}, undefined, ctx.signal);
	if (!access.available) return result(copy.notAllowed);
	if (d.kind === 'contentList' && d.app === 'roadmap') return roadmap(d, ctx, access.isStaff);
	if (d.kind === 'issueQuery') return queryIssues(d, ctx);
	if (d.kind === 'request') return (await import('./emoji.js')).requests(d, ctx);
	if (d.kind === 'project') return manageProject(d, await projects(d.by === '@me', ctx.signal), access.isStaff);
	if (d.number || d.targetId) return existingIssue(d, ctx, access.isStaff, await show(d, ctx.signal));
	const all = await projects(false, ctx.signal);
	const project = d.projectId ? all.find(t => t.id === d.projectId)
		: d.project ? all.find(t => t.name === d.project) : all.find(t => t.isOfficial);
	if (!project) {
		if (!all.length) return result(copy.noMatch, { links });
		return ask(copy.whichProject, undefined, all.map(t => ({ label: t.name, patch: { projectId: t.id } })));
	}
	if (!d.list && (!d.verb || d.verb === 'create')) return createIssue(d, ctx, project, all);
	ctx.phase(copy.searching, true);
	const rows = await misskeyApi('hata/feedback/issues', {
		projectId: project.id, includeClosed: true, order: 'recent', query: d.similar ? undefined : d.match || undefined,
		createdById: d.by === '@me' ? $i?.id : undefined, limit: 100,
	}, undefined, ctx.signal) as Issue[];
	if (d.list || d.verb === 'list') {
		const matches = rows.filter(t => (!d.status || t.closed === (d.status === 'closed')) && (d.similar && d.match ? similarity(t.title, d.match) >= 0.5 : contains(t.title + ' ' + t.description, d.match)));
		return issueList(matches, d);
	}
	const id = named(rows.map(t => ({ id: t.id, name: t.title, label: '#' + t.number + ' ' + t.title + ' · ' + label(t) })), d);
	if (typeof id !== 'string') return id;
	return existingIssue(d, ctx, access.isStaff, await show({ targetId: id }, ctx.signal));
};
