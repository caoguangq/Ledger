package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SmsParserTest {
    @Test
    fun `bank expense sms`() {
        val d = SmsParser.detect("95555", "您尾号1234的储蓄卡消费人民币28.50元", 100)!!
        assertEquals(CaptureSource.SMS, d.source)
        assertEquals(CaptureProvider.BANK, d.provider)
        assertEquals(Confidence.LOW, d.confidence)
        assertEquals(2850L, d.amountCents)
        assertEquals("", d.merchant)
    }

    @Test
    fun `bank sms with balance or credit limit picks expense amount`() {
        val withBalance = SmsParser.detect("95555", "您尾号1234的储蓄卡消费人民币28.50元，余额人民币1000.00元", 100)!!
        assertEquals(2850L, withBalance.amountCents)
        val credit = SmsParser.detect("95555", "您尾号5678信用卡消费人民币128.00元，可用额度人民币5000.00元", 100)!!
        assertEquals(12800L, credit.amountCents)
        val noUnit = SmsParser.detect("95555", "您尾号1234卡支出 9.90 元，可用额度 2000 元", 100)!!
        assertEquals(990L, noUnit.amountCents)
    }

    @Test
    fun `rejects otp income refund marketing`() {
        assertNull(SmsParser.detect("95555", "验证码 123456，切勿泄露", 1))
        assertNull(SmsParser.detect("95555", "您尾号1234卡收入100元", 1))
        assertNull(SmsParser.detect("95555", "退款 28.50元", 1))
        assertNull(SmsParser.detect("95555", "消费满100元减10元活动", 1))
    }
}
