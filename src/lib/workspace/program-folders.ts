/** Folders that programs fill by themselves, often with thousands of files that nobody wrote. */
const PROGRAM_FOLDERS = new Set(['node_modules', 'bower_components', '__pycache__', 'venv', '__MACOSX']);

/** Nothing below such a folder is listed or read, also not below a hidden one. */
export const isProgramFolder = (name: string) => name.startsWith('.') || PROGRAM_FOLDERS.has(name);

export const isInProgramFolder = (path: string) => path.split('/').slice(0, -1).some(isProgramFolder);

/** Files a file manager adds by itself. They are nobody's work and stay out of sight. */
export const isBookkeeping = (path: string) =>
	path.split('/').some((part) => part.startsWith('.')) || /(?:^|\/)(?:thumbs\.db|desktop\.ini)$/i.test(path);
