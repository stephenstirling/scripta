// Scripta branding and project links, kept in one place so a rename or a
// move of the repository only has to change this file.
export const APP_NAME = "Scripta";
export const GITHUB_REPO = "stephenstirling/scripta";
export const REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
/** The release holding the exact source of the bundled programs; aboutPage.test.ts keeps it equal to installer/bundled-sources.json's set. */
export const SOURCE_SET = "sources-1";
export const SOURCE_SET_URL = `${RELEASES_URL}/tag/${SOURCE_SET}`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const SUPPORT_URL = "https://buymeacoffee.com/stephenstirling";

// Scripta is a fork of the MIT-licensed core of Stirling-PDF.
export const UPSTREAM_NAME = "Stirling-PDF";
export const UPSTREAM_URL = "https://github.com/Stirling-Tools/stirling-pdf";
