package com.csp.companion

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.ViewGroup
import android.widget.*

class MainActivity : Activity() {
    private data class AppItem(val label: String, val packageName: String)
    private val apps = mutableListOf<AppItem>()
    private val rows = mutableListOf<String>()
    private lateinit var adapter: ArrayAdapter<String>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(18,18,18,18)
            setBackgroundColor(0xFF101827.toInt())
        }
        root.addView(TextView(this).apply {
            text = "CSP Companion — App Launcher"; textSize = 20f
            setTextColor(0xFFFFFFFF.toInt())
        })
        root.addView(TextView(this).apply {
            text = "ইনস্টল করা অ্যাপ বেছে নিন। Android অনুমতি দিলে পাশাপাশি (split-screen) খুলবে। অ্যাপকে Mises ওয়েবপ্যানেলের ভেতরে এমবেড করা যায় না।"
            textSize = 14f; setTextColor(0xFFD1D5DB.toInt()); setPadding(0,12,0,16)
        })
        root.addView(Button(this).apply { text = "অ্যাপ তালিকা রিফ্রেশ"; setOnClickListener { loadApps() } })
        val list = ListView(this)
        adapter = object : ArrayAdapter<String>(this, android.R.layout.simple_list_item_1, rows) {
            override fun getView(position: Int, convertView: android.view.View?, parent: ViewGroup): android.view.View {
                val view = super.getView(position, convertView, parent) as TextView
                view.setTextColor(0xFFF8FAFC.toInt())
                view.textSize = 16f
                view.setPadding(22, 18, 18, 18)
                view.setBackgroundColor(0xFF172033.toInt())
                return view
            }
        }
        list.adapter = adapter
        list.divider = android.graphics.drawable.ColorDrawable(0xFF334155.toInt())
        list.dividerHeight = 1
        list.setOnItemClickListener { _, _, position, _ ->
            if (position in apps.indices) showLaunchOptions(apps[position])
        }
        root.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1f))
        setContentView(root)
        loadApps()
    }

    @Suppress("DEPRECATION")
    private fun loadApps() {
        apps.clear(); rows.clear()
        val pm = packageManager
        val installed = if (android.os.Build.VERSION.SDK_INT >= 33)
            pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(PackageManager.MATCH_ALL.toLong()))
        else pm.getInstalledApplications(PackageManager.MATCH_ALL)
        installed.forEach { info ->
            if (info.packageName != packageName && pm.getLaunchIntentForPackage(info.packageName) != null) {
                val label = pm.getApplicationLabel(info).toString()
                apps.add(AppItem(label, info.packageName))
            }
        }
        apps.sortBy { it.label.lowercase() }
        apps.forEach { rows.add(it.label + "\n" + it.packageName) }
        adapter.notifyDataSetChanged()
    }

    private fun showLaunchOptions(app: AppItem) {
        AlertDialog.Builder(this).setTitle(app.label)
            .setMessage("অ্যাপটি আলাদা Android window-তে খুলবে। Split-screen সমর্থিত হলে পাশাপাশি দেখাতে পারে।")
            .setPositiveButton("পাশাপাশি খোলার চেষ্টা") { _, _ -> launch(app, true) }
            .setNeutralButton("স্বাভাবিকভাবে খুলুন") { _, _ -> launch(app, false) }
            .setNegativeButton("বাতিল", null).show()
    }

    private fun launch(app: AppItem, adjacent: Boolean) {
        val intent = packageManager.getLaunchIntentForPackage(app.packageName)
        if (intent == null) { Toast.makeText(this, "অ্যাপ চালু করা যাচ্ছে না", Toast.LENGTH_LONG).show(); return }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (adjacent) intent.addFlags(Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
        try { startActivity(intent) }
        catch (_: Exception) {
            Toast.makeText(this, "পাশাপাশি খোলা যায়নি; স্বাভাবিকভাবে খুলছি", Toast.LENGTH_LONG).show()
            try { startActivity(packageManager.getLaunchIntentForPackage(app.packageName)) } catch (_: Exception) {}
        }
    }
}
