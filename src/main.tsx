import React from 'react';
import ReactDOM from 'react-dom/client';
import './shell/base.css';
import './growup.css';
import App from './App';
import { registerServiceWorker } from './shell/pwa';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

registerServiceWorker('./');
