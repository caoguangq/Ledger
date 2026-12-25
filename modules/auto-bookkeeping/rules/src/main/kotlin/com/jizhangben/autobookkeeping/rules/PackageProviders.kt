package com.jizhangben.autobookkeeping.rules

object PackageProviders {
    const val WECHAT_PACKAGE = "com.tencent.mm"
    const val ALIPAY_PACKAGE = "com.eg.android.AlipayGphone"
    const val UNIONPAY_PACKAGE = "com.unionpay"

    val accessibilityPackages: Set<CaptureProvider> = setOf(
        CaptureProvider.WECHAT,
        CaptureProvider.ALIPAY,
    )

    val notificationPackages: Set<CaptureProvider> = setOf(
        CaptureProvider.WECHAT,
        CaptureProvider.ALIPAY,
        CaptureProvider.UNIONPAY,
    )

    fun forPackage(packageName: String): CaptureProvider? = when (packageName) {
        WECHAT_PACKAGE -> CaptureProvider.WECHAT
        ALIPAY_PACKAGE -> CaptureProvider.ALIPAY
        UNIONPAY_PACKAGE -> CaptureProvider.UNIONPAY
        else -> null
    }
}
