package io.github.espitman.andoweb

import android.os.*
import android.util.Base64
import org.json.JSONObject
import java.io.*
import java.net.*
import java.security.*
import java.security.spec.X509EncodedKeySpec
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

class Updates(private val app:MainActivity, private val engine:Int) {
    private val base="https://github.com/espitman/andoWeb/releases/"
    private val prefs=app.getSharedPreferences("updates",0)
    private val root=File(app.filesDir,"web").apply{mkdirs()}
    private val zip=File(root,"update.zip")
    private val main=Handler(Looper.getMainLooper())
    private val executor=Executors.newSingleThreadExecutor()
    private val bundled = BuildConfig.WEB_VERSION
    private var current = prefs.getString("active", null)?.takeIf {
        version(it) > version(bundled) && File(root,"$it/index.html").isFile
    } ?: bundled
    @Volatile var directory:File?=if(current==bundled)null else File(root,current)
        private set
    private var manifest:JSONObject?=null
    private var required=false
    private var ready=false
    private var busy=false
    private var dismissed: String? = null
    private val schedule = PollSchedule()
    private var visible = false
    private var checking = false
    private var manualCheck = false
    private val poll = Runnable { checkManifest(false) }

    fun setVisible(value: Boolean) {
        visible = value
        schedulePoll()
    }

    private fun schedulePoll() {
        main.removeCallbacks(poll)
        if (visible && ready && !busy && !closed && manifest == null) {
            main.postDelayed(poll, schedule.delay(SystemClock.elapsedRealtime()))
        }
    }

    private fun fetchManifest(): JSONObject {
        // The latest release redirect can be cached independently of its asset.
        val c = connection(base+"latest/download/manifest.json?check="+System.currentTimeMillis())
        try {
            c.setRequestProperty("Cache-Control", "no-cache")
            val status = c.responseCode
            if (status != 200) throw IOException("Manifest HTTP $status")
            return c.inputStream.bufferedReader().use { verify(JSONObject(it.readText())) }.also {
                android.util.Log.i("CineTrackOTA", "Verified release ${it.getString("version")}, installed $current")
            }
        } finally {
            c.disconnect()
        }
    }

