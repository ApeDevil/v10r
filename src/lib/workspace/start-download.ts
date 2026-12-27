const KEEP_ADDRESS_MS = 60_000;

/**
 * Hands the file to the browser. Whether it arrives is never reported to a page, so what follows may be called
 * "download started" and not "saved".
 */
export function startDownload(file: Blob, name: string) {
	const url = URL.createObjectURL(file);
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), KEEP_ADDRESS_MS);
}

/** No name of a project or person: browsers may report the name of a downloaded ZIP to their maker. */
export function backupFileName(at: Date): string {
	const two = (value: number) => String(value).padStart(2, '0');
	const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join('-');
	return `workspace-backup-${day}-${two(at.getHours())}${two(at.getMinutes())}.zip`;
}
