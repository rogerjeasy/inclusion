// Patient-portal connect (REC-03), the states the Records screen shows. The flow leaves the app for
// the browser (the portal's own sign-in) and comes back through a redirect, so its state lives in
// the controller, not in a screen that may be recreated meanwhile.
package app.inclusion.application

sealed interface PortalStatus {
    data object Idle : PortalStatus

    /** Finding the portal's sign-in. */
    data object Opening : PortalStatus

    /** The portal's sign-in is open in the browser. */
    data object InBrowser : PortalStatus

    /** Back from the sign-in: reading the records. */
    data object Reading : PortalStatus

    /** Records read; the facts found wait for the patient to confirm them. */
    data class Done(val summary: ImportSummary) : PortalStatus

    data class Failed(val error: PortalError) : PortalStatus

    val busy: Boolean get() = this == Opening || this == InBrowser || this == Reading
}

/** What an import problem means for a portal read: nothing usable, or nothing we could read. */
fun portalErrorOf(e: ImportError): PortalError = when (e) {
    ImportError.EMPTY, ImportError.NOTHING_FOUND -> PortalError.NOTHING_FOUND
    ImportError.DEMO_ONLY -> PortalError.DEMO_ONLY
    ImportError.NOT_JSON, ImportError.NOT_FHIR -> PortalError.FAILED
}
