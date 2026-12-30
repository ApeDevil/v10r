import type { LooseFile } from '#lib/workspace/loose-files.ts';
import { sheetsText } from '../sheet-file.ts';
import { readDocx } from './read-docx.ts';
import { readXlsx } from './read-xlsx.ts';
import { OfficeFileError, type OfficeFileProblem } from './unpack-office-file.ts';

const MOST_PACKED_BYTES = 30_000_000;
const LETTER = /\.docx$/i;
const WORKBOOK = /\.xls[xm]$/i;

/** What was made of the office files among some files, and what stayed behind in them. */
export interface OfficeCopies {
	/** All files in their order, a document of this Desk in the place of each office file. */
	files: readonly LooseFile[];
	names: readonly string[];
	formulasLost: number;
	picturesLost: number;
	refused: readonly { name: string; reason: OfficeFileProblem }[];
}

const textFile = (path: string, text: string): LooseFile => ({ file: new File([text], path), path });

/** The office files themselves are only read. */
export async function copyOfficeFiles(given: readonly LooseFile[]): Promise<OfficeCopies> {
	const files: LooseFile[] = [];
	const names: string[] = [];
	const refused: { name: string; reason: OfficeFileProblem }[] = [];
	let [formulasLost, picturesLost] = [0, 0];

	async function copyOf({ file, path }: LooseFile): Promise<LooseFile> {
		if (file.size > MOST_PACKED_BYTES) throw new OfficeFileError('too-large');
		const content = new Uint8Array(await file.arrayBuffer());
		if (LETTER.test(path)) {
			const letter = readDocx(content);
			picturesLost += letter.picturesLost;
			return textFile(path.replace(LETTER, '.md'), letter.markdown);
		}
		const workbook = readXlsx(content);
		formulasLost += workbook.formulasLost;
		return textFile(path.replace(WORKBOOK, '.json'), sheetsText(workbook.sheets));
	}

	for (const file of given) {
		if (!LETTER.test(file.path) && !WORKBOOK.test(file.path)) {
			files.push(file);
			continue;
		}
		try {
			files.push(await copyOf(file));
			names.push(file.path.slice(file.path.lastIndexOf('/') + 1));
		} catch (problem) {
			refused.push({ name: file.path, reason: problem instanceof OfficeFileError ? problem.problem : 'damaged' });
		}
	}
	return { files, names, formulasLost, picturesLost, refused };
}
