export interface ReleaseInstallerAsset {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
  downloadCount: number;
}

export interface GitHubReleaseSummary {
  repo: string;
  tagName: string;
  releaseName: string;
  publishedAt: string;
  htmlUrl: string;
  windowsAsset: ReleaseInstallerAsset | null;
  macAsset: ReleaseInstallerAsset | null;
}

interface GitHubApiAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
  download_count?: number;
}

interface GitHubApiRelease {
  tag_name?: string;
  name?: string;
  published_at?: string;
  created_at?: string;
  html_url?: string;
  assets?: GitHubApiAsset[];
}

const GITHUB_REPO_STORAGE_KEY = 'chromapress_github_repo';
const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function normalizeGitHubRepoInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = candidate.split('/').filter(Boolean);
  if (parts.length >= 2) {
    candidate = `${parts[0]}/${parts[1]}`;
  }

  return REPO_SLUG_REGEX.test(candidate) ? candidate : null;
}

export function loadSavedGitHubRepo(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(GITHUB_REPO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveGitHubRepo(repo: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (repo) {
      window.localStorage.setItem(GITHUB_REPO_STORAGE_KEY, repo);
    } else {
      window.localStorage.removeItem(GITHUB_REPO_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function mapAsset(asset: GitHubApiAsset | undefined): ReleaseInstallerAsset | null {
  if (!asset || !asset.name || !asset.browser_download_url) return null;
  return {
    name: asset.name,
    sizeBytes: typeof asset.size === 'number' ? asset.size : 0,
    downloadUrl: asset.browser_download_url,
    downloadCount: typeof asset.download_count === 'number' ? asset.download_count : 0,
  };
}

function parseRelease(repo: string, data: GitHubApiRelease): GitHubReleaseSummary {
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const winRaw = assets.find(
    (a) =>
      typeof a.name === 'string' &&
      /\.exe$/i.test(a.name) &&
      !/uninstaller/i.test(a.name),
  );
  const macRaw = assets.find((a) => typeof a.name === 'string' && /\.dmg$/i.test(a.name));

  return {
    repo,
    tagName: data.tag_name || 'latest',
    releaseName: data.name || data.tag_name || 'Latest Release',
    publishedAt: data.published_at || data.created_at || '',
    htmlUrl: data.html_url || `https://github.com/${repo}/releases`,
    windowsAsset: mapAsset(winRaw),
    macAsset: mapAsset(macRaw),
  };
}

export async function fetchLatestGitHubInstallers(
  repo: string,
  signal?: AbortSignal,
): Promise<GitHubReleaseSummary> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };

  const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers,
    signal,
  });

  if (latestRes.ok) {
    const json = (await latestRes.json()) as GitHubApiRelease;
    return parseRelease(repo, json);
  }

  if (latestRes.status === 404) {
    // Fallback to list endpoint in case only pre-releases exist or no release has been created yet
    const listRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=1`, {
      headers,
      signal,
    });
    if (listRes.ok) {
      const list = (await listRes.json()) as GitHubApiRelease[];
      if (Array.isArray(list) && list.length > 0) {
        return parseRelease(repo, list[0]);
      }
      throw new Error(
        'No GitHub Releases published yet. Push to main and wait for the Actions workflow to finish.',
      );
    }
    throw new Error(
      'Repository or release not found. Check the owner/repo name or make sure the repository is public.',
    );
  }

  if (latestRes.status === 403 || latestRes.status === 429) {
    throw new Error('GitHub API rate limit reached. Open the GitHub Releases page directly below.');
  }

  throw new Error(`Unable to fetch release info (HTTP ${latestRes.status}).`);
}

export function formatBytesCompact(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Installer';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
