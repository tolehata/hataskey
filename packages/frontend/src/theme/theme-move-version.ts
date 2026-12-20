/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** 引き継いでいない人のテーマを、自動で引き継ぐ版。画面の案内に出す（設定のホームが読むので、引き継ぎの処理とは分ける） */
export const THEME_AUTO_MOVE_VERSION = '14.3';

/**
 * Hataskey のテーマを全員に出した日時（ISO 8601）。これより後に作ったアカウントは、引き継ぎを経ずに Hataskey のテーマから始める（theme-new-account.ts）。
 * null の間は何もしない。設定画面の作り直しの段階 6 を出す版のリリースのコミットで、その日時を入れる
 */
export const HATASKEY_THEME_PUBLISHED_AT: string | null = null;
