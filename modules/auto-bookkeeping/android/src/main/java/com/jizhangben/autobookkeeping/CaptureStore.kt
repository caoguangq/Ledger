package com.jizhangben.autobookkeeping

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.jizhangben.autobookkeeping.rules.CaptureDirection
import com.jizhangben.autobookkeeping.rules.CaptureProvider
import com.jizhangben.autobookkeeping.rules.CaptureRepository
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.Confidence
import com.jizhangben.autobookkeeping.rules.StoredCapture

class CaptureStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION),
    CaptureRepository {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(CREATE_TABLE)
        db.execSQL(CREATE_INDEX_CANDIDATES)
        db.execSQL(CREATE_INDEX_CREATED)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL(CREATE_INDEX_CANDIDATES)
            db.execSQL(CREATE_INDEX_CREATED)
        }
        if (oldVersion < 3) {
            db.execSQL("ALTER TABLE captures ADD COLUMN direction TEXT NOT NULL DEFAULT 'expense'")
        }
    }

    override fun findCandidates(
        amountCents: Long,
        minUpdatedAtMs: Long,
    ): List<StoredCapture> {
        // 按金额取候选，由 CaptureEngine 用 PaymentMatcher 判断 provider 是否兼容（银行短信可与任意渠道合并）。
        val rows = mutableListOf<StoredCapture>()
        readableDatabase.query(
            TABLE,
            null,
            "amount_cents = ? AND updated_at_ms >= ?",
            arrayOf(amountCents.toString(), minUpdatedAtMs.toString()),
            null,
            null,
            "updated_at_ms DESC",
        ).use { cursor ->
            while (cursor.moveToNext()) rows.add(cursor.toCapture())
        }
        return rows
    }

    override fun upsert(capture: StoredCapture) {
        val values = ContentValues().apply {
            put("id", capture.id)
            put("source", capture.source.wire)
            put("channels", capture.channels.joinToString(",") { it.wire })
            put("provider", capture.provider.wire)
            put("confidence", capture.confidence.wire)
            put("amount_cents", capture.amountCents)
            put("merchant", capture.merchant)
            put("occurred_at_ms", capture.occurredAtMs)
            put("external_id", capture.externalId)
            put("raw_text", capture.rawText)
            put("created_at_ms", capture.createdAtMs)
            put("updated_at_ms", capture.updatedAtMs)
            put("direction", capture.direction.wire)
        }
        writableDatabase.insertWithOnConflict(TABLE, null, values, SQLiteDatabase.CONFLICT_REPLACE)
        prune(writableDatabase, System.currentTimeMillis())
    }

    fun recent(nowMs: Long): List<StoredCapture> {
        val rows = mutableListOf<StoredCapture>()
        readableDatabase.query(
            TABLE,
            null,
            "created_at_ms >= ?",
            arrayOf((nowMs - RETENTION_MS).toString()),
            null,
            null,
            "created_at_ms DESC",
            LIMIT.toString(),
        ).use { cursor ->
            while (cursor.moveToNext()) rows.add(cursor.toCapture())
        }
        return rows
    }

    fun clear() {
        writableDatabase.delete(TABLE, null, null)
    }

    private fun prune(db: SQLiteDatabase, nowMs: Long) {
        db.delete(TABLE, "created_at_ms < ?", arrayOf((nowMs - RETENTION_MS).toString()))
        db.execSQL(
            "DELETE FROM $TABLE WHERE id NOT IN (SELECT id FROM $TABLE ORDER BY created_at_ms DESC LIMIT $LIMIT)",
        )
    }

    private fun Cursor.toCapture(): StoredCapture {
        val source = CaptureSource.values().firstOrNull { it.wire == getString(getColumnIndexOrThrow("source")) }
            ?: CaptureSource.NOTIFICATION
        val provider = CaptureProvider.values().firstOrNull { it.wire == getString(getColumnIndexOrThrow("provider")) }
            ?: CaptureProvider.OTHER
        val confidence = Confidence.values().firstOrNull { it.wire == getString(getColumnIndexOrThrow("confidence")) }
            ?: Confidence.LOW
        val channelsRaw = getString(getColumnIndexOrThrow("channels"))
        val direction = CaptureDirection.values()
            .firstOrNull { it.wire == getString(getColumnIndexOrThrow("direction")) }
            ?: CaptureDirection.EXPENSE
        val channels = channelsRaw.split(',')
            .mapNotNull { wire -> CaptureSource.values().firstOrNull { it.wire == wire.trim() } }
            .toSet()
        return StoredCapture(
            id = getString(getColumnIndexOrThrow("id")),
            source = source,
            channels = channels.ifEmpty { setOf(source) },
            provider = provider,
            confidence = confidence,
            amountCents = getLong(getColumnIndexOrThrow("amount_cents")),
            merchant = getString(getColumnIndexOrThrow("merchant")),
            occurredAtMs = getLong(getColumnIndexOrThrow("occurred_at_ms")),
            externalId = getString(getColumnIndexOrThrow("external_id")),
            rawText = getString(getColumnIndexOrThrow("raw_text")),
            createdAtMs = getLong(getColumnIndexOrThrow("created_at_ms")),
            updatedAtMs = getLong(getColumnIndexOrThrow("updated_at_ms")),
            direction = direction,
        )
    }

    companion object {
        const val DB_NAME = "auto_capture.db"
        const val DB_VERSION = 3
        private const val TABLE = "captures"
        private const val LIMIT = 500
        private const val RETENTION_MS = 30L * 24 * 60 * 60 * 1000
        private const val CREATE_TABLE = """
            CREATE TABLE IF NOT EXISTS captures (
              id TEXT PRIMARY KEY,
              source TEXT NOT NULL,
              channels TEXT NOT NULL,
              provider TEXT NOT NULL,
              confidence TEXT NOT NULL,
              amount_cents INTEGER NOT NULL,
              merchant TEXT NOT NULL,
              occurred_at_ms INTEGER NOT NULL,
              external_id TEXT NOT NULL,
              raw_text TEXT NOT NULL,
              created_at_ms INTEGER NOT NULL,
              updated_at_ms INTEGER NOT NULL,
              direction TEXT NOT NULL DEFAULT 'expense'
            )
        """
        private const val CREATE_INDEX_CANDIDATES =
            "CREATE INDEX IF NOT EXISTS idx_captures_candidates ON captures(provider, amount_cents, updated_at_ms)"
        private const val CREATE_INDEX_CREATED =
            "CREATE INDEX IF NOT EXISTS idx_captures_created ON captures(created_at_ms)"
    }
}
