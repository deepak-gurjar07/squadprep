/// <reference types="vite/client" />

declare module 'katex/dist/contrib/auto-render' {
  interface RenderMathInElementDelimiter {
    left: string;
    right: string;
    display: boolean;
  }
  interface RenderMathInElementOptions {
    delimiters?: RenderMathInElementDelimiter[];
    throwOnError?: boolean;
  }
  export default function renderMathInElement(
    element: HTMLElement,
    options?: RenderMathInElementOptions,
  ): void;
}

