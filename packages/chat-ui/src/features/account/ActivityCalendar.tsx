import type { ProfileOverview } from './types';
export default function ActivityCalendar({ activity }: { activity: ProfileOverview['activity'] }) {
  const counts = new Map(activity.map((day) => [day.date, day.messages]));
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = new Date(today - (364 - index) * 86400000).toISOString().slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
  return (
    <section className="profile-activity">
      <h3>Conversation activity</h3>
      <p>Messages you sent in saved conversations over the past year. Days use UTC.</p>
      <div className="profile-calendar-scroll">
        <div
          className="profile-calendar"
          role="img"
          aria-label={`Activity over the past year: ${activity.reduce((total, day) => total + day.messages, 0)} messages across ${activity.length} active days.`}
        >
          {days.map((day) => (
            <span
              key={day.date}
              data-level={
                day.count === 0
                  ? 0
                  : day.count < 5
                    ? 1
                    : day.count < 15
                      ? 2
                      : day.count < 30
                        ? 3
                        : 4
              }
              title={`${day.date}: ${day.count} messages`}
            />
          ))}
        </div>
      </div>
      <div className="profile-activity-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <i key={level} data-level={level} />
        ))}
        <span>More</span>
      </div>
      <details>
        <summary>Activity details</summary>
        <ul className="profile-activity-list">
          {activity.length ? (
            activity.map((day) => (
              <li key={day.date}>
                <time dateTime={day.date}>{day.date}</time>
                <span>{day.messages} messages</span>
              </li>
            ))
          ) : (
            <li>No saved message activity yet.</li>
          )}
        </ul>
      </details>
    </section>
  );
}
