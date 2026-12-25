/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as estreeWalker from 'estree-walker';
import MagicString from 'magic-string';
import { I18N_MARKER, assertType, staticPropertyName } from './utils.js';
import type { Plugin } from 'vite';
import type * as estree from 'estree';
import type { AstNode } from 'rollup';

type Node = estree.Node & AstNode;

/** 訳を引く入口。`locale` は言語ごとの訳そのもので、`ts` と同じに扱える */
const ROOTS = new Set(['ts', 'tsx', 'locale']);

function patternNames(pattern: estree.Pattern | null): string[] {
	switch (pattern?.type) {
		case 'Identifier': return [pattern.name];
		case 'ObjectPattern': return pattern.properties.flatMap(prop => patternNames(prop.type === 'Property' ? prop.value : prop.argument));
		case 'ArrayPattern': return pattern.elements.flatMap(patternNames);
		case 'RestElement': return patternNames(pattern.argument);
		case 'AssignmentPattern': return patternNames(pattern.left);
		default: return [];
	}
}

function isFunction(node: estree.Node): node is estree.Function {
	return node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';
}

const BLOCKS = new Set(['Program', 'BlockStatement', 'StaticBlock', 'ForStatement', 'ForInStatement', 'ForOfStatement', 'SwitchStatement', 'CatchClause', 'ClassExpression']);
type Scopes = Map<estree.Node, Set<string>>;
type Reference = { name: string; node: Node; scope: estree.Node | null; ancestors: estree.Node[] };

/** 節ごとに、そこで宣言されている名前を集める */
function collectScopes(ast: estree.Program): Scopes {
	const scopes: Scopes = new Map();
	const stack: estree.Node[] = [];
	const declare = (scope: estree.Node | undefined, names: string[]) => {
		for (const name of names) scopes.get(scope ?? ast)!.add(name);
	};
	estreeWalker.walk(ast, {
		enter(node) {
			const outer = stack.at(-1);
			if (isFunction(node) || BLOCKS.has(node.type)) {
				scopes.set(node, new Set());
				stack.push(node);
			}
			if (isFunction(node)) {
				declare(node, node.params.flatMap(patternNames));
				if (node.type === 'FunctionDeclaration') declare(outer, patternNames(node.id));
				if (node.type === 'FunctionExpression') declare(node, patternNames(node.id ?? null));
			} else if (node.type === 'VariableDeclaration') {
				const scope = node.kind === 'var' ? stack.findLast(item => isFunction(item) || item.type === 'Program' || item.type === 'StaticBlock') : outer;
				declare(scope, node.declarations.flatMap(item => patternNames(item.id)));
			} else if (node.type === 'ClassDeclaration') declare(outer, patternNames(node.id));
			else if (node.type === 'ClassExpression') declare(node, patternNames(node.id ?? null));
			else if (node.type === 'CatchClause') declare(node, patternNames(node.param));
			else if (node.type === 'ImportDeclaration') declare(ast, node.specifiers.map(item => item.local.name));
		},
		leave(node) {
			if (stack.at(-1) === node) stack.pop();
		},
	});
	return scopes;
}

/** names のどれかの名前で書かれた参照を、どの節の宣言を指すかと一緒に集める */
function collectReferences(ast: estree.Program, scopes: Scopes, names: Set<string>): Reference[] {
	const references: Reference[] = [];
	const ancestors: estree.Node[] = [];
	estreeWalker.walk(ast, {
		enter(node, parent, property) {
			if (node.type === 'Identifier' && names.has(node.name)) {
				const isName = (parent?.type === 'MemberExpression' && property === 'property' && !parent.computed)
					|| ((parent?.type === 'Property' || parent?.type === 'MethodDefinition' || parent?.type === 'PropertyDefinition') && property === 'key' && !parent.computed)
					|| (parent?.type === 'ExportSpecifier' && property === 'exported')
					|| parent?.type === 'ImportSpecifier' || parent?.type === 'LabeledStatement' || parent?.type === 'BreakStatement' || parent?.type === 'ContinueStatement';
				if (!isName) {
					assertType<Node>(node);
					const { name } = node as estree.Identifier;
					references.push({ name, node, scope: ancestors.findLast(item => scopes.get(item)?.has(name)) ?? null, ancestors: [...ancestors] });
				}
			}
			ancestors.push(node);
		},
		leave() {
			ancestors.pop();
		},
	});
	return references;
}

/** `i18n.ts.foo.bar` のように、実行しなくても決まる訳の参照なら、`i18n` の後ろの鍵の数 */
function staticDepth(node: estree.Node | null | undefined, name: string): number | null {
	if (node?.type === 'Identifier') return node.name === name ? 0 : null;
	if (node?.type !== 'MemberExpression' || node.optional) return null;
	const key = staticPropertyName(node);
	const depth = key == null ? null : staticDepth(node.object, name);
	return depth == null || (depth === 0 && !ROOTS.has(key!)) ? null : depth + 1;
}

/**
 * 1 つの塊の中の `i18n.ts.foo` などを `<印>.ts.foo` に書き換え、要らなくなった i18n の import を外す。
 * `const t = i18n.ts._foo` は、`t.bar` を `<印>.ts._foo.bar` に開く（まとまりを丸ごと埋めると、使わない訳まで入るため）。
 * `i18n` をそのまま渡している所などは書き換えず、その塊には import を残す（訳を実行時に引くので、動きは変わらない）。
 * @param isI18nChunk import の元が、i18n の実体の入った塊かどうか
 */
