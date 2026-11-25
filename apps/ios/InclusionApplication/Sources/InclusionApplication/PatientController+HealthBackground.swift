// Results Before the Call on iOS: new results detected while the app is closed. HealthKit wakes the
// app (background delivery) when it adds a lab result or clinical note. If the workspace is open,
// the inbox checks HealthKit as usual (the anchor advances in the vault); if the vault is still
// locked, nothing is read: one quiet, generic local notification asks the person to open the app,
// at most once per HEALTH_NOTICE_HOURS. Never in a demo (AGENTS.md §2.4): background delivery is
// only turned on from an account's workspace and turned off again for a demo or a sign-out.
import Foundation
import InclusionDomain

/// The device preference (not health data) that background delivery is on for an account.
public let HEALTH_BACKGROUND_PREF = "pref.healthBackground"
/// The device preference holding when the last generic "open the app" notice was posted.
public let HEALTH_NOTICE_PREF = "pref.lastHealthNotice"
public let HEALTH_NOTICE_HOURS = 6.0

/// What a HealthKit wake did.
public enum HealthWake: Sendable, Equatable {
    /// The workspace was open: the inbox checked HealthKit.
    case checked(ResultsCheck)
    /// The vault was locked: only the generic notice was posted.
    case noticed
    case skipped
}

/// Whether a generic notice may be posted now (none within the last `hours`).
public func healthNoticeDue(last: String?, nowIso: String, hours: Double = HEALTH_NOTICE_HOURS) -> Bool {
    guard let last = last.flatMap(iso), let now = iso(nowIso) else { return true }
    return now.timeIntervalSince(last) >= hours * 3600 || now < last
}

extension PatientController {
    /**
     Turns background delivery on for an open account workspace, off for a demo or after sign-out.
     While a workspace is still opening (a locked vault) nothing changes.
     */
    public func syncHealthBackground(signedIn: Bool = true) async {
        guard let health = services.healthResults else { return }
        guard !signedIn || ready else { return }
        let on = signedIn && !isDemo
        guard services.preferences?.bool(HEALTH_BACKGROUND_PREF) != on else { return }
        _ = await health.setBackgroundDelivery(on)
        services.preferences?.set(HEALTH_BACKGROUND_PREF, on ? true : nil)
    }

    /**
     Registers the observer queries (call at launch: HealthKit needs them registered before it can
     wake a closed app). `waitReady` lets a background launch give the vault a moment to open.
     */
    public func watchHealthResults(waitReady: Duration = .seconds(10)) -> (@Sendable () -> Void)? {
        guard let health = services.healthResults else { return nil }
        return health.observeInBackground { [weak self] in
            await self?.healthResultsChanged(waitReady: waitReady)
        }
    }

    /// One HealthKit wake.
    @discardableResult
    public func healthResultsChanged(waitReady: Duration = .zero) async -> HealthWake {
        let deadline = ContinuousClock.now.advanced(by: waitReady)
        while !ready && ContinuousClock.now < deadline { try? await Task.sleep(for: .milliseconds(250)) }
        if ready {
            if isDemo { return .skipped }
            let r = await checkResults()
            // Results calm mode holds are not announced: its own reminder comes after two days.
            if case .new(let id) = r, !inForeground, results.deliveries.first(where: { $0.id == id })?.status == .NEW {
                await services.notifications?.postQuietUpdate(services.copy.quiet)
            }
            return .checked(r)
        }
        // Locked: read nothing. Only an account that turned background delivery on is told.
        guard services.preferences?.bool(HEALTH_BACKGROUND_PREF) == true else { return .skipped }
        let now = services.clock.nowIso()
        guard healthNoticeDue(last: services.preferences?.string(HEALTH_NOTICE_PREF), nowIso: now) else { return .skipped }
        services.preferences?.set(HEALTH_NOTICE_PREF, now)
        await services.notifications?.postQuietUpdate(services.copy.quiet)
        return .noticed
    }
}
