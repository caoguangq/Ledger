package com.jizhangben.autobookkeeping

import android.content.Context
import com.jizhangben.autobookkeeping.rules.CaptureSource

class AutoBookkeepingPreferences(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isEnabled(source: CaptureSource): Boolean {
        return prefs.getBoolean(key(source), defaultFor(source))
    }

    fun setEnabled(source: CaptureSource, enabled: Boolean) {
        prefs.edit().putBoolean(key(source), enabled).apply()
    }

    fun reset() {
        prefs.edit().clear().apply()
    }

    fun channelPrefs(): Map<String, Boolean> {
        return CaptureSource.values().associate { it.wire to isEnabled(it) }
    }

    private fun key(source: CaptureSource): String = "channel_${source.wire}"

    private fun defaultFor(source: CaptureSource): Boolean = source != CaptureSource.SMS

    companion object {
        const val PREFS_NAME = "auto_bookkeeping"
    }
}
