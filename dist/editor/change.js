import { DERIVED_FIELDS } from "./settle.js";
/**
 * The authored state of a score, kept up with it: the field values of every object
 * the score reaches. {@link ScoreRecord.take} compares the score with what is kept
 * and copies only what differs, so an edit of one note copies one note's fields
 * however long the score is. The comparison still reads every field of the score
 * once, so its time grows with the score (docs/design/score-editor.md, Cost).
 */
export class ScoreRecord {
    score;
    known = new Map();
    reading = 0;
    constructor(score) {
        this.score = score;
        this.take();
    }
    /** What has changed in the score since this was last called. Empty when nothing has. */
    take() {
        const reading = ++this.reading;
        const change = [];
        const found = [this.score];
        for (let target = found.pop(); target; target = found.pop()) {
            const old = this.known.get(target);
            if (old?.seen === reading)
                continue;
            if (old) {
                old.seen = reading;
                const changed = update(target, old, found);
                if (changed !== RESHAPED) {
                    if (changed)
                        change.push(changed);
                    continue;
                }
            }
            // Bytes (a backing track's audio) are one value, which the field that holds them keeps.
            else if (ArrayBuffer.isView(target))
                continue;
            const now = read(target, found, reading);
            this.known.set(target, now);
            const changed = old ? difference(target, old, now) : { target, before: null, after: fieldsOf(now) };
            if (changed)
                change.push(changed);
        }
        for (const [target, old] of this.known) {
            if (old.seen === reading)
                continue;
            change.push({ target, before: fieldsOf(old), after: null });
            this.known.delete(target);
        }
        return change;
    }
    /**
     * Brings the record up to date after one side of a change was written back and
     * the score settled. It reads only the objects the change names, where `take`
     * reads the whole score: an undo gives the score an earlier state, in which no
     * other object differs.
     */
    follow(change, side) {
        const found = [];
        for (const entry of change) {
            const { target } = entry;
            const old = this.known.get(target);
            if (!entry[side])
                this.known.delete(target);
            else if (!old || update(target, old, found) === RESHAPED)
                this.known.set(target, read(target, found, this.reading));
        }
    }
}
/** The answer of {@link update} for an object that has gained or lost a field since it was read. */
const RESHAPED = Symbol("reshaped");
/**
 * Brings the kept fields of one object up to date, and returns what differed. This
 * runs for every object of the score on every edit, so it allocates only when
 * something differs, and it reads the fields in a `for in`, which the engines turn
 * into a walk of the object's own slots.
 */
