import { writable } from "svelte/store";

export const liveNotifications = writable<any[]>([]);