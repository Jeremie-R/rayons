import { Capacitor, registerPlugin } from '@capacitor/core'

// The Android app (Capacitor) runs this same web app from files inside the app, at
// https://localhost. Its api/ calls and Google's sign-in replies still go to the website.

export const isNative = Capacitor.isNativePlatform()

/** The website. Google sends sign-in replies here; the app opens them (Android App Link). */
export const PUBLIC_ORIGIN = 'https://rayons.app.roberrini.com'

/** The app's package on Android, for handing a sign-in reply back to it from a browser. */
export const ANDROID_PACKAGE = 'com.roberrini.rayons'

/** An address on our server: relative on the web, the website's in the app. */
export const serverUrl = (path: string) => `${isNative ? PUBLIC_ORIGIN : ''}${path}`

/** "phone": the phone's own colours (Material You); or one of Rayons' colours. */
export type WidgetColour = 'phone' | 'pink' | 'blue' | 'coral' | 'mint' | 'yellow' | 'red' | 'purple' | 'sky'

export interface WidgetSettings {
  unreadColour: WidgetColour
  todayColour: WidgetColour
  countColour: WidgetColour
  /** 15, 30, 60 or 120. */
  refreshMinutes: number
  showAllDay: boolean
}

export interface WidgetStatus extends WidgetSettings {
  signedIn: boolean
  /** "ok", "signedOut", "error", or "" before the first refresh. */
  state: string
  /** When the widgets last got an answer (ms), or 0. */
  updatedAt: number
  unreadPlaced: number
  todayPlaced: number
  countPlaced: number
}

/** The home-screen widgets (android/…/WidgetsPlugin.java): a device key so they can ask the server on their own. */
interface WidgetsPlugin {
  hasDevice(options: { userId: string }): Promise<{ value: boolean }>
  setDevice(options: { token: string; api: string; userId: string }): Promise<void>
  /** Forgets the key (signing out) and returns it, so the server can forget it too. */
  clear(): Promise<{ token: string | null }>
  /** Fetches fresh numbers for the widgets now. */
  refresh(): Promise<void>
  getSettings(): Promise<WidgetStatus>
  setSettings(settings: Partial<WidgetSettings>): Promise<void>
}

export const Widgets = registerPlugin<WidgetsPlugin>('RayonsWidgets')

/** Files in the phone's own apps (android/…/FilesPlugin.java). */
interface FilesPlugin {
  /** `data` is base64. Rejects when no app on the phone takes it. */
  open(options: { name: string; mimeType: string; data: string }): Promise<void>
}

const Files = registerPlugin<FilesPlugin>('RayonsFiles')

/** Hands a file to another app on the phone: the one for its type, or the share sheet. */
export async function openInAnotherApp(name: string, mimeType: string, blob: Blob) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  await Files.open({ name, mimeType, data })
}
