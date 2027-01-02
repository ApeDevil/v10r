/* tslint:disable */
/* eslint-disable */

/**
 * Open and close are separate commands, so one that arrives twice changes nothing.
 */
export enum DoorCommand {
    Open = 0,
    Close = 1,
}

export enum DoorPosition {
    Open = 0,
    Closed = 1,
}

export class GarageSimulation {
    free(): void;
    [Symbol.dispose](): void;
    advance(milliseconds: number): void;
    /**
     * The place of the answer on the radio, or nothing once the remote has its receipt.
     */
    deliver(index: number): number | undefined;
    eavesdrop(index: number): DoorCommand | undefined;
    forge(remote: number, command: DoorCommand): void;
    messageBytes(index: number): Uint8Array | undefined;
    messageKind(index: number): MessageKind | undefined;
    messageOrigin(index: number): Origin | undefined;
    messageSentAt(index: number): number | undefined;
    /**
     * `without` lists the protections to switch off. The same 32-byte seed repeats the same run.
     */
    constructor(seed: Uint8Array, without: any[]);
    pair(): number;
    pairSecretly(command: DoorCommand): void;
    pressPairingButton(): void;
    remove(remote: number): boolean;
    stealKeys(remote: number): void;
    swapOpenAndClose(index: number): number;
    transmit(remote: number, command: DoorCommand): number;
    readonly door: DoorPosition;
    readonly messageCount: number;
    readonly now: number;
    readonly remotes: Uint32Array;
}

export enum MessageKind {
    Hello = 1,
    Welcome = 2,
    Payload = 3,
    Receipt = 4,
}

export enum Origin {
    Portable = 0,
    Base = 1,
    Attacker = 2,
}

export enum Protection {
    Secrecy = 0,
    Authentication = 1,
    ReplayMemory = 2,
    Integrity = 3,
    Freshness = 4,
    LossTolerance = 5,
    PairingConsent = 6,
    FreshExchange = 7,
}

/**
 * Why a device did not act on what it heard or was asked.
 */
export enum Refusal {
    Malformed = 0,
    UnknownVersion = 1,
    NotForMe = 2,
    NotPaired = 3,
    NotGenuine = 4,
    NoSession = 5,
    Replayed = 6,
    MessageMissing = 7,
    TooLate = 8,
    AheadOfTime = 9,
    PairingClosed = 10,
    NoRoom = 11,
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_garagesimulation_free: (a: number, b: number) => void;
    readonly garagesimulation_advance: (a: number, b: number) => void;
    readonly garagesimulation_deliver: (a: number, b: number, c: number) => void;
    readonly garagesimulation_door: (a: number) => number;
    readonly garagesimulation_eavesdrop: (a: number, b: number) => number;
    readonly garagesimulation_forge: (a: number, b: number, c: number, d: number) => void;
    readonly garagesimulation_messageBytes: (a: number, b: number, c: number) => void;
    readonly garagesimulation_messageCount: (a: number) => number;
    readonly garagesimulation_messageKind: (a: number, b: number) => number;
    readonly garagesimulation_messageOrigin: (a: number, b: number) => number;
    readonly garagesimulation_messageSentAt: (a: number, b: number, c: number) => void;
    readonly garagesimulation_new: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly garagesimulation_now: (a: number) => number;
    readonly garagesimulation_pair: (a: number, b: number) => void;
    readonly garagesimulation_pairSecretly: (a: number, b: number, c: number) => void;
    readonly garagesimulation_pressPairingButton: (a: number) => void;
    readonly garagesimulation_remotes: (a: number, b: number) => void;
    readonly garagesimulation_remove: (a: number, b: number) => number;
    readonly garagesimulation_stealKeys: (a: number, b: number, c: number) => void;
    readonly garagesimulation_swapOpenAndClose: (a: number, b: number, c: number) => void;
    readonly garagesimulation_transmit: (a: number, b: number, c: number, d: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export2: (a: number, b: number) => number;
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
