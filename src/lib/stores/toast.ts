import { writable } from "svelte/store";

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
    label: string;
    run: () => void;
}

export interface Toast {
    id: number;
    message: string;
    type: ToastType;
    action?: ToastAction;
}

export const toasts = writable<Toast[]>([]);
let nextId = 0;

export function addToast(message: string, type: ToastType = 'success', timeout = 5000, action?: ToastAction) {
    const id = ++nextId;
    toasts.update((list) => [...list, { id, message, type, action }]);
    if (timeout > 0) {
        setTimeout(() => removeToast(id), timeout);
    }
}

export function removeToast(id: number) {
    toasts.update((list) => list.filter((t) => t.id !== id));
}