package expo.modules.islamiccore

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject

class PrayerWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)
  override fun onDisabled(context: Context) = alarms(context).cancel(tick(context))

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == TICK) refresh(context) else super.onReceive(context, intent)
  }

  companion object {
    private const val TICK = "expo.modules.islamiccore.NEXT_PRAYER"
    private fun storage(context: Context) = context.getSharedPreferences("prayer-widget", Context.MODE_PRIVATE)
    private fun alarms(context: Context) = requireNotNull(context.getSystemService(AlarmManager::class.java))
    private fun tick(context: Context) = PendingIntent.getBroadcast(context, 0,
      Intent(context, PrayerWidget::class.java).setAction(TICK), PendingIntent.FLAG_IMMUTABLE)

    fun save(context: Context, json: String) {
      storage(context).edit().putString("schedule", json).apply()
      refresh(context)
    }

    private fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, PrayerWidget::class.java))
      if (ids.isEmpty()) return
      val data = runCatching { JSONObject(storage(context).getString("schedule", "{}") ?: "{}") }
        .getOrDefault(JSONObject())
      val now = System.currentTimeMillis()
      val next = data.optJSONArray("rows")?.let { rows ->
        (0 until rows.length()).asSequence().mapNotNull { rows.optJSONObject(it) }
          .firstOrNull { it.optLong("at") > now }
      }
      val panel = RemoteViews(context.packageName, R.layout.prayer_widget)
      panel.setTextViewText(R.id.prayer_title, data.optString("title", "الصلاة القادمة"))
      panel.setTextViewText(R.id.prayer_name, next?.optString("name") ?: data.optString("refresh", "افتح التطبيق للتحديث"))
      panel.setTextViewText(R.id.prayer_time, next?.optString("clock") ?: "")
      panel.setTextViewText(R.id.prayer_zone, if (next != null) data.optString("zone") else "")
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        panel.setOnClickPendingIntent(R.id.prayer_panel, PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE))
      }
      manager.updateAppWidget(ids, panel)
      val alarm = alarms(context)
      alarm.cancel(tick(context))
      if (next != null) alarm.set(AlarmManager.RTC, next.getLong("at"), tick(context))
    }
  }
}
