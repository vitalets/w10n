/**
 * Collects standard GA4 device fields from browser and extension APIs.
 */

type BrowserBrand = { brand: string; version: string };
type ClientHints = {
  platform?: string;
  brands?: BrowserBrand[];
  getHighEntropyValues?: (keys: string[]) => Promise<{
    platformVersion?: string;
    fullVersionList?: BrowserBrand[];
  }>;
};

/**
 * Normalizes Client Hints and extension platform names to the same labels.
 */
const OS_NAMES: Readonly<Record<string, string>> = {
  android: 'Android',
  'chrome os': 'Chrome OS',
  'chromium os': 'Chrome OS',
  cros: 'Chrome OS',
  fuchsia: 'Fuchsia',
  ios: 'iOS',
  linux: 'Linux',
  mac: 'macOS',
  macos: 'macOS',
  openbsd: 'OpenBSD',
  win: 'Windows',
  windows: 'Windows',
};

/**
 * Recognizes product brands without relying on the order of browser hints.
 */
const BROWSER_NAMES: Readonly<Record<string, string>> = {
  'Microsoft Edge': 'Edge',
  Brave: 'Brave',
  Opera: 'Opera',
  Vivaldi: 'Vivaldi',
  'Samsung Internet': 'Samsung Internet',
  'Google Chrome': 'Chrome',
};

/**
 * Matches browser-specific tokens before shared compatibility tokens.
 */
const BROWSER_TOKENS = [
  ['Edge', /\b(?:Edg|EdgA|EdgiOS|Edge)\/([\d.]+)/],
  ['Opera', /\b(?:OPR|OPiOS)\/([\d.]+)/],
  ['Vivaldi', /\bVivaldi\/([\d.]+)/],
  ['Samsung Internet', /\bSamsungBrowser\/([\d.]+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/([\d.]+)/],
  ['Chrome', /\b(?:Chrome|CriOS)\/([\d.]+)/],
  ['Chromium', /\bChromium\/([\d.]+)/],
  ['Safari', /\bVersion\/([\d.]+).*\bSafari\//],
] as const;

/**
 * Builds the device payload without requiring optional detection to succeed.
 */
export async function collectDeviceInfo() {
  const browser = globalThis.navigator as (Navigator & { userAgentData?: ClientHints }) | undefined;
  const hints = browser?.userAgentData;
  const language = readLanguage();
  const screenResolution = readScreenResolution();
  const [highEntropy, os] = await Promise.all([
    readHighEntropy(hints),
    readOsName(hints?.platform),
  ]);
  const detectedBrowser = readBrowser(
    browser?.userAgent,
    hints?.brands,
    highEntropy?.fullVersionList,
  );
  const device = {
    language,
    operating_system: os,
    operating_system_version: readOsVersion(
      normalizeOs(hints?.platform),
      highEntropy?.platformVersion,
    ),
    browser: detectedBrowser?.name,
    browser_version: detectedBrowser?.version,
    screen_resolution: screenResolution,
  };
  return Object.values(device).some(Boolean) ? device : undefined;
}

/**
 * Requests version hints when the browser supports and permits them.
 */
async function readHighEntropy(hints?: ClientHints) {
  try {
    return await hints?.getHighEntropyValues?.(['platformVersion', 'fullVersionList']);
  } catch {
    return undefined;
  }
}

/**
 * Uses the platform hint first and the extension platform API as a fallback.
 */
async function readOsName(platform?: string) {
  const normalized = normalizeOs(platform);
  if (normalized) return normalized;
  try {
    return normalizeOs((await chrome.runtime.getPlatformInfo()).os);
  } catch {
    return undefined;
  }
}

/**
 * Reports versions only where the platform hint has a known interpretation.
 */
function readOsVersion(os?: string, platformVersion?: string) {
  if (!platformVersion || !/^\d+(?:\.\d+)*$/.test(platformVersion)) return;
  const major = Number(platformVersion.split('.')[0]);
  if (major === 0) return;
  if (os === 'Windows') {
    // Windows Client Hints expose the API contract version, not the OS release.
    if (major >= 13) return '11';
    if (major <= 10) return '10';
  }
  if (os === 'macOS' || os === 'Android' || os === 'iOS' || os === 'Chrome OS') {
    return platformVersion;
  }
}

/**
 * Pairs a recognized browser brand with its own version, never its engine's.
 */
function readBrowser(
  userAgent = '',
  brands: BrowserBrand[] = [],
  fullVersions: BrowserBrand[] = [],
) {
  for (const [brand, name] of Object.entries(BROWSER_NAMES)) {
    const fullBrand = fullVersions.find((entry) => entry.brand === brand);
    const basicBrand = brands.find((entry) => entry.brand === brand);
    if (fullBrand || basicBrand) {
      return { name, version: fullBrand?.version || basicBrand?.version || undefined };
    }
  }
  const chromium = [...fullVersions, ...brands].find((entry) => entry.brand === 'Chromium');
  for (const [name, pattern] of BROWSER_TOKENS) {
    if (name === 'Chrome' && chromium) continue;
    const version = userAgent.match(pattern)?.[1];
    if (version) return { name, version };
  }
  if (chromium) return { name: 'Chromium', version: chromium.version || undefined };
}

/**
 * Reads the browser UI language rather than the preferred website language.
 */
function readLanguage() {
  try {
    return chrome.i18n.getUILanguage() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Captures screen dimensions only in extension documents.
 */
function readScreenResolution() {
  if (typeof document === 'undefined' || typeof screen === 'undefined') return;
  const { width, height } = screen;
  if (width > 0 && height > 0) return `${width}x${height}`;
}

/**
 * Looks up a platform label without treating unknown names as known systems.
 */
function normalizeOs(platform?: string) {
  const key = platform?.trim().toLowerCase() ?? '';
  return Object.hasOwn(OS_NAMES, key) ? OS_NAMES[key] : undefined;
}
