package com.vyde.media.download

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.SystemClock
import java.io.File
import java.nio.ByteOrder
import kotlin.math.sin

/** Generate our own one-second 440 Hz AAC/MP4 input; no third-party media. */
internal object AacFixture {
  fun create(file: File) {
    val encoder = MediaCodec.createEncoderByType("audio/mp4a-latm")
    val muxer = MediaMuxer(file.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    var started = false
    var encoderStarted = false
    var success = false
    try {
      val format = MediaFormat.createAudioFormat("audio/mp4a-latm", 44100, 1).apply {
        setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
        setInteger(MediaFormat.KEY_BIT_RATE, 64000)
        setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 4096)
      }
      encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      encoder.start(); encoderStarted = true
      val info = MediaCodec.BufferInfo()
      var sent = 0; var eosQueued = false; var ended = false; var track = -1; var packets = 0
      val deadline = SystemClock.elapsedRealtime() + 20000
      while (!ended) {
        check(SystemClock.elapsedRealtime() < deadline) { "AAC fixture encoding timed out" }
        if (!eosQueued) {
          val index = encoder.dequeueInputBuffer(10000)
          if (index >= 0) {
            val buffer = requireNotNull(encoder.getInputBuffer(index)).apply { clear(); order(ByteOrder.LITTLE_ENDIAN) }
            val count = minOf(buffer.remaining() / 2, 44100 - sent)
            val timestamp = sent.toLong() * 1000000 / 44100
            for (sample in sent until sent + count) buffer.putShort((sin(sample * 2.0 * Math.PI * 440 / 44100) * 6000).toInt().toShort())
            val flags = if (count == 0) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0
            encoder.queueInputBuffer(index, 0, count * 2, timestamp, flags)
            sent += count; eosQueued = count == 0
          }
        }
        when (val index = encoder.dequeueOutputBuffer(info, 10000)) {
          MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            check(!started); track = muxer.addTrack(encoder.outputFormat); muxer.start(); started = true
          }
          else -> if (index >= 0) {
            try {
              if (info.size > 0 && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                check(started)
                val buffer = requireNotNull(encoder.getOutputBuffer(index))
                buffer.position(info.offset); buffer.limit(info.offset + info.size)
                muxer.writeSampleData(track, buffer, info); packets++
              }
              ended = (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0
            } finally { encoder.releaseOutputBuffer(index, false) }
          }
        }
      }
      check(packets > 1); muxer.stop(); started = false; success = true
    } finally {
      try {
        try { if (encoderStarted) encoder.stop() } finally { encoder.release() }
      } finally {
        try { if (started) runCatching { muxer.stop() } } finally {
          try { muxer.release() } finally { if (!success) file.delete() }
        }
      }
    }
  }
}
