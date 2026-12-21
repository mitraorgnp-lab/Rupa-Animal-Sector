package np.gov.rupa.livestock

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.os.Build
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.Granularity
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.android.gms.tasks.Tasks
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Minimal pure Android WebView bridge (no Capacitor required).
 * Attach in your Activity:
 *   webView.addJavascriptInterface(RupaWebViewLocationBridge(this), "RupaAndroidLocation")
 *
 * Automatically detected by src/lib/geolocation.ts via window.RupaAndroidLocation.
 */
class RupaWebViewLocationBridge(private val context: Context) {

    @JavascriptInterface
    @SuppressLint("MissingPermission")
    fun getCurrentLocationJson(): String {
        val hasFine = ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasFine) {
            return JSONObject().put("error", "permission_denied").toString()
        }

        return try {
            val client = LocationServices.getFusedLocationProviderClient(context)
            val tokenSource = CancellationTokenSource()
            val request = CurrentLocationRequest.Builder()
                .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
                .setGranularity(Granularity.GRANULARITY_FINE)
                .setDurationMillis(12_000L)
                .setMaxUpdateAgeMillis(0L)
                .build()

            val location: Location? = Tasks.await(
                client.getCurrentLocation(request, tokenSource.token),
                15L,
                TimeUnit.SECONDS
            )

            if (location == null) {
                return JSONObject().put("error", "position_unavailable").toString()
            }

            val isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                location.isMock
            } else {
                @Suppress("DEPRECATION")
                location.isFromMockProvider
            }

            JSONObject().apply {
                put("lat", location.latitude)
                put("lng", location.longitude)
                put("accuracy", if (location.hasAccuracy()) location.accuracy.toDouble() else JSONObject.NULL)
                put("altitude", if (location.hasAltitude()) location.altitude else JSONObject.NULL)
                put("speed", if (location.hasSpeed()) location.speed.toDouble() else JSONObject.NULL)
                put("timestamp", location.time)
                put("isMock", isMock)
                put("mockAppEnabled", false)
                put("provider", location.provider ?: "fused")
                put("deviceRooted", isLikelyRooted())
                put("playIntegrityPassed", JSONObject.NULL)
            }.toString()
        } catch (_: Exception) {
            JSONObject().put("error", "timeout").toString()
        }
    }

    private fun isLikelyRooted(): Boolean {
        val buildTags = Build.TAGS
        if (buildTags != null && buildTags.contains("test-keys")) return true
        val suPaths = arrayOf("/sbin/su", "/system/bin/su", "/system/xbin/su", "/su/bin/su")
        return suPaths.any { File(it).exists() }
    }
}
