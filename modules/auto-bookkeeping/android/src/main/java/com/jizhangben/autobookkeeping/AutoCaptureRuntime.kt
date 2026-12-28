package com.jizhangben.autobookkeeping

import android.content.Context
import android.util.Log
import com.jizhangben.autobookkeeping.rules.CaptureDraft
import com.jizhangben.autobookkeeping.rules.CaptureEngine

object AutoCaptureRuntime {
    @Volatile
    private var listener: (() -> Unit)? = null

    @Volatile
    private var store: CaptureStore? = null

    fun setListener(next: (() -> Unit)?) {
        listener = next
    }

    fun ingest(context: Context, draft: CaptureDraft) {
        runCatching {
            val appContext = context.applicationContext
            val engine = CaptureEngine(store(appContext))
            engine.ingest(draft)
            listener?.invoke()
        }.onFailure { error ->
            Log.w("AutoBookkeeping", "ingest failed", error)
        }
    }

    private fun store(context: Context): CaptureStore {
        return store ?: synchronized(this) {
            store ?: CaptureStore(context).also { store = it }
        }
    }
}
