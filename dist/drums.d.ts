export declare const KIT: {
    readonly crash: {
        readonly name: "Crash";
        readonly tex: "CrashHighHit";
    };
    readonly ride: {
        readonly name: "Ride";
        readonly tex: "RideMiddle";
    };
    readonly closedHiHat: {
        readonly name: "Hi-hat";
        readonly tex: "HiHatClosed";
    };
    readonly openHiHat: {
        readonly name: "Open hat";
        readonly tex: "HiHatOpen";
    };
    readonly highTom: {
        readonly name: "Tom 1";
        readonly tex: "HighTomHit";
    };
    readonly midTom: {
        readonly name: "Tom 2";
        readonly tex: "MidTomHit";
    };
    readonly snare: {
        readonly name: "Snare";
        readonly tex: "SnareHit";
    };
    readonly lowTom: {
        readonly name: "Floor tom";
        readonly tex: "LowTomHit";
    };
    readonly kick: {
        readonly name: "Kick";
        readonly tex: "KickHit";
    };
    readonly pedalHiHat: {
        readonly name: "Hat pedal";
        readonly tex: "PedalHiHatHit";
    };
};
/** A kit piece as the exercise model names it. */
export type Voice = keyof typeof KIT;
/** The kit's voices, in the table's order. */
export declare const VOICES: ReadonlyArray<Voice>;
