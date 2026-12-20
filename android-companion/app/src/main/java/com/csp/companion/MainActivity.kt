package com.csp.companion

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.*
import android.graphics.Color

class MainActivity : Activity() {
    private data class AppItem(val label: String, val packageName: String)
    private val apps = mutableListOf<AppItem>()
    private lateinit var list: LinearLayout
    private lateinit var count: TextView

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(16, 24, 39)
        window.navigationBarColor = Color.rgb(16, 24, 39)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(28), dp(16), dp(12))
            setBackgroundColor(Color.rgb(16, 24, 39))
        }
        root.addView(TextView(this).apply {
            text = "CSP Companion — অ্যাপ চালু করুন"
            textSize = 20f; setTextColor(Color.WHITE)
        })
        root.addView(TextView(this).apply {
            text = "নিচের তালিকা থেকে অ্যাপ বেছে নিয়ে ‘খুলুন’ অথবা ‘পাশাপাশি খুলুন’ চাপুন। এটি Android অ্যাপ চালু করে; Mises-এর বট-প্যানেলের ভেতরে অ্যাপ যোগ/এমবেড করে না।"
            textSize = 14f; setTextColor(0xFFD1D5DB.toInt()); setPadding(0, dp(10), 0, dp(12))
        })
        val refresh = Button(this).apply {
            text = "অ্যাপ তালিকা রিফ্রেশ"
            setOnClickListener { loadApps() }
        }
        root.addView(refresh, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        count = TextView(this).apply {
            textSize = 13f; setTextColor(0xFFCBD5E1.toInt()); setPadding(0, dp(10), 0, dp(8))
        }
        root.addView(count)
        val scroll = ScrollView(this)
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        setContentView(root)
        loadApps()
    }

    @Suppress("DEPRECATION")
    private fun loadApps() {
        apps.clear()
        val pm = packageManager
        val installed = if (android.os.Build.VERSION.SDK_INT >= 33)
            pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(PackageManager.MATCH_ALL.toLong()))
        else pm.getInstalledApplications(PackageManager.MATCH_ALL)
        installed.forEach { info ->
            if (info.packageName != packageName && pm.getLaunchIntentForPackage(info.packageName) != null) {
                apps.add(AppItem(pm.getApplicationLabel(info).toString(), info.packageName))
            }
        }
        apps.sortBy { it.label.lowercase() }
        list.removeAllViews()
        count.text = "পাওয়া গেছে: ${apps.size}টি চালু করা যায় এমন অ্যাপ"
        apps.forEach { app ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(12), dp(10), dp(12), dp(10))
                setBackgroundColor(0xFF1E293B.toInt())
            }
            card.addView(TextView(this).apply {
                text = app.label
                textSize = 17f; setTextColor(Color.WHITE)
            })
            card.addView(TextView(this).apply {
                text = app.packageName
                textSize = 11f; setTextColor(0xFFCBD5E1.toInt())
            })
            val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            actions.addView(Button(this).apply {
                text = "খুলুন"
                setOnClickListener { launch(app, false) }
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            actions.addView(Button(this).apply {
                text = "পাশাপাশি খুলুন"
                setOnClickListener { launch(app, true) }
            }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            card.addView(actions)
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            lp.bottomMargin = dp(8)
            list.addView(card, lp)
        }
    }

    private fun launch(app: AppItem, adjacent: Boolean) {
        val intent = packageManager.getLaunchIntentForPackage(app.packageName)
        if (intent == null) {
            Toast.makeText(this, "অ্যাপ চালু করা যাচ্ছে না", Toast.LENGTH_LONG).show()
            return
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (adjacent) intent.addFlags(Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
        try { startActivity(intent) }
        catch (_: Exception) {
            Toast.makeText(this, "Split-screen চালু হয়নি। স্বাভাবিকভাবে খুলছি।", Toast.LENGTH_LONG).show()
            try { startActivity(packageManager.getLaunchIntentForPackage(app.packageName)) } catch (_: Exception) {}
        }
    }
}
