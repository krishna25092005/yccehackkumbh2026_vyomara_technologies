declare module '3dmol' {
  export interface GLViewer {
    addModel(data: string, format: string): unknown;
    setStyle(sel: Record<string, unknown>, style: Record<string, unknown>): void;
    addLabel(text: string, options: Record<string, unknown>): unknown;
    addSurface(type: number, style: Record<string, unknown>, sel?: Record<string, unknown>): unknown;
    removeAllModels(): void;
    removeAllLabels(): void;
    removeAllSurfaces(): void;
    clear(): void;
    setBackgroundColor(hex: string | number, alpha?: number): void;
    zoomTo(sel?: Record<string, unknown>): void;
    render(): void;
    /** Re-read the container's size; call it when the container changes size. */
    resize(): void;
    spin(axis?: string | boolean, speed?: number): void;
  }
  export const SurfaceType: {
    VDW: number;
    MS: number;
    SAS: number;
    SES: number;
  };
  export function createViewer(element: HTMLElement, config?: Record<string, unknown>): GLViewer;
}
