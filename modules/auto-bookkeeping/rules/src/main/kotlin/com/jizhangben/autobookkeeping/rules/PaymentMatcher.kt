package com.jizhangben.autobookkeeping.rules

object PaymentMatcher {
    private const val MATCH_WINDOW_MS = 120_000L
    private val GENERIC_MERCHANTS = setOf(
        "微信", "微信支付", "微信收款助手", "支付宝", "云闪付", "服务通知", "自动记账",
    )

    private val MASKED_MERCHANT_SUFFIX = Regex("""[（(]\s*[*＊][^)）]*[)）]""")
    private val MERCHANT_PUNCTUATION = Regex("""[\s·•:：()（）\-—_]""")
    private val MERCHANT_PREFIX = Regex(
        """^(扫二维码付款给|扫二维码付款|二维码付款给|二维码付款|扫码付款给|扫码付款|付款给|转账给|收款方|商户)""",
    )

    fun normalizeMerchant(value: String): String =
        value.trim().lowercase()
            .replace(MASKED_MERCHANT_SUFFIX, "")
            .replace(MERCHANT_PUNCTUATION, "")
            .replace(MERCHANT_PREFIX, "")

    fun isGenericMerchant(value: String): Boolean {
        val normalized = normalizeMerchant(value)
        // 单字商户名基本是 OCR 噪声（如「收)」「月」），不能用来区分付款。
        return normalized.length < 2 || normalized in GENERIC_MERCHANTS
    }

    /** 银行短信不区分支付 App，可与任意渠道的捕获互相消重；不同支付 App 之间不互相消重。 */
    fun providersCompatible(a: CaptureProvider, b: CaptureProvider): Boolean =
        a == b || a == CaptureProvider.BANK || b == CaptureProvider.BANK

    fun isSamePayment(existing: StoredCapture, incoming: CaptureDraft): Boolean {
        if (existing.direction != incoming.direction) return false
        if (!providersCompatible(existing.provider, incoming.provider) || existing.amountCents != incoming.amountCents) {
            return false
        }
        if (kotlin.math.abs(existing.occurredAtMs - incoming.occurredAtMs) > MATCH_WINDOW_MS) return false
        if (existing.externalId.isNotEmpty() && incoming.externalId.isNotEmpty() && existing.externalId != incoming.externalId) {
            return false
        }
        if (existing.externalId.isNotEmpty() && existing.externalId == incoming.externalId) return true
        if (
            !isGenericMerchant(existing.merchant) &&
            !isGenericMerchant(incoming.merchant) &&
            normalizeMerchant(existing.merchant) != normalizeMerchant(incoming.merchant)
        ) {
            return false
        }
        return true
    }

    fun merge(existing: StoredCapture, incoming: CaptureDraft, nowMs: Long): StoredCapture {
        val confidence = if (existing.confidence == Confidence.HIGH || incoming.confidence == Confidence.HIGH) {
            Confidence.HIGH
        } else {
            Confidence.LOW
        }
        val source = if (incoming.confidence == Confidence.HIGH) incoming.source else existing.source
        val existingSpecific = if (isGenericMerchant(existing.merchant)) "" else existing.merchant.trim()
        val incomingSpecific = if (isGenericMerchant(incoming.merchant)) "" else incoming.merchant.trim()
        val merchant = when {
            incoming.source == CaptureSource.ACCESSIBILITY && incomingSpecific.isNotEmpty() -> incomingSpecific
            existing.source == CaptureSource.ACCESSIBILITY && existingSpecific.isNotEmpty() -> existingSpecific
            existingSpecific.isNotEmpty() -> existingSpecific
            incomingSpecific.isNotEmpty() -> incomingSpecific
            else -> ""
        }
        val provider = if (existing.provider == CaptureProvider.BANK && incoming.provider != CaptureProvider.BANK) {
            incoming.provider
        } else {
            existing.provider
        }
        return existing.copy(
            source = source,
            provider = provider,
            channels = existing.channels + incoming.source,
            confidence = confidence,
            merchant = merchant,
            occurredAtMs = minOf(existing.occurredAtMs, incoming.occurredAtMs),
            externalId = existing.externalId.ifEmpty { incoming.externalId },
            rawText = (existing.rawText + "\n" + incoming.rawText).trim().take(500),
            updatedAtMs = nowMs,
        )
    }
}
