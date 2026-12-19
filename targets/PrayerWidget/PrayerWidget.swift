import SwiftUI
import WidgetKit

private struct Schedule: Decodable {
    struct Row: Decodable {
        let at: Double
        let name: String
        let clock: String
        var instant: Date { Date(timeIntervalSince1970: at / 1000) }
    }
    let title: String
    let refresh: String
    let zone: String
    let rtl: Bool
    let rows: [Row]

    static func load() -> Schedule {
        if let json = UserDefaults(suiteName: "group.org.saadmusbeh.quranadhanqibla")?.string(forKey: "prayers"),
           let schedule = try? JSONDecoder().decode(Schedule.self, from: Data(json.utf8)) {
            return schedule
        }
        return Schedule(title: "الصلاة القادمة", refresh: "افتح التطبيق للتحديث", zone: "", rtl: true, rows: [])
    }
}

private struct Entry: TimelineEntry {
    let date: Date
    let schedule: Schedule
    var next: Schedule.Row? { schedule.rows.first { $0.instant > date } }
}

private struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), schedule: .load()) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(placeholder(in: context))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = Date()
        let schedule = Schedule.load()
        let dates = [now] + schedule.rows.map(\.instant).filter { $0 > now }
        completion(Timeline(entries: dates.map { Entry(date: $0, schedule: schedule) }, policy: .never))
    }
}

@main
struct PrayerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PrayerWidget", provider: Provider()) { entry in
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.schedule.title).font(.caption).foregroundStyle(.yellow)
                if let next = entry.next {
                    Text(next.name).font(.title2.bold())
                    Text(next.clock).font(.headline)
                    Text(entry.schedule.zone).font(.caption2)
                } else {
                    Text(entry.schedule.refresh).font(.headline)
                }
            }
            .minimumScaleFactor(0.75)
            .foregroundStyle(.white)
            .environment(\.layoutDirection, entry.schedule.rtl ? .rightToLeft : .leftToRight)
            .containerBackground(Color(red: 0.08, green: 0.2, blue: 0.18), for: .widget)
        }
        .configurationDisplayName("الصلاة القادمة · Next prayer")
        .description("مواقيت الصلاة · Prayer times")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
