package io.github.espitman.andoweb

import android.app.Activity
import android.os.Bundle
import android.webkit.*
import android.widget.*
import android.view.*
import android.graphics.Color
import android.net.*
import java.io.*
import org.json.JSONObject

class MainActivity : Activity() {
    private val origin = "https://appassets.androidplatform.net/"
    private val summaries by lazy {
        MovieSummaries(this) { result ->
            runOnUiThread { web?.evaluateJavascript("window.onSummary?.($result)", null) }
        }
    }
    private var web: WebView? = null
    @Volatile private var statusInset = 0
    private var updater: Updates? = null
    private var network: ConnectivityManager.NetworkCallback? = null
    @Suppress("DEPRECATION")
    private fun applyTheme(light:Boolean) {
        val color=Color.parseColor(if(light) "#f6f7f8" else "#0c0e12")
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(color))
        window.decorView.setBackgroundColor(color)
        window.statusBarColor=Color.TRANSPARENT
        window.navigationBarColor=color
        web?.setBackgroundColor(color)
        if(android.os.Build.VERSION.SDK_INT>=29){
            window.isStatusBarContrastEnforced=false
            window.isNavigationBarContrastEnforced=false
        }
        val flags=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        val decor=window.decorView
        decor.systemUiVisibility=if(light)decor.systemUiVisibility or flags else decor.systemUiVisibility and flags.inv()
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val launch=LaunchView(this)
        if(android.os.Build.VERSION.SDK_INT>=31)splashScreen.setOnExitAnimationListener {
            it.remove()
            launch.postOnAnimation{launch.begin()}
        }
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
        applyTheme(false)
        window.decorView.setOnApplyWindowInsetsListener { view, i ->
            val top = maxOf(i.systemWindowInsetTop, if (android.os.Build.VERSION.SDK_INT >= 28) i.displayCutout?.safeInsetTop ?: 0 else 0)
            if (top != statusInset) {
                statusInset = top
                web?.evaluateJavascript("window.updateStatusInset?.($top)", null)
            }
            view.setPadding(i.systemWindowInsetLeft, 0, i.systemWindowInsetRight, i.systemWindowInsetBottom)
            i.consumeSystemWindowInsets()
        }
        val version = WebView.getCurrentWebViewPackage()?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0
        if(version < 120) {
            val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(48,48,48,48) }
            box.addView(TextView(this).apply { text="CineTrack needs Android System WebView 120 or newer. Enable or update WebView or Chrome, then try again."; textSize=18f })
            box.addView(Button(this).apply { text="Try again"; setOnClickListener { recreate() } })
            setContentView(box)
            return
        }
        val updates = Updates(this,version)
        updater=updates
        val w=WebView(this)
        web=w
        w.setBackgroundColor(Color.parseColor("#0c0e12"))
        w.settings.apply {
            javaScriptEnabled=true
            domStorageEnabled=true
            allowFileAccess=false
            allowContentAccess=false
            mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode=WebSettings.LOAD_DEFAULT
        }
        w.webViewClient=object:WebViewClient(){
            override fun shouldOverrideUrlLoading(v:WebView,r:WebResourceRequest)=true
            override fun shouldInterceptRequest(v:WebView,r:WebResourceRequest):WebResourceResponse? {
                val url=r.url.toString()
                if(url.startsWith("https://andoweb-media.sibitv-tmdb-gateway.workers.dev/"))return null
                val path=r.url.path.orEmpty().removePrefix("/")
                val mime=when(path.substringAfterLast('.')){
                    "html"->"text/html"
                    "js"->"application/javascript"
                    "css"->"text/css"
                    "svg"->"image/svg+xml"
                    "woff2"->"font/woff2"
                    else->"application/octet-stream"
                }
                val input=runCatching {
                    require(url.startsWith(origin)&&path.matches(Regex("[a-zA-Z0-9_./-]+"))&&!path.contains("..")&&!path.startsWith("/"))
                    updates.directory?.let{File(it,path).inputStream()} ?: assets.open("www/$path")
                }.getOrNull()
                return WebResourceResponse(mime,"UTF-8",if(input==null)404 else 200,if(input==null)"Missing" else "OK",
                    mapOf("Cache-Control" to "no-store","Content-Security-Policy" to "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://andoweb-media.sibitv-tmdb-gateway.workers.dev; connect-src https://andoweb-media.sibitv-tmdb-gateway.workers.dev; frame-src 'none'; object-src 'none'"),input)
            }
        }
        val layers=FrameLayout(this).apply { addView(w);addView(launch) }
        w.addJavascriptInterface(object {
            @JavascriptInterface fun summary(json: String) {
                if (json.length <= 16000) runOnUiThread {
                    if (web != null) summaries.request(json)
                }
            }
            @JavascriptInterface fun topInset(): Int = statusInset
            @JavascriptInterface fun send(action:String){runOnUiThread { if(web!=null) when(action){
                "haptic:hold" -> feedback(w, true)
                "haptic:tick" -> feedback(w, false)
                "light","dark" -> applyTheme(action=="light")
                "ready" -> {
                    updates.handle(action)
                    w.postVisualStateCallback(1L,object:WebView.VisualStateCallback(){
                        override fun onComplete(requestId:Long){launch.contentReady()}
                    })
                }
                else -> updates.handle(action)
            } }}
        },"Android")
        setContentView(layers)
        layers.postDelayed({
            if(launch.parent!=null&&!isDestroyed){
                val retry=Button(this).apply{
                    text="Unable to start CineTrack. Tap to retry."
                    setOnClickListener{recreate()}
                }
                layers.addView(retry,FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM))
            }
        },18000)
        load()
        val cm=getSystemService(ConnectivityManager::class.java)
        network=object:ConnectivityManager.NetworkCallback(){
            override fun onAvailable(n:Network){runOnUiThread{if(web!=null)updates.handle("online")}}
        }.also{cm.registerDefaultNetworkCallback(it)}
    }
    private fun feedback(view: View, hold: Boolean) {
        if (!view.hasWindowFocus() || !view.isHapticFeedbackEnabled) return
        val effect = when {
            hold -> HapticFeedbackConstants.LONG_PRESS
            android.os.Build.VERSION.SDK_INT >= 27 -> HapticFeedbackConstants.KEYBOARD_TAP
            else -> HapticFeedbackConstants.VIRTUAL_KEY
        }
        val accepted = view.performHapticFeedback(effect)
        android.util.Log.d("CineTrackHaptics", "effect=$effect accepted=$accepted")
    }
    fun load(){web?.loadUrl(origin+"index.html");updater?.watch()}
    fun notifyWeb(json:JSONObject){runOnUiThread{web?.evaluateJavascript("window.onUpdate?.($json)",null)}}
    override fun onBackPressed(){
        val w=web ?: return finish()
        w.evaluateJavascript("window.goBack?.()"){if(it!="true")finish()}
    }
    override fun onStart() {
        super.onStart()
        updater?.setVisible(true)
    }
    override fun onStop() {
        updater?.setVisible(false)
        super.onStop()
    }
    override fun onDestroy(){
        network?.let{getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it)}
        summaries.close()
        updater?.close()
        web?.destroy()
        web=null
        super.onDestroy()
    }
}
