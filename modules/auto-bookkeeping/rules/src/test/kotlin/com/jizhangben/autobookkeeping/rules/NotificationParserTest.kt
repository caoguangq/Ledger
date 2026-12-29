package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NotificationParserTest {
    @Test
    fun `generic wechat pay title keeps merchant empty`() {
        val d = NotificationParser.detect("com.tencent.mm", "微信支付", "您已成功付款 28.50 元", 100)!!
        assertEquals(CaptureSource.NOTIFICATION, d.source)
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(Confidence.LOW, d.confidence)
        assertEquals(2850L, d.amountCents)
        assertEquals("", d.merchant)
    }

    @Test
    fun `specific title becomes merchant`() {
        val d = NotificationParser.detect("com.eg.android.AlipayGphone", "美团", "你已支付 28.50 元", 100)!!
        assertEquals(CaptureProvider.ALIPAY, d.provider)
        assertEquals("美团", d.merchant)
        assertEquals(2850L, d.amountCents)
    }

    @Test
    fun `rejects income marketing otp unknown package`() {
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 28.50 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "支付立减 优惠券 5 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "验证码 1234", 1))
        assertNull(NotificationParser.detect("com.unknown.app", "美团", "你已支付 28.50 元", 1))
    }

    @Test
    fun `unionpay is accepted`() {
        val d = NotificationParser.detect("com.unionpay", "云闪付", "支付 100元", 1)!!
        assertEquals(CaptureProvider.UNIONPAY, d.provider)
        assertEquals("", d.merchant)
        assertEquals(10000L, d.amountCents)
    }

    @Test
    fun `payer notification with counterparty received is accepted`() {
        val d = NotificationParser.detect("com.tencent.mm", "微信支付", "支付成功，对方已收款 ¥0.01", 100)!!
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(1L, d.amountCents)
        assertEquals("", d.merchant)
    }

    @Test
    fun `rejects failed pending or amount-only notifications under generic title`() {
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "支付失败 ¥28.50", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "待支付 28.50 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "28.50 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "美团", "支付失败 28.50 元", 1))
    }

    @Test
    fun `generic payment titles do not become specific merchants`() {
        val a = NotificationParser.detect("com.tencent.mm", "微信支付凭证", "已支付 28.50 元", 1)!!
        assertEquals("", a.merchant)
        val b = NotificationParser.detect("com.tencent.mm", "支付成功", "已支付 28.50 元", 1)!!
        assertEquals("", b.merchant)
    }
}
