package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Test

class CaptureEngineTest {
    private class FakeRepo : CaptureRepository {
        val items = mutableListOf<StoredCapture>()

        override fun findCandidates(amountCents: Long, minUpdatedAtMs: Long): List<StoredCapture> =
            items.filter {
                it.amountCents == amountCents && it.updatedAtMs >= minUpdatedAtMs
            }.sortedByDescending { it.updatedAtMs }

        override fun upsert(capture: StoredCapture) {
            items.removeAll { it.id == capture.id }
            items.add(capture)
        }
    }

    private fun newDraft(overrides: CaptureDraft.() -> CaptureDraft = { this }) = CaptureDraft(
        CaptureSource.NOTIFICATION, CaptureProvider.WECHAT, Confidence.LOW, 2850, "", 1_000_000, "", "raw",
    ).overrides()

    @Test
    fun `first ingest creates a new stored capture`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        val result = engine.ingest(newDraft(), 1_000_000)
        assertEquals("c1", result.id)
        assertEquals(1, repo.items.size)
        assertEquals(setOf(CaptureSource.NOTIFICATION), result.channels)
        assertEquals(Confidence.LOW, result.confidence)
        assertEquals(1_000_000, result.createdAtMs)
        assertEquals(1_000_000, result.updatedAtMs)
        assertEquals("raw", result.rawText)
    }

    @Test
    fun `same payment from accessibility merges into existing id`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo)
        val first = engine.ingest(newDraft(), 1_000_000)
        val second = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "美团", 1_010_000, "T1", "page",
            ),
            1_020_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals(first.id, second.id)
        assertEquals(Confidence.HIGH, second.confidence)
        assertEquals(setOf(CaptureSource.NOTIFICATION, CaptureSource.ACCESSIBILITY), second.channels)
        assertEquals("美团", second.merchant)
        assertEquals("T1", second.externalId)
        assertEquals(1_020_000, second.updatedAtMs)
    }

    @Test
    fun `different external ids specific merchants or timeout create separate captures`() {
        val externalRepo = FakeRepo()
        val engine1 = CaptureEngine(externalRepo)
        engine1.ingest(newDraft { copy(externalId = "T1", merchant = "美团", confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY) }, 1_000_000)
        engine1.ingest(newDraft { copy(externalId = "T2", merchant = "美团", confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY, occurredAtMs = 1_010_000) }, 1_010_000)
        assertEquals(2, externalRepo.items.size)

        val merchantRepo = FakeRepo()
        val engine2 = CaptureEngine(merchantRepo)
        engine2.ingest(newDraft { copy(merchant = "美团") }, 1_000_000)
        engine2.ingest(newDraft { copy(merchant = "饿了么", occurredAtMs = 1_010_000) }, 1_010_000)
        assertEquals(2, merchantRepo.items.size)

        val timeoutRepo = FakeRepo()
        val engine3 = CaptureEngine(timeoutRepo)
        engine3.ingest(newDraft(), 1_000_000)
        engine3.ingest(newDraft { copy(occurredAtMs = 1_200_000) }, 1_200_000)
        assertEquals(2, timeoutRepo.items.size)
    }

    @Test
    fun `timestamps use ingest nowMs`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        val result = engine.ingest(newDraft(), 1_050_000)
        assertEquals(1_000_000, result.occurredAtMs)
        assertEquals(1_050_000, result.createdAtMs)
        assertEquals(1_050_000, result.updatedAtMs)
    }

    @Test
    fun `wechat success page and bill detail for same payment merge into one capture`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        val success = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 1, "曹红", 1_000_000, "", "success page",
            ),
            1_000_000,
        )
        val bill = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 1, "曹红", 995_000,
                "10001073012026122600160426673187", "bill page",
            ),
            995_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals(success.id, bill.id)
        assertEquals("10001073012026122600160426673187", bill.externalId)
        assertEquals(995_000, bill.occurredAtMs)
        assertEquals(Confidence.HIGH, bill.confidence)
    }

    @Test
    fun `success page icon noise still merges with bill detail and keeps real merchant`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 1628, "收)", 1_000_000, "", "success page",
            ),
            1_000_000,
        )
        val bill = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.LOW, 1628, "誉道食堂（慧谷店）", 1_004_000,
                "4200003264202612254890166031", "bill page",
            ),
            1_004_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals("c1", bill.id)
        assertEquals("誉道食堂（慧谷店）", bill.merchant)
        assertEquals(Confidence.HIGH, bill.confidence)
        assertEquals(1_000_000, bill.occurredAtMs)
        assertEquals("4200003264202612254890166031", bill.externalId)
    }

    @Test
    fun `bank sms arriving after accessibility capture merges into one auto capture`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        val page = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "美团", 1_000_000, "T1", "page",
            ),
            1_000_000,
        )
        val sms = engine.ingest(
            CaptureDraft(CaptureSource.SMS, CaptureProvider.BANK, Confidence.LOW, 2850, "", 1_008_000, "", "sms"),
            1_008_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals("c1", sms.id)
        assertEquals(page.id, sms.id)
        assertEquals(CaptureProvider.WECHAT, sms.provider)
        assertEquals(Confidence.HIGH, sms.confidence)
        assertEquals(Policy.AUTO, sms.policy)
        assertEquals("美团", sms.merchant)
        assertEquals("T1", sms.externalId)
        assertEquals(setOf(CaptureSource.ACCESSIBILITY, CaptureSource.SMS), sms.channels)
    }

    @Test
    fun `accessibility capture arriving after bank sms merges and upgrades provider`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo, idGenerator = { "c1" })
        val sms = engine.ingest(
            CaptureDraft(CaptureSource.SMS, CaptureProvider.BANK, Confidence.LOW, 2850, "", 1_000_000, "", "sms"),
            1_000_000,
        )
        val page = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "美团", 1_005_000, "T1", "page",
            ),
            1_005_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals(sms.id, page.id)
        assertEquals(CaptureProvider.WECHAT, page.provider)
        assertEquals(Confidence.HIGH, page.confidence)
        assertEquals(Policy.AUTO, page.policy)
        assertEquals("美团", page.merchant)
        assertEquals("T1", page.externalId)
        assertEquals(setOf(CaptureSource.SMS, CaptureSource.ACCESSIBILITY), page.channels)
    }

    @Test
    fun `same amount and time from different payment apps stay separate captures`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo)
        engine.ingest(
            CaptureDraft(CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 2850, "", 1_000_000, "", "wx"),
            1_000_000,
        )
        engine.ingest(
            CaptureDraft(CaptureSource.ACCESSIBILITY, CaptureProvider.ALIPAY, Confidence.HIGH, 2850, "", 1_008_000, "", "ali"),
            1_008_000,
        )
        assertEquals(2, repo.items.size)
    }

    @Test
    fun `same amount and time expense and income stay separate captures`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo)
        val expense = engine.ingest(newDraft { copy(confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY, merchant = "") }, 1_000_000)
        val income = engine.ingest(newDraft {
            copy(confidence = Confidence.HIGH, source = CaptureSource.ACCESSIBILITY, merchant = "", direction = CaptureDirection.INCOME)
        }, 1_000_000)
        assertEquals(2, repo.items.size)
        assertEquals(CaptureDirection.EXPENSE, expense.direction)
        assertEquals(CaptureDirection.INCOME, income.direction)
    }

    @Test
    fun `income page and notification of the same payment merge and keep income`() {
        val repo = FakeRepo()
        val engine = CaptureEngine(repo)
        val notification = engine.ingest(
            CaptureDraft(
                CaptureSource.NOTIFICATION, CaptureProvider.WECHAT, Confidence.LOW, 1, "", 1_000_000, "", "notification",
                direction = CaptureDirection.INCOME,
            ),
            1_000_000,
        )
        val page = engine.ingest(
            CaptureDraft(
                CaptureSource.ACCESSIBILITY, CaptureProvider.WECHAT, Confidence.HIGH, 1, "红包", 1_005_000, "T1", "page",
                direction = CaptureDirection.INCOME,
            ),
            1_005_000,
        )
        assertEquals(1, repo.items.size)
        assertEquals(notification.id, page.id)
        assertEquals(Confidence.HIGH, page.confidence)
        assertEquals(Policy.AUTO, page.policy)
        assertEquals(CaptureDirection.INCOME, page.direction)
        assertEquals("红包", page.merchant)
    }
}
