// Only the server-side, non-rendering PDF.js API bundled with our existing pdf-parse dependency.
declare module "pdf-parse/lib/pdf.js/v2.0.550/build/pdf.js" {
  export type PdfPixels = { width: number; height: number; kind: number; data: Uint8Array | Uint8ClampedArray };
  export type PdfPage = {
    view: number[];
    rotate: number;
    getTextContent(options: { disableCombineTextItems: boolean }): Promise<{
      items: { str: string; transform: number[] }[];
    }>;
    getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
    objs: { get(key: string, callback: (pixels: PdfPixels | null) => void): void };
    cleanup(): void;
  };
  const pdf: {
    OPS: Record<string, number>;
    getDocument(options: {
      data: Uint8Array;
      isEvalSupported: false;
      disableFontFace: true;
      nativeImageDecoderSupport: "none";
      maxImageSize: number;
      stopAtErrors: boolean;
    }): {
      promise: Promise<{ numPages: number; getPage(page: number): Promise<PdfPage> }>;
      destroy(): Promise<void>;
    };
  };
  export default pdf;
}
