// Signed trial bundle (TRI-11, contract C1, packages/conformance/signing). buildBundle signs every
// manifest with an ECDSA P-256 / SHA-256 key held in Cloud KMS; the app embeds the public keys
// (keys.json, copied into the assets at build time) and refuses a manifest, and so a bundle, whose
// signature does not verify. Fail closed: a release build without a key doesn't build at all
// (infra/build.gradle.kts), a key entry that doesn't parse is an error, and only debug and test
// builds may fall back to the sha256-only check, behind an explicit flag.
package app.inclusion.infra

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.security.KeyFactory
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

const val MANIFEST_MESSAGE_TAG = "inclusion-bundle-manifest-1"

class TrustedKey(val keyId: String, val key: PublicKey)

class KeysFileError(message: String) : IllegalArgumentException(message)

/** Parses keys.json. Any entry that isn't a valid P-256 key is an error, never silently dropped. */
fun parseTrustedKeys(text: String): List<TrustedKey> {
    val root = runCatching { Json.parseToJsonElement(text) as JsonObject }.getOrNull() ?: throw KeysFileError("keys.json is not an object")
    val list = root["keys"] as? JsonArray ?: throw KeysFileError("keys.json has no keys array")
    return list.mapIndexed { i, e ->
        val o = e as? JsonObject ?: throw KeysFileError("key $i is not an object")
        fun s(k: String) = (o[k] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: throw KeysFileError("key $i has no $k")
        val id = s("keyId")
        if (s("alg") != "ECDSA_P256_SHA256") throw KeysFileError("key $id: unsupported alg")
        val key = runCatching { KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(s("spki")))) }
            .getOrElse { throw KeysFileError("key $id: not an EC public key") }
        TrustedKey(id, key)
    }.also { keys ->
        if (keys.map { it.keyId }.toSet().size != keys.size) throw KeysFileError("duplicate keyId")
    }
}

/** The signed message: the fields joined with "\n", no trailing newline (README.md). */
fun manifestMessage(m: JsonObject): String? {
    fun raw(k: String): String? = (m[k] as? JsonPrimitive)?.content
    val fields = listOf("scope", "version", "path", "sha256", "bytes", "trials", "schemaVersion", "namedQuery", "builtAt").map { raw(it) ?: return null }
    return (listOf(MANIFEST_MESSAGE_TAG) + fields).joinToString("\n")
}

sealed interface ManifestCheck {
    /** Signed by a trusted key. */
    data object Valid : ManifestCheck

    /** No keys in this (debug or test) build: the sha256 + length check alone protects the bundle. */
    data object UnsignedAllowed : ManifestCheck

    data class Invalid(val reason: String) : ManifestCheck
}

/**
 * [keys]: the trusted keys, or a failure to load them (always Invalid). [allowUnsigned] is the
 * debug-only flag; it applies only while no key is configured.
 */
class ManifestVerifier(private val keys: Result<List<TrustedKey>>, private val allowUnsigned: Boolean) {
    fun check(m: JsonObject): ManifestCheck {
        val trusted = keys.getOrElse { return ManifestCheck.Invalid("keys") }
        if (trusted.isEmpty()) return if (allowUnsigned) ManifestCheck.UnsignedAllowed else ManifestCheck.Invalid("no-keys")
        val keyId = (m["keyId"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return ManifestCheck.Invalid("unsigned")
        val sig = (m["signature"] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return ManifestCheck.Invalid("unsigned")
        val key = trusted.firstOrNull { it.keyId == keyId } ?: return ManifestCheck.Invalid("unknown-key")
        val message = manifestMessage(m) ?: return ManifestCheck.Invalid("fields")
        val ok = runCatching {
            Signature.getInstance("SHA256withECDSA").run {
                initVerify(key.key)
                update(message.toByteArray(Charsets.UTF_8))
                verify(Base64.getDecoder().decode(sig))
            }
        }.getOrDefault(false)
        return if (ok) ManifestCheck.Valid else ManifestCheck.Invalid("signature")
    }
}
