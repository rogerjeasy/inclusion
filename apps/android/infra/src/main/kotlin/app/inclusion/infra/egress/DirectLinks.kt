// The Hearth direct link on Android (DirectLinkPort) over libwebrtc (io.getstream:stream-webrtc-
// android). One negotiated data channel per link; ICE candidates are gathered before the SDP is
// handed over, so they travel inside the signed signal. Public STUN only (address discovery),
// never a TURN relay. Every frame is recorded on the privacy ledger (ciphertext, its real size)
// before it is sent, and so is the STUN lookup.
package app.inclusion.infra.egress

import android.content.Context
import app.inclusion.application.DataClass
import app.inclusion.application.DirectLinkPort
import app.inclusion.application.LedgerPort
import app.inclusion.application.LedgerPurpose
import app.inclusion.application.NewLedgerEntry
import app.inclusion.application.PeerHandlers
import app.inclusion.application.PeerLink
import app.inclusion.application.SealedBox
import app.inclusion.domain.hearth.Direct
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.nio.ByteBuffer
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.coroutines.suspendCoroutine

class WebRtcLinks(private val context: Context, private val ledger: LedgerPort, private val gatherMs: Long = 5_000) : DirectLinkPort {
    private val factory: PeerConnectionFactory? by lazy {
        runCatching {
            PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(context.applicationContext).createInitializationOptions())
            PeerConnectionFactory.builder().createPeerConnectionFactory()
        }.getOrNull()
    }

    /** libwebrtc loads on the first link, not at start-up; a device where it can't load uses the mailbox. */
    override val available: Boolean = true

    override fun open(handlers: PeerHandlers, stun: Boolean): PeerLink = Link(handlers, stun)

    private inner class Link(private val handlers: PeerHandlers, private val stun: Boolean) : PeerLink {
        private val gathered = CompletableDeferred<Unit>()
        @Volatile private var closed = false
        private fun closeOnce() {
            if (closed) return
            closed = true
            handlers.onClose()
        }

        private val pc: PeerConnection = run {
            val servers = if (stun) listOf(PeerConnection.IceServer.builder(Direct.PUBLIC_STUN_URLS).createIceServer()) else emptyList()
            val config = PeerConnection.RTCConfiguration(servers).apply {
                sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
                continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_ONCE
            }
            (factory ?: error("webrtc-unavailable")).createPeerConnection(config, object : PeerConnection.Observer {
                override fun onSignalingChange(s: PeerConnection.SignalingState?) {}
                override fun onIceConnectionChange(s: PeerConnection.IceConnectionState?) {
                    if (s == PeerConnection.IceConnectionState.FAILED || s == PeerConnection.IceConnectionState.CLOSED) closeOnce()
                }
                override fun onIceConnectionReceivingChange(receiving: Boolean) {}
                override fun onIceGatheringChange(s: PeerConnection.IceGatheringState?) {
                    if (s == PeerConnection.IceGatheringState.COMPLETE) gathered.complete(Unit)
                }
                override fun onIceCandidate(c: IceCandidate?) {}
                override fun onIceCandidatesRemoved(c: Array<out IceCandidate>?) {}
                override fun onAddStream(s: MediaStream?) {}
                override fun onRemoveStream(s: MediaStream?) {}
                override fun onDataChannel(dc: DataChannel?) {}
                override fun onRenegotiationNeeded() {}
                override fun onAddTrack(r: RtpReceiver?, s: Array<out MediaStream>?) {}
            }) ?: error("peer-connection")
        }

        // Negotiated on both sides (same id), so the offer carries the data section from the start.
        private val channel: DataChannel = pc.createDataChannel("hearth", DataChannel.Init().apply { negotiated = true; id = 0; ordered = true }).also { dc ->
            dc.registerObserver(object : DataChannel.Observer {
                override fun onBufferedAmountChange(previous: Long) {}
                override fun onStateChange() {
                    when (dc.state()) {
                        DataChannel.State.OPEN -> handlers.onOpen()
                        DataChannel.State.CLOSED -> closeOnce()
                        else -> {}
                    }
                }
                override fun onMessage(buffer: DataChannel.Buffer) {
                    if (buffer.binary) return
                    val bytes = ByteArray(buffer.data.remaining()).also { buffer.data.get(it) }
                    kotlinx.coroutines.runBlocking {
                        ledger.append(NewLedgerEntry(Direct.DIRECT_HOST, LedgerPurpose.HEARTH_DIRECT, 0, bytes.size.toLong(), DataClass.ENCRYPTED, false))
                    }
                    handlers.onMessage(bytes.decodeToString())
                }
            })
        }

        private suspend fun sdpCall(f: (SdpObserver) -> Unit): SessionDescription? = suspendCoroutine { k ->
            f(object : SdpObserver {
                override fun onCreateSuccess(d: SessionDescription?) = k.resume(d)
                override fun onSetSuccess() = k.resume(null)
                override fun onCreateFailure(e: String?) = k.resumeWithException(IllegalStateException("sdp"))
                override fun onSetFailure(e: String?) = k.resumeWithException(IllegalStateException("sdp"))
            })
        }

        /** Gathering starts with setLocalDescription: the STUN lookup is recorded first. */
        private suspend fun setLocal(desc: SessionDescription): String {
            if (stun) ledger.append(NewLedgerEntry(Direct.STUN_HOST, LedgerPurpose.HEARTH_DIRECT, 0, 0, DataClass.NONE, false))
            sdpCall { pc.setLocalDescription(it, desc) }
            withTimeoutOrNull(gatherMs) { gathered.await() }
            return pc.localDescription?.description ?: error("no-sdp")
        }

        override suspend fun createOffer(): String = setLocal(sdpCall { pc.createOffer(it, MediaConstraints()) } ?: error("offer"))

        override suspend fun createAnswer(offerSdp: String): String {
            sdpCall { pc.setRemoteDescription(it, SessionDescription(SessionDescription.Type.OFFER, offerSdp)) }
            return setLocal(sdpCall { pc.createAnswer(it, MediaConstraints()) } ?: error("answer"))
        }

        override suspend fun acceptAnswer(answerSdp: String) {
            sdpCall { pc.setRemoteDescription(it, SessionDescription(SessionDescription.Type.ANSWER, answerSdp)) }
        }

        /** The remote certificate's fingerprint from the transport stats (null when not reported). */
        override suspend fun remoteFingerprint(): String? = suspendCoroutine { k ->
            pc.getStats { report ->
                val stats = report.statsMap
                val certId = stats.values.firstOrNull { it.type == "transport" }?.members?.get("remoteCertificateId") as? String
                val cert = certId?.let { stats[it] }?.members
                val fp = cert?.get("fingerprint") as? String
                val alg = cert?.get("fingerprintAlgorithm") as? String
                k.resume(if (fp != null && alg != null) Direct.normalizeFingerprint(alg, fp) else null)
            }
        }

        override suspend fun send(text: String, sealed: SealedBox, purpose: LedgerPurpose): Boolean {
            if (channel.state() != DataChannel.State.OPEN) return false
            ledger.append(NewLedgerEntry(Direct.DIRECT_HOST, purpose, (sealed.ct.size + sealed.iv.size).toLong(), 0, DataClass.ENCRYPTED, true))
            return channel.send(DataChannel.Buffer(ByteBuffer.wrap(text.encodeToByteArray()), false))
        }

        override fun close() {
            closed = true
            runCatching { channel.close() }
            runCatching { pc.close() }
        }
    }
}
