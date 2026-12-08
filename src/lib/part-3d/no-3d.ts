const PHOTO_ONLY = [
    'ID fan c/w motor',
	'FD fan c/w motor',
	'SA fan c/w motor',
	'FF fan c/w motor',
	'Bearer bar front',
	'Bearer bar center',
	'Bearer bar rear',
	'850L',
	'750L',
	'600L',
    'VGTM',
	'Rocker arm'
];

const norm = (s: string) =>
    s
        .toLowerCase()
        .replace(/[^a-z0-9/]+/g, ' ')
        .trim();

const SET = new Set(PHOTO_ONLY.map(norm));

export function has3DView(partName: string | null | undefined): boolean {
    return !SET.has(norm(partName ?? ''));
}