    private fun checkManifest(manual: Boolean) {
        if (closed || !ready || (!manual && (!visible || manifest != null))) return
        if (manual) {
            manualCheck = true
            emit("checking","Checking for updates…")
        }
        if (checking || busy) return
        main.removeCallbacks(poll)
        checking = true
        schedule.started(SystemClock.elapsedRealtime())
        task("check") {
            val result = runCatching { fetchManifest() }
            main.post {
                checking = false
                busy = false
                val requested = manualCheck
                manualCheck = false
                if (closed) return@post
                schedule.finished(SystemClock.elapsedRealtime(), result.isSuccess)
                val m = result.getOrNull()
                val failure = result.exceptionOrNull()
                if (failure != null) {
                    android.util.Log.w("CineTrackOTA", "Manifest check failed: ${failure.javaClass.simpleName}, retry in ${schedule.delay(SystemClock.elapsedRealtime())} ms")
                }
                if (!canceled) {
                    if (m != null && version(m.getString("version")) > version(current)) {
                        val forced = m.getBoolean("forceUpdate") || version(current)<version(m.getString("minSupportedVersion"))
                        if (requested || forced || dismissed != m.getString("version")) present(m)
                    } else if (requested) {
                        if (required || failure != null) emit("error","Could not check for updates.")
                        else emit("info","You’re up to date.")
                    }
                }
                schedulePoll()
            }
        }
    }
    private var epoch=0
    @Volatile private var canceled=false
    @Volatile private var closed=false
    private var retry="check"
    private fun emit(state:String,message:String="Update available",percent:Int=0){
        val m=manifest
        app.notifyWeb(JSONObject().put("state",state).put("message",message).put("required",required)
            .put("version",m?.optString("version")).put("percent",percent).put("size",m?.optLong("size"))
            .put("notes",m?.optJSONArray("changelog")?.joinLines()))
    }
    private fun org.json.JSONArray.joinLines()=(0 until length()).joinToString("\n"){getString(it)}
    fun watch(){
        val id=++epoch
        if(directory==null)return
        main.postDelayed({
            if(id==epoch&&!ready&&!closed){
                val old=prefs.getString("active",bundled)!!
                directory=if(old==current||old==bundled)null else File(root,old)
                current=directory?.name?:bundled
                prefs.edit().putString("active",current).commit()
                busy=false
                app.load()
            }
        },15000)
    }
    private fun task(action:String,work:()->Unit){
        busy=true
        retry=action
        canceled=false
        executor.execute {
            try{work()}catch(e:Exception){
                main.post{
                    busy=false
                    schedulePoll()
                    if(!closed&&!canceled)emit("error","Update failed. Check your connection and storage.")
                }
            }
        }
    }
    fun handle(action:String){
        if(closed)return
        if(action=="ready"&&!ready){
            ready=true
            busy=false
            prefs.edit().putString("active",current).commit()
            executor.execute { root.listFiles()?.filter{it.isDirectory&&it.name!=current}?.forEach{it.deleteRecursively()} }
            prefs.getString("required",null)?.let{
                runCatching{verify(JSONObject(it))}.getOrNull()?.let{m->
                    if(version(m.getString("version"))>version(current))present(m)
                    else prefs.edit().remove("required").apply()
                }
            }
            if(!required)handle("online")
            return
        }
        if(!ready)return
        if(action=="later"&&!required){
            manifest?.let { dismissed=it.getString("version") }
            manifest=null
            canceled=true
            emit("idle")
            schedulePoll()
            return
        }
        if (checking && action=="check") { checkManifest(true); return }
        if(busy)return
        when(action){
            "retry"->handle(retry)
            "online","check"->checkManifest(action=="check")
            "download","install"->{
                val m=manifest?:return
                if(!compatible(m))return
                task("download"){
                    if(action=="download"){
                        if(!valid(m))download(m)
                        if(!canceled){emit("verifying","Verifying update…");check(valid(m))}
                        main.post{busy=false;schedulePoll();if(!canceled&&!closed)emit("ready","Ready to install")}
                    }else{
                        emit("installing","Installing update…")
                        check(valid(m))
                        val dir=extract(m.getString("version"))
                        main.post{
                            if(!closed){
                                ready=false
                                directory=dir
                                current=dir.name
                                manifest=null
                                required=false
                                zip.delete()
                                app.load()
                            }
                        }
                    }
                }
            }
        }
    }
    private fun compatible(m:JSONObject)=engine>=m.getInt("minWebViewVersion")&&version(m.getString("minNativeVersion"))<=version(BuildConfig.VERSION_NAME)
    private fun present(m:JSONObject){
        manifest=m
        required=m.getBoolean("forceUpdate")||version(current)<version(m.getString("minSupportedVersion"))
        prefs.edit().putString("required",if(required)m.toString() else null).commit()
        retry="check"
        if(!compatible(m))emit("error","Update Android System WebView or CineTrack first.")
        else if(zip.length()==m.getLong("size"))handle("download")
        else emit("available")
    }
    private fun version(v:String):Long{
        require(v.matches(Regex("[0-9]{1,6}([.][0-9]{1,6}){2}")))
        return v.split('.').fold(0L){n,i->n*1000000+i.toLong()}
    }
    private fun verify(m:JSONObject):JSONObject {
        val v=m.getString("version")
        require(version(m.getString("minSupportedVersion"))<=version(v))
        m.getBoolean("forceUpdate")
        m.getInt("minWebViewVersion")
        version(m.getString("minNativeVersion"))
        require(m.getString("url")==base+"download/v$v/bundle.zip")
        require(m.getLong("size") in 1..33554432L)
        val fields=listOf("version","minSupportedVersion","forceUpdate","minNativeVersion","minWebViewVersion","size","url","sha256")
        val bytes=(fields.map{m.get(it).toString()}+m.getJSONArray("changelog").joinLines()).joinToString("\n").toByteArray()
        val key=app.resources.openRawResource(R.raw.ota).use{it.readBytes()}
        val verifier=Signature.getInstance("SHA256withRSA")
        verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(key)))
        verifier.update(bytes)
        require(verifier.verify(Base64.decode(m.getString("signature"),Base64.DEFAULT)))
        return m
    }
    private fun connection(url:String)=(URL(url).openConnection() as HttpURLConnection).apply{
        connectTimeout=10000;readTimeout=20000;useCaches=false
    }
    private fun valid(m:JSONObject):Boolean{
        if(zip.length()!=m.getLong("size"))return false
        val digest=MessageDigest.getInstance("SHA-256").digest(zip.readBytes())
        return digest.joinToString(""){"%02x".format(it)}==m.getString("sha256")
    }
    private fun download(m:JSONObject){
        val size=m.getLong("size")
        require(root.usableSpace>size+67108864)
        emit("downloading","Downloading…")
        connection(m.getString("url")).inputStream.use{input->
            zip.outputStream().use{out->
                val buf=ByteArray(32768)
                var count=0L
                while(!canceled){
                    val n=input.read(buf)
                    if(n<0)break
                    count+=n
                    require(count<=size)
                    out.write(buf,0,n)
                    if(!canceled)emit("downloading","Downloading…",(100*count/size).toInt())
                }
            }
        }
    }
    private fun extract(v:String):File{
        val dest=File(root,v)
        dest.deleteRecursively()
        check(dest.mkdirs())
        ZipInputStream(zip.inputStream().buffered()).use{input->
            var total=0L
            val buf=ByteArray(32768)
            while(true){
                val entry=input.nextEntry?:break
                val out=File(dest,entry.name)
                require(out.canonicalPath.startsWith(dest.canonicalPath+"/"))
                if(entry.isDirectory)continue
                out.parentFile!!.mkdirs()
                out.outputStream().use{stream->
                    while(true){
                        val n=input.read(buf)
                        if(n<0)break
                        total+=n
                        require(total<=67108864&&!closed)
                        stream.write(buf,0,n)
                    }
                }
            }
        }
        require(File(dest,"index.html").isFile)
        return dest
    }
    fun close(){closed=true;canceled=true;main.removeCallbacksAndMessages(null);executor.shutdownNow()}
}
