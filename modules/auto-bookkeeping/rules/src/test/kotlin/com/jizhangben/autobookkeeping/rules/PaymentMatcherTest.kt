package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PaymentMatcherTest {
    private fun stored(
        externalId: String = "",
        merchant: String = "美团",
        occurredAtMs: Long = 1_000_000,
        amountCents: Long = 2850,
        provider: CaptureProvider = CaptureProvider.WECHAT,
        direction: CaptureDirection = CaptureDirection.EXPENSE,
    ) = StoredCapture(
        "id1", CaptureSource.NOTIFICATION, setOf(CaptureSource.NOTIFICATION), provider,
        Confidence.LOW, amountCents, merchant, occurredAtMs, externalId, "raw", 1_000_000, 1_000_000, direction,
    )

    private fun draft(
        externalId: String = "",
        merchant: String = "美团",
        occurredAtMs: Long = 1_000_000,
        amountCents: Long = 2850,
        provider: CaptureProvider = CaptureProvider.WECHAT,
        direction: CaptureDirection = CaptureDirection.EXPENSE,
    ) = CaptureDraft(
        CaptureSource.NOTIFICATION, provider, Confidence.LOW, amountCents, merchant, occurredAtMs, externalId, "raw", direction,
    )

    @Test
    fun `same payment rules match js side`() {
        val base = stored()
        assertTrue(PaymentMatcher.isSamePayment(base, draft(occurredAtMs = 1_030_000, merchant = "")))
        assertFalse(PaymentMatcher.isSamePayment(base, draft(occurredAtMs = 1_121_000)))
        assertFalse(PaymentMatcher.isSamePayment(base, draft(amountCents = 2851)))
        assertFalse(PaymentMatcher.isSamePayment(base, draft(provider = CaptureProvider.ALIPAY)))
        assertFalse(PaymentMatcher.isSamePayment(base, draft(merchant = "饿了么")))
        assertTrue(PaymentMatcher.isSamePayment(base, draft(merchant = "微信支付")))
        assertTrue(
            PaymentMatcher.isSamePayment(
                stored(merchant = "曹红(*红)"),
                draft(occurredAtMs = 1_005_000, merchant = "扫二维码付款-给曹红"),
            ),
        )
        assertFalse(PaymentMatcher.isSamePayment(stored(externalId = "A"), draft(externalId = "B")))
        assertTrue(PaymentMatcher.isSamePayment(stored(externalId = "A"), draft(externalId = "A")))
        assertTrue(PaymentMatcher.isSamePayment(stored(externalId = "A"), draft(externalId = "")))
        assertTrue(PaymentMatcher.isSamePayment(stored(merchant = "收)"), draft(merchant = "誉道食堂（慧谷店）")))
        assertTrue(
            PaymentMatcher.isSamePayment(
                stored(externalId = "A", merchant = "美团"),
                draft(externalId = "A", merchant = "饿了么"),
            ),
        )
    }

    @Test
    fun `same amount and time expense and income are not the same payment`() {
        assertFalse(PaymentMatcher.isSamePayment(stored(), draft(direction = CaptureDirection.INCOME)))
        assertFalse(PaymentMatcher.isSamePayment(stored(direction = CaptureDirection.INCOME), draft()))
        assertTrue(PaymentMatcher.isSamePayment(stored(direction = CaptureDirection.INCOME), draft(direction = CaptureDirection.INCOME)))
    }

    @Test
    fun `bank sms matches any payment app while different apps stay distinct`() {
        val wechat = stored(provider = CaptureProvider.WECHAT, merchant = "美团", externalId = "T1")
        val bank = draft(provider = CaptureProvider.BANK, merchant = "", occurredAtMs = 1_005_000)
        assertTrue(PaymentMatcher.isSamePayment(wechat, bank))
        assertTrue(
            PaymentMatcher.isSamePayment(
                stored(provider = CaptureProvider.BANK, merchant = "", externalId = ""),
                draft(provider = CaptureProvider.WECHAT, merchant = "美团", externalId = "T1", occurredAtMs = 1_005_000),
            ),
        )
        assertTrue(PaymentMatcher.isSamePayment(stored(provider = CaptureProvider.ALIPAY, merchant = ""), bank))
        assertTrue(PaymentMatcher.isSamePayment(stored(provider = CaptureProvider.UNIONPAY, merchant = ""), bank))
        assertFalse(PaymentMatcher.isSamePayment(wechat, draft(provider = CaptureProvider.ALIPAY, occurredAtMs = 1_005_000)))
        assertFalse(PaymentMatcher.isSamePayment(wechat, draft(provider = CaptureProvider.UNIONPAY, occurredAtMs = 1_005_000)))
        assertFalse(PaymentMatcher.isSamePayment(wechat, draft(provider = CaptureProvider.BANK, amountCents = 2851)))
        assertFalse(PaymentMatcher.isSamePayment(wechat, draft(provider = CaptureProvider.BANK, occurredAtMs = 1_121_000)))
    }

    @Test
    fun `generic merchant and normalization`() {
        assertTrue(PaymentMatcher.isGenericMerchant(""))
        assertTrue(PaymentMatcher.isGenericMerchant("微信支付"))
        assertTrue(PaymentMatcher.isGenericMerchant("服务通知"))
        assertFalse(PaymentMatcher.isGenericMerchant("美团"))
        assertTrue(PaymentMatcher.isGenericMerchant("收)"))
        assertTrue(PaymentMatcher.isGenericMerchant("月"))
        assertEquals("美团外卖", PaymentMatcher.normalizeMerchant(" 美团 · 外卖 "))
        assertEquals("曹红", PaymentMatcher.normalizeMerchant("曹红(*红)"))
        assertEquals("曹红", PaymentMatcher.normalizeMerchant("扫二维码付款-给曹红"))
        assertEquals("张三", PaymentMatcher.normalizeMerchant("转账给张三"))
    }

    @Test
    fun `merge prefers high confidence and specific merchant`() {
        val low = StoredCapture(
            "id1", CaptureSource.NOTIFICATION, setOf(CaptureSource.NOTIFICATION), CaptureProvider.WECHAT,
            Confidence.LOW, 2850, "", 1_000_000, "", "n", 1_000_000, 1_000_000,
        )
        val high = CaptureDraft(
            CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "美团", 1_020_000, "T1", "a",
        )
        val m = PaymentMatcher.merge(low, high, 1_030_000)
        assertEquals("id1", m.id)
        assertEquals(Confidence.HIGH, m.confidence)
        assertEquals(Policy.AUTO, m.policy)
        assertEquals(setOf(CaptureSource.NOTIFICATION, CaptureSource.ACCESSIBILITY), m.channels)
        assertEquals(CaptureSource.ACCESSIBILITY, m.source)
        assertEquals("美团", m.merchant)
        assertEquals("T1", m.externalId)
        assertEquals(1_000_000, m.occurredAtMs)
        assertEquals(1_030_000, m.updatedAtMs)
        assertEquals("n\na", m.rawText)
    }

    @Test
    fun `merge keeps existing source and high confidence when incoming is low`() {
        val high = StoredCapture(
            "id1", CaptureSource.ACCESSIBILITY, setOf(CaptureSource.ACCESSIBILITY), CaptureProvider.WECHAT,
            Confidence.HIGH, 2850, "美团", 1_000_000, "T1", "accessibility", 1_000_000, 1_000_000,
        )
        val low = CaptureDraft(
            CaptureSource.NOTIFICATION, CaptureProvider.WECHAT, Confidence.LOW, 2850, "微信支付", 1_010_000, "", "notification",
        )
        val m = PaymentMatcher.merge(high, low, 1_020_000)
        assertEquals(CaptureSource.ACCESSIBILITY, m.source)
        assertEquals(Confidence.HIGH, m.confidence)
        assertEquals("美团", m.merchant)
        assertEquals("T1", m.externalId)
        assertEquals(setOf(CaptureSource.ACCESSIBILITY, CaptureSource.NOTIFICATION), m.channels)
    }
}
