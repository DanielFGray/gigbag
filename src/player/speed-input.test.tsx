import { afterEach, expect, test } from "bun:test"
import { act, useState } from "react"
import { render } from "../../test/render.tsx"
import { SpeedInput } from "./speed-input.tsx"

let mounted: ReturnType<typeof render> | undefined
afterEach(() => {
  mounted?.unmount()
  mounted = undefined
})

/** A player that takes each speed the field sends, as useScorePlayer does, and records it. */
function playerWith(speed: number) {
  const sent: Array<number> = []
  function Player() {
    const [current, setCurrent] = useState(speed)
    return (
      <SpeedInput
        speed={current}
        onSpeed={(next) => {
          sent.push(next)
          setCurrent(Math.min(3, Math.max(0.25, next)))
        }}
      />
    )
  }
  mounted = render(<Player />)
  return sent
}

function field() {
  const el = mounted?.host.querySelector("input")
  if (!el) throw new Error("no speed input rendered")
  return el
}

/** Puts `text` in the field as typing, a field arrow or the mouse wheel does: an input event, focus kept. */
function enter(text: string) {
  const input = field()
  act(() => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

function blur() {
  act(() => field().blur())
}

function press(key: string) {
  act(() => {
    field().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
  })
}

test("shows the speed to two decimals at most, without trailing zeros", () => {
  mounted = render(<SpeedInput speed={0.75} onSpeed={() => {}} />)
  expect(field().value).toBe("0.75")
  mounted.rerender(<SpeedInput speed={1} onSpeed={() => {}} />)
  expect(field().value).toBe("1")
})

test("each part gets the app's classes and test ids, and its part name", () => {
  mounted = render(
    <SpeedInput
      speed={1}
      onSpeed={() => {}}
      parts={{ root: { className: "flex" }, input: { className: "field", "data-pwid": "score-speed" } }}
    />,
  )
  expect(mounted.host.querySelector("[data-part='root']")?.className).toBe("flex")
  const el = field()
  expect(el.className).toBe("field")
  expect(el.getAttribute("data-pwid")).toBe("score-speed")
  expect(el.getAttribute("data-part")).toBe("input")
})

test("a speed inside the range applies while the field keeps focus, as the field's arrows step it", () => {
  const sent = playerWith(1)
  const input = field()
  enter("0.95")
  enter("0.9")
  expect(sent).toEqual([0.95, 0.9])
  // The field is the same element, still focused, so stepping or typing goes on.
  expect(field()).toBe(input)
  expect(document.activeElement).toBe(input)
})

test("the typed text stays as typed while its speed applies", () => {
  playerWith(1)
  enter("1.50")
  expect(field().value).toBe("1.50")
  blur()
  expect(field().value).toBe("1.5")
})

test("a value outside the range waits for the field to lose focus, and the player clamps it", () => {
  const sent = playerWith(1)
  enter("5")
  expect(sent).toEqual([])
  blur()
  expect(sent).toEqual([5])
  expect(field().value).toBe("3")
})

test("Enter ends the edit", () => {
  const sent = playerWith(1)
  enter("12")
  press("Enter")
  expect(sent).toEqual([12])
  expect(document.activeElement).not.toBe(field())
})

test("Escape puts back the speed from before the edit", () => {
  const sent = playerWith(1)
  enter("2.2")
  press("Escape")
  expect(sent).toEqual([2.2, 1])
  expect(field().value).toBe("1")
  blur()
  expect(sent).toEqual([2.2, 1])
})

test("leaving the field with text that is not a number restores the shown speed", () => {
  const sent = playerWith(1.25)
  enter("")
  blur()
  expect(sent).toEqual([])
  expect(field().value).toBe("1.25")
})
