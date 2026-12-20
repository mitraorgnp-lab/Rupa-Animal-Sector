package np.gov.rupa.livestock

import android.Manifest
import android.annotation.SuppressLint
import android.app.AppOpsManager
import android.content.Context
import android.location.Location
import android.os.Build
import android.os.Process
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.Granularity
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import java.io.File

/**
 * Capacitor plugin exposed as window.Capacitor.Plugins.RupaLocation.
 * Captures a fresh Fused Location reading and attaches Android OS mock-location
 * and basic root/tamper signals consumed by src/lib/geolocation.ts.
 */
@CapacitorPlugin(
    name = "RupaLocation",
    permissions = [
        Permission(
            alias = "location",
            strings = [
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            ]
        )
    ]
)
class RupaLocationPlugin : Plugin() {

    @PluginMethod
    fun getCurrentLocation(call: PluginCall) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "onLocationPermissionResult")
            return
        }
        fetchFreshLocation(call)
    }

    @PermissionCallback
    private fun onLocationPermissionResult(call: PluginCall) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            fetchFreshLocation(call)
        } else {
            val payload = JSObject().put("error", "permission_denied")
            call.resolve(payload)
        }
    }

    @SuppressLint("MissingPermission")
    private fun fetchFreshLocation(call: PluginCall) {
        val highAccuracy = call.getBoolean("highAccuracy", true) ?: true
        val timeoutMs = (call.getInt("timeoutMs", 15000) ?: 15000).toLong()
        val client = LocationServices.getFusedLocationProviderClient(activity)
        val tokenSource = CancellationTokenSource()

        val request = CurrentLocationRequest.Builder()
            .setPriority(if (highAccuracy) Priority.PRIORITY_HIGH_ACCURACY else Priority.PRIORITY_BALANCED_POWER_ACCURACY)
            .setGranularity(Granularity.GRANULARITY_FINE)
            .setDurationMillis(timeoutMs)
            .setMaxUpdateAgeMillis(0L) // Never accept cached fixes.
            .build()

        client.getCurrentLocation(request, tokenSource.token)
            .addOnSuccessListener { location: Location? ->
                if (location == null) {
                    call.resolve(JSObject().put("error", "position_unavailable"))
                    return@addOnSuccessListener
                }
                call.resolve(buildReading(context, location))
            }
            .addOnFailureListener {
                call.resolve(JSObject().put("error", "position_unavailable"))
            }
    }

    companion object {
        fun buildReading(context: Context, location: Location): JSObject {
            val isMock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                location.isMock
            } else {
                @Suppress("DEPRECATION")
                location.isFromMockProvider
            }

            return JSObject().apply {
                put("lat", location.latitude)
                put("lng", location.longitude)
                put("accuracy", if (location.hasAccuracy()) location.accuracy.toDouble() else null)
                put("altitude", if (location.hasAltitude()) location.altitude else null)
                put("speed", if (location.hasSpeed()) location.speed.toDouble() else null)
                put("timestamp", location.time)
                put("isMock", isMock)
                put("mockAppEnabled", isMockAppEnabled(context))
                put("provider", location.provider ?: "fused")
                put("deviceRooted", isLikelyRooted())
                // Wire Play Integrity API server-verified verdict here when backend sync is active.
                put("playIntegrityPassed", JSObject.NULL)
            }
        }

        private fun isMockAppEnabled(context: Context): Boolean {
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
                    @Suppress("DEPRECATION")
                    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_MOCK_LOCATION, Process.myUid(), context.packageName)
                    } else {
                        ops.checkOpNoThrow(AppOpsManager.OPSTR_MOCK_LOCATION, Process.myUid(), context.packageName)
                    }
                    mode == AppOpsManager.MODE_ALLOWED
                } else {
                    @Suppress("DEPRECATION")
                    Settings.Secure.getString(context.contentResolver, Settings.Secure.ALLOW_MOCK_LOCATION) != "0"
                }
            } catch (_: Exception) {
                false
            }
        }

        private fun isLikelyRooted(): Boolean {
            val buildTags = Build.TAGS
            if (buildTags != null && buildTags.contains("test-keys")) return true
            val suPaths = arrayOf(
                "/system/app/Superuser.apk",
                "/sbin/su",
                "/system/bin/su",
                "/system/xbin/su",
                "/data/local/xbin/su",
                "/data/local/bin/su",
                "/su/bin/su"
            )
            return suPaths.any { File(it).exists() }
        }
    }
}
