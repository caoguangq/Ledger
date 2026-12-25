package com.google.android.accessibility.selecttospeak

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.jizhangben.autobookkeeping.AutoBookkeepingPreferences
import com.jizhangben.autobookkeeping.AutoCaptureRuntime
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.PackageProviders
import com.jizhangben.autobookkeeping.rules.PaymentPageDetector
import com.jizhangben.autobookkeeping.rules.RecentSignatureCache

class SelectToSpeakService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private val signatures = RecentSignatureCache()

    private val pending = Runnable { inspectCurrentPage() }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return
        val provider = PackageProviders.forPackage(pkg) ?: return
        if (provider !in PackageProviders.accessibilityPackages) return
        if (!AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.ACCESSIBILITY)) return
        handler.removeCallbacks(pending)
        handler.postDelayed(pending, 300L)
    }

    override fun onInterrupt() = Unit

    private fun inspectCurrentPage() {
        if (!AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.ACCESSIBILITY)) return
        val root = rootInActiveWindow ?: return
        val pkg = root.packageName?.toString() ?: return
        val provider = PackageProviders.forPackage(pkg) ?: return
        if (provider !in PackageProviders.accessibilityPackages) return

        val texts = mutableListOf<String>()
        val editable = BooleanArray(1)
        collect(root, 0, texts, editable)
        if (texts.isEmpty()) return

        val now = System.currentTimeMillis()
        val signatureKey = "$pkg|" + texts.joinToString("\u0001")
        if (!signatures.shouldProcess(signatureKey, now)) return

        val draft = PaymentPageDetector.detect(pkg, texts, editable[0], now) ?: return
        AutoCaptureRuntime.ingest(applicationContext, draft)
    }

    private fun collect(
        node: AccessibilityNodeInfo,
        depth: Int,
        out: MutableList<String>,
        editable: BooleanArray,
    ) {
        if (depth > 30 || out.size >= 150) return
        if (node.isEditable) editable[0] = true
        node.text?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
        node.contentDescription?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let { out.add(it) }
        val count = node.childCount
        for (index in 0 until count) {
            if (out.size >= 150) break
            val child = node.getChild(index) ?: continue
            collect(child, depth + 1, out, editable)
        }
    }
}
