import type { CapacitorConfig } from '@capacitor/cli'

// The Android app: this web app, from the files in dist/, served inside the app at
// https://localhost. See docs/ANDROID.md.
const config: CapacitorConfig = {
  appId: 'com.roberrini.rayons',
  appName: 'Rayons',
  webDir: 'dist',
  android: {
    // The page's own colours show behind the status and navigation bars (edge to edge).
    backgroundColor: '#ffffff',
  },
  plugins: {
    SystemBars: { style: 'DEFAULT' },
  },
}

export default config
