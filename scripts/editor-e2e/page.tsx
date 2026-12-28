import { useState } from "react"
import { createRoot } from "react-dom/client"
import { EMPTY_TAB } from "../../src/editor/entry-session.ts"
import { TabEditor } from "../../src/editor/tab-editor.tsx"

/** What run.ts reads: the last text the editor sent, and how many times alphaTab finished drawing. */
const probe = { tex: "", changes: 0, renders: 0 }
Object.assign(window, { probe })

const CSS = `
  body { font: 15px system-ui, sans-serif; color: #1f2328; background: #fbfaf7; margin: 24px; max-width: 960px }
  h1 { font-size: 20px; margin: 0 0 12px }
  [data-part=toolbar] { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 8px }
  [data-part=group] { display: flex; gap: 2px; padding: 2px; border: 1px solid #d8d4cc; border-radius: 8px; background: #fff }
  [data-part=button] { font: inherit; font-size: 13px; min-width: 34px; height: 30px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; color: inherit; cursor: pointer }
  [data-part=button]:hover { background: #f0ede6 }
  [data-part=button][data-pressed=true] { background: #2f5d50; color: #fff }
  [data-part=frame] { border: 1px solid #d8d4cc; border-radius: 10px; background: #fff; outline: none; min-height: 240px }
  [data-part=frame]:focus-visible { box-shadow: 0 0 0 3px #2f5d5055 }
  [data-part=column] { background: #2f5d5014; border-radius: 6px }
  [data-part=cursor] { border: 2px solid #c2410c; border-radius: 4px; box-sizing: border-box; background: #c2410c18 }
  [data-part=status] { margin: 8px 2px 0; font-variant-numeric: tabular-nums; color: #57534e }
  [data-part=hint] { margin: 4px 2px; color: #9a3412 }
  [data-part=warnings] { margin: 4px 0; padding-left: 20px; color: #9a3412 }
  [data-part=help] { margin-top: 12px; color: #57534e }
  [data-part=help] dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 8px 0 }
  [data-part=help] dl div { display: contents }
  [data-part=help] dt { font-weight: 600 }
  [data-part=help] dd { margin: 0 }
`

function Page() {
  // The app's text is what the editor last sent, as in a real app.
  const [tex, setTex] = useState(EMPTY_TAB)
  return (
    <>
      <style>{CSS}</style>
      <h1>Tab editor</h1>
      <TabEditor
        tex={tex}
        onChange={(next) => {
          setTex(next)
          probe.tex = next
          probe.changes++
        }}
        configure={(settings) => {
          settings.display.scale = 1.1
          settings.display.padding = [20, 20, 20, 20]
        }}
      />
    </>
  )
}

// Capture, so that the listener hears the score's event without waiting for the editor to draw its element.
document.addEventListener("alphaTab.postRenderFinished", () => probe.renders++, true)
createRoot(document.getElementById("root")!).render(<Page />)
