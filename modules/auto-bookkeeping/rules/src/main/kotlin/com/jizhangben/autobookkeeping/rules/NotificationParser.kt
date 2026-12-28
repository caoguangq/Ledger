package com.jizhangben.autobookkeeping.rules

object NotificationParser {
    private val EXPENSE_WORDS = listOf("支付", "付款", "消费", "扣款", "支出", "已支付", "付款成功")
    private val EXCLUDED_WORDS = listOf(
        "收款到账", "收款成功", "到账", "入账", "收到", "红包", "退款", "优惠", "立减", "代金券", "领取", "验证码",
    )
    private val GENERIC_TITLES = setOf(
        "微信", "微信支付", "微信收款助手", "支付宝", "云闪付", "服务通知",
    )
    private val PREFERRED_LABELS = listOf("支付", "付款", "消费", "扣款")
    private val EXCLUDED_LABELS = listOf("优惠", "立减", "红包", "代金券", "积分", "返现")

    fun detect(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? {
        val provider = PackageProviders.forPackage(packageName) ?: return null
        if (provider !in PackageProviders.notificationPackages) return null

        val combined = "${title.trim()} ${text.trim()}".trim()
        if (EXPENSE_WORDS.none { combined.contains(it) }) return null
        if (EXCLUDED_WORDS.any { combined.contains(it) }) return null

        val amountCents = AmountParser.extractAmountCents(
            listOf(combined),
            preferredLabels = PREFERRED_LABELS,
            excludedLabels = EXCLUDED_LABELS,
        ) ?: return null

        val cleanTitle = title.trim()
        val merchant = if (cleanTitle.isEmpty() || cleanTitle in GENERIC_TITLES) "" else cleanTitle

        return CaptureDraft(
            source = CaptureSource.NOTIFICATION,
            provider = provider,
            confidence = Confidence.LOW,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = nowMs,
            externalId = "",
            rawText = combined.take(500),
        )
    }
}
