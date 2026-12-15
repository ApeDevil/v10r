const PLATFORMS: [RegExp, string][] = [
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Android/, 'Android'],
	[/CrOS/, 'ChromeOS'],
	[/Windows/, 'Windows'],
	[/Mac OS X|Macintosh/, 'macOS'],
	[/Linux/, 'Linux'],
];

const BROWSERS: [RegExp, string][] = [
	[/EdgA?\//, 'Edge'],
	[/SamsungBrowser\//, 'Samsung Internet'],
	[/OPR\//, 'Opera'],
	[/Firefox\/|FxiOS\//, 'Firefox'],
	[/Chrome\/|CriOS\//, 'Chrome'],
	[/Safari\//, 'Safari'],
];

export function describeDevice(userAgent: string | null | undefined): string {
	const agent = userAgent ?? '';
	const platform = PLATFORMS.find(([pattern]) => pattern.test(agent))?.[1] ?? 'Unknown system';
	const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1] ?? 'unknown browser';
	return `${browser} on ${platform}`;
}
