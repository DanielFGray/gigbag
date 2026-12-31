import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { PITCH_WASM_PATH, PITCH_WORKER_PATH } from "./charts/take-pitch.js";
import { CAPTURE_WORKLET_PATH, captureWorkletSource } from "./click/capture-worklet.js";
import { ALPHATAB_BASE, ALPHATAB_PACKAGE } from "./index.js";
/**
 * Serves the files alphaTab fetches by URL at run time under `/alphatab/` (below
 * the app's `base`), and keeps Vite from pre-bundling alphaTab.
 *
 * alphaTab reads its music font and sound font from URLs, and starts its render
 * worker and audio worklet from files next to its own module, so these must be
 * real same-origin files; the bundler cannot inline them. In development a
 * middleware serves them straight from the package. In a client build they are
 * emitted into the output folder. Both come from the package the app
 * installed, so they always match the version the app imports.
 *
 * In a build, the worker, the worklet and the core module they import go to
 * `/alphatab/<content hash>/`, and alphaTab's module is rewritten to start them
 * from there. Vite writes the URLs, so they follow the app's `base`, a relative
 * one too. Their names are fixed by alphaTab, so without the hash folder a
 * browser that cached an older copy would run an old worker beside a new main
 * thread after an alphaTab upgrade.
 *
 * It serves the click module's capture worklet the same way, at
 * `CAPTURE_WORKLET_PATH`. A worklet falls under `script-src`, and a file on the
 * app's own origin is covered by `'self'`, so the app's
 * Content-Security-Policy needs no change.
 *
 * The pitch worker is bundled once and its model and wasm files are served
 * beside it under `/gigbag/pitch/`, at the paths `transcribeTake` asks the
 * worker for.
 *
 * `/alphatab/alphaTab.js` is the UMD build: alphaTab falls back to it through
 * `core.scriptFile` when it cannot start a module worker, and loads it with
 * `importScripts`, which cannot load an ES module.
 */
export function alphaTabAssets() {
    let isBuild = false;
    let base = "/";
    let dist;
    let assets;
    let workerDir;
    const list = () => (assets ??= collectAssets(dist));
    const hashedDir = () => (workerDir ??= workerFilesHash(dist).then((hash) => `alphatab/${hash}`));
    return {
        name: "gigbag:assets",
        // The kit's player must share the app's React and alphaTab. When an app links the kit (`bun link`), the
        // kit's own devDependency copies would load as well: the player's hooks would run against a React that never
        // rendered, and the score would never draw, because the render worker built from the app's alphaTab does not
        // answer the kit's copy.
        config: () => ({
            optimizeDeps: { exclude: [ALPHATAB_PACKAGE] },
            resolve: { dedupe: ["react", "react-dom", ALPHATAB_PACKAGE] },
        }),
        configResolved(config) {
            isBuild = config.command === "build";
            base = config.base;
            dist = alphaTabDistDir(config.root);
        },
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                try {
                    const requested = (req.url ?? "").split("?", 1)[0] ?? "";
                    // This runs before Vite's own middleware takes the base off the URL.
                    const url = requested.startsWith(base) ? requested.slice(base.length - 1) : requested;
                    if (url === CAPTURE_WORKLET_PATH) {
                        res.setHeader("Content-Type", CONTENT_TYPES[".js"]);
                        return void res.end(captureWorkletSource());
                    }
                    if (url === PITCH_WORKER_PATH) {
                        res.setHeader("Content-Type", CONTENT_TYPES[".js"]);
                        return void res.end(await pitchWorkerCode());
                    }
                    if (url.startsWith(PITCH_BASE)) {
                        const source = (await pitchFiles()).get(url.slice(PITCH_BASE.length));
                        if (!source)
                            return next();
                        res.setHeader("Content-Type", CONTENT_TYPES[path.extname(source)] ?? "application/octet-stream");
                        return void res.end(await readFile(source));
                    }
                    if (!url.startsWith(ALPHATAB_BASE))
                        return next();
                    const source = (await list()).get(decodeURIComponent(url.slice(ALPHATAB_BASE.length)));
                    if (!source)
                        return next();
                    res.setHeader("Content-Type", CONTENT_TYPES[path.extname(source)] ?? "application/octet-stream");
                    res.end(await readFile(source));
                }
                catch (error) {
                    next(error);
                }
            });
        },
        async transform(code, id) {
            if (!isBuild || path.normalize(id.split("?", 1)[0]) !== path.join(dist, ENTRY_MODULE))
                return;
            const dir = await hashedDir();
            const urls = new Map();
            for (const name of WORKER_FILES) {
                const source = await readFile(path.join(dist, name));
                const ref = this.emitFile({ type: "asset", fileName: `${dir}/${name}`, source });
                // Vite's own marker for the URL of an emitted file. The documented `import.meta.ROLLUP_FILE_URL_<id>` comes
                // out garbled in an app build with a relative base (Vite 8.3.7).
                urls.set(name, `"__VITE_ASSET__${ref}__"`);
            }
            return { code: rewriteWorkerUrls(code, (name) => urls.get(name)), map: null };
        },
        async generateBundle() {
            // The server build never starts workers or draws notation.
            if (this.environment?.config.consumer === "server")
                return;
            this.emitFile({ type: "asset", fileName: CAPTURE_WORKLET_PATH.slice(1), source: captureWorkletSource() });
            this.emitFile({ type: "asset", fileName: PITCH_WORKER_PATH.slice(1), source: await pitchWorkerCode() });
            for (const [name, source] of await pitchFiles()) {
                this.emitFile({ type: "asset", fileName: `${PITCH_BASE.slice(1)}${name}`, source: await readFile(source) });
            }
            for (const [name, source] of await list()) {
                this.emitFile({ type: "asset", fileName: `alphatab/${name}`, source: await readFile(source) });
            }
        },
    };
}
/**
 * Replaces alphaTab's worker and worklet URLs with `urlOf(name)`, a JavaScript
 * expression. alphaTab builds them as
 * `new URL("./alphaTab.worker.mjs", import.meta.url)`, relative to wherever the
 * bundle puts its module. The base becomes `"" + import.meta.url`, the form Vite
 * writes in its own output: Vite's worker plugin bundles any
 * `new Worker(new URL("<literal>", import.meta.url))`, and would replace these
 * files with bundles of its own.
 *
 * Throws when a URL is missing, so an alphaTab release that changes how it
 * starts workers fails the build instead of the player.
 */
