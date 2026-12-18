package ch.trifti.gymora.health

import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Capacitor plugin "GymoraHealth", Android part: lets the Gymora web app write completed trainings
 * into Health Connect. Asks only for permission to write exercise sessions. Reads nothing.
 */
@CapacitorPlugin(name = "GymoraHealth")
class GymoraHealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val writePermission = HealthPermission.getWritePermission(ExerciseSessionRecord::class)
    private val permissionContract = PermissionController.createRequestPermissionResultContract()

    private fun sdkStatus(): Int = HealthConnectClient.getSdkStatus(context)
    private fun client(): HealthConnectClient = HealthConnectClient.getOrCreate(context)

    /** Health Connect does not say whether a member declined; "denied" comes only right after a request. */
    private suspend fun status(): String {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) return "unavailable"
        val granted = client().permissionController.getGrantedPermissions()
        return if (writePermission in granted) "authorized" else "not_determined"
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = sdkStatus()
        call.resolve(
            JSObject()
                .put("available", status == HealthConnectClient.SDK_AVAILABLE)
                .put("needsUpdate", status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
                .put("platform", "android"),
        )
    }

    @PluginMethod
    fun authorizationStatus(call: PluginCall) {
        scope.launch {
            try {
                call.resolve(JSObject().put("status", status()))
            } catch (e: Exception) {
                call.reject("Health Connect ist nicht erreichbar.", "unavailable", e)
            }
        }
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        scope.launch {
            try {
                when (status()) {
                    "unavailable" -> call.resolve(JSObject().put("status", "unavailable"))
                    "authorized" -> call.resolve(JSObject().put("status", "authorized"))
                    else -> startActivityForResult(call, permissionContract.createIntent(context, setOf(writePermission)), "permissionResult")
                }
            } catch (e: Exception) {
                call.reject("Health Connect hat die Anfrage nicht angenommen.", "authorization_failed", e)
            }
        }
    }

    @ActivityCallback
    private fun permissionResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val granted = permissionContract.parseResult(result.resultCode, result.data)
        call.resolve(JSObject().put("status", if (writePermission in granted) "authorized" else "denied"))
    }

    @PluginMethod
    fun saveTrainings(call: PluginCall) {
        val items = call.getArray("trainings")
        if (items == null || items.length() > MAX_TRAININGS_PER_CALL) {
            call.reject("Ungültige Trainingsliste.", "invalid_input")
            return
        }
        scope.launch {
            try {
                if (status() != "authorized") {
                    call.reject("Gymora darf noch keine Trainings in Health Connect eintragen.", "not_authorized")
                    return@launch
                }
                val writer = WorkoutWriter(context, client())
                val saved = JSArray()
                val skipped = JSArray()
                val failed = JSArray()
                for (index in 0 until items.length()) {
                    val json = items.optJSONObject(index)
                    val training = json?.let { TrainingInput.parse(it) }
                    if (training == null) {
                        json?.optString("id")?.takeIf { it.isNotEmpty() }?.let { skipped.put(it) }
                        continue
                    }
                    if (writer.alreadySaved(training.externalId)) {
                        saved.put(training.id)
                        continue
                    }
                    try {
                        writer.save(training)
                        saved.put(training.id)
                    } catch (e: Exception) {
                        failed.put(JSObject().put("id", training.id).put("code", "save_failed").put("message", e.message ?: ""))
                        break
                    }
                }
                call.resolve(JSObject().put("saved", saved).put("skipped", skipped).put("failed", failed))
            } catch (e: Exception) {
                call.reject("Health Connect ist nicht erreichbar.", "unavailable", e)
            }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    private companion object {
        const val MAX_TRAININGS_PER_CALL = 200
    }
}
