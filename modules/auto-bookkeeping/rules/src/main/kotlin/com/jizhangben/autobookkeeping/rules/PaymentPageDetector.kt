package com.jizhangben.autobookkeeping.rules

import java.util.Calendar

object PaymentPageDetector {
    private val SUCCESS_WORDS = listOf("支付成功", "付款成功", "交易成功", "转账成功")
    private val EXCLUDED_WORDS = listOf(
        "请输入支付密码", "输入密码", "确认支付", "确认付款",
        "支付失败", "付款失败", "转账失败", "交易失败", "交易关闭",
        "待支付", "等待付款", "已退款", "退款中", "退款成功",
        "收款成功", "收款到账", "到账", "入账", "红包",
        "当前状态",
    )
    private val MERCHANT_LABELS = listOf(
        "收款方全称", "收款方名称", "商户全称", "商户名称", "收款商户", "收款方", "商户",
        "商品说明", "交易对象", "对方账户", "付款给", "转账给",
    )
    private val MERCHANT_PLACEHOLDERS = setOf("全称", "名称", "姓名", "账号")
    private val EXTERNAL_ID_LABELS = listOf(
        "交易单号", "转账单号", "收款单号", "订单编号", "订单号", "支付宝交易号", "交易号",
    )
    private val GENERIC_MERCHANTS = setOf(
        "微信", "微信支付", "微信收款助手", "支付宝", "云闪付", "服务通知", "自动记账",
    )
    private val AMOUNT_ONLY = Regex("""\s*[¥￥]?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?\s*元?\s*""")
    private val BILL_AMOUNT = Regex("""^\s*(?:[-−–－﹣—一¥￥~≈]\s*){0,3}([0-9][0-9,]*\.[0-9]{2})\s*$""")
    private val LONG_NUMERIC_ID = Regex("""(?<!\d)\d{16,64}(?!\d)""")
    private val BARE_TWO_DECIMAL_AMOUNT = Regex("""^\s*[¥￥]?\s*([0-9][0-9,]*\.[0-9]{2})\s*$""")
    private val CURRENCY_AMOUNT = Regex("""[¥￥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""")
    private val PAYMENT_TIME = Regex(
        """(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2})\s*[:：]\s*(\d{2})(?:\s*[:：]\s*(\d{2}))?""",
    )

