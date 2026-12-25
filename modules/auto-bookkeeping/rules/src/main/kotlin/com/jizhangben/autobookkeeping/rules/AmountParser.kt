package com.jizhangben.autobookkeeping.rules

object AmountParser {
    private val SYMBOL_REGEX = Regex("""[¥￥]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)""")
    private val YUAN_REGEX = Regex("""([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*元""")
    private val DEFAULT_EXCLUDED = listOf("优惠", "立减", "抵扣", "红包", "积分", "返现", "代金券", "原价")
    private val DEFAULT_PREFERRED = listOf("实付", "支付金额", "付款金额", "转账金额", "交易金额")

    private data class Found(val cents: Long, val lineIndex: Int)

    fun extractAmountCents(
        texts: List<String>,
        preferredLabels: List<String> = DEFAULT_PREFERRED,
        excludedLabels: List<String> = DEFAULT_EXCLUDED,
    ): Long? {
        val found = mutableListOf<Found>()
        for ((lineIndex, line) in texts.withIndex()) {
            if (excludedLabels.any { line.contains(it) }) continue
            val values = mutableListOf<String>()
            SYMBOL_REGEX.findAll(line).forEach { values.add(it.groupValues[1]) }
            YUAN_REGEX.findAll(line).forEach { values.add(it.groupValues[1]) }
            for (raw in values) {
                val cents = parseCents(raw) ?: continue
                found.add(Found(cents, lineIndex))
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
            item.lineIndex in preferredLines ||
                (item.lineIndex - 1) in preferredLines ||
                (item.lineIndex + 1) in preferredLines
        }.map { it.cents }.distinct()
        return if (preferredValues.size == 1) preferredValues.first() else null
    }

    private fun parseCents(raw: String): Long? {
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
