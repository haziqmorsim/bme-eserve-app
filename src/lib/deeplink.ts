import { tick } from "svelte";

export async function flashCard(id: string): Promise<boolean> {
    await tick();

    let el: HTMLElement | null = null;
    for (let i = 0; i < 12 && !el; i ++) {
        el = document.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(id)}"]`);
        if (!el) await new Promise<void>((r) => requestAnimationFrame(() => r()));
    }
    if (!el) return false;

    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    el.animate(
        [
            { boxShadow: '0 0 0 3px rgba(0, 174, 239, 0.95), 0 0 22px 4px rgba(0, 174, 239, 0.55)' },
            { boxShadow: '0 0 0 3px rgba(0, 174, 239, 0.95), 0 0 22px 4px rgba(0, 174, 239, 0.55)', offset: 0.6 },
            { boxShadow: '0 0 0 3px rgba(0, 174, 239, 0), 0 0 22px 4px rgba(0, 174, 239, 0)' }
        ],
        { duration: calm ? 1200 : 2600, easing: 'ease-out' }
    );
    return true;
}