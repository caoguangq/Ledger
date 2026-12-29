package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AmountParserTest {
    @Test
    fun `extracts yuan amount and ignores promotion amount`() {
        assertEquals(2850L, AmountParser.extractAmountCents(listOf("支付成功", "¥28.50")))
        assertEquals(123450L, AmountParser.extractAmountCents(listOf("合计 1,234.50元")))
        assertEquals(12800L, AmountParser.extractAmountCents(listOf("付款成功", "¥128.00", "优惠 ¥10.00")))
        assertEquals(10L, AmountParser.extractAmountCents(listOf("支付 ¥0.10")))
    }

    @Test
    fun `same line promotion amount does not drop the paid amount`() {
        assertEquals(2850L, AmountParser.extractAmountCents(listOf("实付 ¥28.50，已优惠 ¥2.00")))
        assertEquals(
            2850L,
            AmountParser.extractAmountCents(
                listOf("支付成功 实付 ¥28.50 优惠 ¥2.00"),
                preferredLabels = listOf("实付"),
            ),
        )
    }
    @Test
    fun `ambiguous amounts return null unless preferred label picks one`() {
        assertNull(AmountParser.extractAmountCents(listOf("支付成功", "¥28.50", "¥30.00")))
        assertEquals(2850L, AmountParser.extractAmountCents(listOf("¥30.00", "¥28.50", "实付金额")))
        assertEquals(2850L, AmountParser.extractAmountCents(listOf("实付金额", "¥28.50", "¥30.00")))
    }
}
