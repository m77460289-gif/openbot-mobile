package run.openbot.mobile.data.local
import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import run.openbot.mobile.core.model.AgentProfile
import run.openbot.mobile.core.model.AgentProvider
class AgentProfileDatabase(context: Context) : SQLiteOpenHelper(context.applicationContext, DATABASE_NAME, null, DATABASE_VERSION) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE $TABLE_PROFILES (id TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, executable TEXT NOT NULL, created_at INTEGER NOT NULL)""".trimIndent())
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) { }
    fun getAllProfiles(): List<AgentProfile> {
        val columns = arrayOf("id", "name", "provider", "executable", "created_at")
        return readableDatabase.query(TABLE_PROFILES, columns, null, null, null, null, "created_at DESC").use { cursor ->
            buildList {
                while (cursor.moveToNext()) {
                    val provider = runCatching { AgentProvider.valueOf(cursor.getString(cursor.getColumnIndexOrThrow("provider"))) }.getOrNull() ?: continue
                    add(AgentProfile(cursor.getString(cursor.getColumnIndexOrThrow("id")), cursor.getString(cursor.getColumnIndexOrThrow("name")), provider, cursor.getString(cursor.getColumnIndexOrThrow("executable")), cursor.getLong(cursor.getColumnIndexOrThrow("created_at"))))
                }
            }
        }
    }
    fun insertProfile(profile: AgentProfile) {
        val values = ContentValues().apply {
            put("id", profile.id); put("name", profile.name); put("provider", profile.provider.name)
            put("executable", profile.executable); put("created_at", profile.createdAtEpochMillis)
        }
        writableDatabase.insertOrThrow(TABLE_PROFILES, null, values)
    }
    fun deleteProfile(profileId: String): Boolean = writableDatabase.delete(TABLE_PROFILES, "id = ?", arrayOf(profileId)) > 0
    private companion object { const val DATABASE_NAME = "openbot_mobile.db"; const val DATABASE_VERSION = 1; const val TABLE_PROFILES = "agent_profiles" }
}
