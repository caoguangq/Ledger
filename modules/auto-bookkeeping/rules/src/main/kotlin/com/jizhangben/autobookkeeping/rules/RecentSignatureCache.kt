package com.jizhangben.autobookkeeping.rules

class RecentSignatureCache(private val windowMs: Long = 10_000L) {
    private val lastAccepted = HashMap<String, Long>()

    fun shouldProcess(key: String, nowMs: Long): Boolean {
        val last = lastAccepted[key]
        if (last != null && nowMs - last < windowMs) return false
        lastAccepted[key] = nowMs
        if (lastAccepted.size > 50) {
            val iterator = lastAccepted.entries.iterator()
            while (iterator.hasNext()) {
                val entry = iterator.next()
                if (entry.value < nowMs - windowMs) iterator.remove()
            }
            while (lastAccepted.size > 50) {
                val oldest = lastAccepted.entries.minByOrNull { it.value } ?: break
                lastAccepted.remove(oldest.key)
            }
        }
        return true
    }
}
