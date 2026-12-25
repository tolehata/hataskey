/*
 * SPDX-FileCopyrightText: noridev and cherrypick-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: 使う所が無くなった fetchCherrypickReleases（管理者への更新通知の判定）は削除した

export const openCommitPage = (repo: string, hash: string) => {
	if (hash && hash !== 'unknown') {
		window.open(`https://github.com/${repo}/commit/${hash}`, '_blank');
	}
};

export async function getCommitHashForRelease(repo: string, release: any): Promise<string> {
	try {
		const response = await window.fetch(`https://api.github.com/repos/${repo}/commits/${release.tag_name}`);
		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}
		const commitData = await response.json();
		return commitData.sha || 'unknown';
	} catch (error) {
		console.error(`Failed to fetch commit hash for ${release.tag_name}:`, error);
		return 'unknown';
	}
}
