const BROWSERS: ReadonlyArray<readonly [RegExp, string]> = [
	[/Edg(e|A|iOS)?\//, 'Edge'],
	[/OPR\/|Opera/, 'Opera'],
	[/SamsungBrowser\//, 'Samsung Internet'],
	[/Firefox\/|FxiOS\//, 'Firefox'],
	[/Chrome\/|CriOS\//, 'Chrome'],
	[/Safari\/|Version\/\d/, 'Safari'],
];

const SYSTEMS: ReadonlyArray<readonly [RegExp, string]> = [
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Android/, 'Android'],
	[/CrOS/, 'ChromeOS'],
	[/Windows/, 'Windows'],
	[/Mac OS X|Macintosh/, 'macOS'],
	[/Linux/, 'Linux'],
];

export interface RequesterDevice {
	browser: string | null;
	system: string | null;
}

function firstMatch(table: ReadonlyArray<readonly [RegExp, string]>, userAgent: string): string | null {
	return table.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
}

export function requesterDevice(userAgent: string): RequesterDevice {
	return { browser: firstMatch(BROWSERS, userAgent), system: firstMatch(SYSTEMS, userAgent) };
}