function update(target, kept, found) {
    const { keys, authored } = kept.shape;
    const { values } = kept;
    const fields = target;
    let before = null;
    let after = null;
    let changed = null;
    let i = 0;
    for (const key in fields) {
        if (authored[i]) {
            const value = fields[key];
            const last = values[i];
            // Most fields hold a number, a flag or nothing, and have not changed. alphaTab
            // leaves some numbers unset as NaN, which is not equal to itself.
            const plain = value === last ? typeof value !== "object" || value === null : Number.isNaN(value) && Number.isNaN(last);
            if (!plain && !isKept(last, value, found)) {
                ;
                (before ??= []).push([key, last]);
                (after ??= []).push([key, copyOf(value, found)]);
                (changed ??= []).push(i);
            }
        }
        i++;
    }
    // An object keeps its fields in the order it got them, so the same number of them is the same fields.
    if (i !== keys.length)
        return RESHAPED;
    if (!before || !after || !changed)
        return null;
    changed.forEach((index, n) => (values[index] = after[n][1]));
    return { target, before, after };
}
function read(target, found, reading) {
    const shape = shapeOf(target);
    const fields = target;
    const values = shape.keys.map((key, i) => (shape.authored[i] ? copyOf(fields[key], found) : undefined));
    return { shape, values, seen: reading };
}
/** What differs between two readings of an object whose fields are not the same ones. */
function difference(target, old, now) {
    const before = fieldsOf(old);
    const after = fieldsOf(now);
    const was = new Map(before);
    const is = new Map(after);
    const keys = [...new Set([...was.keys(), ...is.keys()])].filter((key) => !isSame(was.get(key), is.get(key)));
    if (keys.length === 0)
        return null;
    return { target, before: keys.map((key) => [key, was.get(key)]), after: keys.map((key) => [key, is.get(key)]) };
}
/** Writes one side of a change back to the objects it names. The score then needs settling. */
export function writeChange(change, side) {
    for (const entry of change) {
        for (const [key, value] of entry[side] ?? [])
            Reflect.set(entry.target, key, restored(value));
    }
}
/** A copy of a list, map or set. A map's items are its keys and values in turn. */
class Contents {
    kind;
    items;
    constructor(kind, items) {
        this.kind = kind;
        this.items = items;
    }
}
/** The value as the record keeps it, adding each object it refers to to `found`. */
function copyOf(value, found) {
    if (value === null || typeof value !== "object")
        return value;
    if (Array.isArray(value))
        return new Contents("list", copiesOf(value, found));
    if (value instanceof Map)
        return new Contents("map", copiesOf([...value].flat(1), found));
    if (value instanceof Set)
        return new Contents("set", copiesOf([...value], found));
    found.push(value);
    return value;
}
function copiesOf(values, found) {
    return values.map((value) => copyOf(value, found));
}
/** Whether a value in the score is still what the record keeps for it, adding each object it refers to to `found`. */
function isKept(kept, value, found) {
    if (kept === value) {
        if (typeof value === "object" && value !== null)
            found.push(value);
        return true;
    }
    if (!(kept instanceof Contents))
        return Object.is(kept, value);
    const { items } = kept;
    if (kept.kind === "list") {
        if (!Array.isArray(value) || value.length !== items.length)
            return false;
        for (let i = 0; i < items.length; i++)
            if (!isKept(items[i], value[i], found))
                return false;
        return true;
    }
    if (kept.kind === "set") {
        if (!(value instanceof Set) || value.size !== items.length)
            return false;
        let i = 0;
        for (const item of value)
            if (!isKept(items[i++], item, found))
                return false;
        return true;
    }
    if (!(value instanceof Map) || value.size * 2 !== items.length)
        return false;
    let i = 0;
    for (const [key, item] of value) {
        if (!isKept(items[i++], key, found) || !isKept(items[i++], item, found))
            return false;
    }
    return true;
}
/** A fresh value from the record's copy, so a later edit in place cannot reach the copy. */
function restored(copy) {
    if (!(copy instanceof Contents))
        return copy;
    const items = copy.items.map(restored);
    if (copy.kind === "list")
        return items;
    if (copy.kind === "set")
        return new Set(items);
    const map = new Map();
    for (let i = 0; i < items.length; i += 2)
        map.set(items[i], items[i + 1]);
    return map;
}
function isSame(a, b) {
    if (a === b)
        return true;
    if (!(a instanceof Contents && b instanceof Contents))
        return Object.is(a, b);
    return a.kind === b.kind && a.items.length === b.items.length && a.items.every((item, i) => isSame(item, b.items[i]));
}
function fieldsOf({ shape, values }) {
    return shape.keys.flatMap((key, i) => (shape.authored[i] ? [[key, values[i]]] : []));
}
/** The shape last made for each model class. */
const shapes = new Map();
/** The shape of an object. One shape serves all objects of a model class, as alphaTab gives them all the same fields. */
function shapeOf(target) {
    const keys = Object.keys(target);
    const prototype = Object.getPrototypeOf(target);
    const known = prototype && shapes.get(prototype);
    if (known && known.keys.length === keys.length && known.keys.every((key, i) => key === keys[i]))
        return known;
    const derived = prototype && DERIVED_FIELDS.get(prototype);
    const shape = { keys, authored: keys.map((key) => !derived?.has(key)) };
    if (prototype)
        shapes.set(prototype, shape);
    return shape;
}
