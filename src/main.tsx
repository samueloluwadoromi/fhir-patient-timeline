import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { App } from './App';
import { DataSourceProvider } from './data/DataSourceProvider';
// Self-hosted Inter (OFL-1.1): no third-party font server; latin loads on demand.
import '@fontsource-variable/inter';
import './styles/index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root is missing from index.html');

// HashRouter: GitHub Pages has no server-side rewrites, so deep links like
// /#/patients/123 must be resolved entirely in the browser.
createRoot(rootElement).render(
  <StrictMode>
    <HashRouter>
      <DataSourceProvider>
        <App />
      </DataSourceProvider>
    </HashRouter>
  </StrictMode>,
);
