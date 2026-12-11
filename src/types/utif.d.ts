declare module 'utif' {
  export interface IFD {
    width: number;
    height: number;
    t256?: number[];
    t257?: number[];
    t258?: number[];
    t259?: number[];
    t262?: number[];
    t273?: number[];
    t277?: number[];
    t278?: number[];
    t279?: number[];
    t282?: number[];
    t283?: number[];
    t296?: number[];
    [key: string]: unknown;
  }

  const UTIF: {
    decode: (buffer: ArrayBuffer | Uint8Array) => IFD[];
    decodeImage: (buffer: ArrayBuffer | Uint8Array, ifd: IFD, ifds?: IFD[]) => void;
    toRGBA8: (ifd: IFD) => Uint8Array;
    encode: (ifds: IFD[]) => ArrayBuffer;
    encodeImage: (
      rgba: Uint8Array | ArrayBuffer,
      w: number,
      h: number,
      metadata?: Record<string, unknown>,
    ) => ArrayBuffer;
  };

  export default UTIF;
}
