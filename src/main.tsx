import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../theme/fonts.css';
import '../theme/theme.css';
import './styles/app.css';
// @ts-expect-error plain JS helper shared by every app that uses the theme
import { installDialogKeys } from '../theme/dialog-keys.js';
import { applyTheme, getPrefs } from './lib/prefs.js';
import { App } from './App.js';

applyTheme(getPrefs().theme, false);
installDialogKeys();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
