/* tslint:disable */
/* eslint-disable */

export class NeuronGPU {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Create a new WebGPU renderer attached to the given `<canvas>` element.
     */
    static create(canvas_id: string): Promise<NeuronGPU>;
    render(): void;
    resize(w: number, h: number): void;
    set_audio_level(v: number): void;
    /**
     * Configure one of the 3 background blobs.
     * `idx` = 0‥2, positions in normalised 0‥1 coords.
     */
    set_blob(idx: number, x: number, y: number, scale: number, opacity: number, r: number, g: number, b: number): void;
    set_dark_mode(v: number): void;
    set_mouse(x: number, y: number): void;
    set_time(t: number): void;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_neurongpu_free: (a: number, b: number) => void;
    readonly neurongpu_create: (a: number, b: number) => number;
    readonly neurongpu_render: (a: number) => void;
    readonly neurongpu_resize: (a: number, b: number, c: number) => void;
    readonly neurongpu_set_audio_level: (a: number, b: number) => void;
    readonly neurongpu_set_blob: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly neurongpu_set_dark_mode: (a: number, b: number) => void;
    readonly neurongpu_set_mouse: (a: number, b: number, c: number) => void;
    readonly neurongpu_set_time: (a: number, b: number) => void;
    readonly __wasm_bindgen_func_elem_265: (a: number, b: number) => void;
    readonly __wasm_bindgen_func_elem_1124: (a: number, b: number) => void;
    readonly __wasm_bindgen_func_elem_1632: (a: number, b: number, c: number, d: number) => void;
    readonly __wasm_bindgen_func_elem_298: (a: number, b: number, c: number) => void;
    readonly __wasm_bindgen_func_elem_1137: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number) => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
