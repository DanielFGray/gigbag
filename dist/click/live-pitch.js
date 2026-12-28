import { useSyncExternalStore } from "react";
/** The readings kept: 30 s of unbroken sound. Older ones are dropped, so a long session costs no more than a short one. */
export const KEPT_READINGS = 3000;
const NO_READINGS = [];
/** The readings so far. The component that calls this renders again on each reading. */
export function usePitchReadings(pitch) {
    return useSyncExternalStore(pitch.subscribe, pitch.getReadings, () => NO_READINGS);
}
/** Gathers the engine's Pitch events. An app that runs `clickTrack` without the hook feeds one itself. */
export class PitchFeed {
    readings = NO_READINGS;
    listeners = new Set();
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    };
    getReadings = () => this.readings;
    add(reading) {
        this.set([...this.readings.slice(1 - KEPT_READINGS), reading]);
    }
    clear() {
        this.set(NO_READINGS);
    }
    set(readings) {
        this.readings = readings;
        for (const listener of this.listeners)
            listener();
    }
}
