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
    private val INCOME_WORDS = listOf("收款到账", "收款成功", "已收款", "已收钱", "收到转账", "转账到账", "已存入零钱", "红包已存入零钱")
    private val INCOME_EXCLUDED_WORDS = listOf(
        "支付", "付款", "消费", "扣款", "支出", "退款", "验证码", "优惠", "立减", "代金券",
        "待领取", "立即领取", "领取", "活动", "失败", "取消", "对方已收款", "对方已收钱",
    )
    private val INCOME_PREFERRED_LABELS = listOf("收款", "到账", "红包")
    // 红包金额本身是收入，所以不排除「红包」。
    private val INCOME_EXCLUDED_LABELS = listOf("优惠", "立减", "抵扣", "积分", "返现", "代金券", "原价", "手续费", "服务费", "余额")

    fun detect(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? {
        return detectExpense(packageName, title, text, nowMs) ?: detectIncome(packageName, title, text, nowMs)
    }

    private fun detectExpense(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? {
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

    private fun detectIncome(packageName: String, title: String, text: String, nowMs: Long): CaptureDraft? {
        val provider = PackageProviders.forPackage(packageName) ?: return null
        if (provider != CaptureProvider.WECHAT && provider != CaptureProvider.ALIPAY) return null

        val cleanTitle = title.trim()
        val cleanText = text.trim()
        val combined = "$cleanTitle $cleanText".trim()
        val genericTitle = isGenericTitle(cleanTitle)
        // 通用标题（如“微信支付”）含排除词“支付”，因此只看正文。
        val scanned = if (genericTitle) cleanText else combined
        if (INCOME_EXCLUDED_WORDS.any { scanned.contains(it) }) return null
        if (INCOME_WORDS.none { scanned.contains(it) }) return null

        val amountCents = AmountParser.extractAmountCents(
            listOf(combined),
            preferredLabels = INCOME_PREFERRED_LABELS,
            excludedLabels = INCOME_EXCLUDED_LABELS,
        ) ?: return null

        val merchant = if (genericTitle) "" else cleanTitle

        return CaptureDraft(
            source = CaptureSource.NOTIFICATION,
            provider = provider,
            confidence = Confidence.LOW,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = nowMs,
            externalId = "",
            rawText = combined.take(500),
            direction = CaptureDirection.INCOME,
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
