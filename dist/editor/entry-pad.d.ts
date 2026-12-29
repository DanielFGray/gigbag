/**
 * The touch pad: one set of buttons for entry, floating by the note or docked
 * under the score. It only says what was pressed; the editor does it.
 */
import { type CSSProperties, type Ref } from "react";
import { type Parts } from "../player/parts.ts";
import { type EntryAction, type EntryPosition } from "./entry-session.ts";
import type { Row } from "./rows.ts";
/** Where the pad is: by the note it edits, or docked under the score. */
export type PadPlacement = "note" | "dock";
export type EntryPadSlot = "pad" | "padGroup" | "key";
export interface EntryPadProps {
    readonly placement: PadPlacement;
    readonly drums: boolean;
    readonly rows: ReadonlyArray<Row>;
    readonly position: EntryPosition;
    readonly act: (action: EntryAction) => void;
    readonly onPlacement: (placement: PadPlacement) => void;
    readonly onClose: () => void;
    readonly style: CSSProperties;
    readonly padRef: Ref<HTMLDivElement>;
    readonly parts?: Parts<EntryPadSlot> | undefined;
}
export declare function EntryPad({ placement, drums, rows, position, act, onPlacement, onClose, style, padRef, parts, }: EntryPadProps): import("react").JSX.Element;
