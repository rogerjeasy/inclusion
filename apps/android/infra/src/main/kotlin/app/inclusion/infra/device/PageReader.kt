// On-device text recognition for Report Snap (REC-08): ML Kit's bundled Latin model, which ships
// inside the app and runs entirely on this device (no model download, no network). It gives the
// page's lines and where they are, so the app can check the model's quotes against the photo and
// highlight the source phrase.
package app.inclusion.infra.device

import android.graphics.Bitmap
import app.inclusion.application.Phi
import app.inclusion.application.TextRecognitionPort
import app.inclusion.records.Box
import app.inclusion.records.OcrLine
import app.inclusion.records.OcrPage
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.tasks.await

class PageReader : TextRecognitionPort {
    private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    override suspend fun read(image: Phi<Any>): OcrPage? = runCatching {
        val bitmap = image.readOnDevice { it as Bitmap }
        val text = recognizer.process(InputImage.fromBitmap(bitmap, 0)).await()
        val lines = text.textBlocks.flatMap { block ->
            block.lines.map { l -> OcrLine(l.text, l.boundingBox?.let { r -> Box(r.left, r.top, r.right, r.bottom) }) }
        }
        OcrPage(bitmap.width, bitmap.height, lines)
    }.getOrNull()
}
