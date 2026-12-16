import { pack, unpack } from "msgpackr";


export function encodePacket(packet: unknown): Uint8Array<ArrayBuffer> {
    return pack(packet) as Uint8Array<ArrayBuffer>;
}

export function decodePacket(data: ArrayBuffer | Uint8Array): unknown {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    return unpack(bytes)
}