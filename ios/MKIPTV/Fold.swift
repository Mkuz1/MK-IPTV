import SwiftUI

/// iPhone Duo, partially folded: where the fold crosses a view. Needs the iOS 27.1 SDK (Xcode 27.1).
enum Fold {
    /// The fold's frame when it runs across the view with room above and below it (the phone standing half open,
    /// like a small laptop); nil when the phone is closed, fully open, held like a book, or isn't a folding one.
    static func laptop(in geo: GeometryProxy) -> CGRect? {
        guard let f = active(in: geo), f.width > f.height, min(f.minY, geo.size.height - f.maxY) >= 120 else { return nil }
        return f
    }

    private static func active(in geo: GeometryProxy) -> CGRect? {
        #if DEBUG
        // CI screenshots: MK_FOLD=1 puts a fold across the middle of any simulator.
        if ProcessInfo.processInfo.environment["MK_FOLD"] != nil {
            return CGRect(x: 0, y: geo.size.height / 2 - 12, width: geo.size.width, height: 24)
        }
        #endif
        #if !targetEnvironment(macCatalyst)
        if #available(iOS 27.1, *) { return geo.reservedRegions(kind: .division).first?.frame }
        #endif
        return nil
    }
}
