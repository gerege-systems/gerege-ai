import Foundation
import IOKit.pwr_mgt

/// Keeps the Mac awake while local scheduled tasks need it.
final class PowerManager {
    static let shared = PowerManager()
    private var assertionID: IOPMAssertionID = 0
    private(set) var isKeepingAwake = false

    func setKeepAwake(_ on: Bool) {
        if on, !isKeepingAwake {
            let reason = "Gerege Work товлосон даалгавар ажиллуулж байна" as CFString
            let status = IOPMAssertionCreateWithName(
                kIOPMAssertionTypePreventUserIdleSystemSleep as CFString,
                IOPMAssertionLevel(kIOPMAssertionLevelOn),
                reason,
                &assertionID
            )
            isKeepingAwake = (status == kIOReturnSuccess)
        } else if !on, isKeepingAwake {
            IOPMAssertionRelease(assertionID)
            assertionID = 0
            isKeepingAwake = false
        }
    }
}
