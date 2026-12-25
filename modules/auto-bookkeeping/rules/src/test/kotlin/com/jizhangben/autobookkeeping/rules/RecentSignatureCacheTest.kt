package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecentSignatureCacheTest {
    @Test
    fun `suppresses same key inside window and accepts after window`() {
        val cache = RecentSignatureCache(10_000L)
        assertTrue(cache.shouldProcess("a", 1_000L))
        assertFalse(cache.shouldProcess("a", 5_000L))
        assertFalse(cache.shouldProcess("a", 10_999L))
        assertTrue(cache.shouldProcess("a", 11_000L))
        assertTrue(cache.shouldProcess("b", 5_000L))
    }
}
