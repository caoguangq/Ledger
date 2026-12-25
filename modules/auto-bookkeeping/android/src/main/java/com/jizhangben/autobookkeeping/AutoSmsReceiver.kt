package com.jizhangben.autobookkeeping

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.telephony.SmsMessage
import android.telephony.Telephony
import com.jizhangben.autobookkeeping.rules.CaptureSource
import com.jizhangben.autobookkeeping.rules.RecentSignatureCache
import com.jizhangben.autobookkeeping.rules.SmsParser

class AutoSmsReceiver : BroadcastReceiver() {
    private val signatures = RecentSignatureCache()

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        if (!AutoBookkeepingPreferences(context).isEnabled(CaptureSource.SMS)) return
        if (context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) return

        val bundle = intent.extras ?: return
        @Suppress("DEPRECATION")
        val pdus = bundle.getSerializable("pdus") as? Array<*> ?: return
        val format = bundle.getString("format")

        var sender = ""
        val body = StringBuilder()
        for (pdu in pdus) {
            val bytes = pdu as? ByteArray ?: continue
            val message = SmsMessage.createFromPdu(bytes, format) ?: continue
            sender = message.displayOriginatingAddress ?: sender
            body.append(message.displayMessageBody ?: "")
        }
        if (body.isEmpty()) return

        val now = System.currentTimeMillis()
        val key = "$sender|$body"
        if (!signatures.shouldProcess(key, now)) return

        val draft = SmsParser.detect(sender, body.toString(), now) ?: return
        AutoCaptureRuntime.ingest(context.applicationContext, draft)
    }
}
