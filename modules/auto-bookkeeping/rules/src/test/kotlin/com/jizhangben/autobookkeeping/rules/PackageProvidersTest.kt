package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PackageProvidersTest {
    @Test
    fun `maps supported packages to providers`() {
        assertEquals(CaptureProvider.WECHAT, PackageProviders.forPackage("com.tencent.mm"))
        assertEquals(CaptureProvider.ALIPAY, PackageProviders.forPackage("com.eg.android.AlipayGphone"))
        assertEquals(CaptureProvider.UNIONPAY, PackageProviders.forPackage("com.unionpay"))
        assertNull(PackageProviders.forPackage("com.other.app"))
    }

    @Test
    fun `channel package lists`() {
        assertEquals(
            setOf(CaptureProvider.WECHAT, CaptureProvider.ALIPAY),
            PackageProviders.accessibilityPackages,
        )
        assertEquals(
            setOf(CaptureProvider.WECHAT, CaptureProvider.ALIPAY, CaptureProvider.UNIONPAY),
            PackageProviders.notificationPackages,
        )
    }
}
