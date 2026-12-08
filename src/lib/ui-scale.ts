export function uiZoom(): number {
    if (typeof document === 'undefined') return 1;
    const z = parseFloat(getComputedStyle(document.documentElement).zoom);
    return Number.isFinite(z) && z > 0 ? z : 1;
}

export function renderPixelRatio(cap = 3): number {
    if (typeof window === 'undefined') return 1;
    return Math.min((window.devicePixelRatio || 1) * uiZoom(), cap);
}