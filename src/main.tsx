import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/layout.css'
import './styles/mail.css'
import './styles/editor.css'
import './styles/projects.css'
import './styles/calendar.css'
import './styles/notes.css'
import './styles/illustrations.css'
import './styles/flat.css'
import './styles/viewer.css'
import './lib/theme'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { ConfirmProvider, FeedbackProvider } from './components/overlays'
import { Tooltips } from './components/Tooltips'
import { ANDROID_PACKAGE, isNative } from './lib/native'

// A sign-in started in the Android app whose reply opened in the browser instead (its App Link
// wasn't verified yet): hand it to the app, which holds the rest of the sign-in.
const reply = new URLSearchParams(location.search)
const replyForApp = !isNative && location.pathname === '/auth/callback' && !!reply.get('state')?.startsWith('app.')
if (replyForApp) {
  const intent = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=${ANDROID_PACKAGE};end`
  document.getElementById('root')!.innerHTML = `<p style="font: 16px/1.5 system-ui, sans-serif; padding: 32px">Finishing sign-in in the Rayons app… <a href="${intent}">Open Rayons</a></p>`
  location.replace(intent)
} else createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <FeedbackProvider>
        <ConfirmProvider>
          <App />
          <Tooltips />
        </ConfirmProvider>
      </FeedbackProvider>
    </AuthProvider>
  </StrictMode>,
)
