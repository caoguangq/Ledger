package com.jizhangben.autobookkeeping

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import com.google.android.accessibility.selecttospeak.SelectToSpeakService
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.StoredCapture
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AutoBookkeepingModule : Module() {
    private val context: Context
        get() = appContext.reactContext ?: appContext.applicationContext

    override fun definition() = ModuleDefinition {
        Name("AutoBookkeeping")
        Events("onCapture")

        OnCreate {
            AutoCaptureRuntime.setListener { sendEvent("onCapture") }
            AutoKeepAliveService.sync(context)
        }
        OnDestroy {
            AutoCaptureRuntime.setListener(null)
        }

        AsyncFunction("getStatus") {
            val ctx = context
            val prefs = AutoBookkeepingPreferences(ctx)
            mapOf(
                "available" to true,
                "accessibilityEnabled" to isAccessibilityEnabled(ctx),
                "notificationListenerEnabled" to isNotificationListenerEnabled(ctx),
                "smsPermissionGranted" to isSmsPermissionGranted(ctx),
                "channelPrefs" to prefs.channelPrefs(),
            )
        }

        AsyncFunction("setChannel") { channel: String, enabled: Boolean ->
            val source = when (channel) {
                "accessibility" -> CaptureSource.ACCESSIBILITY
                "notification" -> CaptureSource.NOTIFICATION
                "sms" -> CaptureSource.SMS
                else -> throw IllegalArgumentException("Unknown channel: $channel")
            }
            AutoBookkeepingPreferences(context).setEnabled(source, enabled)
            AutoKeepAliveService.sync(context)
        }

        AsyncFunction("requestSmsPermission") { promise: Promise ->
            val permissions = appContext.permissions
            if (permissions == null) {
                promise.resolve(false)
            } else {
                permissions.askForPermissions({ _ ->
                    promise.resolve(permissions.hasGrantedPermissions(Manifest.permission.RECEIVE_SMS))
                }, Manifest.permission.RECEIVE_SMS)
            }
        }

        AsyncFunction("openSystemSettings") { target: String ->
            val ctx = context
            val intent = when (target) {
                "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                "notification" -> Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
                "appDetails" -> Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:${ctx.packageName}"),
                )
                "battery" -> Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:${ctx.packageName}"),
                )
                else -> null
            }
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                try {
                    ctx.startActivity(intent)
                } catch (error: RuntimeException) {
                    if (target == "battery") {
                        val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runCatching { ctx.startActivity(fallback) }
                    }
                }
            }
        }

        AsyncFunction("getCaptures") {
            CaptureStore(context).recent(System.currentTimeMillis()).map { captureToMap(it) }
        }

        AsyncFunction("clearCaptures") {
            CaptureStore(context).clear()
        }

        AsyncFunction("resetPreferences") {
            AutoBookkeepingPreferences(context).reset()
        }
    }

    private fun isSmsPermissionGranted(context: Context): Boolean {
        return context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    }

    private fun isAccessibilityEnabled(context: Context): Boolean {
        val enabled = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        ) ?: return false
        val name = SelectToSpeakService::class.java.name
        val component = ComponentName(context, SelectToSpeakService::class.java)
        return enabled.split(':').any {
            it.equals(component.flattenToString(), ignoreCase = true) ||
                it.equals(component.flattenToShortString(), ignoreCase = true) ||
                (it.contains(context.packageName) && it.contains(name))
        }
    }

    private fun isNotificationListenerEnabled(context: Context): Boolean {
        val enabled = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners",
        ) ?: return false
        val name = AutoNotificationListenerService::class.java.name
        val component = ComponentName(context, AutoNotificationListenerService::class.java)
        return enabled.split(':').any {
            it.equals(component.flattenToString(), ignoreCase = true) ||
                it.equals(component.flattenToShortString(), ignoreCase = true) ||
                (it.contains(context.packageName) && it.contains(name))
        }
    }

    private fun captureToMap(capture: StoredCapture): Map<String, Any> {
        return mapOf(
            "id" to capture.id,
            "source" to capture.source.wire,
            "channels" to capture.channels.joinToString(",") { it.wire },
            "provider" to capture.provider.wire,
            "confidence" to capture.confidence.wire,
            "policy" to capture.policy.wire,
            "amountCents" to capture.amountCents.toDouble(),
            "merchant" to capture.merchant,
            "occurredAtMs" to capture.occurredAtMs.toDouble(),
            "externalId" to capture.externalId,
            "rawText" to capture.rawText,
            "createdAtMs" to capture.createdAtMs.toDouble(),
            "updatedAtMs" to capture.updatedAtMs.toDouble(),
        )
    }
}
