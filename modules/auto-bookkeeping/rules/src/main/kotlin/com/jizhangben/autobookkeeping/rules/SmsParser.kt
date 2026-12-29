package com.jizhangben.autobookkeeping.rules

object SmsParser {
    private val EXPENSE_WORDS = listOf("消费", "支出", "扣款", "转出", "支付")
    private val EXCLUDED_WORDS = listOf(
        "收入", "入账", "存入", "转入", "到账", "退款", "验证码", "优惠", "活动", "退订", "申请",
    )
    private val EXPENSE_AMOUNT = Regex(
        """(?:消费|支出|扣款|转出|支付)(?:金额|人民币|RMB|CNY|[¥￥])?\s*(?:人民币|RMB|CNY|[¥￥])?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE,
    )

    fun detect(sender: String, body: String, nowMs: Long): CaptureDraft? {
        if (EXPENSE_WORDS.none { body.contains(it) }) return null
        if (EXCLUDED_WORDS.any { body.contains(it) }) return null

        val amountCents = EXPENSE_AMOUNT.find(body)
            ?.let { AmountParser.parseCents(it.groupValues[1]) }
            ?: AmountParser.extractAmountCents(listOf(body))
            ?: return null

        return CaptureDraft(
            source = CaptureSource.SMS,
            provider = CaptureProvider.BANK,
            confidence = Confidence.LOW,
            amountCents = amountCents,
            merchant = "",
            occurredAtMs = nowMs,
            externalId = "",
            rawText = "$sender $body".trim().take(500),
        )
    }
}
