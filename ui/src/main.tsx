import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import i18n, { loadedUiResources } from './i18n'
import './index.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { reportUiError } from './lib/reportUiError'

const SceneTemplateReview = lazy(() => import('./features/sceneTemplates/SceneTemplateReviewPage'))

// With no texts at all the screens would be raw keys. Mounting nothing lets the
// boot watchdog of index.html say that the interface failed to load.
if (loadedUiResources().length) createRoot(document.getElementById('root')!, {
  onUncaughtError: (error, info) => reportUiError(error, 'uncaught', info.componentStack),
}).render(
  <StrictMode>
    <AppErrorBoundary>
      {window.location.pathname === '/scene-template-review'
        ? <Suspense fallback={<p>{i18n.t('sceneReviewLoading')}</p>}><SceneTemplateReview /></Suspense>
        : <App />}
    </AppErrorBoundary>
  </StrictMode>,
)
