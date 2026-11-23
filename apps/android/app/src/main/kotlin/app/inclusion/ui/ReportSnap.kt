// Report Snap (REC-08): photograph a paper report with the camera, or choose a photo. The page's
// text is recognized on this device, the on-device model proposes facts with quotes, and only facts
// whose words are on the page are kept; those words are highlighted on the photo. The photo stays
// in memory on this device: the camera's file is deleted as soon as it is read, and the picture is
// dropped when the person leaves the screen.
package app.inclusion.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.navigation.NavHostController
import app.inclusion.InclusionApplication
import app.inclusion.R
import app.inclusion.application.Either
import app.inclusion.application.Feature
import app.inclusion.application.ModelAvailability
import app.inclusion.application.PatientView
import app.inclusion.application.SnapError
import app.inclusion.application.SnapResult
import app.inclusion.records.Box
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** Largest side the photo is decoded at: enough for text, small enough for the device model. */
private const val MAX_SIDE = 2048

/** Decodes a photo upright (ImageDecoder applies the camera's rotation), downscaled, in memory. */
fun decodePhoto(ctx: Context, uri: Uri): Bitmap? = decodePhoto(ImageDecoder.createSource(ctx.contentResolver, uri))

fun decodePhoto(file: File): Bitmap? = decodePhoto(ImageDecoder.createSource(file))

private fun decodePhoto(source: ImageDecoder.Source): Bitmap? = runCatching {
    ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        val w = info.size.width
        val h = info.size.height
        val scale = minOf(1.0, MAX_SIDE.toDouble() / maxOf(w, h))
        decoder.setTargetSize((w * scale).toInt().coerceAtLeast(1), (h * scale).toInt().coerceAtLeast(1))
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
    }
}.getOrNull()

private fun snapFile(ctx: Context): File = File(ctx.cacheDir, "snap").apply { mkdirs() }.resolve("page.jpg")

@Composable
fun ReportSnapCard(app: InclusionApplication, nav: NavHostController, view: PatientView) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var photo by remember { mutableStateOf<Bitmap?>(null) }
    var result by remember { mutableStateOf<Either<SnapResult, SnapError>?>(null) }
    var reading by remember { mutableStateOf(false) }
    val title = t(R.string.documents_REPORT_PHOTO)
    // The picture leaves memory with the screen.
    DisposableEffect(Unit) { onDispose { photo = null; result = null } }

    fun read(bmp: Bitmap?) {
        if (bmp == null) { result = Either.Err(SnapError.IMAGE_UNREADABLE); return }
        photo = bmp
        result = null
        reading = true
        scope.launch {
            result = app.patient.readPhoto(bmp, title)
            reading = false
        }
    }

    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        uri ?: return@rememberLauncherForActivityResult
        scope.launch { read(withContext(Dispatchers.IO) { decodePhoto(ctx, uri) }) }
    }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val file = snapFile(ctx)
        if (!ok) { file.delete(); return@rememberLauncherForActivityResult }
        scope.launch {
            val bmp = withContext(Dispatchers.IO) {
                try { decodePhoto(file) } finally { file.delete() }
            }
            read(bmp)
        }
    }

    // The app declares CAMERA (Hearth scans pairing codes), so Android requires it for the camera
    // app too: ask first, then open the camera app.
    val shoot = {
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", snapFile(ctx))
        runCatching { camera.launch(uri) }
    }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) shoot()
    }

    SectionCard(t(R.string.records_photoTitle)) {
        Muted(t(R.string.records_photoBody))
        when {
            !view.config.on(Feature.REPORT_SNAP) -> TurnedOff()
            view.modelAvailability != ModelAvailability.AVAILABLE -> Banner(t(R.string.android_snap_errors_MODEL_UNAVAILABLE))
            else -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = {
                    if (androidx.core.content.ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) shoot()
                    else cameraPermission.launch(android.Manifest.permission.CAMERA)
                }, enabled = !reading, modifier = Modifier.heightIn(min = Tap)) {
                    Icon(Icons.Filled.PhotoCamera, null); Text("  " + t(R.string.android_snap_camera))
                }
                OutlinedButton(onClick = { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !reading, modifier = Modifier.heightIn(min = Tap)) {
                    Icon(Icons.Filled.PhotoLibrary, null); Text("  " + t(R.string.android_snap_gallery))
                }
            }
        }
        if (reading) {
            LinearProgressIndicator(Modifier.fillMaxWidth())
            Muted(t(R.string.android_snap_reading))
        }
        when (val r = result) {
            null -> Unit
            is Either.Err -> Banner(key(if (r.error == SnapError.TURNED_OFF) "android_off" else "android_snap_errors_${r.error.name}"), Tone.ERROR)
            is Either.Ok -> {
                Banner(t(if (r.value.summary.facts == 1) R.string.records_importedOne else R.string.records_importedOther, "facts" to r.value.summary.facts) + " " + t(if (r.value.summary.fromModel == 1) R.string.records_importedModelOne else R.string.records_importedModelOther, "count" to r.value.summary.fromModel), Tone.SUCCESS)
                photo?.let { HighlightedPage(it, r.value) }
                Text(t(R.string.android_snap_foundTitle), style = MaterialTheme.typography.titleSmall)
                for (f in r.value.findings) Column {
                    Text(t(R.string.android_snap_foundLine, "fact" to ctx.factLabel(f.candidate.id), "quote" to (f.candidate.source.quote ?: "")), fontStyle = FontStyle.Italic)
                    if (f.boxes.isEmpty()) Muted(t(R.string.android_snap_notMarked))
                }
                TextButton(onClick = { nav.navigate(Routes.FACTS) }, modifier = Modifier.heightIn(min = Tap)) { Text(t(R.string.records_reviewNow)) }
            }
        }
        if (photo != null) Muted(t(R.string.android_snap_notSaved))
    }
}

/** The photo with each fact's source words outlined (a frame and a tint, never colour alone: the list below names them). */
@Composable
private fun HighlightedPage(bitmap: Bitmap, result: SnapResult) {
    val image = remember(bitmap) { bitmap.asImageBitmap() }
    val boxes: List<Box> = remember(result) { result.findings.flatMap { it.boxes } }
    val stroke = MaterialTheme.colorScheme.primary
    val fill = MaterialTheme.colorScheme.primary.copy(alpha = 0.22f)
    val label = t(R.string.android_snap_imageLabel)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        Image(
            bitmap = image,
            contentDescription = null,
            contentScale = ContentScale.FillWidth,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(bitmap.width.toFloat() / bitmap.height.coerceAtLeast(1))
                .semantics { contentDescription = label }
                .drawWithContent {
                    drawContent()
                    // Recognized boxes are in the photo's pixels; the page may be scaled.
                    val sx = size.width / result.page.width.coerceAtLeast(1)
                    val sy = size.height / result.page.height.coerceAtLeast(1)
                    for (b in boxes) {
                        val topLeft = Offset(b.left * sx - 4f, b.top * sy - 4f)
                        val sz = Size((b.right - b.left) * sx + 8f, (b.bottom - b.top) * sy + 8f)
                        drawRect(fill, topLeft, sz)
                        drawRect(stroke, topLeft, sz, style = Stroke(width = 3.dp.toPx()))
                    }
                },
        )
    }
}
