export type Scope = 'all' | 'mine' | 'unassigned';

export type StaffOption = { id: string; name: string };

export function inScope(
    scope: Scope,
    assignedTo: string | null | undefined,
    meId: string | null | undefined
): boolean {
    if (scope === 'mine') return !!meId && assignedTo === meId;
    if (scope === 'unassigned') return !assignedTo;
    return true;
}

export function scopeCounts(
    assignees: (string | null | undefined)[],
    meId: string | null | undefined
): { all: number; mine: number; unassigned: number } {
    let mine = 0;
    let unassigned = 0;
    for (const a of assignees) {
        if (!a) unassigned++;
        else if (meId && a === meId) mine++;
    }
    return { all: assignees.length, mine, unassigned };
}

export function assignErrorText(message: string | undefined): string {
    return message && message.length < 140 ? message : 'This assignment could not be saved. Please try again.';
}