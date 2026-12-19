import { StandaloneStructServiceProvider } from 'ketcher-standalone/dist/binaryWasm';

export function createStructServiceProvider(): StandaloneStructServiceProvider {
  return new StandaloneStructServiceProvider();
}
