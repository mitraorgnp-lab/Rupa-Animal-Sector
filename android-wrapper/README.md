# Lightweight Android App Wrapper (OS-Level Mock Location Detection)

The web app automatically detects when it runs inside either a **Capacitor** shell (`window.Capacitor.Plugins.RupaLocation`) or a minimal **Android WebView** wrapper (`window.RupaAndroidLocation`) via [`src/lib/geolocation.ts`](../src/lib/geolocation.ts).

When running inside the Android wrapper, every technician completion checks:
- `Location.isMock` (Android 12+ / API 31+) or `Location.isFromMockProvider` (Android 11 and below)
- Mock-location app status (`AppOpsManager.OPSTR_MOCK_LOCATION`)
- Fresh uncached `FusedLocationProviderClient` fix (`maxUpdateAgeMillis = 0`)
- Basic root indicators (`su` binary / `test-keys`)
- Optional **Google Play Integrity API** verdict (`playIntegrityPassed`)

If Android OS flags a mock location (or Play Integrity fails), the web app **hard-blocks** completion (problem override cannot bypass it) and records a security alert in the Administration panel.

## Option A: Capacitor Wrapper (Recommended for future mobile app)

Keep Capacitor in a separate build step or add it when packaging the mobile app:

1. Build the Vite web bundle: `npm run build` (outputs to `dist/`).
2. In your Capacitor project directory, copy `capacitor.config.json` from this folder and run `npx cap add android`.
3. Copy `android/RupaLocationPlugin.kt` into `android/app/src/main/java/np/gov/rupa/livestock/`.
4. Register the plugin in `MainActivity.java` / `MainActivity.kt`:
   ```kotlin
   override fun onCreate(savedInstanceState: Bundle?) {
       registerPlugin(RupaLocationPlugin::class.java)
       super.onCreate(savedInstanceState)
   }
   ```
5. Ensure Google Play Services Location is in `android/app/build.gradle`:
   ```groovy
   implementation 'com.google.android.gms:play-services-location:21.3.0'
   ```
6. Add `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` permissions in `AndroidManifest.xml`, then run `npx cap sync android` and build the APK in Android Studio.

## Option B: Pure Android WebView Wrapper (Smallest APK)

1. Create a standard Android Studio Kotlin project with a single `WebView` loading your HTTPS deployment (or bundled `dist/` assets via `WebViewAssetLoader`).
2. Copy `android/RupaWebViewLocationBridge.kt` into your app package and attach it:
   ```kotlin
   webView.settings.javaScriptEnabled = true
   webView.settings.domStorageEnabled = true
   webView.addJavascriptInterface(RupaWebViewLocationBridge(this), "RupaAndroidLocation")
   ```
3. Request `ACCESS_FINE_LOCATION` runtime permission on startup.

## Enforcing Android-Only Completion

Once technicians have installed the Android APK, open **Administration → Rates & reports** and turn on **Require Android App wrapper (OS-level mock check)**. This blocks browser-only completion attempts so OS-level mock detection runs on every visit.

## Next Step When Backend Sync Is Connected

For strong cryptographic tamper protection, verify **Google Play Integrity API** tokens on your server (e.g., a Supabase Edge Function) rather than trusting client-side booleans alone.
