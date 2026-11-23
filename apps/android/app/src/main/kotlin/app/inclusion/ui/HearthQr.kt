// Hearth pairing QR on Android: draw the join link (the same link the web shows, the code in the
// #fragment) and scan one with the camera. ZXing decodes each frame on the phone; the camera
// picture is never stored or sent anywhere, and only a valid pairing code is passed on.
package app.inclusion.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.inclusion.R
import app.inclusion.domain.hearth.Pairing
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.EncodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.BitMatrix
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object HearthQr {
    /** The QR modules of [text] (quiet zone included). */
    fun matrix(text: String): BitMatrix = QRCodeWriter().encode(
        text, BarcodeFormat.QR_CODE, 0, 0,
        mapOf(EncodeHintType.MARGIN to 4, EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M),
    )

    /** Reads a QR code from a camera frame's luminance plane; the pairing code, or null. */
    fun decode(luma: ByteArray, rowStride: Int, width: Int, height: Int): String? = try {
        val source = PlanarYUVLuminanceSource(luma, rowStride, height, 0, 0, width, height, false)
        val text = QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source)), mapOf(DecodeHintType.TRY_HARDER to true)).text
        Pairing.codeFromScan(text)
    } catch (_: Exception) {
        null
    }
}

/** The join link as a QR code: always dark on light (scanners need it), with a spoken label. */
@Composable
fun QrCode(text: String, label: String) {
    val m = remember(text) { HearthQr.matrix(text) }
    Canvas(
        Modifier.fillMaxWidth(0.7f).widthIn(max = 260.dp).aspectRatio(1f).background(Color.White)
            .semantics { contentDescription = label },
    ) {
        val cell = size.width / m.width
        for (y in 0 until m.height) for (x in 0 until m.width) {
            if (m[x, y]) drawRect(Color.Black, Offset(x * cell, y * cell), Size(cell + 0.5f, cell + 0.5f))
        }
    }
}

/** The camera, until a pairing code is read. Asks for the camera first; without it, typing works. */
@Composable
fun QrScanner(onCode: (String) -> Unit, onClose: () -> Unit) {
    val ctx = LocalContext.current
    val owner = LocalLifecycleOwner.current
    var granted by remember { mutableStateOf(ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }
    var denied by remember { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> granted = ok; denied = !ok }
    LaunchedEffect(Unit) { if (!granted) ask.launch(Manifest.permission.CAMERA) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Muted(t(R.string.hearthScan_hint))
        if (granted) {
            val done = remember { AtomicBoolean(false) }
            val executor = remember { Executors.newSingleThreadExecutor() }
            var provider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
            DisposableEffect(Unit) {
                onDispose {
                    provider?.unbindAll()
                    executor.shutdown()
                }
            }
            AndroidView(
                factory = { c ->
                    PreviewView(c).also { view ->
                        val future = ProcessCameraProvider.getInstance(c)
                        future.addListener({
                            val p = runCatching { future.get() }.getOrNull() ?: return@addListener
                            provider = p
                            val preview = Preview.Builder().build().also { it.surfaceProvider = view.surfaceProvider }
                            val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                            analysis.setAnalyzer(executor) { image ->
                                try {
                                    val plane = image.planes[0]
                                    val buf = plane.buffer
                                    val bytes = ByteArray(buf.remaining()).also { buf.get(it) }
                                    val code = HearthQr.decode(bytes, plane.rowStride, image.width, image.height)
                                    if (code != null && done.compareAndSet(false, true)) ContextCompat.getMainExecutor(c).execute { onCode(code) }
                                } finally {
                                    image.close()
                                }
                            }
                            runCatching {
                                p.unbindAll()
                                p.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                            }.onFailure { denied = true }
                        }, ContextCompat.getMainExecutor(c))
                    }
                },
                modifier = Modifier.fillMaxWidth().widthIn(max = 420.dp).aspectRatio(1f),
            )
        }
        if (denied) Text(t(R.string.hearthScan_cameraDenied), color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 4.dp))
        TextButton(onClick = onClose, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.hearthScan_close)) }
    }
}
