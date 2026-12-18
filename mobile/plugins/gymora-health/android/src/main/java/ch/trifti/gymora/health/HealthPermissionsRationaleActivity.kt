package ch.trifti.gymora.health

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.getcapacitor.CapConfig

/**
 * Opened by Health Connect when the member asks why Gymora wants the permission.
 * Shows Gymora's privacy notice (the /privacy page of the web app the shell loads) and closes again.
 */
class HealthPermissionsRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val base = try { CapConfig.loadDefault(this).serverUrl } catch (_: Exception) { null }
        if (!base.isNullOrEmpty() && base.startsWith("https://")) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(base.trimEnd('/') + "/privacy")))
        }
        finish()
    }
}
