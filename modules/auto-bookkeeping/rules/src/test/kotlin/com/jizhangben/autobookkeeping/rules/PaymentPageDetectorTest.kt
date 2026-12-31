package com.jizhangben.autobookkeeping.rules

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.TimeZone

class PaymentPageDetectorTest {
    @Test
    fun `wechat success page extracts amount merchant and id`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "¥28.50", "收款方", "美团", "交易单号 2026122522001400001234567890"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureSource.ACCESSIBILITY, d.source)
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(Confidence.HIGH, d.confidence)
        assertEquals(2850L, d.amountCents)
        assertEquals("美团", d.merchant)
        assertEquals("2026122522001400001234567890", d.externalId)
        assertEquals(1_000_000L, d.occurredAtMs)
    }

    @Test
    fun `alipay success page ignores promotion amount`() {
        val d = PaymentPageDetector.detect(
            "com.eg.android.AlipayGphone",
            listOf("付款成功", "¥128.00", "优惠 ¥10.00", "收款方 天猫超市"),
            false,
            5,
        )!!
        assertEquals(CaptureProvider.ALIPAY, d.provider)
        assertEquals(12800L, d.amountCents)
        assertEquals("天猫超市", d.merchant)
    }

    @Test
    fun `rejects password confirm failed pending refund income editable`() {
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("确认支付", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("输入密码", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付失败", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("待支付", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "已退款", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50"), true, 1))
        assertNull(PaymentPageDetector.detect("com.other.app", listOf("支付成功", "¥28.50"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "¥30.00"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "红包"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("转账失败", "¥28.50"), false, 1))
    }

    @Test
    fun `merchant label with colon and generic merchant fallback`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "实付金额 ¥9.90", "收款方：美团外卖", "订单号", "2026122522001400009999998888"),
            false,
            7,
        )!!
        assertEquals(990L, d.amountCents)
        assertEquals("美团外卖", d.merchant)
        assertEquals("2026122522001400009999998888", d.externalId)

        val generic = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "¥9.90", "收款方", "微信支付"),
            false,
            7,
        )!!
        assertEquals("", generic.merchant)
        assertEquals("", generic.externalId)
    }

    @Test
    fun `alipay bill detail is captured within window and ignored when too old`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val texts = listOf(
                "慧生活798", "支出0.06元", "自动扣款成功", "管理免密支付",
                "慧生活798自助饮水机或热水服务", "支付时间", "2026-12-25 08:47:30",
                "付款方式", "花呗", "支付奖励", "立即领取2积分", "收款方全称",
                "长沙云多啦信息技术有限公司", "交易详情", "慧生活798", "支付成功",
                "管线/饮水机设备(麦北4栋4－3)消费", "智能设备消费", "账单分类", "生活服务",
                "账单详情",
            )
            val paidAtMs = alipayTime(2026, 12, 25, 8, 47, 30)
            val auto = PaymentPageDetector.detect(
                "com.eg.android.AlipayGphone",
                texts,
                false,
                paidAtMs + 60_000L,
            )!!
            assertEquals(6L, auto.amountCents)
            assertEquals("慧生活798", auto.merchant)
            assertEquals(paidAtMs, auto.occurredAtMs)
            assertEquals(Confidence.HIGH, auto.confidence)
            assertEquals(Policy.AUTO, auto.policy)

            val pending = PaymentPageDetector.detect(
                "com.eg.android.AlipayGphone",
                texts,
                false,
                paidAtMs + 60 * 60_000L,
            )!!
            assertEquals(Confidence.LOW, pending.confidence)
            assertEquals(Policy.CONFIRM, pending.policy)

            assertNull(
                PaymentPageDetector.detect(
                    "com.eg.android.AlipayGphone",
                    texts,
                    false,
                    paidAtMs + 8 * 24 * 60 * 60_000L,
                ),
            )
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `alipay bill detail sample from device with pay time on separate line`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val texts = listOf(
                "慧生活798", "支出0.09元", "自动扣款成功", "管理免密支付",
                "慧生活798自助饮水机或热水服务", "支付时间", "2026-12-28 08:47:59", "2026-12-28 08:47:59",
                "付款方式", "花呗", "支付奖励", "立即领取2积分", "收款方全称",
                "长沙云多啦信息技术有限公司", "长沙云多啦信息技术有限公司", "交易详情",
                "062ecfce-d366-40cf-91af-7239c31c9539", "慧生活798", "支付成功",
                "管线/饮水机设备(麦北4栋4－3)消费", "智能设备消费", "更多", "账单管理",
                "2026年度总结来了", "账单分类", "生活服务", "标签", "请选择",
                "开通记账本，自动生成标签统计报告", "计入收支", "开关", "备注", "添加",
                "联系商家", "查看往来记录", "申请商家售后", "往来流水证明", "对此订单有疑问",
                "返回", "账单详情", "全部账单", "全部账单",
            )
            val paidAtMs = alipayTime(2026, 12, 28, 8, 47, 59)
            val detail = PaymentPageDetector.detect(
                "com.eg.android.AlipayGphone",
                texts,
                false,
                paidAtMs + 60_000L,
            )!!
            assertEquals(9L, detail.amountCents)
            assertEquals("慧生活798", detail.merchant)
            assertEquals(paidAtMs, detail.occurredAtMs)
            assertEquals(Confidence.HIGH, detail.confidence)
            assertEquals("", detail.externalId)
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `wechat bill detail ignores datetime and network speed as merchant`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val didi = listOf(
                "滴滴出行", "交易详情", "2026年12月28日 09:21:04", "-13.50", "滴滴出行",
                "当前状态", "支付成功", "支付时间", "2026年12月28日 09:21:04",
                "交易单号", "4500000629202612280900000001",
            )
            val paidAtMs = alipayTime(2026, 12, 28, 9, 21, 4)
            val d = PaymentPageDetector.detect("com.tencent.mm", didi, false, paidAtMs + 30_000L)!!
            assertEquals("滴滴出行", d.merchant)
            assertEquals(1350L, d.amountCents)

            val speed = listOf("支付成功", "KB/S", "0.01", "摇一摇,有优惠", "完成")
            val s = PaymentPageDetector.detect("com.tencent.mm", speed, false, 1000)!!
            assertEquals(1L, s.amountCents)
            assertEquals("", s.merchant)
        } finally {
            TimeZone.setDefault(previous)
        }
    }


    @Test
    fun `wechat success page ignores merchant icon artifact with unbalanced bracket`() {
        val texts = listOf(
            "支付成功", "¥16.28", "收)", "誉道食堂（慧谷店）", "支付方式", "零钱通",
            "交易单号", "4200003264202612254890166031",
        )
        val d = PaymentPageDetector.detect("com.tencent.mm", texts, false, 1000)!!
        assertEquals(1628L, d.amountCents)
        assertEquals("誉道食堂（慧谷店）", d.merchant)
        assertEquals("4200003264202612254890166031", d.externalId)
    }

    @Test
    fun `old bill page with missing labels never falls back to success page`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val paidAt = alipayTime(2026, 12, 20, 10, 0, 0)
            val wechat = listOf("交易详情", "28.50", "支付成功", "支付时间", "2026-12-20 10:00:00")
            assertNull(
                PaymentPageDetector.detect("com.tencent.mm", wechat, false, paidAt + 8 * 24 * 60 * 60_000L),
            )
            val alipay = listOf("交易详情", "支付成功", "支出 28.50 元", "支付时间", "2026-12-20 10:00:00")
            assertNull(
                PaymentPageDetector.detect("com.eg.android.AlipayGphone", alipay, false, paidAt + 8 * 24 * 60 * 60_000L),
            )
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `merchant label matching does not turn order number or remark into merchant`() {
        val texts = listOf(
            "支付成功", "¥28.50", "商户单号", "20261225182547U80491529053127142",
            "交易单号", "450000238202612255890895525", "收款方备注", "二维码收款",
            "可在支持的商户扫码退款",
        )
        val d = PaymentPageDetector.detect("com.tencent.mm", texts, false, 1000)!!
        assertEquals(2850L, d.amountCents)
        assertEquals("", d.merchant)
        assertEquals("450000238202612255890895525", d.externalId)
    }

    private fun alipayTime(year: Int, month: Int, day: Int, hour: Int, minute: Int, second: Int): Long {
        val calendar = java.util.Calendar.getInstance(TimeZone.getTimeZone("Asia/Shanghai"))
        calendar.clear()
        calendar.set(year, month - 1, day, hour, minute, second)
        return calendar.timeInMillis
    }


    @Test
    fun `merchant label recognizes full-name labels and skips placeholder`() {
        val d = PaymentPageDetector.detect(
            "com.eg.android.AlipayGphone",
            listOf("支出0.06元", "交易详情", "慧生活798", "支付成功", "收款方全称", "长沙云多啦信息技术有限公司"),
            false,
            11,
        )!!
        assertEquals(6L, d.amountCents)
        assertEquals("长沙云多啦信息技术有限公司", d.merchant)

        val wechat = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付成功", "¥9.90", "商户全称", "张三餐饮店"),
            false,
            12,
        )!!
        assertEquals("张三餐饮店", wechat.merchant)
    }

    @Test
    fun `ocr spaced success word is normalized and wechat bill status page is rejected`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("支付 成功", "¥ 12.34", "收款方", "美团"),
            false,
            20,
        )!!
        assertEquals(1234L, d.amountCents)
        assertEquals("美团", d.merchant)

        val bill = listOf(
            "cjf1984921497", "-0.01", "当前状态", "支付成功", "支付时间", "2026年12月25日 20:39:27",
            "支付方式", "零钱", "交易单号", "4500000501202612254292213573",
        )
        assertNull(PaymentPageDetector.detect("com.tencent.mm", bill, false, 21))
    }

    @Test
    fun `wechat bill detail samples extract merchant amount status time and order id`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val meituan = listOf(
                "服务", "会员", "交易详情", "美团", "-11.00", "美团",
                "当前状态", "支付成功", "支付时间", "2026年12月25日 18:26:06",
                "商品", "潮味鲜·潮汕猪杂汤粉（长征西店）-美团App-26122511200700001302535757728081",
                "收单机构", "北京钱袋宝支付技术有限公司", "支付方式", "零钱通",
                "交易单号", "450000238202612255890895525",
                "商户单号", "20261225182547U80491529053127142",
                "交易服务", "对订单有疑惑", "发起群收款",
            )
            val d = PaymentPageDetector.detect("com.tencent.mm", meituan, false, 1_798_194_366_000L + 60_000L)!!
            assertEquals(CaptureProvider.WECHAT, d.provider)
            assertEquals(1100L, d.amountCents)
            assertEquals("美团", d.merchant)
            assertEquals("450000238202612255890895525", d.externalId)
            assertEquals(1_798_194_366_000L, d.occurredAtMs)
            assertEquals(Confidence.HIGH, d.confidence)

            val didi = listOf(
                "滴滴出行", "喜欢", "等323万+人喜欢", "小程序", "更多优惠", "服务", "会员", "交易详情",
                "-14.40", "滴滴出行", "当前状态", "支付成功", "支付时间", "2026年12月25日 09:18:47",
                "商品", "特惠快车打车-吴师傅-12月25日行程", "商户全称", "滴滴出行科技有限公司",
                "收单机构", "财付通支付科技有限公司", "支付方式", "零钱通",
                "交易单号", "4500000629202612257289047733", "商户单号", "212_202612254197189901878531",
            )
            val didiDraft = PaymentPageDetector.detect("com.tencent.mm", didi, false, 1_798_161_527_000L + 60_000L)!!
            assertEquals(1440L, didiDraft.amountCents)
            assertEquals("滴滴出行", didiDraft.merchant)
            assertEquals("4500000629202612257289047733", didiDraft.externalId)
            assertEquals(1_798_161_527_000L, didiDraft.occurredAtMs)

            val pdd = listOf(
                "拼多多", "喜欢", "等550万+人喜欢", "小程序", "拼着买才便宜", "服务", "交易详情",
                "-109.90", "先用后付", "当前状态", "支付成功", "支付时间", "2026年12月25日 08:38:36",
                "商品", "先用后付", "收单机构", "财付通支付科技有限公司", "支付方式", "零钱通",
                "交易单号", "4200003304202612255612524436", "查看商家订单",
            )
            val pddDraft = PaymentPageDetector.detect("com.tencent.mm", pdd, false, 1_798_159_116_000L + 60_000L)!!
            assertEquals(10990L, pddDraft.amountCents)
            assertEquals("拼多多", pddDraft.merchant)
            assertEquals("4200003304202612255612524436", pddDraft.externalId)
            assertEquals(1_798_159_116_000L, pddDraft.occurredAtMs)

            val yudao = listOf(
                "全部账单", "誉道食堂（慧谷店）", "-18.13", "当前状态", "支付成功",
                "支付时间", "2026年12月25日 12:04:28", "商品", "誉道食堂（慧谷店）",
                "商户全称", "红谷滩区誉道餐饮慧谷店（个体工商户）", "收单机构", "北京海科融通支付服务有限公司",
                "支付方式", "零钱", "交易单号", "4200003264202612254890166031",
                "商户单号", "可在支持的商户扫码退款",
            )
            val yudaoDraft = PaymentPageDetector.detect("com.tencent.mm", yudao, false, 1_798_171_468_000L + 60_000L)!!
            assertEquals(1813L, yudaoDraft.amountCents)
            assertEquals("誉道食堂（慧谷店）", yudaoDraft.merchant)
            assertEquals("4200003264202612254890166031", yudaoDraft.externalId)
            assertEquals(1_798_171_468_000L, yudaoDraft.occurredAtMs)

            val pending = PaymentPageDetector.detect(
                "com.tencent.mm",
                meituan,
                false,
                1_798_194_366_000L + 60 * 60_000L,
            )!!
            assertEquals(Confidence.LOW, pending.confidence)
            assertEquals(Policy.CONFIRM, pending.policy)
            assertEquals(1100L, pending.amountCents)
            assertEquals("美团", pending.merchant)

            assertNull(
                PaymentPageDetector.detect(
                    "com.tencent.mm",
                    meituan,
                    false,
                    1_798_194_366_000L + 8 * 24 * 60 * 60_000L,
                ),
            )
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `wechat transfer receipt with counterparty received is a valid expense`() {
        val texts = listOf(
            "微信支付凭证", "使用经营账户支付", "¥ 0.01", "收款方", "曹红",
            "交易状态", "支付成功，对方已收款", "查看账单详情", "交易详情",
        )
        val d = PaymentPageDetector.detect("com.tencent.mm", texts, false, 100)!!
        assertEquals(1L, d.amountCents)
        assertEquals("曹红", d.merchant)
        assertEquals(Confidence.HIGH, d.confidence)
    }

    @Test
    fun `wechat pay success page ocr with notification banner and bare amount`() {
        val texts = listOf(
            "12:52", "微信·现在掌", "1个联系人发来1条消息", "35.7", "KB/S",
            "曹红(*红)", "0.01", "摇一摇,有优惠", "完成", "l|92)",
        )
        val d = PaymentPageDetector.detect("com.tencent.mm", texts, false, 1000)!!
        assertEquals(CaptureProvider.WECHAT, d.provider)
        assertEquals(1L, d.amountCents)
        assertEquals("曹红", d.merchant)
        assertEquals(Confidence.HIGH, d.confidence)

        val prepay = listOf("12:52", "付款给个人", "曹红(*红)", "金额", "¥0.01", "添加备注", "付款", "微信支付")
        assertNull(PaymentPageDetector.detect("com.tencent.mm", prepay, false, 1000))
    }

    @Test
    fun `wechat bill detail ocr tolerates missing or em dash minus`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val base = listOf(
                "全部账单", "扫二维码付款-给曹红", "0.01", "当前状态", "支付成功",
                "收款方备注", "二维码收款", "支付方式", "零钱",
                "支付时间", "2026年12月26日 13:49:20",
                "交易单号", "10001073012026122600160426673187",
            )
            val d = PaymentPageDetector.detect("com.tencent.mm", base, false, 1_798_264_160_000L + 60_000L)!!
            assertEquals(1L, d.amountCents)
            assertEquals("曹红", d.merchant)
            assertEquals(1_798_264_160_000L, d.occurredAtMs)
            assertEquals(Confidence.HIGH, d.confidence)

            val emDash = base.toMutableList().also { it[2] = "—0.01" }
            assertEquals(1L, PaymentPageDetector.detect("com.tencent.mm", emDash, false, 1_798_264_160_000L + 60_000L)!!.amountCents)

            val cnMinus = base.toMutableList().also { it[2] = "一 0.01" }
            assertEquals(1L, PaymentPageDetector.detect("com.tencent.mm", cnMinus, false, 1_798_264_160_000L + 60_000L)!!.amountCents)

            val currency = base.toMutableList().also { it[2] = "¥0.01" }
            assertEquals(1L, PaymentPageDetector.detect("com.tencent.mm", currency, false, 1_798_264_160_000L + 60_000L)!!.amountCents)

            val noStatusLabel = base.filterNot { it == "当前状态" }
            assertEquals(1L, PaymentPageDetector.detect("com.tencent.mm", noStatusLabel, false, 1_798_264_160_000L + 60_000L)!!.amountCents)

            val noTimeLabel = base.filterNot { it == "支付时间" }
            val noTime = PaymentPageDetector.detect("com.tencent.mm", noTimeLabel, false, 1_798_264_160_000L + 60_000L)!!
            assertEquals(1_798_264_160_000L, noTime.occurredAtMs)

            val noIdLabel = base.filterNot { it == "交易单号" }
            val noId = PaymentPageDetector.detect("com.tencent.mm", noIdLabel, false, 1_798_264_160_000L + 60_000L)!!
            assertEquals("10001073012026122600160426673187", noId.externalId)
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `wechat receipt page and red packet page are income`() {
        val receipt = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("收款到账", "¥0.01", "已存入零钱", "微信支付"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, receipt.direction)
        assertEquals(CaptureProvider.WECHAT, receipt.provider)
        assertEquals(1L, receipt.amountCents)
        assertEquals(Confidence.HIGH, receipt.confidence)
        assertEquals("", receipt.merchant)

        val redPacket = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("红包", "¥5.20", "已领取", "已存入零钱"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, redPacket.direction)
        assertEquals(520L, redPacket.amountCents)
        assertEquals("红包", redPacket.merchant)
    }

    @Test
    fun `wechat transfer received page extracts payer and id`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("已收钱", "¥200.00", "转账", "来自 李四", "转账单号 10001073012026123100160426673187", "转账成功"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(20000L, d.amountCents)
        assertEquals("李四", d.merchant)
        assertEquals("10001073012026123100160426673187", d.externalId)
        assertEquals(1_000_000L, d.occurredAtMs)
    }

    @Test
    fun `alipay receipt success page is income`() {
        val d = PaymentPageDetector.detect(
            "com.eg.android.AlipayGphone",
            listOf("收款成功", "¥66.00", "付款方 王五"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(CaptureProvider.ALIPAY, d.provider)
        assertEquals(6600L, d.amountCents)
        assertEquals("王五", d.merchant)
    }

    @Test
    fun `income bill detail uses receipt time window`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val texts = listOf("账单详情", "已收款", "收款时间", "2026-12-31 09:00:00", "¥0.01", "付款方 王五")
            val nowMs = alipayTime(2026, 12, 31, 9, 10, 0)
            val fresh = PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, nowMs)!!
            assertEquals(CaptureDirection.INCOME, fresh.direction)
            assertEquals(Confidence.HIGH, fresh.confidence)
            assertEquals(alipayTime(2026, 12, 31, 9, 0, 0), fresh.occurredAtMs)

            val twoDays = PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, alipayTime(2027, 1, 2, 9, 0, 0))!!
            assertEquals(Confidence.LOW, twoDays.confidence)
            assertNull(PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, alipayTime(2027, 1, 8, 9, 0, 0)))
        } finally {
            TimeZone.setDefault(previous)
        }
    }

    @Test
    fun `rejects income marketing refund and expense pages`() {
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("红包", "¥5.00", "恭喜发财", "待领取红包"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("收款到账", "¥28.50", "退款"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("微信红包", "¥5.00"), false, 1))
        assertNull(PaymentPageDetector.detect("com.tencent.mm", listOf("当前状态", "已收款", "¥28.50"), false, 1))
        assertEquals(
            CaptureDirection.EXPENSE,
            PaymentPageDetector.detect("com.eg.android.AlipayGphone", listOf("支付成功", "¥28.50", "已收款"), false, 1)!!.direction,
        )
        assertEquals(
            CaptureDirection.EXPENSE,
            PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "¥28.50", "收款方", "美团"), false, 1)!!.direction,
        )
        assertEquals(
            CaptureDirection.EXPENSE,
            PaymentPageDetector.detect("com.tencent.mm", listOf("支付成功", "对方已收款", "¥0.01"), false, 1)!!.direction,
        )
    }

    @Test
    fun `income pages with transaction success word stay income`() {
        val received = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("已收钱", "¥200.00", "交易成功"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, received.direction)
        assertEquals(20000L, received.amountCents)

        val redPacket = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("已存入零钱", "交易成功", "红包", "¥5.20"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, redPacket.direction)
        assertEquals(520L, redPacket.amountCents)

        val payment = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("交易成功", "¥28.50", "收款方", "美团"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.EXPENSE, payment.direction)
        assertEquals(2850L, payment.amountCents)
    }

    @Test
    fun `alipay transfer received page is income`() {
        val d = PaymentPageDetector.detect(
            "com.eg.android.AlipayGphone",
            listOf("收到转账", "¥200.00", "付款方 王五"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(20000L, d.amountCents)
        assertEquals("王五", d.merchant)
    }

    @Test
    fun `wechat red packet cue without income words is income`() {
        val d = PaymentPageDetector.detect(
            "com.tencent.mm",
            listOf("红包", "¥5.20", "已领取"),
            false,
            1_000_000,
        )!!
        assertEquals(CaptureDirection.INCOME, d.direction)
        assertEquals(520L, d.amountCents)
        assertEquals("红包", d.merchant)
    }

    @Test
    fun `income bill detail with ocr spaced word keeps receipt time window`() {
        val previous = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
        try {
            val texts = listOf("账单详情", "已 收 款", "收款时间", "2026-12-31 09:00:00", "¥0.01", "付款方 王五")
            val nowMs = alipayTime(2026, 12, 31, 9, 10, 0)
            val fresh = PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, nowMs)!!
            assertEquals(CaptureDirection.INCOME, fresh.direction)
            assertEquals(Confidence.HIGH, fresh.confidence)
            assertEquals(alipayTime(2026, 12, 31, 9, 0, 0), fresh.occurredAtMs)
            assertNull(PaymentPageDetector.detect("com.eg.android.AlipayGphone", texts, false, alipayTime(2027, 1, 8, 9, 0, 0)))
        } finally {
            TimeZone.setDefault(previous)
        }
    }
}
