import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { consumeAuthRedirect } from './api'
import ErrorBoundary from './components/ErrorBoundary'
import { ToastProvider } from './components/ui/Toast'
import { ThemeProvider } from './lib/theme'
import './index.css'

// An OAuth round trip ends with parameters in the address bar. Read them once,
// before React renders, so the first paint already knows who is signed in.
const redirect = consumeAuthRedirect()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <App redirect={redirect} />
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
