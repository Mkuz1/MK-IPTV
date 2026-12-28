import SwiftUI
import AVFoundation

/// The lower half of the player on a partially folded iPhone Duo: what to watch next, while the video plays above.
struct HalfFoldedPanel: View {
    @ObservedObject var model: PlayerModel

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if model.current.kind == "live" {
                LiveNow(item: model.current)
            } else {
                PlaybackControls(model: model)
            }
            if model.items.count > 1 { queue }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.top, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .foregroundStyle(.white)
        .background(AmbientBackground())
        .clipped()   // the background reaches past its safe areas, which would cover the video above the fold
    }

    private var queue: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    ForEach(Array(model.items.enumerated()), id: \.offset) { i, item in
                        QueueRow(item: item, playing: i == model.index) { if i != model.index { model.load(i) } }.id(i)
                    }
                }
                .padding(.bottom, 20)
            }
            .onAppear { proxy.scrollTo(model.index, anchor: .center) }
            .onChange(of: model.index) { _, i in withAnimation { proxy.scrollTo(i, anchor: .center) } }
        }
    }
}

/// The programme on now on the channel being watched, and the next one.
private struct LiveNow: View {
    let item: PlayItem
    @EnvironmentObject var store: AppStore
    @State private var epg: [EpgEntry] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text("ON NOW").font(.caption2.weight(.black)).kerning(1.5).foregroundStyle(.red)
                Spacer()
                if let now = epg.first { Text("\(now.start.guideTime) – \(now.end.guideTime)").font(.caption.monospacedDigit()).foregroundStyle(Theme.sub) }
            }
            Text(epg.first?.title ?? item.title).font(.title3.weight(.heavy)).lineLimit(1)
            if let now = epg.first { ProgressLine(fraction: now.fraction) }
            if let next = epg.dropFirst().first {
                Text("Next at \(next.start.guideTime): \(next.title)").font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
            }
        }
        .padding(14).glass(20)
        .task(id: item.itemId) { epg = await store.epg(Int(item.itemId) ?? 0) }
    }
}

private struct QueueRow: View {
    let item: PlayItem
    let playing: Bool
    let onTap: () -> Void
    @EnvironmentObject var store: AppStore
    @State private var epg: [EpgEntry] = []

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 12) {
                if item.kind == "live" {
                    ChannelLogo(name: item.title, logo: item.image, size: 42)
                } else {
                    Poster(url: item.image, title: "", radius: 10).frame(width: 74, height: 42)
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(epg.first?.title ?? item.title).font(.subheadline.bold()).lineLimit(1)
                    if let now = epg.first {
                        Text(item.title).font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
                        ProgressLine(fraction: now.fraction)
                    } else if let s = item.subtitle {
                        Text(s).font(.caption).foregroundStyle(Theme.sub).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                if playing { Image(systemName: "speaker.wave.2.fill").foregroundStyle(Theme.accent) }
            }
            .padding(8)
            .background(playing ? Theme.accent.opacity(0.16) : .white.opacity(0.05), in: RoundedRectangle(cornerRadius: 16))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(playing ? .isSelected : [])
        .task(id: item.id) { if item.kind == "live" { epg = await store.epg(Int(item.itemId) ?? 0) } }
    }
}

/// Large controls for a film or an episode, within thumbs' reach while the phone stands on a table.
private struct PlaybackControls: View {
    @ObservedObject var model: PlayerModel
    @State private var position = 0.0
    @State private var length = 0.0
    @State private var playing = true
    @State private var dragging = false
    private let tick = Timer.publish(every: 0.5, on: .main, in: .common).autoconnect()

    var body: some View {
        VStack(spacing: 12) {
            VStack(spacing: 2) {
                Text(model.current.title).font(.headline).lineLimit(1)
                if let s = model.current.subtitle { Text(s).font(.caption).foregroundStyle(Theme.sub).lineLimit(1) }
            }
            Slider(value: $position, in: 0...max(length, 1)) { editing in
                dragging = editing
                if !editing { seek(position) }
            }
            .disabled(length == 0)
            .accessibilityLabel("Position")
            HStack {
                Text(clock(position))
                Spacer()
                Text(length > 0 ? "-\(clock(length - position))" : "")
            }
            .font(.caption.monospacedDigit()).foregroundStyle(Theme.sub)
            HStack(spacing: 34) {
                button("gobackward.10", "Back 10 seconds", 26) { seek(position - 10) }
                button(playing ? "pause.fill" : "play.fill", playing ? "Pause" : "Play", 38) {
                    playing ? model.player.pause() : model.player.play()
                    playing.toggle()
                }
                button("goforward.10", "Forward 10 seconds", 26) { seek(position + 10) }
            }
        }
        .padding(16).frame(maxWidth: .infinity).glass(22)
        .onReceive(tick) { _ in update() }
    }

    private func button(_ icon: String, _ label: String, _ size: CGFloat, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon).font(.system(size: size, weight: .semibold)).frame(width: 64, height: 56).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(label)
    }

    private func update() {
        playing = model.player.timeControlStatus != .paused
        let d = model.player.currentItem?.duration.seconds ?? 0
        length = d.isFinite ? d : 0
        let p = model.player.currentTime().seconds
        if !dragging, p.isFinite { position = min(max(p, 0), max(length, 1)) }
    }

    private func seek(_ s: Double) {
        position = min(max(s, 0), max(length, 0))
        model.player.seek(to: CMTime(seconds: position, preferredTimescale: 600))
    }

    private func clock(_ s: Double) -> String {
        let t = Int(max(s, 0)), h = t / 3600
        return h > 0 ? String(format: "%d:%02d:%02d", h, t / 60 % 60, t % 60) : String(format: "%d:%02d", t / 60, t % 60)
    }
}
