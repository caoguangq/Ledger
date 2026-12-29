package com.jizhangben.autobookkeeping.rules

object AmountParser {
    private val SYMBOL_REGEX = Regex("""[¥￥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""")
    private val YUAN_REGEX = Regex("""([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*元""")
    private val DEFAULT_EXCLUDED = listOf("优惠", "立减", "抵扣", "红包", "积分", "返现", "代金券", "原价")
    private val DEFAULT_PREFERRED = listOf("实付", "支付金额", "付款金额", "转账金额", "交易金额")
    private const val LABEL_DISTANCE = 16

    private data class Found(val cents: Long, val lineIndex: Int, val preferred: Boolean)

    fun extractAmountCents(
        texts: List<String>,
        preferredLabels: List<String> = DEFAULT_PREFERRED,
        excludedLabels: List<String> = DEFAULT_EXCLUDED,
    ): Long? {
        val found = mutableListOf<Found>()
        for ((lineIndex, line) in texts.withIndex()) {
            for ((start, raw) in collectAmounts(line)) {
                val cents = parseCents(raw) ?: continue
                val excludedEnd = nearestLabelEnd(line, start, excludedLabels)
                val preferredEnd = nearestLabelEnd(line, start, preferredLabels)
                // 最近的前置标签是排除词（如“优惠 ¥2.00”）才丢弃该金额，不丢弃整行。
                if (excludedEnd > preferredEnd) continue
                found.add(Found(cents, lineIndex, preferredEnd >= 0))
            }
        }
        if (found.isEmpty()) return null

        val distinct = found.map { it.cents }.distinct()
        if (distinct.size == 1) return distinct.first()

        if (preferredLabels.isEmpty()) return null
        val preferredLines = texts.mapIndexedNotNull { index, line ->
            if (preferredLabels.any { line.contains(it) }) index else null
        }.toSet()
        if (preferredLines.isEmpty()) return null

        val preferredValues = found.filter { item ->
            item.preferred ||
                item.lineIndex in preferredLines ||
                (item.lineIndex - 1) in preferredLines ||
                (item.lineIndex + 1) in preferredLines
        }.map { it.cents }.distinct()
        return if (preferredValues.size == 1) preferredValues.first() else null
    }

    private fun collectAmounts(line: String): List<Pair<Int, String>> {
        val result = mutableListOf<Pair<Int, String>>()
        SYMBOL_REGEX.findAll(line).forEach { result.add(it.range.first to it.groupValues[1]) }
        YUAN_REGEX.findAll(line).forEach { result.add(it.range.first to it.groupValues[1]) }
        return result
    }

    /** 返回金额位置之前、距离不超过 LABEL_DISTANCE 的最近标签结束下标。 */
    private fun nearestLabelEnd(line: String, amountStart: Int, labels: List<String>): Int {
        var nearestEnd = -1
        for (label in labels) {
            var from = 0
            while (from <= line.length) {
                val index = line.indexOf(label, from)
                if (index < 0) break
                val end = index + label.length
                if (end <= amountStart && amountStart - end <= LABEL_DISTANCE && end > nearestEnd) {
                    nearestEnd = end
                }
                from = index + 1
            }
        }
        return nearestEnd
    }

    fun parseCents(raw: String): Long? {
        val clean = raw.replace(",", "")
        val parts = clean.split(".")
        val whole = parts[0].toLongOrNull() ?: return null
        val fractionText = parts.getOrNull(1) ?: ""
        val fraction = if (fractionText.isEmpty()) 0L else fractionText.padEnd(2, '0').take(2).toLongOrNull() ?: return null
        if (whole > (Long.MAX_VALUE - fraction) / 100) return null
        val cents = whole * 100 + fraction
        return if (cents > 0) cents else null
    }
}
