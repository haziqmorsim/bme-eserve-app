import { update } from "three/examples/jsm/libs/tween.module.js";

export type StackOptions = { layout?: 'rows' | 'grid'; title?: number };

export function stackable(table: HTMLTableElement, options: StackOptions = {}) {
    let { layout = 'rows', title } = options;

    function setData(el: HTMLElement, key: string, value: string | undefined) {
        if (value === undefined) delete el.dataset[key];
        else if (el.dataset[key] !== value) el.dataset[key] = value;
    }

    function apply() {
        setData(table, 'stack', layout);

        const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
        const heads = [...(headRow?.cells ?? [])].map((th) => th.textContent?.trim() ?? '');

        for (const body of table.tBodies) {
            for (const row of body.rows) {
                let col = 0;
                let titled = false;
                for (const cell of row.cells) {
                    const full = cell.colSpan > 1;
                    const label = full ? '' : (heads[col] ?? '');
                    const isTitle = !full && !titled && (title === undefined ? label !== '' : col === title);
                    if (isTitle) titled = true;

                    let role: string | undefined;
                    if (full) role = 'full';
                    else if (isTitle) role = 'title';
                    else if (cell.querySelector('.adm-actions') || label === 'Actions') role = 'actions';
                    else if (!label && cell.querySelector('input[type="checkbox"]')) role = 'check';

                    setData(cell, 'label', label);
                    setData(cell, 'role', role);
                    col += cell.colSpan;
                }
            }
        }
    }

    apply();

    const observer = new MutationObserver(apply);
    observer.observe(table, { childList: true, subtree: true });

    return {
        update(next: StackOptions = {}) {
            ({ layout = 'rows', title } = next);
            apply();
        },
        destroy: () => observer.disconnect()
    };
}