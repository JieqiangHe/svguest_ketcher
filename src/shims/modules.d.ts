declare module '__struct-service-provider__' {
  import type { StructServiceProvider } from 'ketcher-core';
  export function createStructServiceProvider(): StructServiceProvider;
}

declare module '__miew-react-original__' {
  import type { ComponentType } from 'react';
  const Viewer: ComponentType<Record<string, unknown>>;
  export default Viewer;
}

declare module 'ketcher-standalone/dist/binaryWasm' {
  import type { StructServiceProvider } from 'ketcher-core';
  export class StandaloneStructServiceProvider implements StructServiceProvider {
    mode: 'standalone';
    createStructService(options: unknown): ReturnType<StructServiceProvider['createStructService']>;
  }
}

declare module 'miew' {
  const Miew: unknown;
  export default Miew;
}

declare module 'process' {
  const processPolyfill: {
    env?: Record<string, string | undefined>;
    nextTick?: (fn: (...args: unknown[]) => void, ...args: unknown[]) => void;
    [key: string]: unknown;
  };
  export default processPolyfill;
}

declare module 'events' {
  export class EventEmitter {
    on(event: string | symbol, listener: (...args: unknown[]) => void): this;
    once(event: string | symbol, listener: (...args: unknown[]) => void): this;
    off(event: string | symbol, listener: (...args: unknown[]) => void): this;
    emit(event: string | symbol, ...args: unknown[]): boolean;
    removeListener(event: string | symbol, listener: (...args: unknown[]) => void): this;
    removeAllListeners(event?: string | symbol): this;
  }
  export default EventEmitter;
}

