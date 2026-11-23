# Hearth family circles (PRV-14): TTL policies on the circle mailboxes' expireAt field. The security
# rules cap each document's expireAt (pairing 1 h, relay inbox 24 h, shared documents and key drops
# 30 days); these policies delete it once that time has passed, so nothing lingers, even ciphertext.
# Readers already ignore anything expired: TTL deletion can lag by about a day. Needs Blaze, like
# the brief TTL (var.enable_ttl). Not applied yet: plan and apply it as a targeted, saved plan.
locals {
  hearth_boxes = toset(["hearthDocs", "hearthInbox", "hearthKeys", "hearthPair"])
}

resource "google_firestore_field" "hearth_expire" {
  for_each   = var.enable_ttl ? local.hearth_boxes : toset([])
  project    = var.project_id
  database   = "(default)"
  collection = each.value
  field      = "expireAt"
  ttl_config {}
  index_config {} # TTL only: no single-field index on expireAt
  depends_on = [google_project_service.apis, google_project.this, google_firestore_database.default]
}

# Hearth content-free push: a device's Cloud Messaging token (hearthPush, at most 30 days, refreshed
# whenever the app opens), the ping a device writes when it raises an alert (hearthPing, one hour,
# normally deleted at once by the hearthPing function) and the function's per-circle send limit
# (hearthPushRate, one day). The functions-runtime account already holds datastore.user,
# eventarc.eventReceiver and firebasecloudmessaging.admin (functions.tf), which is all it needs.
locals {
  hearth_push_collections = toset(["hearthPush", "hearthPing", "hearthPushRate"])
}

resource "google_firestore_field" "hearth_push_expire" {
  for_each   = var.enable_ttl ? local.hearth_push_collections : toset([])
  project    = var.project_id
  database   = "(default)"
  collection = each.value
  field      = "expireAt"
  ttl_config {}
  index_config {}
  depends_on = [google_project_service.apis, google_project.this, google_firestore_database.default]
}
