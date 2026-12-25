package com.jizhangben.autobookkeeping.rules

enum class CaptureSource(val wire: String) {
    ACCESSIBILITY("accessibility"),
    NOTIFICATION("notification"),
    SMS("sms"),
}

enum class CaptureProvider(val wire: String) {
    WECHAT("wechat"),
    ALIPAY("alipay"),
    UNIONPAY("unionpay"),
    BANK("bank"),
    OTHER("other"),
}

enum class Confidence(val wire: String) {
    HIGH("high"),
    LOW("low"),
}

enum class Policy(val wire: String) {
    AUTO("auto"),
    CONFIRM("confirm"),
}

data class CaptureDraft(
    val source: CaptureSource,
    val provider: CaptureProvider,
    val confidence: Confidence,
    val amountCents: Long,
    val merchant: String = "",
    val occurredAtMs: Long,
    val externalId: String = "",
    val rawText: String = "",
) {
    val policy: Policy
        get() = if (confidence == Confidence.HIGH) Policy.AUTO else Policy.CONFIRM
}

data class StoredCapture(
    val id: String,
    val source: CaptureSource,
    val channels: Set<CaptureSource>,
    val provider: CaptureProvider,
    val confidence: Confidence,
    val amountCents: Long,
    val merchant: String,
    val occurredAtMs: Long,
    val externalId: String,
    val rawText: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
) {
    val policy: Policy
        get() = if (confidence == Confidence.HIGH) Policy.AUTO else Policy.CONFIRM
}
