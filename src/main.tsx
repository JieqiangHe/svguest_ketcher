import './polyfills';
import { createRoot } from 'react-dom/client';
import 'ketcher-react/dist/index.css';
import './styles.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element #root not found');
}

createRoot(rootEl).render(<App />);
