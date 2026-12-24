import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { resumeLayout, watchForUpdate } from './lib/appUpdate';
import { useBootStore } from './store/bootStore';
import './index.css';

if (resumeLayout()) useBootStore.setState({ resumed: true });
watchForUpdate();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
