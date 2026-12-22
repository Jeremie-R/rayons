/// <reference types="vite/client" />

declare const __APP_VERSION__: string
declare const __PDFJS_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_KEY?: string
  readonly VITE_GOOGLE_CLIENT_ID?: string
}
