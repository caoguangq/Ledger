package com.google.android.accessibility.selecttospeak

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityService.ScreenshotResult
import android.accessibilityservice.AccessibilityService.TakeScreenshotCallback
import android.graphics.Bitmap
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Display
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import com.jizhangben.autobookkeeping.AutoBookkeepingPreferences
import com.jizhangben.autobookkeeping.AutoKeepAliveService
import com.jizhangben.autobookkeeping.AutoCaptureRuntime
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.PackageProviders
import com.jizhangben.autobookkeeping.rules.PaymentPageDetector
import com.jizhangben.autobookkeeping.rules.RecentSignatureCache

class SelectToSpeakService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private val signatures = RecentSignatureCache()

    private val pending = Runnable { inspectCurrentPage() }

    private var lastWindowClass: String? = null
    private var lastNonLauncherWindowClass: String? = null
    private var lastNonLauncherWindowAt = 0L
    private var lastWindowStateEventAt = 0L
    private var eventGeneration = 0L
    private var followUpGeneration = Long.MIN_VALUE

    private var recognizer: TextRecognizer? = null
    private var ocrInFlight = false
    private var lastOcrRequestAt = 0L
    private var ocrAttempts = 0

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return
        val provider = PackageProviders.forPackage(pkg) ?: return
        if (provider !in PackageProviders.accessibilityPackages) return
        if (!AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.ACCESSIBILITY)) return

        // 只在新窗口时重置 OCR 次数，避免内容变化事件刷屏导致无限截屏 OCR。
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            ocrAttempts = 0
            eventGeneration += 1
            event.className?.toString()?.takeIf { it.isNotBlank() }?.let { className ->
                val now = SystemClock.uptimeMillis()
                if (className.contains("LauncherUI", ignoreCase = true)) {
                    // 微信打开小程序/插件页时会紧接着补发一条 LauncherUI 窗口事件；
                    // 短时间内已有非 Launcher 窗口时忽略它，避免把当前页误判成聊天页。
                    val recentOtherWindow = lastNonLauncherWindowClass != null &&
                        now - lastNonLauncherWindowAt < WINDOW_HANDOFF_MS
                    if (!recentOtherWindow) {
                        lastWindowClass = className
                        lastWindowStateEventAt = now
                    }
                    Log.d(TAG, "window class=$className ignored=$recentOtherWindow windowId=${event.windowId}")
                } else {
                    lastWindowClass = className
                    lastNonLauncherWindowClass = className
                    lastNonLauncherWindowAt = now
                    lastWindowStateEventAt = now
                    Log.d(TAG, "window class=$className windowId=${event.windowId}")
                }
            }
        }

        handler.removeCallbacks(pending)
        handler.postDelayed(pending, PAGE_SETTLE_DELAY_MS)
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        AutoKeepAliveService.sync(applicationContext)
    }

    override fun onInterrupt() = Unit

    override fun onDestroy() {
        handler.removeCallbacks(pending)
        recognizer?.close()
        recognizer = null
        super.onDestroy()
    }

    private fun inspectCurrentPage() {
        if (!AutoBookkeepingPreferences(applicationContext).isEnabled(CaptureSource.ACCESSIBILITY)) return
        val root = rootInActiveWindow ?: return
        val pkg = root.packageName?.toString() ?: return
        val provider = PackageProviders.forPackage(pkg) ?: return
        if (provider !in PackageProviders.accessibilityPackages) return

        val texts = mutableListOf<String>()
        val editable = BooleanArray(1)
        collect(root, 0, texts, editable)

        if (texts.isEmpty()) {
            inspectWithOcr(pkg)
            return
        }
        val matched = processTexts(pkg, texts, editable[0])
        // 节点文字可能只暴露按钮而缺少金额等主体内容，未命中且非输入页时补一次 OCR。
        if (!matched && !editable[0] && isPaymentRelated(texts)) inspectWithOcr(pkg)
    }

    private fun isPaymentRelated(texts: List<String>): Boolean {
        return texts.any {
            it.contains("支付") || it.contains("付款") || it.contains("交易") || it.contains("账单") ||
                it.contains("摇一摇") || it.trim().startsWith("完成")
        }
    }

    private fun shouldSkipOcr(): Boolean {
        val windowClass = lastWindowClass ?: return false
        // 微信主界面/聊天页（含微信支付消息列表）不截屏识别，避免把历史支付卡片误当成新付款。
        return SKIP_OCR_CLASS_MARKERS.any { windowClass.contains(it, ignoreCase = true) }
    }

    private fun inspectWithOcr(pkg: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        if (shouldSkipOcr()) return
        if (ocrInFlight) return

        if (ocrAttempts >= MAX_OCR_ATTEMPTS) return
        val now = SystemClock.uptimeMillis()
        val wait = lastOcrRequestAt + OCR_MIN_INTERVAL_MS - now
        if (wait > 0) {
            handler.removeCallbacks(pending)
            handler.postDelayed(pending, wait)
            return
        }

        ocrAttempts += 1
        lastOcrRequestAt = now
        ocrInFlight = true
        val generation = eventGeneration
        try {
            takeScreenshot(Display.DEFAULT_DISPLAY, mainExecutor, object : TakeScreenshotCallback {
                override fun onSuccess(screenshotResult: ScreenshotResult) {
                    val buffer = screenshotResult.hardwareBuffer
                    if (buffer == null) {
                        finishOcrAttempt(false)
                        return
                    }
                    val hardwareBitmap = try {
                        Bitmap.wrapHardwareBuffer(buffer, screenshotResult.colorSpace)
                    } catch (error: RuntimeException) {
                        null
                    } finally {
                        buffer.close()
                    }
                    if (hardwareBitmap == null) {
                        finishOcrAttempt(false)
                        return
                    }
                    val software = hardwareBitmap.copy(Bitmap.Config.ARGB_8888, false)
                    hardwareBitmap.recycle()
                    if (software == null) {
                        finishOcrAttempt(false)
                        return
                    }
                    val scaled = if (software.width > OCR_MAX_WIDTH) {
                        val targetHeight = (software.height * OCR_MAX_WIDTH / software.width).coerceAtLeast(1)
                        Bitmap.createScaledBitmap(software, OCR_MAX_WIDTH, targetHeight, true).also {
                            software.recycle()
                        }
                    } else {
                        software
                    }
                    runOcr(pkg, scaled, generation)
                }

                override fun onFailure(errorCode: Int) {
                    Log.d(TAG, "takeScreenshot failed code=$errorCode")
                    finishOcrAttempt(false)
                }
            })
        } catch (error: RuntimeException) {
            Log.w(TAG, "takeScreenshot error", error)
            finishOcrAttempt(false)
        }
    }

    private fun finishOcrAttempt(succeeded: Boolean) {
        ocrInFlight = false
        if (succeeded) return
        if (ocrAttempts >= MAX_OCR_ATTEMPTS) return
        handler.removeCallbacks(pending)
        handler.postDelayed(pending, OCR_RETRY_DELAY_MS)
    }

    private fun runOcr(pkg: String, bitmap: Bitmap, generation: Long) {
        val client = recognizer ?: TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
            .also { recognizer = it }
        client.process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener { result ->
                bitmap.recycle()
                ocrInFlight = false
                val currentPkg = rootInActiveWindow?.packageName?.toString() ?: return@addOnSuccessListener
                if (currentPkg != pkg) return@addOnSuccessListener
                val lines = result.textBlocks
                    .flatMap { it.lines }
                    .map { it.text.trim() }
                    .filter { it.isNotEmpty() }
                Log.d(TAG, "ocr pkg=$pkg lines=${lines.size}")
                var matched = false
                if (lines.isNotEmpty()) matched = processTexts(pkg, lines, false)
                val now = SystemClock.uptimeMillis()
                val loading = lines.isEmpty() || lines.any { it.contains("加载中") || it.contains("正在加载") }
                val recentWindowChange = now - lastWindowStateEventAt < RECENT_WINDOW_CHANGE_MS
                if ((eventGeneration != generation || loading || (recentWindowChange && !matched)) &&
                    followUpGeneration != generation
                ) {
                    followUpGeneration = generation
                    handler.removeCallbacks(pending)
                    handler.postDelayed(pending, OCR_FOLLOW_UP_DELAY_MS)
                }
            }
            .addOnFailureListener { error ->
                bitmap.recycle()
                finishOcrAttempt(false)
                Log.d(TAG, "ocr failed: ${error.javaClass.simpleName}")
            }
    }

    private fun processTexts(pkg: String, texts: List<String>, editable: Boolean): Boolean {
        val now = System.currentTimeMillis()
        val signatureKey = "$pkg|" + texts.joinToString("\u0001")
        if (!signatures.shouldProcess(signatureKey, now)) return false
        val draft = PaymentPageDetector.detect(pkg, texts, editable, now)
        if (draft == null) {
            // 不记录页面原文，避免把密码/确认支付等页面文本写进 logcat。
            if (isPaymentRelated(texts)) {
                Log.d(TAG, "inspect payment-miss pkg=$pkg texts=${texts.size}")
            } else {
                Log.d(TAG, "inspect pkg=$pkg texts=${texts.size} matched=false")
            }
            return false
        }
        Log.d(TAG, "capture pkg=$pkg source=${draft.source.wire} amount=${draft.amountCents} confidence=${draft.confidence.wire}")
        AutoCaptureRuntime.ingest(applicationContext, draft)
        return true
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

    companion object {
        private const val TAG = "AutoBookkeeping"
        private const val PAGE_SETTLE_DELAY_MS = 350L
        private const val OCR_MIN_INTERVAL_MS = 1_200L
        private const val OCR_RETRY_DELAY_MS = 700L
        private const val OCR_FOLLOW_UP_DELAY_MS = 800L
        private const val RECENT_WINDOW_CHANGE_MS = 2_500L
        private const val WINDOW_HANDOFF_MS = 600L
        private const val MAX_OCR_ATTEMPTS = 6
        private const val OCR_MAX_WIDTH = 900
        private val SKIP_OCR_CLASS_MARKERS = listOf(
            "LauncherUI",
            // 聊天会话页里的微信支付卡片是历史凭证，不截屏，避免把旧付款当成新付款。
            "ChattingMainUI",
            "ChattingUI",
            "TmplWebView",
            "brandservice",
            "BaseScanUI",
            "AlbumPreviewUI",
            "Gallery",
        )
    }
}
