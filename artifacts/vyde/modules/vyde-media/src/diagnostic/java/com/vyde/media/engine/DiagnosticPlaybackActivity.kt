// SPDX-License-Identifier: GPL-3.0-only
package com.vyde.media.engine

import android.app.Activity
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MergingMediaSource
import androidx.media3.ui.PlayerView

/** Foreground measurement only; no background/PiP or durable-download claim. */
class DiagnosticPlaybackActivity : Activity() {
  private var player: ExoPlayer? = null
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val plan = DiagnosticPlans.current
    val option = plan?.options?.getOrNull(intent.getIntExtra("option", -1))
    if (plan == null || plan.id != intent.getStringExtra("plan") || option == null) { finish(); return }
    val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    val status = TextView(this).apply { text = "Native diagnostic: loading. Verify audible sound and seeking manually."; setPadding(12, 12, 12, 12) }
    val view = PlayerView(this)
    layout.addView(status); layout.addView(view, LinearLayout.LayoutParams(-1, 0, 1f)); setContentView(layout)
    val factory = DefaultMediaSourceFactory(DefaultHttpDataSource.Factory().setUserAgent(DiagnosticHttp.USER_AGENT))
    val subtitle = plan.subtitles.getOrNull(intent.getIntExtra("subtitle", -1))
    val item = MediaItem.Builder().setUri(option.video).apply {
      if (subtitle != null) setSubtitleConfigurations(listOf(MediaItem.SubtitleConfiguration.Builder(android.net.Uri.parse(subtitle.content))
        .setMimeType(subtitle.format?.mimeType ?: "application/ttml+xml").setLanguage(subtitle.languageTag)
        .setSelectionFlags(androidx.media3.common.C.SELECTION_FLAG_DEFAULT).build()))
    }.build()
    val video = factory.createMediaSource(item)
    val source = if (option.audio != null) MergingMediaSource(video, factory.createMediaSource(MediaItem.fromUri(option.audio))) else video
    val openedAt = android.os.SystemClock.elapsedRealtime()
    player = ExoPlayer.Builder(this).build().also { p ->
      view.player = p
      p.addListener(object : Player.Listener {
        override fun onRenderedFirstFrame() { status.text = "First frame: ${android.os.SystemClock.elapsedRealtime() - openedAt} ms; ${option.label}. Verify sound and seeking manually." }
        override fun onPlaybackStateChanged(state: Int) {
          if (state == Player.STATE_READY && option.label == "Audio") status.text = "Audio ready. Verify audible sound and seeking manually."
        }
        override fun onPlayerError(error: PlaybackException) { status.text = "Playback failed: ${error.errorCodeName}. No URL or token is included here." }
      })
      p.setMediaSource(source); p.prepare(); p.playWhenReady = true
    }
  }
  override fun onStop() { player?.pause(); super.onStop() }
  override fun onDestroy() { player?.release(); player = null; super.onDestroy() }
}
