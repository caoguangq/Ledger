package com.jizhangben.autobookkeeping

import android.app.Notification
import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.NotificationParser
import com.jizhangben.autobookkeeping.rules.PackageProviders
import com.jizhangben.autobookkeeping.rules.RecentSignatureCache

class AutoNotificationListenerService : NotificationListenerService() {
    private val signatures = RecentSignatureCache()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        if (!AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.NOTIFICATION)) return
        val provider = PackageProviders.forPackage(sbn.packageName) ?: return
        if (provider !in PackageProviders.notificationPackages) return
        if (sbn.isOngoing) return

        val notification = sbn.notification ?: return
        if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        val extras = notification.extras ?: return

        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = buildText(
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
                ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString(),
            extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES),
        )

        val now = System.currentTimeMillis()
        val key = "${sbn.packageName}|$title|$text"
        if (!signatures.shouldProcess(key, now)) return

        val draft = NotificationParser.detect(sbn.packageName, title, text, now)
        Log.d("AutoBookkeeping", "notification pkg=${sbn.packageName} matched=${draft != null}")
        if (draft == null) return
        AutoCaptureRuntime.ingest(applicationContext, draft)
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        AutoKeepAliveService.start(applicationContext)
    }

    override fun onListenerDisconnected() {
        if (AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.NOTIFICATION)) {
            requestRebind(ComponentName(this, AutoNotificationListenerService::class.java))
        }
    }

    private fun buildText(primary: String?, lines: Array<CharSequence>?): String {
        return buildString {
            if (!primary.isNullOrBlank()) append(primary.trim())
            if (lines != null && lines.isNotEmpty()) {
                if (isNotEmpty()) append(' ')
                append(lines.joinToString(" ") { it.toString().trim() })
            }
        }
    }
}