export function markI18n(code: string, ast: estree.Program, isI18nChunk: (source: string) => boolean): MagicString | null {
	const imports = ast.body.filter(node => node.type === 'ImportDeclaration').filter(node => isI18nChunk(String(node.source.value)));
	const target = imports.flatMap(declaration => declaration.specifiers.map(specifier => ({ declaration, specifier })))
		.find(({ specifier }) => specifier.type === 'ImportSpecifier' && /^i18n(\$\d+)?$/.test(specifier.local.name));
	if (target == null) return null;
	const name = target.specifier.local.name;
	const scopes = collectScopes(ast);

	// 訳のまとまりを入れた変数
	const groups: { name: string; scope: estree.Node; declaration: Node; text: string }[] = [];
	const own = collectReferences(ast, scopes, new Set([name])).filter(reference => reference.scope === ast);
	for (const { node, ancestors } of own) {
		const declarator = ancestors.findLast(item => item.type === 'VariableDeclarator');
		const declaration = declarator == null ? null : ancestors[ancestors.indexOf(declarator) - 1];
		if (declarator?.id.type !== 'Identifier' || declaration?.type !== 'VariableDeclaration' || declaration.declarations.length !== 1) continue;
		if ((staticDepth(declarator.init, name) ?? 0) < 2) continue;
		const above = ancestors.slice(0, ancestors.indexOf(declaration));
		if (!['Program', 'BlockStatement'].includes(above.at(-1)?.type ?? '')) continue;
		const groupName = declarator.id.name;
		const scope = above.findLast(item => scopes.get(item)?.has(groupName));
		assertType<Node>(declaration);
		assertType<Node>(declarator.init!);
		if (scope != null) groups.push({ name: groupName, scope, declaration, text: I18N_MARKER + code.slice(node.end, declarator.init.end) });
	}

	const output = new MagicString(code);
	const removed = new Set<estree.Node>();
	const uses = Map.groupBy(collectReferences(ast, scopes, new Set(groups.map(group => group.name))), reference => reference.scope);
	for (const group of groups) {
		if (groups.some(other => other !== group && other.name === group.name && other.scope === group.scope)) continue;
		const references = (uses.get(group.scope) ?? []).filter(reference => reference.name === group.name && !reference.ancestors.includes(group.declaration));
		const targets = references.map(({ node, ancestors }) => {
			// Vue の template からは `unref(t).foo` の形で読まれる
			const call = ancestors.at(-1);
			const wrapped = call?.type === 'CallExpression' && call.callee.type === 'Identifier' && call.callee.name === 'unref' && call.arguments.length === 1 && call.arguments[0] === node;
			const object = wrapped ? call : node;
			const access = ancestors.at(wrapped ? -2 : -1);
			return access?.type === 'MemberExpression' && access.object === object && !access.optional && staticPropertyName(access) != null ? object as Node : null;
		});
		if (!targets.every(item => item != null)) continue;
		for (const item of targets) output.update(item.start, item.end, group.text);
		output.remove(group.declaration.start, group.declaration.end);
		removed.add(group.declaration);
	}

	let left = 0;
	for (const { node, ancestors } of own) {
		if (ancestors.some(item => removed.has(item))) continue;
		if ((staticDepth(ancestors.at(-2), name) ?? 0) >= 2) output.update(node.start, node.end, I18N_MARKER);
		else left++;
	}

	if (left === 0) {
		const { declaration, specifier } = target;
		const rest = declaration.specifiers.filter(item => item !== specifier);
		assertType<Node>(declaration);
		if (rest.length === 0) {
			output.remove(declaration.start, declaration.end);
		} else if (rest.every(item => item.type === 'ImportSpecifier')) {
			const names = rest.map(item => {
				assertType<Node>(item);
				return code.slice(item.start, item.end);
			});
			output.update(declaration.start, declaration.end, `import { ${names.join(', ')} } from ${JSON.stringify(declaration.source.value)};`);
		}
	}
	return output.hasChanged() ? output : null;
}

/**
 * 圧縮の後では、`i18n` は 1 文字の名前になり、同じ名前の別の変数と見分けられない。
 * 圧縮の前に、訳を引いている所だけを圧縮で変わらない名前に書き換えておき、言語ごとの訳は LocaleInliner がその名前を探して埋める。
 */
export function pluginMarkI18n({ i18nModule }: { i18nModule: string }): Plugin {
	return {
		name: 'mark-i18n',
		apply: 'build',
		renderChunk(code, chunk, _options, meta) {
			if (!code.includes('i18n')) return null;
			const sources = new Set(Object.values(meta.chunks)
				.filter(item => item.fileName !== chunk.fileName && item.moduleIds.some(id => id.split('?')[0] === i18nModule))
				.map(item => item.fileName.split('/').at(-1)));
			const output = markI18n(code, this.parse(code) as estree.Program, source => sources.has(source.split('/').at(-1)));
			if (output == null) return null;
			return { code: output.toString(), map: output.generateMap({ hires: true }) };
		},
	};
}
