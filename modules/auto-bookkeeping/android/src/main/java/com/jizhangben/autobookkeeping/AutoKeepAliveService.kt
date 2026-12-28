package com.jizhangben.autobookkeeping

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log

/**
 * 轻量前台服务：让系统把记账本进程视为前台服务，降低微信/支付宝返回后进程被低内存清理的概率。
 * 只发出低优先级常驻通知，不参与识别逻辑。
 */
class AutoKeepAliveService : Service() {
    override fun onCreate() {
        super.onCreate()
        if (!enterForeground()) stopSelf()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!enterForeground()) stopSelf()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun enterForeground(): Boolean {
        return try {
            val manager = getSystemService(NotificationManager::class.java) ?: return false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                    val channel = NotificationChannel(
                        CHANNEL_ID,
                        "自动记账运行中",
                        NotificationManager.IMPORTANCE_LOW,
                    ).apply {
                        description = "保持自动记账在后台运行"
                        setShowBadge(false)
                        enableLights(false)
                        enableVibration(false)
                        setSound(null, null)
                    }
                    manager.createNotificationChannel(channel)
                }
            }
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, CHANNEL_ID)
            } else {
                Notification.Builder(this).setPriority(Notification.PRIORITY_LOW)
            }
            val notification = builder
                .setSmallIcon(R.drawable.ic_auto_keepalive)
                .setContentTitle("自动记账运行中")
                .setContentText("正在识别微信 / 支付宝支付成功页，退出微信后也会记账")
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .build()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        } catch (error: RuntimeException) {
            Log.w(TAG, "enterForeground failed", error)
            false
        }
    }

    companion object {
        private const val TAG = "AutoBookkeeping"
        private const val CHANNEL_ID = "auto_bookkeeping_keepalive"
        private const val NOTIFICATION_ID = 4201

        fun sync(context: Context) {
            val prefs = AutoBookkeepingPreferences(context).channelPrefs()
            if (prefs.values.any { it }) start(context) else stop(context)
        }

        fun start(context: Context) {
            val appContext = context.applicationContext
            val intent = Intent(appContext, AutoKeepAliveService::class.java)
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appContext.startForegroundService(intent)
                } else {
                    appContext.startService(intent)
                }
            }.onFailure { error ->
                Log.w(TAG, "keepalive start failed", error)
            }
        }

        fun stop(context: Context) {
            val appContext = context.applicationContext
            runCatching { appContext.stopService(Intent(appContext, AutoKeepAliveService::class.java)) }
        }
    }
}
