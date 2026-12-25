package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentPageDetectorTest {
    @Test
    fun `wechat success page extracts amount merchant and id`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "¥28.50", "收款方", "美团", "交易单号 2026122522001400001234567890"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureSource.ACCESSIBILITY, d.source)
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(Confidence.HIGH, d.confidence)
        assertEquals(2850L, d.amountCents)
        assertEquals("美团", d.merchant)
        assertEquals("2026122522001400001234567890", d.externalId)
        assertEquals(1_000_000L, d.occurredAtMs)
    }

    @Test
    fun `alipay success page ignores promotion amount`() {
        val d = PaymentPageDetector.detect(
            "com.eg.android.AlipayGphone",
            listOf("付款成功", "¥128.00", "优惠 ¥10.00", "收款方 天猫超市"),
            false,
            5,
        )!!
        assertEquals(CaptureProvider.ALIPAY, d.provider)
        assertEquals(12800L, d.amountCents)
        assertEquals("天猫超市", d.merchant)
    }

    @Test
    fun `rejects password confirm failed pending refund income editable`() {
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("确认支付", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("输入密码", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付失败", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("待支付", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "已退款", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("收款成功", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50"), true, 1))
        assertNull(PaymentPageDetector.detect("com.other.app", listOf("支付成功", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "¥30.00"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "红包"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("转账失败", "¥28.50"), false, 1))
    }

    @Test
    fun `merchant label with colon and generic merchant fallback`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "实付金额 ¥9.90", "收款方：美团外卖", "订单号", "2026122522001400009999998888"),
            false,
            7,
        )!!
        assertEquals(990L, d.amountCents)
        assertEquals("美团外卖", d.merchant)
        assertEquals("2026122522001400009999998888", d.externalId)

        val generic = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "¥9.90", "收款方", "微信支付"),
            false,
            7,
        )!!
        assertEquals("", generic.merchant)
        assertEquals("", generic.externalId)
    }
}
