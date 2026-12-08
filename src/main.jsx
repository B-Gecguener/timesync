/*
 * Entry point of the app.
 * Loads the global styles and renders <App /> into the #root element of index.html.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Schriftarten liegen in der App selbst, es geht keine Anfrage an Google
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/600.css'
import '@fontsource/jetbrains-mono/700.css'
import '@fontsource/silkscreen/400.css'
import '@fontsource/silkscreen/700.css'
import './index.css'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