    // 支付宝账单详情页的支付时间格式：2026-12-28 08:47:59，也兼容斜杠分隔。
    private val ALIPAY_PAYMENT_TIME = Regex(
        """(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2})\s*[:：]\s*(\d{2})(?:\s*[:：]\s*(\d{2}))?""",
    )
    private val YUAN_AMOUNT = Regex("""([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*元""")
    private val ALIPAY_BILL_SUCCESS_WORDS = listOf("支付成功", "付款成功", "交易成功", "转账成功", "自动扣款成功", "扣款成功")
    private val ALIPAY_BILL_AMOUNT_LABELS = listOf("支出", "实付", "支付金额", "付款金额", "转账金额", "交易金额", "扣款金额")
    private val EXTERNAL_ID = Regex("""[0-9A-Za-z]{16,64}""")
    private val MERCHANT_PREFERRED_AMOUNT_LABELS = listOf("实付", "支付金额", "付款金额", "转账金额", "交易金额")
    private val BILL_CHROME_WORDS = listOf(
        "交易详情", "账单详情", "全部账单", "小程序", "喜欢", "优惠", "会员", "服务", "支付分",
        "团购", "外卖", "便宜", "查看", "订单", "扣费", "退款", "商品", "商户", "收单机构",
        "支付方式", "支付时间", "当前状态", "交易单号", "商户单号", "交易服务", "对订单有疑惑",
        "发起群收款", "电子凭证", "在此商户的交易", "管理扣费服务", "更多",
        "摇一摇", "完成", "联系人", "现在", "正在加载", "留言", "复购", "备注", "单号",
        "使用零钱支付", "使用零钱通支付", "使用经营账户支付", "通过零钱通扣款", "微信支付凭证",
    )
    private val MERCHANT_MASK_SUFFIX = Regex("""[（(]\s*[*＊][^)）]*[)）]\s*$""")
    private val DATE_TIME_LIKE = Regex("""\d{4}\s*[年\-/]\s*\d{1,2}\s*[月\-/]\s*\d{1,2}|\d{1,2}\s*[:：]\s*\d{2}""")
    private val SPEED_LIKE = Regex("""(?i)\d+(?:\.\d+)?\s*(?:kb|mb|gb)/s|^kb/s$""")
    private val BILL_PAGE_SIGNALS = listOf("支付时间", "当前状态")
    private val MERCHANT_NOISE = setOf("单号", "备注", "商户单号", "交易单号", "订单号")
    private val MERCHANT_UI_PREFIX = Regex(
        """^(扫二维码付款[-\s]*给?|扫码付款[-\s]*给?|二维码付款[-\s]*给?|付款给|转账给|收款方|商户)\s*[:：]?\s*""",
    )
    private const val BILL_AUTO_WINDOW_MS = 30 * 60 * 1000L
    private const val BILL_PENDING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000L
    private const val BILL_FUTURE_SKEW_MS = 5 * 60 * 1000L
    private val INCOME_WORDS = listOf("收款到账", "收款成功", "已收钱", "已收款", "已存入零钱", "已存入账户", "收到转账", "转账到账")
    private val STRONG_INCOME_SIGNALS = listOf("收款到账", "收款成功", "已收钱", "已存入零钱", "已存入账户")
    private val INCOME_EXCLUDED_WORDS = listOf(
        "支付成功", "付款成功", "支付失败", "付款失败", "转账失败", "交易失败", "交易关闭",
        "待支付", "等待付款", "确认支付", "输入密码", "退款", "优惠", "立减", "代金券", "验证码",
        "待领取", "立即领取", "活动", "当前状态", "支付时间",
    )
    private val INCOME_AMOUNT_LABELS = listOf("收款金额", "到账金额", "转账金额", "红包金额", "领取金额", "实收", "已存入")
    private val INCOME_EXCLUDED_AMOUNT_LABELS = listOf("优惠", "立减", "抵扣", "积分", "返现", "代金券", "原价", "手续费", "服务费", "余额")
    private val INCOME_TIME_LABELS = listOf("收款时间", "到账时间")
    private val INCOME_MERCHANT_LABELS = listOf("付款方", "对方", "来自", "转账来自", "收款方")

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
        val compact = combined.filterNot { it.isWhitespace() }

