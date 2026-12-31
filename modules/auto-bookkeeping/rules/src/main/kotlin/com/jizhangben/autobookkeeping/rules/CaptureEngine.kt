package com.jizhangben.autobookkeeping.rules

import java.util.UUID

interface CaptureRepository {
    fun findCandidates(amountCents: Long, minUpdatedAtMs: Long): List<StoredCapture>
    fun upsert(capture: StoredCapture)
}

class CaptureEngine(
    private val repo: CaptureRepository,
    private val idGenerator: () -> String = { UUID.randomUUID().toString() },
    private val windowMs: Long = 120_000L,
) {
    fun ingest(draft: CaptureDraft, nowMs: Long = draft.occurredAtMs): StoredCapture {
        val candidates = repo.findCandidates(draft.amountCents, nowMs - windowMs)
            .sortedByDescending { it.updatedAtMs }
        val match = candidates.firstOrNull { PaymentMatcher.isSamePayment(it, draft) }
        val result = if (match != null) {
            PaymentMatcher.merge(match, draft, nowMs)
        } else {
            StoredCapture(
                id = idGenerator(),
                source = draft.source,
                channels = setOf(draft.source),
                provider = draft.provider,
                confidence = draft.confidence,
                amountCents = draft.amountCents,
                merchant = draft.merchant,
                occurredAtMs = draft.occurredAtMs,
                externalId = draft.externalId,
                rawText = draft.rawText.take(500),
                createdAtMs = nowMs,
                updatedAtMs = nowMs,
                direction = draft.direction,
            )
        }
        repo.upsert(result)
        return result
    }
}
