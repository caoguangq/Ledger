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
    fun `rejects marketing otp unknown package`() {
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "支付立减 优惠券 5 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "验证码 1234", 1))
        assertNull(NotificationParser.detect("com.unknown.app", "美团", "你已支付 28.50 元", 1))
    }

    @Test
    fun `wechat receipt notification becomes low confidence income`() {
        val d = NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 ¥0.01", 100)!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(Confidence.LOW, d.confidence)
        assertEquals(Policy.CONFIRM, d.policy)
        assertEquals(1L, d.amountCents)
        assertEquals("", d.merchant)
    }

    @Test
    fun `wechat red packet notification and alipay receipt income`() {
        val packet = NotificationParser.detect("com.tencent.mm", "微信支付", "红包已存入零钱 ¥5.20", 100)!!
        assertEquals(CaptureDirection.INCOME, packet.direction)
        assertEquals(520L, packet.amountCents)

        val alipay = NotificationParser.detect("com.eg.android.AlipayGphone", "支付宝", "你已收款 28.50 元", 100)!!
        assertEquals(CaptureDirection.INCOME, alipay.direction)
        assertEquals(CaptureProvider.ALIPAY, alipay.provider)
        assertEquals(2850L, alipay.amountCents)
    }

    @Test
    fun `rejects marketing refund otp unionpay and expense notifications as income`() {
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "恭喜发财，立即领取红包 5 元", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "收款到账 ¥5.00，已退款", 1))
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "验证码 1234", 1))
        assertNull(NotificationParser.detect("com.unionpay", "云闪付", "收款到账 5 元", 1))
        val expense = NotificationParser.detect("com.tencent.mm", "微信支付", "支付成功，对方已收款 ¥0.01", 100)!!
        assertEquals(CaptureDirection.EXPENSE, expense.direction)
    }

    @Test
    fun `outgoing transfer notifications are not income`() {
        assertNull(NotificationParser.detect("com.tencent.mm", "微信支付", "你已向张三转账 ¥100.00，对方已收款", 100))
        assertNull(NotificationParser.detect("com.tencent.mm", "张三", "对方已收钱 100 元", 100))
    }

    @Test
    fun `specific title income keeps merchant`() {
        val d = NotificationParser.detect("com.tencent.mm", "张三", "收款到账 ¥5.00", 100)!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(500L, d.amountCents)
        assertEquals("张三", d.merchant)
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
