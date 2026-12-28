import SwiftUI

extension Date {
    /// Hour and minute the way this device shows them (24-hour or AM/PM).
    var guideTime: String { formatted(date: .omitted, time: .shortened) }
}

/// The full TV guide: channels down the side, hours across the top. A channel's programmes load when its row is
/// first scrolled into view, so a playlist with thousands of channels opens at once.
struct GuideView: View {
    @EnvironmentObject var store: AppStore
    @Environment(\.play) private var play
    @State private var from: Start = .now
    @State private var picked: Picked?

    static let perMinute: CGFloat = 4.4
    static let rowHeight: CGFloat = 64
    static let hours = 24

    /// Where the guide opens.
    enum Start: Hashable, Identifiable {
        case now, tonight, day(Int)
        var id: Self { self }

        var title: String {
            switch self {
            case .now: "Now"
            case .tonight: "Tonight"
            case .day(1): "Tomorrow"
            case .day(let n): Calendar.current.date(byAdding: .day, value: n, to: .now)!.formatted(.dateTime.weekday(.wide))
            }
        }

        var date: Date {
            let c = Calendar.current, now = Date.now, today = c.startOfDay(for: now)
            switch self {
            case .now: return Date(timeIntervalSince1970: (now.timeIntervalSince1970 / 1800).rounded(.down) * 1800)
            case .tonight: return c.date(bySettingHour: 20, minute: 0, second: 0, of: now)!
            case .day(let n): return c.date(bySettingHour: 6, minute: 0, second: 0, of: c.date(byAdding: .day, value: n, to: today)!)!
            }
        }

        static var choices: [Start] {
            let evening = Calendar.current.component(.hour, from: .now) >= 19   // "tonight" is already on screen
            return [.now] + (evening ? [] : [.tonight]) + (1...3).map { .day($0) }
        }
    }

    struct Picked: Identifiable {
        let channel: LiveChannel
        let programme: EpgEntry
        var id: String { "\(channel.id)-\(programme.start.timeIntervalSince1970)" }
    }

    var body: some View {
        CatalogGate { cat in
            let channels = store.liveChannels(cat)
            VStack(spacing: 0) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Start.choices) { s in
                            Button { from = s } label: {
                                Text(s.title).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).padding(.vertical, 8)
                                    .background(from == s ? Theme.accent.opacity(0.3) : .white.opacity(0.08), in: Capsule())
                                    .overlay(Capsule().stroke(from == s ? Theme.accent.opacity(0.6) : .clear))
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(from == s ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal, 12).padding(.vertical, 8)
                }
                if channels.isEmpty {
                    ContentUnavailableView("No channels", systemImage: "tv", description: Text("Choose another category."))
                } else {
                    grid(channels, start: from.date)
                }
            }
            // Not touching the safe area keeps the hours from scrolling under iPhone Duo's buttons at the side.
            .padding(.trailing, 1)
            .background(AmbientBackground())
            .toolbar { ToolbarItem(placement: .topBarTrailing) { categories(cat) } }
            .sheet(item: $picked) { p in
                ProgrammeSheet(picked: p) { picked = nil; watch(p.channel, channels) }
                    .presentationDetents([.medium]).presentationBackground(.ultraThinMaterial)
            }
        }
        .navigationTitle("TV guide")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func watch(_ ch: LiveChannel, _ channels: [LiveChannel]) {
        play(store.liveItems(channels), channels.firstIndex(of: ch) ?? 0)
    }

    private func categories(_ cat: Catalog) -> some View {
        Menu {
            Picker("Category", selection: $store.liveCategory) {
                Text("All channels").tag("all")
                Text("Favorites").tag("fav")
                ForEach(cat.liveCategories.filter { !AppStore.isAdult($0.name) }) { Text($0.name).tag($0.id) }
            }
        } label: { Image(systemName: "line.3.horizontal.decrease.circle") }
        .accessibilityLabel("Category")
    }

    private func grid(_ channels: [LiveChannel], start: Date) -> some View {
        GeometryReader { geo in
            let side: CGFloat = geo.size.width > 600 ? 190 : 104
            let width = CGFloat(Self.hours * 60) * Self.perMinute
            ScrollView([.horizontal, .vertical]) {
                LazyVStack(alignment: .leading, spacing: 4, pinnedViews: .sectionHeaders) {
                    Section {
                        ForEach(channels) { ch in
                            GuideRow(channel: ch, start: start, side: side, wide: side > 150, onWatch: { watch(ch, channels) }) { p in
                                if p.start <= .now, p.end > .now { watch(ch, channels) } else { picked = Picked(channel: ch, programme: p) }
                            }
                        }
                    } header: { hoursBar(start: start, side: side) }
                }
                .frame(width: side + width, alignment: .leading)
                .frame(minHeight: geo.size.height, alignment: .top)
            }
            .id(start)   // a new day opens at its beginning
        }
    }

    private func hoursBar(start: Date, side: CGFloat) -> some View {
        HStack(spacing: 0) {
            Text(start.formatted(.dateTime.weekday(.abbreviated).day())).font(.caption.bold()).foregroundStyle(Theme.sub)
                .frame(width: side, height: 30).background(Theme.bg)
                .stayAtLeadingEdge().zIndex(1)
            ForEach(0..<(Self.hours * 2), id: \.self) { i in
                Text(start.addingTimeInterval(Double(i) * 1800).guideTime).font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundStyle(Theme.sub).padding(.leading, 6)
                    .frame(width: 30 * Self.perMinute, height: 30, alignment: .leading)
                    .overlay(alignment: .leading) { Rectangle().fill(.white.opacity(0.15)).frame(width: 1) }
            }
        }
        .background(Theme.bg.opacity(0.94))
        .accessibilityHidden(true)
    }
}

