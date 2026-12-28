import { DERIVED_FIELDS } from "./settle.js";
/** Reads the score's authored state. */
export function readState(score) {
    const state = new Map();
    visitObjects(score, (target, fields) => state.set(target, fields));
    return state;
}
/** What has changed in the score since `before` was read from it. Empty when nothing has. */
export function changeSince(before, score) {
    const change = [];
    const present = visitObjects(score, (target, now) => {
        const old = before.get(target);
        if (!old) {
            change.push({ target, before: null, after: authoredFields(now) });
            return;
        }
        const keys = changedKeys(old, now);
        if (keys.length === 0)
            return;
        change.push({ target, before: keys.map((key) => fieldOf(old, key)), after: keys.map((key) => fieldOf(now, key)) });
    });
    for (const [target, old] of before) {
        if (!present.has(target))
            change.push({ target, before: authoredFields(old), after: null });
    }
    return change;
}
/** Calls `visit` once for each object the score's authored state reaches, and returns them all. */
function visitObjects(score, visit) {
    const visited = new Set();
    const found = [score];
    for (let target = found.pop(); target; target = found.pop()) {
        if (visited.has(target))
            continue;
        visited.add(target);
        const shape = shapeOf(target);
        const values = Object.values(target);
        for (const i of shape.authored) {
            if (typeof values[i] === "object")
                values[i] = copyOf(values[i], found);
        }
        visit(target, { shape, values });
    }
    return visited;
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
/** The value as the state keeps it, adding each object it refers to to `found`. */
function copyOf(value, found) {
    if (value === null || typeof value !== "object")
        return value;
    if (Array.isArray(value))
        return new Contents("list", copiesOf(value, found));
    if (value instanceof Map)
        return new Contents("map", copiesOf([...value].flat(1), found));
    if (value instanceof Set)
        return new Contents("set", copiesOf([...value], found));
    // Bytes (a backing track's audio) are one value.
    if (!ArrayBuffer.isView(value))
        found.push(value);
    return value;
}
function copiesOf(values, found) {
    return values.map((value) => copyOf(value, found));
}
/** A fresh value from the state's copy, so a later edit in place cannot reach the copy. */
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
const NONE = [];
function changedKeys(old, now) {
    if (old.shape !== now.shape) {
        const keys = new Set([...authoredFields(old), ...authoredFields(now)].map(([key]) => key));
        return [...keys].filter((key) => !isSame(fieldOf(old, key)[1], fieldOf(now, key)[1]));
    }
    let changed = NONE;
    for (const i of old.shape.authored) {
        if (!isSame(old.values[i], now.values[i]))
            changed = [...changed, old.shape.keys[i]];
    }
    return changed;
}
function authoredFields({ shape, values }) {
    return shape.authored.map((i) => [shape.keys[i], values[i]]);
}
function fieldOf({ shape, values }, key) {
    return [key, values[shape.keys.indexOf(key)]];
}
/** The shape last seen for each model class. */
const shapes = new Map();
/** The keys of an object. One shape serves all objects of a model class, as they all have the same fields. */
function shapeOf(target) {
    const keys = Object.keys(target);
    const prototype = Object.getPrototypeOf(target);
    const derived = DERIVED_FIELDS.get(prototype);
    if (!derived)
        return { keys, authored: keys.map((_, i) => i) };
    const known = shapes.get(prototype);
    if (known?.keys.length === keys.length)
        return known;
    const shape = { keys, authored: keys.flatMap((key, i) => (derived.has(key) ? [] : [i])) };
    shapes.set(prototype, shape);
    return shape;
}