export function rewriteWorkerUrls(code, urlOf) {
    let out = code;
    for (const name of ["alphaTab.worker.mjs", "alphaTab.worklet.mjs"]) {
        const relative = `"./${name}", import.meta.url`;
        if (!out.includes(relative))
            throw new Error(`gigbag: ${ENTRY_MODULE} no longer loads ${relative}`);
        out = out.replaceAll(relative, `${urlOf(name)}, "" + import.meta.url`);
    }
    return out;
}
/**
 * Published name (relative to `/alphatab/`) to file on disk, for every file the
 * app serves from the alphaTab `dist` folder.
 */
export async function collectAssets(dist) {
    const files = new Map();
    for (const script of SCRIPTS)
        files.set(script, path.join(dist, script));
    for (const directory of DIRECTORIES) {
        for (const entry of await readdir(path.join(dist, directory), { withFileTypes: true })) {
            if (entry.isFile())
                files.set(`${directory}/${entry.name}`, path.join(dist, directory, entry.name));
        }
    }
    return files;
}
/**
 * The folder of the alphaTab the app installed. Resolved from the app root, not
 * from this package, which may be symlinked next to another alphaTab version.
 * The package's CommonJS entry is dist/alphaTab.js, so its folder is `dist`.
 */
export function alphaTabDistDir(root) {
    return path.dirname(createRequire(path.join(root, "package.json")).resolve(ALPHATAB_PACKAGE));
}
/** A short hash of the worker files, so a patched or upgraded alphaTab gets a new folder. */
async function workerFilesHash(dist) {
    const hash = createHash("sha256");
    for (const name of WORKER_FILES)
        hash.update(await readFile(path.join(dist, name)));
    return hash.digest("hex").slice(0, 10);
}
/** The ES module the `import` condition of alphaTab's package resolves to. */
const ENTRY_MODULE = "alphaTab.mjs";
/** The worker, the worklet, and the core module both import as `./alphaTab.core.mjs`. */
const WORKER_FILES = ["alphaTab.worker.mjs", "alphaTab.worklet.mjs", "alphaTab.core.mjs"];
const SCRIPTS = ["alphaTab.js"];
const DIRECTORIES = ["font", "soundfont"];
/** Where the plugin serves the pitch worker's model and wasm files. */
const PITCH_BASE = PITCH_WASM_PATH.slice(0, -"wasm/".length);
let pitchFilesPromise;
let pitchWorkerPromise;
const pitchFiles = () => (pitchFilesPromise ??= collectPitchAssets());
const pitchWorkerCode = () => (pitchWorkerPromise ??= bundlePitchWorker());
/** The model files and wasm binaries the pitch worker loads at run time, by path under `PITCH_BASE`. */
async function collectPitchAssets() {
    const assets = new Map();
    const modelDir = path.join(packageDir("@spotify/basic-pitch"), "model");
    for (const entry of await readdir(modelDir, { withFileTypes: true })) {
        if (entry.isFile())
            assets.set(path.join("model", entry.name), path.join(modelDir, entry.name));
    }
    const wasmDir = path.join(packageDir("@tensorflow/tfjs-backend-wasm"), "dist");
    for (const entry of await readdir(wasmDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith(".wasm"))
            assets.set(path.join("wasm", entry.name), path.join(wasmDir, entry.name));
    }
    return assets;
}
/** The folder of an installed dependency, resolved from the kit rather than the app. */
function packageDir(name) {
    return path.dirname(createRequire(import.meta.url).resolve(`${name}/package.json`));
}
/** The pitch worker's entry file: TypeScript in the kit's source, JavaScript in its built package. */
function pitchWorkerEntry() {
    for (const name of ["./charts/pitch-worker.ts", "./charts/pitch-worker.js"]) {
        const file = fileURLToPath(new URL(name, import.meta.url));
        if (existsSync(file))
            return file;
    }
    throw new Error("gigbag: the pitch worker entry is missing");
}
/** Bundles the pitch worker (basic-pitch, TensorFlow wasm backend) into one self-contained module. */
async function bundlePitchWorker() {
    const result = await build({
        configFile: false,
        logLevel: "silent",
        // basic-pitch declares TensorFlow 3 and the kit uses 4; one copy keeps the wasm backend it registered.
        // Vite looks for the one copy from its root, and an app's own folder may not reach the kit's dependencies.
        root: path.dirname(fileURLToPath(import.meta.url)),
        resolve: { dedupe: ["@tensorflow/tfjs"] },
        build: {
            write: false,
            minify: true,
            lib: { entry: pitchWorkerEntry(), formats: ["es"], fileName: "pitch-worker" },
        },
    });
    const outputs = Array.isArray(result) ? result : [result];
    for (const output of outputs) {
        if ("output" in output) {
            for (const file of output.output)
                if (file.type === "chunk")
                    return file.code;
        }
    }
    throw new Error("gigbag: the pitch worker bundle had no output");
}
const CONTENT_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".otf": "font/otf",
    ".sf2": "application/octet-stream",
    ".sf3": "application/octet-stream",
};
