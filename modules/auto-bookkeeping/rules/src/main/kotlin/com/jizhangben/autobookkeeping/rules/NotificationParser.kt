package com.jizhangben.autobookkeeping.rules

object NotificationParser {
    private val EXPENSE_WORDS = listOf("支付", "付款", "消费", "扣款", "支出", "已支付", "付款成功")
    private val EXCLUDED_WORDS = listOf(
        "收款到账", "收款成功", "到账", "入账", "收到", "红包", "退款", "优惠", "立减", "代金券", "领取", "验证码",
        "支付失败", "付款失败", "交易失败", "扣款失败", "支付取消", "付款取消", "待支付", "等待付款", "未支付",
        "交易关闭", "已退款", "退款成功",
    )
    private val GENERIC_TITLES = setOf(
        "微信", "微信支付", "微信支付凭证", "微信收款助手", "支付宝", "云闪付", "服务通知",
        "支付成功", "付款成功", "支付提醒", "付款提醒", "交易提醒", "交易通知", "支付通知",
        "付款通知", "消费提醒", "消费通知", "扣款提醒", "扣款通知", "账单提醒",
    )
    private val PREFERRED_LABELS = listOf("支付", "付款", "消费", "扣款")
    private val EXCLUDED_LABELS = listOf("优惠", "立减", "红包", "代金券", "积分", "返现")

    fun detect(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? {
        val provider = PackageProviders.forPackage(packageName) ?: return null
        if (provider !in PackageProviders.notificationPackages) return null

        val cleanTitle = title.trim()
        val cleanText = text.trim()
        val combined = "$cleanTitle $cleanText".trim()
        if (EXCLUDED_WORDS.any { combined.contains(it) }) return null
        // 通用标题（如“微信支付”）本身含“支付”，只看正文，避免把失败/待支付/纯金额通知当成消费。
        val expenseSource = if (isGenericTitle(cleanTitle)) cleanText else combined
        if (EXPENSE_WORDS.none { expenseSource.contains(it) }) return null

        val amountCents = AmountParser.extractAmountCents(
            listOf(combined),
            preferredLabels = PREFERRED_LABELS,
            excludedLabels = EXCLUDED_LABELS,
        ) ?: return null

        val merchant = if (isGenericTitle(cleanTitle)) "" else cleanTitle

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

    private fun isGenericTitle(title: String): Boolean {
        return title in GENERIC_TITLES ||
            title.startsWith("微信支付") ||
            title.startsWith("微信收款") ||
            title.startsWith("支付宝") ||
            title.startsWith("云闪付")
    }
}
