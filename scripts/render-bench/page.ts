/**
 * Times what one edit costs to draw: a fret changes, then alphaTab renders the whole score, or
 * renders again from the changed bar on (`firstChangedMasterBar`). run.ts drives `window.bench`.
 */
import { AlphaTabApi, importer, Settings, StaveProfile } from "@coderline/alphatab"

export interface BenchRun {
  readonly bars: number
  readonly tracks: number
  readonly workers: boolean
  /** The bar the edit is in; the partial render starts from its system. */
  readonly edits: ReadonlyArray<number>
  readonly repeats: number
}

export interface BenchResult {
  readonly edit: number
  readonly fullMs: number
  readonly partialMs: number
}

const tex = (bars: number, tracks: number) =>
  `\\tempo 120 . ${Array.from({ length: tracks }, (_, t) => {
    const bar = "0.6.8 2.5.8 2.4.8 1.3.8 0.2.8 (0.1 2.5).8 2.4.8 3.5.8"
    return `\\track "Guitar ${t + 1}" \\staff {tabs} ${Array.from({ length: bars }, () => bar).join(" | ")}`
  }).join(" ")}`

async function bench({ bars, tracks, workers, edits, repeats }: BenchRun): Promise<BenchResult[]> {
  const host = document.createElement("div")
  host.style.width = "390px"
  document.body.replaceChildren(host)
  const settings = new Settings()
  settings.core.useWorkers = workers
  settings.core.engine = "svg"
  settings.core.scriptFile = `${location.origin}/alphatab/alphaTab.js`
  settings.core.fontDirectory = `${location.origin}/alphatab/font/`
  settings.display.staveProfile = StaveProfile.Tab
  const api = new AlphaTabApi(host, settings)
  const failed = new Promise<never>((_, reject) => api.error.on(reject))
  const rendered = (start: () => void) => {
    const done = new Promise<void>((resolve) => {
      const off = api.postRenderFinished.on(() => {
        off()
        resolve()
      })
    })
    const from = performance.now()
    start()
    return Promise.race([done, failed]).then(() => performance.now() - from)
  }
  const score = importer.ScoreLoader.loadAlphaTex(tex(bars, tracks), settings)
  await rendered(() =>
    api.renderScore(
      score,
      score.tracks.map((track) => track.index),
    ),
  )

  const results: BenchResult[] = []
  for (const edit of edits) {
    const note = score.tracks[0]!.staves[0]!.bars[edit]!.voices[0]!.beats[0]!.notes[0]!
    const full: number[] = []
    const partial: number[] = []
    for (let i = 0; i < repeats; i++) {
      note.fret = 1 + (i % 9)
      full.push(await rendered(() => api.render()))
      note.fret = 10 + (i % 9)
      partial.push(await rendered(() => api.render({ firstChangedMasterBar: edit, reuseViewport: true })))
    }
    results.push({ edit, fullMs: median(full), partialMs: median(partial) })
  }
  api.destroy()
  return results
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!

Object.assign(window, { bench })
