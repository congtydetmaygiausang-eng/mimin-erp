/* tslint:disable */
/* eslint-disable */

/**
 * Giải bài toán giác sơ đồ vải 2D (Strip Packing) bằng lõi JeroenGar/sparrow (jagua-rs 2.0.0)
 * chạy 100% single-threaded WebAssembly (không yêu cầu SharedArrayBuffer / COOP-COEP).
 *
 * `instance_json`: chuỗi JSON theo chuẩn `ExtSPInstance` của jagua-rs 2.0.0 (đơn vị: cm).
 */
export function solve_strip_packing_json(instance_json: string, explore_secs: number, compress_secs: number, seed: bigint, early_termination: boolean): string;

export function sparrow_wasm_version(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly solve_strip_packing_json: (a: number, b: number, c: number, d: number, e: bigint, f: number) => [number, number, number, number];
    readonly sparrow_wasm_version: () => [number, number];
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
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