private extension View {
    /// Keeps a cell in place while the guide scrolls sideways under it.
    func stayAtLeadingEdge() -> some View {
        visualEffect { content, proxy in
            content.offset(x: max(0, proxy.bounds(of: .scrollView)?.minX ?? 0))
        }
    }
}

private struct GuideRow: View {
    let channel: LiveChannel
    let start: Date
    let side: CGFloat
    let wide: Bool
    let onWatch: () -> Void
    let onPick: (EpgEntry) -> Void
    @EnvironmentObject var store: AppStore
    @State private var programmes: [EpgEntry]?

    private var end: Date { start.addingTimeInterval(Double(GuideView.hours) * 3600) }

    var body: some View {
        HStack(spacing: 0) {
            Button(action: onWatch) {
                HStack(spacing: 8) {
                    ChannelLogo(name: channel.name, logo: channel.logo, size: wide ? 42 : 34)
                    Text(channel.name).font(wide ? .subheadline.bold() : .caption2.bold()).lineLimit(2).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 8)
                .frame(width: side, height: GuideView.rowHeight)
                .background(Theme.bg)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Watch \(channel.name)")
            .stayAtLeadingEdge()
            .zIndex(1)
            ZStack(alignment: .topLeading) {
                if let list = programmes {
                    let shown = list.filter { $0.end > start && $0.start < end }
                    if shown.isEmpty {
                        note(list.isEmpty ? "No guide information" : "Nothing listed for this day")
                    }
                    ForEach(shown, id: \.self) { cell($0) }
                } else {
                    note("Loading…")
                }
                nowLine
            }
            .frame(width: CGFloat(GuideView.hours * 60) * GuideView.perMinute, height: GuideView.rowHeight, alignment: .topLeading)
            .clipped()
        }
        .task(id: channel.id) { programmes = await store.guide(channel.id) }
    }

    private func note(_ text: String) -> some View {
        Text(text).font(.caption).foregroundStyle(Theme.sub).padding(.leading, 14).frame(height: GuideView.rowHeight)
    }

    private func x(_ d: Date) -> CGFloat { CGFloat(max(0, d.timeIntervalSince(start)) / 60) * GuideView.perMinute }

    private func cell(_ p: EpgEntry) -> some View {
        let now = Date.now, on = p.start <= now && p.end > now
        let left = x(p.start), w = max(x(min(p.end, end)) - left - 3, 4)
        return Button { onPick(p) } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(p.title.isEmpty ? "Programme" : p.title).font(.subheadline.weight(.semibold)).lineLimit(1)
                Text("\(p.start.guideTime) – \(p.end.guideTime)").font(.caption2.monospacedDigit()).foregroundStyle(Theme.sub).lineLimit(1)
            }
            .padding(.horizontal, w > 24 ? 10 : 0)
            .frame(width: w, height: GuideView.rowHeight, alignment: .leading)
            .background(on ? Theme.accent.opacity(0.26) : .white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(p.title), \(p.start.guideTime) to \(p.end.guideTime)\(on ? ", on now" : "")")
        .offset(x: left)
    }

    private var nowLine: some View {
        TimelineView(.everyMinute) { t in
            if t.date >= start, t.date < end {
                Rectangle().fill(.red).frame(width: 2, height: GuideView.rowHeight + 4).offset(x: x(t.date))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// A programme that isn't on now: when it is on, what it is about, and its channel.
private struct ProgrammeSheet: View {
    let picked: GuideView.Picked
    let onWatch: () -> Void

    var body: some View {
        let p = picked.programme
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) {
                    ChannelLogo(name: picked.channel.name, logo: picked.channel.logo, size: 44)
                    Text(picked.channel.name).font(.subheadline.bold()).foregroundStyle(Theme.sub)
                }
                Text(p.title).font(.title2.bold())
                Text("\(p.start.formatted(.dateTime.weekday(.wide).day().month())), \(p.start.guideTime) – \(p.end.guideTime)")
                    .font(.subheadline).foregroundStyle(Theme.sub)
                if let about = p.about { Text(about).font(.body) }
                Button(action: onWatch) { Label("Watch this channel now", systemImage: "play.fill").frame(maxWidth: .infinity) }
                    .buttonStyle(.borderedProminent).controlSize(.large).padding(.top, 6)
            }
            .padding(24).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// A channel's logo on a dark tile, or its initials.
struct ChannelLogo: View {
    let name: String
    let logo: String?
    let size: CGFloat

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12).fill(LinearGradient(colors: [Theme.accent.opacity(0.6), Color.purple.opacity(0.5)], startPoint: .topLeading, endPoint: .bottomTrailing))
            Text(name.split(separator: " ").prefix(3).map { String($0.prefix(1)) }.joined().uppercased()).font(.caption.weight(.black))
            if let l = logo, let u = URL(string: l) {
                AsyncImage(url: u) { $0.resizable().scaledToFit().padding(5).background(Color(white: 0.1)) } placeholder: { Color.clear }
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
