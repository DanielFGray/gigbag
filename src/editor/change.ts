/**
 * The editor engine: commands on alphaTab's score model, with the score's own
 * undo history. It serves the notation view; the chart view keeps its own undo.
 *
 * This module holds what a command is, and the record of what one changed.
 * `settle` derives the state alphaTab works out from an edit, `editor` holds the
 * branching history, and `commands` ships the first commands.
 */
import type { model } from "@coderline/alphatab"
import { DERIVED_FIELDS } from "./settle.ts"

/** One edit to the score. It is a value: the same command can be done again. */
export interface ScoreCommand {
  /** The change in words the undo list shows. */
  readonly label: string
  /**
   * Makes the change on the score, in place. It needs no inverse, because the
   * editor records what changed, and it may throw at any point, because the
   * editor then puts the score back. An object the command adds goes in its
   * parent's list (`voice.beats`, `beat.notes`); the editor then sets its index
   * and links. An object the command creates must be new on each call.
   */
  apply(score: model.Score): void
}

/**
 * The authored state of a score at one moment: the field values of every object
 * reachable from it. Objects are held by reference. A list, map or set counts as
 * a value of its field, so it is copied and compared by content.
 */
export type ScoreState = ReadonlyMap<object, Fields>

/**
 * What one edit changed, both ways. An object that was in the score before and
 * after has its changed fields here. One that came or went has all of them, on
 * the side where it is in the score.
 */
export type ScoreChange = ReadonlyArray<ObjectChange>

/** The fields of one object. `values` has one for each of the shape's keys. */
interface Fields {
  readonly shape: Shape
  readonly values: ReadonlyArray<unknown>
}

interface Shape {
  readonly keys: ReadonlyArray<string>
  /** Which of the keys hold authored state. The values of the others are not compared or kept. */
  readonly authored: ReadonlyArray<number>
}

interface ObjectChange {
  readonly target: object
  readonly before: ReadonlyArray<FieldValue> | null
  readonly after: ReadonlyArray<FieldValue> | null
}

type FieldValue = readonly [key: string, value: unknown]

/** Reads the score's authored state. */
export function readState(score: model.Score): ScoreState {
  const state = new Map<object, Fields>()
  visitObjects(score, (target, fields) => state.set(target, fields))
  return state
}

/** What has changed in the score since `before` was read from it. Empty when nothing has. */
export function changeSince(before: ScoreState, score: model.Score): ScoreChange {
  const change: ObjectChange[] = []
  const present = visitObjects(score, (target, now) => {
    const old = before.get(target)
    if (!old) {
      change.push({ target, before: null, after: authoredFields(now) })
      return
    }
    const keys = changedKeys(old, now)
    if (keys.length === 0) return
    change.push({ target, before: keys.map((key) => fieldOf(old, key)), after: keys.map((key) => fieldOf(now, key)) })
  })
  for (const [target, old] of before) {
    if (!present.has(target)) change.push({ target, before: authoredFields(old), after: null })
  }
  return change
}

/** Calls `visit` once for each object the score's authored state reaches, and returns them all. */
function visitObjects(score: model.Score, visit: (target: object, fields: Fields) => void): ReadonlySet<object> {
  const visited = new Set<object>()
  const found: object[] = [score]
  for (let target = found.pop(); target; target = found.pop()) {
    if (visited.has(target)) continue
    visited.add(target)
    const shape = shapeOf(target)
    const values: unknown[] = Object.values(target)
    for (const i of shape.authored) {
      if (typeof values[i] === "object") values[i] = copyOf(values[i], found)
    }
    visit(target, { shape, values })
  }
  return visited
}

/** Writes one side of a change back to the objects it names. The score then needs settling. */
export function writeChange(change: ScoreChange, side: "before" | "after"): void {
  for (const entry of change) {
    for (const [key, value] of entry[side] ?? []) Reflect.set(entry.target, key, restored(value))
  }
}

/** A copy of a list, map or set. A map's items are its keys and values in turn. */
class Contents {
  constructor(
    readonly kind: "list" | "map" | "set",
    readonly items: ReadonlyArray<unknown>,
  ) {}
}

/** The value as the state keeps it, adding each object it refers to to `found`. */
function copyOf(value: unknown, found: object[]): unknown {
  if (value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return new Contents("list", copiesOf(value, found))
  if (value instanceof Map) return new Contents("map", copiesOf([...value].flat(1), found))
  if (value instanceof Set) return new Contents("set", copiesOf([...value], found))
  // Bytes (a backing track's audio) are one value.
  if (!ArrayBuffer.isView(value)) found.push(value)
  return value
}

function copiesOf(values: ReadonlyArray<unknown>, found: object[]): ReadonlyArray<unknown> {
  return values.map((value) => copyOf(value, found))
}

/** A fresh value from the state's copy, so a later edit in place cannot reach the copy. */
function restored(copy: unknown): unknown {
  if (!(copy instanceof Contents)) return copy
  const items = copy.items.map(restored)
  if (copy.kind === "list") return items
  if (copy.kind === "set") return new Set(items)
  const map = new Map<unknown, unknown>()
  for (let i = 0; i < items.length; i += 2) map.set(items[i], items[i + 1])
  return map
}

function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!(a instanceof Contents && b instanceof Contents)) return Object.is(a, b)
  return a.kind === b.kind && a.items.length === b.items.length && a.items.every((item, i) => isSame(item, b.items[i]))
}

const NONE: ReadonlyArray<string> = []

function changedKeys(old: Fields, now: Fields): ReadonlyArray<string> {
  if (old.shape !== now.shape) {
    const keys = new Set([...authoredFields(old), ...authoredFields(now)].map(([key]) => key))
    return [...keys].filter((key) => !isSame(fieldOf(old, key)[1], fieldOf(now, key)[1]))
  }
  let changed = NONE
  for (const i of old.shape.authored) {
    if (!isSame(old.values[i], now.values[i])) changed = [...changed, old.shape.keys[i]!]
  }
  return changed
}

function authoredFields({ shape, values }: Fields): ReadonlyArray<FieldValue> {
  return shape.authored.map((i) => [shape.keys[i]!, values[i]])
}

function fieldOf({ shape, values }: Fields, key: string): FieldValue {
  return [key, values[shape.keys.indexOf(key)]]
}

/** The shape last seen for each model class. */
const shapes = new Map<object, Shape>()

/** The keys of an object. One shape serves all objects of a model class, as they all have the same fields. */
function shapeOf(target: object): Shape {
  const keys = Object.keys(target)
  const prototype: object = Object.getPrototypeOf(target)
  const derived = DERIVED_FIELDS.get(prototype)
  if (!derived) return { keys, authored: keys.map((_, i) => i) }
  const known = shapes.get(prototype)
  if (known?.keys.length === keys.length) return known
  const shape = { keys, authored: keys.flatMap((key, i) => (derived.has(key) ? [] : [i])) }
  shapes.set(prototype, shape)
  return shape
}
