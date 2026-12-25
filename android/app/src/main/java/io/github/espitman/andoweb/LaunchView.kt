package io.github.espitman.andoweb

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.*
import android.view.View
import android.view.animation.PathInterpolator

class LaunchView(context: Context): View(context) {
    private val dp = resources.displayMetrics.density
    private val logo = requireNotNull(context.getDrawable(R.drawable.mark))
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val ease = PathInterpolator(.4f,0f,.2f,1f)
    private val green = Color.rgb(190,255,91)
    private val position=IntArray(2)
    private var started=false
    fun begin(){
        if(started || !isAttachedToWindow)return
        started=true
        timeline.start()
    }
    private var frame = 0f
    private var loaded = false
    private var leaving = false
    private val timeline = ValueAnimator.ofFloat(0f,1f).apply {
        duration = 1480
        interpolator = android.view.animation.LinearInterpolator()
        addUpdateListener {
            frame = it.animatedValue as Float
            invalidate()
            finishIfReady()
        }
    }
    init {
        setBackgroundColor(Color.rgb(12,14,18))
        isClickable = true
        contentDescription = "Starting CineTrack"
    }
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if(android.os.Build.VERSION.SDK_INT<31)post{begin()}
        else postDelayed({begin()},1200)
    }
    override fun onDetachedFromWindow() {
        timeline.cancel()
        super.onDetachedFromWindow()
    }
    fun contentReady() {
        loaded = true
        finishIfReady()
    }
    private fun finishIfReady() {
        if(leaving || !loaded || frame<1f)return
        leaving=true
        animate().alpha(0f).setDuration(260).withEndAction {
            (parent as? android.view.ViewGroup)?.removeView(this)
        }.start()
    }
    override fun onDraw(canvas: Canvas) {
        fun phase(start:Float,length:Float)=ease.getInterpolation(((frame-start)/length).coerceIn(0f,1f))
        getLocationInWindow(position)
        val centerY=rootView.height/2f-position[1]
        canvas.translate(width/2f,centerY)
        canvas.scale(dp,dp)
        val lift=phase(0f,.48f)
        canvas.save()
        canvas.translate(0f,-54f*lift)
        val radius=(144-32*lift).toInt()
        logo.setBounds(-radius,-radius,radius,radius)
        logo.draw(canvas)
        paint.style=Paint.Style.STROKE
        paint.strokeWidth=2f
        paint.strokeCap=Paint.Cap.ROUND
        paint.color=green
        val arc=phase(.1f,.49f)
        canvas.drawArc(-78f,-78f,78f,78f,-100f,210f*arc,false,paint)
        paint.alpha=80
        canvas.drawArc(-78f,-78f,78f,78f,137f,78f*arc,false,paint)
        canvas.restore()
        paint.style=Paint.Style.FILL
        paint.typeface=Typeface.create("sans-serif",Typeface.BOLD)
        paint.textSize=33f
        val x=-paint.measureText("CineTrack")/2
        val reveal=phase(.26f,.31f)
        val y=86-16*reveal
        paint.color=Color.WHITE
        paint.alpha=(255*reveal).toInt()
        canvas.drawText("Cine",x,y,paint)
        paint.color=green
        paint.alpha=(255*reveal).toInt()
        canvas.drawText("Track",x+paint.measureText("Cine"),y,paint)
        val bottom=(height-centerY)/dp-72
        paint.color=Color.rgb(42,45,52)
        canvas.drawRoundRect(-110f,bottom,110f,bottom+2,1f,1f,paint)
        paint.color=green
        canvas.drawRoundRect(-110f,bottom,-110+220*phase(.36f,.56f),bottom+2,1f,1f,paint)
    }
}
