package com.jizhangben.autobookkeeping.rules

object PaymentPageDetector {
    private val SUCCESS_WORDS = listOf("支付成功", "付款成功", "交易成功", "转账成功")
    private val EXCLUDED_WORDS = listOf(
        "请输入支付密码", "输入密码", "确认支付", "确认付款",
        "支付失败", "付款失败", "转账失败", "交易失败", "交易关闭",
        "待支付", "等待付款", "已退款", "退款中", "退款成功",
        "收款成功", "收款到账", "已收款", "到账", "入账", "红包",
    )
    private val MERCHANT_LABELS = listOf(
        "商户", "收款方", "收款商户", "商品说明", "交易对象", "对方账户", "付款给", "转账给",
    )
    private val EXTERNAL_ID_LABELS = listOf(
        "交易单号", "转账单号", "订单编号", "订单号", "支付宝交易号", "交易号",
    )
    private val GENERIC_MERCHANTS = setOf(
        "微信", "微信支付", "微信收款助手", "支付宝", "云闪付", "服务通知", "自动记账",
    )
    private val AMOUNT_ONLY = Regex("""\s*[¥￥]?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?\s*元?\s*""")
    private val EXTERNAL_ID = Regex("""[0-9A-Za-z]{16,64}""")
    private val MERCHANT_PREFERRED_AMOUNT_LABELS = listOf("实付", "支付金额", "付款金额", "转账金额", "交易金额")

    fun detect(
        packageName: String,
        texts: List<String>,
        hasEditableNode: Boolean,
        nowMs: Long,
    ): CaptureDraft? {
        val provider = PackageProviders.forPackage(packageName) ?: return null
        if (provider != CaptureProvider.WECHAT && provider != CaptureProvider.ALIPAY) return null
        if (hasEditableNode) return null

        val combined = texts.joinToString("\n")
        if (EXCLUDED_WORDS.any { combined.contains(it) }) return null
        if (SUCCESS_WORDS.none { combined.contains(it) }) return null

        val amountCents = AmountParser.extractAmountCents(
            texts,
            preferredLabels = MERCHANT_PREFERRED_AMOUNT_LABELS,
        ) ?: return null

        val merchant = extractMerchant(texts)
        val externalId = extractExternalId(texts)

        return CaptureDraft(
            source = CaptureSource.ACCESSIBILITY,
            provider = provider,
            confidence = Confidence.HIGH,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = nowMs,
            externalId = externalId,
            rawText = combined.take(500),
        )
    }

    private fun extractMerchant(texts: List<String>): String {
        for ((index, line) in texts.withIndex()) {
            val label = MERCHANT_LABELS.firstOrNull { line.contains(it) } ?: continue
            val sameLine = line.substringAfter(label).trim().trimStart(':', '：', ' ')
            val candidate = if (sameLine.isNotEmpty()) sameLine else texts.getOrNull(index + 1)?.trim().orEmpty()
            if (isValidMerchant(candidate)) return candidate
        }
        return ""
    }

    private fun isValidMerchant(candidate: String): Boolean {
        if (candidate.isEmpty() || candidate.length > 40) return false
        val normalized = candidate.lowercase().replace(Regex("""[\s·•:：()（）]"""), "")
        if (normalized in GENERIC_MERCHANTS) return false
        if (AMOUNT_ONLY.matches(candidate)) return false
        if (SUCCESS_WORDS.any { candidate.contains(it) }) return false
        if (EXCLUDED_WORDS.any { candidate.contains(it) }) return false
        if (MERCHANT_LABELS.any { candidate == it } || EXTERNAL_ID_LABELS.any { candidate == it }) return false
        return true
    }

    private fun extractExternalId(texts: List<String>): String {
        for ((index, line) in texts.withIndex()) {
            val label = EXTERNAL_ID_LABELS.firstOrNull { line.contains(it) } ?: continue
            val sameLine = line.substringAfter(label)
            EXTERNAL_ID.find(sameLine)?.let { return it.value }
            val nextLine = texts.getOrNull(index + 1) ?: continue
            EXTERNAL_ID.find(nextLine)?.let { return it.value }
        }
        return ""
    }
}
