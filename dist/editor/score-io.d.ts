/**
 * Opening a score file for the editor and saving it again through alphaTab's
 * exporters: alphaTex stays alphaTex, and any other file alphaTab reads (Guitar
 * Pro 3 to 7, MusicXML) is saved as a Guitar Pro 7 file.
 */
import { type model } from "@coderline/alphatab";
export type SaveFormat = "alphatex" | "gp7";
export interface OpenScore {
    readonly score: model.Score;
    readonly format: SaveFormat;
}
export interface SavedScore {
    /** The file's name, with the extension of its format. */
    readonly name: string;
    readonly bytes: Uint8Array<ArrayBuffer>;
}
/** Reads a score file, by its name and content. Throws when alphaTab cannot read it. */
export declare function openScore(name: string, bytes: Uint8Array): OpenScore;
/** The score as a file of `format`, named after the file it was opened from. */
export declare function saveScore(score: model.Score, format: SaveFormat, openedName: string): SavedScore;
