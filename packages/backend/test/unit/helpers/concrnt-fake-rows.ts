/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { QueryFailedError } from 'typeorm';
import type { MiHataConcrntSignin } from '@/models/HataConcrntSignin.js';

export const unique = (constraint: string) => new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate key'), { code: '23505', constraint }));

/** 表の代わり。行は Map に置き、一意の制約も同じ名前で守る（サービスが使う操作だけを持つ） */
export class FakeRows {
	rows = new Map<string, MiHataConcrntSignin>();
	beforeInsert: (() => void) | null = null;

	private match(where: object | object[]) {
		const any = Array.isArray(where) ? where : [where];
		return [...this.rows.values()].filter(r => any.some(w => Object.entries(w).every(([k, v]) => {
			// 本番の設定（invalidWhereValuesBehavior: ignore）と同じく、null・undefined の条件は無視される
			if (v == null) return true;
			const value = r[k as keyof MiHataConcrntSignin];
			// In(…)
			if (typeof v === 'object' && v != null && 'value' in v) return (v.value as unknown[]).includes(value);
			return value === v;
		})));
	}

	async find({ where }: { where: object | object[] }) { return this.match(where).map(r => ({ ...r })); }
	async findOne({ where }: { where: object }) { return (await this.find({ where }))[0] ?? null; }
	async findOneBy(where: object) { return (await this.find({ where }))[0] ?? null; }

	async insert(row: MiHataConcrntSignin) {
		const hook = this.beforeInsert;
		this.beforeInsert = null;
		hook?.();
		for (const r of this.rows.values()) {
			if (r.ccid === row.ccid) throw unique('IDX_hata_concrnt_signin_ccid');
			if (row.userId != null && r.userId === row.userId) throw unique('IDX_hata_concrnt_signin_user');
			if (row.applicationId != null && r.applicationId === row.applicationId) throw unique('IDX_hata_concrnt_signin_application');
		}
		this.rows.set(row.id, { ...row });
	}

	async update(where: object, values: object) {
		for (const r of this.match(where)) {
			// TypeORM と同じく、undefined の列は変えない
			Object.assign(this.rows.get(r.id)!, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)));
		}
	}

	async delete(where: object) {
		const found = this.match(where);
		for (const r of found) this.rows.delete(r.id);
		return { affected: found.length };
	}
}