        if (STRONG_INCOME_SIGNALS.any { combined.contains(it) || compact.contains(it) }) {
            detectIncome(provider, texts, combined, compact, nowMs)?.let { return it }
        }
        detectExpense(provider, texts, combined, compact, nowMs)?.let { return it }
        return detectIncome(provider, texts, combined, compact, nowMs)
    }

    private fun detectExpense(
        provider: CaptureProvider,
        texts: List<String>,
        combined: String,
        compact: String,
        nowMs: Long,
    ): CaptureDraft? {
        if (provider == CaptureProvider.WECHAT) {
            detectWechatBillDetail(provider, texts, combined, compact, nowMs)?.let { return it }
        }
        if (provider == CaptureProvider.ALIPAY) {
            detectAlipayBillDetail(provider, texts, combined, compact, nowMs)?.let { return it }
        }
        // 账单详情页即使超出时间窗或 OCR 漏标签也不能落入普通成功页：否则会被当成当前时间的新付款自动入账。
        if (hasBillPageSignals(texts) || looksLikeAlipayBillPage(texts) || looksLikeNonPaymentBillPage(texts)) return null
        if (EXCLUDED_WORDS.any { combined.contains(it) || compact.contains(it) }) return null
        val hasSuccessWord = SUCCESS_WORDS.any { combined.contains(it) || compact.contains(it) }
        // 微信支付成功页的“支付成功”文字可能被通知横幅遮挡，OCR 只读到“摇一摇，有优惠”和“完成”。
        val wechatResultPageCue = provider == CaptureProvider.WECHAT &&
            compact.contains("摇一摇") && compact.contains("完成")
        if (!hasSuccessWord && !wechatResultPageCue) return null

        var amountCents: Long? = AmountParser.extractAmountCents(
            texts,
            preferredLabels = MERCHANT_PREFERRED_AMOUNT_LABELS,
        )
        if (amountCents == null && provider == CaptureProvider.WECHAT) {
            amountCents = extractBareTwoDecimalAmount(texts)
        }
        val resolvedAmount = amountCents ?: return null

        val merchant = extractMerchant(texts).ifEmpty {
            val amountIndex = findAmountLineIndex(texts, resolvedAmount)
            if (amountIndex >= 0) extractBillMerchant(texts, amountIndex) else ""
        }
        val externalId = extractExternalId(texts)

        return CaptureDraft(
            source = CaptureSource.ACCESSIBILITY,
            provider = provider,
            confidence = Confidence.HIGH,
            amountCents = resolvedAmount,
            merchant = merchant,
            occurredAtMs = nowMs,
            externalId = externalId,
            rawText = combined.take(500),
        )
    }

    private fun detectIncome(
        provider: CaptureProvider,
        texts: List<String>,
        combined: String,
        compact: String,
        nowMs: Long,
    ): CaptureDraft? {
        val hasIncomeTimeLabel = INCOME_TIME_LABELS.any { combined.contains(it) || compact.contains(it) }
        val hasIncomeWord = INCOME_WORDS.any { combined.contains(it) || compact.contains(it) }

        if (hasIncomeTimeLabel && hasIncomeWord) {
            // 收款账单详情页沿用支出账单页的时间窗：30 分钟内自动入账，7 天内待确认，更早或未来时间忽略。
            val billExcluded = INCOME_EXCLUDED_WORDS.filterNot { it == "当前状态" || it == "支付时间" }
            if (billExcluded.any { combined.contains(it) || compact.contains(it) }) return null
            val occurredAtMs = extractIncomeTimeMs(texts) ?: return null
            val age = nowMs - occurredAtMs
            if (age < -BILL_FUTURE_SKEW_MS || age > BILL_PENDING_WINDOW_MS) return null
            val confidence = if (age <= BILL_AUTO_WINDOW_MS) Confidence.HIGH else Confidence.LOW
            val amountCents = AmountParser.extractAmountCents(
                texts,
                preferredLabels = INCOME_AMOUNT_LABELS,
                excludedLabels = INCOME_EXCLUDED_AMOUNT_LABELS,
            ) ?: return null
            return buildIncomeDraft(provider, confidence, amountCents, texts, combined, compact, occurredAtMs)
        }

        if (INCOME_EXCLUDED_WORDS.any { combined.contains(it) || compact.contains(it) }) return null
        val hasIncomeSuccess = INCOME_WORDS.any { combined.contains(it) || compact.contains(it) }
        val wechatRedPacketCue = provider == CaptureProvider.WECHAT &&
            compact.contains("已领取") && compact.contains("红包")
        if (!hasIncomeSuccess && !wechatRedPacketCue) return null

        var amountCents: Long? = AmountParser.extractAmountCents(
            texts,
            preferredLabels = INCOME_AMOUNT_LABELS,
            excludedLabels = INCOME_EXCLUDED_AMOUNT_LABELS,
        )
        if (amountCents == null && provider == CaptureProvider.WECHAT) {
            amountCents = extractBareTwoDecimalAmount(texts)
        }
        val resolvedAmount = amountCents ?: return null

        return buildIncomeDraft(provider, Confidence.HIGH, resolvedAmount, texts, combined, compact, nowMs)
    }

    private fun buildIncomeDraft(
        provider: CaptureProvider,
        confidence: Confidence,
        amountCents: Long,
        texts: List<String>,
        combined: String,
        compact: String,
        occurredAtMs: Long,
    ): CaptureDraft {
        val merchant = extractIncomeMerchant(texts).ifEmpty {
            if (compact.contains("红包")) "红包" else ""
        }
        return CaptureDraft(
            source = CaptureSource.ACCESSIBILITY,
            provider = provider,
            confidence = confidence,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = occurredAtMs,
            externalId = extractExternalId(texts),
            rawText = combined.take(500),
            direction = CaptureDirection.INCOME,
        )
    }

    private fun extractIncomeTimeMs(texts: List<String>): Long? {
        for ((index, line) in texts.withIndex()) {
            val label = INCOME_TIME_LABELS.firstOrNull { line.contains(it) } ?: continue
            val sameLine = line.substringAfter(label)
            parseIncomeTime(sameLine)?.let { return it }
            parseIncomeTime(texts.getOrNull(index + 1).orEmpty())?.let { return it }
        }
        return null
    }

    private fun parseIncomeTime(text: String): Long? {
        PAYMENT_TIME.find(text)?.let { match -> toEpochMillis(match)?.let { return it } }
        ALIPAY_PAYMENT_TIME.find(text)?.let { match -> toEpochMillis(match)?.let { return it } }
        return null
    }

    private fun extractIncomeMerchant(texts: List<String>): String {
        for ((index, line) in texts.withIndex()) {
            val match = matchIncomeMerchantLabel(line) ?: continue
            val sameLine = match.second
            val candidate = if (sameLine.isNotEmpty()) sameLine else texts.getOrNull(index + 1)?.trim().orEmpty()
            if (isValidMerchant(candidate)) {
                val cleaned = cleanMerchant(candidate)
                if (cleaned.isNotEmpty()) return cleaned
            }
        }
        return ""
    }

    private fun matchIncomeMerchantLabel(line: String): Pair<String, String>? {
        val trimmed = line.trim()
        for (label in INCOME_MERCHANT_LABELS) {
            if (trimmed == label) return label to ""
            if (!trimmed.startsWith(label)) continue
            val rest = trimmed.substring(label.length)
            if (rest.isNotEmpty() && (rest[0].isWhitespace() || rest[0] == ':' || rest[0] == '：')) {
                return label to rest.trim().trimStart(':', '：', ' ')
            }
        }
        return null
    }

    private fun extractBareTwoDecimalAmount(texts: List<String>): Long? {
        val values = mutableMapOf<Long, Int>()
        for ((index, line) in texts.withIndex()) {
            val match = BARE_TWO_DECIMAL_AMOUNT.find(line) ?: continue
            val cents = AmountParser.parseCents(match.groupValues[1]) ?: continue
            if (cents > 0) values.putIfAbsent(cents, index)
        }
        if (values.size != 1) return null
        return values.keys.first()
    }

    private fun findAmountLineIndex(texts: List<String>, amountCents: Long): Int {
        for ((index, line) in texts.withIndex()) {
            val match = BARE_TWO_DECIMAL_AMOUNT.find(line) ?: continue
            if (AmountParser.parseCents(match.groupValues[1]) == amountCents) return index
        }
        for ((index, line) in texts.withIndex()) {
            val matches = CURRENCY_AMOUNT.findAll(line)
            if (matches.any { AmountParser.parseCents(it.groupValues[1]) == amountCents }) return index
        }
        return -1
    }

    /**
     * 微信支付「交易详情」页（如美团、滴滴、拼多多账单）会显示当前状态、支付时间与交易单号。
     * 30 分钟内新支付的账单直接入账；7 天内的历史账单进入待确认，避免翻看旧账单时静默入账。
     */
    private fun detectWechatBillDetail(
        provider: CaptureProvider,
        texts: List<String>,
        combined: String,
        compact: String,
        nowMs: Long,
    ): CaptureDraft? {
        val hasBillMarker = texts.any { it.contains("当前状态") || it.contains("交易单号") || it.contains("支付时间") }
        if (!hasBillMarker) return null
        val billExcluded = EXCLUDED_WORDS.filterNot { it == "当前状态" }
        if (billExcluded.any { combined.contains(it) || compact.contains(it) }) return null
        if (SUCCESS_WORDS.none { combined.contains(it) || compact.contains(it) }) return null

        var amountCents = 0L
        var amountIndex = -1
        for ((index, line) in texts.withIndex()) {
            val match = BILL_AMOUNT.find(line) ?: continue
            val cents = AmountParser.parseCents(match.groupValues[1]) ?: continue
            amountCents = cents
            amountIndex = index
            break
        }
        if (amountCents <= 0 || amountIndex < 0) return null

        val occurredAtMs = extractPaymentTimeMs(texts) ?: return null
        val age = nowMs - occurredAtMs
        if (age < -BILL_FUTURE_SKEW_MS || age > BILL_PENDING_WINDOW_MS) return null
        val confidence = if (age <= BILL_AUTO_WINDOW_MS) Confidence.HIGH else Confidence.LOW

        val merchant = extractBillMerchant(texts, amountIndex).ifEmpty { extractMerchant(texts) }
        val externalId = extractExternalId(texts).ifEmpty { findLongNumericId(texts) }

        return CaptureDraft(
            source = CaptureSource.ACCESSIBILITY,
            provider = provider,
            confidence = confidence,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = occurredAtMs,
            externalId = externalId,
            rawText = combined.take(500),
        )
    }

    /**
     * 支付宝「账单详情」页（付款/自动扣款记录）同样显示支付状态、金额与支付时间。
     * 与微信交易详情一致：30 分钟内的新账单直接入账，7 天内的历史账单进入待确认，更早的忽略。
     */
    private fun detectAlipayBillDetail(
        provider: CaptureProvider,
        texts: List<String>,
        combined: String,
        compact: String,
        nowMs: Long,
    ): CaptureDraft? {
        if (!looksLikeAlipayBillPage(texts)) return null
        val billExcluded = EXCLUDED_WORDS.filterNot { it == "当前状态" }
        if (billExcluded.any { combined.contains(it) || compact.contains(it) }) return null
        if (ALIPAY_BILL_SUCCESS_WORDS.none { combined.contains(it) || compact.contains(it) }) return null

        val amountCents = AmountParser.extractAmountCents(
            texts,
            preferredLabels = ALIPAY_BILL_AMOUNT_LABELS,
        ) ?: extractUniqueBillAmount(texts) ?: return null
        val occurredAtMs = extractAlipayPaymentTimeMs(texts) ?: return null
        val age = nowMs - occurredAtMs
        if (age < -BILL_FUTURE_SKEW_MS || age > BILL_PENDING_WINDOW_MS) return null
        val confidence = if (age <= BILL_AUTO_WINDOW_MS) Confidence.HIGH else Confidence.LOW

        val amountIndex = findAlipayAmountLineIndex(texts, amountCents)
        val merchant = (if (amountIndex >= 0) extractBillMerchant(texts, amountIndex) else "")
            .ifEmpty { extractMerchant(texts) }
        val externalId = extractExternalId(texts).ifEmpty { findLongNumericId(texts) }

        return CaptureDraft(
            source = CaptureSource.ACCESSIBILITY,
            provider = provider,
            confidence = confidence,
            amountCents = amountCents,
            merchant = merchant,
            occurredAtMs = occurredAtMs,
            externalId = externalId,
            rawText = combined.take(500),
        )
    }

    private fun looksLikeAlipayBillPage(texts: List<String>): Boolean {
        val hasPaymentTime = texts.any { it.contains("支付时间") }
        val hasBillTitle = texts.any { it.trim() == "账单详情" || it.trim() == "交易详情" }
        return hasPaymentTime && hasBillTitle
    }

    private fun extractAlipayPaymentTimeMs(texts: List<String>): Long? {
        for ((index, line) in texts.withIndex()) {
            if (!line.contains("支付时间")) continue
            ALIPAY_PAYMENT_TIME.find(line.substringAfter("支付时间"))?.let { match ->
                toEpochMillis(match)?.let { return it }
            }
            val next = texts.getOrNull(index + 1).orEmpty()
            ALIPAY_PAYMENT_TIME.find(next)?.let { match -> toEpochMillis(match)?.let { return it } }
        }
        // OCR/无障碍文本偶尔丢失“支付时间”标签，退化为扫描整页的日期时间。
        for (line in texts) {
            ALIPAY_PAYMENT_TIME.find(line)?.let { match -> toEpochMillis(match)?.let { return it } }
        }
        return null
    }

    private fun findAlipayAmountLineIndex(texts: List<String>, amountCents: Long): Int {
        for ((index, line) in texts.withIndex()) {
            val matches = YUAN_AMOUNT.findAll(line)
            if (matches.any { AmountParser.parseCents(it.groupValues[1]) == amountCents }) return index
        }
        return findAmountLineIndex(texts, amountCents)
    }

    private fun extractUniqueBillAmount(texts: List<String>): Long? {
        val values = mutableMapOf<Long, Int>()
        for ((index, line) in texts.withIndex()) {
            val match = BILL_AMOUNT.find(line) ?: continue
            val cents = AmountParser.parseCents(match.groupValues[1]) ?: continue
            if (cents > 0) values.putIfAbsent(cents, index)
        }
        if (values.size != 1) return null
        return values.keys.first()
    }

    /** 账单页的强特征字段（支付时间/当前状态），出现即不再走普通成功页分支；交易单号在成功页也可能出现，不能单独作为依据。 */
    private fun hasBillPageSignals(texts: List<String>): Boolean {
        return texts.any { line ->
            BILL_PAGE_SIGNALS.any { line.contains(it) }
        }
    }

    private fun looksLikeNonPaymentBillPage(texts: List<String>): Boolean {
        val hasBillTitle = texts.any { it.trim() == "账单详情" }
        val hasPaymentTime = texts.any { it.contains("支付时间") }
        return hasBillTitle && hasPaymentTime
    }

    private fun extractBillMerchant(texts: List<String>, amountIndex: Int): String {
        for (index in amountIndex - 1 downTo 0) {
            if (amountIndex - index > 16) break
            val candidate = texts[index].trim()
            if (isValidBillMerchant(candidate)) {
                val cleaned = cleanMerchant(candidate)
                if (cleaned.isNotEmpty()) return cleaned
            }
        }
        val forwardEnd = minOf(texts.size, amountIndex + 4)
        for (index in amountIndex + 1 until forwardEnd) {
            val candidate = texts[index].trim()
            if (isValidBillMerchant(candidate)) {
                val cleaned = cleanMerchant(candidate)
                if (cleaned.isNotEmpty()) return cleaned
            }
        }
        return ""
    }

    private fun cleanMerchant(raw: String): String {
        return raw.trim()
            .replace(MERCHANT_MASK_SUFFIX, "")
            .trim()
            .replace(MERCHANT_UI_PREFIX, "")
            .trim()
    }

    /** 商户头像/图标 OCR 常产生「收)」这类只有单边括号的碎片，不能当商户名。 */
    private fun hasBalancedBrackets(value: String): Boolean {
        val open = value.count { it == '(' || it == '（' }
        val close = value.count { it == ')' || it == '）' }
        return open == close
    }

    private fun isValidBillMerchant(candidate: String): Boolean {
        if (candidate.length < 2 || candidate.length > 30) return false
        if (candidate in MERCHANT_PLACEHOLDERS || candidate in MERCHANT_NOISE) return false
        if (candidate.none { it.isLetter() }) return false
        if (DATE_TIME_LIKE.containsMatchIn(candidate) || SPEED_LIKE.matches(candidate.trim())) return false
        if (!hasBalancedBrackets(candidate)) return false
        if (AMOUNT_ONLY.matches(candidate) || BILL_AMOUNT.matches(candidate)) return false
        if (BILL_CHROME_WORDS.any { candidate.contains(it) }) return false
        val normalized = candidate.lowercase().replace(Regex("""[\s·•:：()（）]"""), "")
        if (normalized in GENERIC_MERCHANTS) return false
        if (SUCCESS_WORDS.any { candidate.contains(it) }) return false
        if (EXCLUDED_WORDS.any { candidate.contains(it) }) return false
        if (MERCHANT_LABELS.any { candidate == it } || EXTERNAL_ID_LABELS.any { candidate == it }) return false
        return true
    }

    private fun extractPaymentTimeMs(texts: List<String>): Long? {
        for ((index, line) in texts.withIndex()) {
            PAYMENT_TIME.find(line)?.let { match -> toEpochMillis(match)?.let { return it } }
            if (line.contains("支付时间")) {
                PAYMENT_TIME.find(texts.getOrNull(index + 1).orEmpty())?.let { match ->
                    toEpochMillis(match)?.let { return it }
                }
            }
        }
        return null
    }

    private fun findLongNumericId(texts: List<String>): String {
        for (line in texts) {
            LONG_NUMERIC_ID.find(line)?.let { return it.value }
        }
        return ""
    }

    private fun toEpochMillis(match: MatchResult): Long? {
        val values = match.groupValues
        val year = values[1].toIntOrNull() ?: return null
        val month = values[2].toIntOrNull() ?: return null
        val day = values[3].toIntOrNull() ?: return null
        val hour = values[4].toIntOrNull() ?: return null
        val minute = values[5].toIntOrNull() ?: return null
        val second = values[6].toIntOrNull() ?: 0
        val calendar = Calendar.getInstance()
        calendar.clear()
        calendar.isLenient = false
        calendar.set(year, month - 1, day, hour, minute, second)
        return try {
            calendar.timeInMillis
        } catch (error: RuntimeException) {
            null
        }
    }

    private fun extractMerchant(texts: List<String>): String {
        for ((index, line) in texts.withIndex()) {
            val match = matchMerchantLabel(line) ?: continue
            val sameLine = match.second
            val candidate = if (sameLine.isNotEmpty()) sameLine else texts.getOrNull(index + 1)?.trim().orEmpty()
            if (isValidMerchant(candidate)) {
                val cleaned = cleanMerchant(candidate)
                if (cleaned.isNotEmpty()) return cleaned
            }
        }
        return ""
    }

    /** 只接受「标签本身」或「标签 + 分隔符/空格 + 值」，避免 商户单号/收款方备注 被拆成 单号/备注。 */
    private fun matchMerchantLabel(line: String): Pair<String, String>? {
        val trimmed = line.trim()
        for (label in MERCHANT_LABELS) {
            if (trimmed == label) return label to ""
            if (!trimmed.startsWith(label)) continue
            val rest = trimmed.substring(label.length)
            if (rest.isNotEmpty() && (rest[0].isWhitespace() || rest[0] == ':' || rest[0] == '：')) {
                return label to rest.trim().trimStart(':', '：', ' ')
            }
        }
        return null
    }

    private fun isValidMerchant(candidate: String): Boolean {
        if (candidate.isEmpty() || candidate.length > 40) return false
        if (candidate in MERCHANT_PLACEHOLDERS || candidate in MERCHANT_NOISE) return false
        if (DATE_TIME_LIKE.containsMatchIn(candidate) || SPEED_LIKE.matches(candidate.trim())) return false
        if (!hasBalancedBrackets(candidate)) return false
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
