// Caregiver profiles (REC-14, mirror apps/web/src/application/patient/profiles.ts): several people
// on one device, such as a parent or a spouse. Each profile's facts live in their own vault (its
// own files and its own Keystore-wrapped key), so they are encrypted separately. The list of
// profiles, with the names the caregiver chose, is kept encrypted in the account's own vault. The
// account holder's workspace is the profile with id null.
package app.inclusion.application

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.put

data class Profile(val id: String, val label: String, val createdAt: String)

data class ProfilesIndex(val active: String? = null, val list: List<Profile> = emptyList())

const val PROFILES_KEY = "profiles"
const val MAX_PROFILES = 6
const val MAX_LABEL = 40

/** The vault owner for a profile: separate files, separate key. */
fun profileOwner(owner: String, id: String?): String = if (id == null) owner else "$owner.p.$id"

private val PROFILE_ID = Regex("^[a-z0-9]{8,16}$")

fun parseProfiles(raw: JsonElement?): ProfilesIndex {
    val o = raw as? JsonObject ?: return ProfilesIndex()
    if ((o["v"] as? JsonPrimitive)?.intOrNull != 1) return ProfilesIndex()
    val list = (o["list"] as? JsonArray ?: return ProfilesIndex()).mapNotNull { e ->
        val p = e as? JsonObject ?: return@mapNotNull null
        fun s(k: String) = (p[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
        val id = s("id")?.takeIf { PROFILE_ID.matches(it) } ?: return@mapNotNull null
        Profile(id, s("label") ?: return@mapNotNull null, s("createdAt") ?: return@mapNotNull null)
    }.take(MAX_PROFILES)
    val active = (o["active"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { a -> list.any { it.id == a } }
    return ProfilesIndex(active, list)
}

fun profilesJson(idx: ProfilesIndex): JsonObject = buildJsonObject {
    put("v", 1)
    put("active", idx.active?.let(::JsonPrimitive) ?: JsonNull)
    put("list", JsonArray(idx.list.map { p -> buildJsonObject { put("id", p.id); put("label", p.label); put("createdAt", p.createdAt) } }))
}

fun cleanLabel(label: String): String? = label.replace(Regex("\\s+"), " ").trim().take(MAX_LABEL).takeIf { it.isNotEmpty() }

/** A new random profile id from a uniform [0, 1) source. */
fun newProfileId(random: () -> Double): String = buildString { repeat(12) { append((random() * 36).toInt().coerceIn(0, 35).toString(36)) } }

fun addProfile(idx: ProfilesIndex, label: String, id: String, at: String): ProfilesIndex? {
    val l = cleanLabel(label) ?: return null
    if (idx.list.size >= MAX_PROFILES || !PROFILE_ID.matches(id) || idx.list.any { it.id == id }) return null
    return idx.copy(active = id, list = idx.list + Profile(id, l, at))
}

fun renameProfile(idx: ProfilesIndex, id: String, label: String): ProfilesIndex {
    val l = cleanLabel(label) ?: return idx
    return idx.copy(list = idx.list.map { if (it.id == id) it.copy(label = l) else it })
}

fun removeProfile(idx: ProfilesIndex, id: String): ProfilesIndex =
    idx.copy(active = if (idx.active == id) null else idx.active, list = idx.list.filter { it.id != id })

fun switchProfile(idx: ProfilesIndex, id: String?): ProfilesIndex =
    if (id != null && idx.list.none { it.id == id }) idx else idx.copy(active = id)
