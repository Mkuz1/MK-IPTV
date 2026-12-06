package com.mk.iptv.data

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.ConcurrentHashMap

/** Loads and caches the Xtream catalog of the active playlist. */
class CatalogRepository(private val api: XtreamApi, private val store: LocalStore, cacheRoot: java.io.File) {

    private val diskDir = java.io.File(cacheRoot, "catalog").apply { mkdirs() }
    private val json = kotlinx.serialization.json.Json { ignoreUnknownKeys = true }
    private val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO)
    @Volatile private var refreshing: String? = null

    private fun diskFile(id: String) = java.io.File(diskDir, "$id.json.gz")

    private fun readDisk(id: String): Catalog? = runCatching {
        val f = diskFile(id)
        if (!f.exists()) return null
        java.util.zip.GZIPInputStream(f.inputStream().buffered()).use { json.decodeFromString(CatalogSnapshot.serializer(), it.readBytes().decodeToString()).toCatalog() }
    }.getOrNull()

    private fun writeDisk(id: String, c: Catalog) = runCatching {
        val tmp = java.io.File(diskDir, "$id.tmp")
        java.util.zip.GZIPOutputStream(tmp.outputStream().buffered()).use { it.write(json.encodeToString(CatalogSnapshot.serializer(), CatalogSnapshot.of(c)).toByteArray()) }
        tmp.renameTo(diskFile(id))
    }

    private val _state = MutableStateFlow<CatalogState>(CatalogState.Idle)
    val state: StateFlow<CatalogState> = _state.asStateFlow()

    @Volatile var playlistId: String? = null
        private set
    private val mutex = Mutex()
    private val catalogs = ConcurrentHashMap<String, Catalog>()
    private val vodInfoCache = ConcurrentHashMap<String, VodInfo>()
    private val seriesInfoCache = ConcurrentHashMap<String, SeriesInfo>()
    private val epgCache = ConcurrentHashMap<String, Pair<Long, List<EpgEntry>>>()

    fun creds(p: Playlist) = Creds(p.server, p.username, Crypto.decrypt(p.passwordEnc))
    fun creds(playlistId: String?) = store.playlist(playlistId)?.let { creds(it) }

    val current: Catalog? get() = (state.value as? CatalogState.Ready)?.catalog

    /** Switch to [playlistId] and load its catalog (from memory unless [force]). */
    suspend fun load(playlistId: String, force: Boolean = false) = mutex.withLock {
        val p = store.playlist(playlistId) ?: return@withLock
        this.playlistId = playlistId
        val cached = catalogs[playlistId]
        val maxAge = if (p.autoRefresh) 24 * 3600_000L else Long.MAX_VALUE
        if (!force && cached != null && System.currentTimeMillis() - cached.loadedAt < maxAge) {
            _state.value = CatalogState.Ready(cached); return@withLock
        }
        // Instant start: show the on-disk copy right away and refresh it in the background.
        if (!force && cached == null) {
            val disk = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { readDisk(playlistId) }
            if (disk != null) {
                catalogs[playlistId] = disk
                _state.value = CatalogState.Ready(disk)
                if (System.currentTimeMillis() - disk.loadedAt > minOf(maxAge, 6 * 3600_000L)) refreshInBackground(playlistId)
                return@withLock
            }
        }
        _state.value = CatalogState.Loading("Connecting to ${p.name}…")
        try {
            val c = creds(p)
            val auth = runCatching { api.authenticate(c) }.getOrNull()
            if (auth != null && !auth.ok) throw IllegalStateException(auth.message ?: "Login failed")
            _state.value = CatalogState.Loading("Loading channels, movies & series…")
            val cat = fetchAll(c)
            catalogs[playlistId] = cat
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { writeDisk(playlistId, cat) }
            store.upsertPlaylist(
                (store.playlist(playlistId) ?: p).copy(
                    lastSync = System.currentTimeMillis(),
                    status = auth?.status ?: p.status,
                    expiry = auth?.expiry ?: p.expiry,
                    activeCons = auth?.activeCons ?: p.activeCons,
                    maxCons = auth?.maxCons ?: p.maxCons,
                    liveCount = cat.live.size, movieCount = cat.vod.size, seriesCount = cat.series.size,
                )
            )
            _state.value = CatalogState.Ready(cat)
        } catch (e: Exception) {
            _state.value = CatalogState.Error(e.message ?: "Could not load playlist", cached)
        }
    }

    /** Two requests at a time at most: many panels block clients that open several at once (flood protection). */
    private suspend fun fetchAll(c: Creds): Catalog = coroutineScope {
        val gate = kotlinx.coroutines.sync.Semaphore(2)
        suspend fun <T> one(block: suspend () -> List<T>): List<T> = gate.withPermit { runCatching { block() }.getOrDefault(emptyList()) }
        val lc = async { one { api.liveCategories(c) } }
        val l = async { one { api.liveStreams(c) } }
        val vc = async { one { api.vodCategories(c) } }
        val v = async { one { api.vodStreams(c) } }
        val sc = async { one { api.seriesCategories(c) } }
        val s = async { one { api.series(c) } }
        Catalog(lc.await(), l.await(), vc.await(), v.await(), sc.await(), s.await(), System.currentTimeMillis())
    }

    private val _refreshingNow = kotlinx.coroutines.flow.MutableStateFlow(false)
    /** True while the user-triggered (or background) library refresh is running. */
    val refreshingNow: StateFlow<Boolean> = _refreshingNow.asStateFlow()

    /** Silent refresh: the UI keeps showing the cached catalog until the fresh one is ready. */
    private fun refreshInBackground(playlistId: String) {
        scope.launch { runCatching { refreshNow(playlistId) } }
    }

    /**
     * Re-downloads the whole library from the provider while the current one stays on screen.
     * Returns the new catalog; throws with a readable message on failure (old library is kept).
     */
    suspend fun refreshNow(playlistId: String): Catalog {
        if (refreshing == playlistId) throw IllegalStateException("Already refreshing")
        refreshing = playlistId
        _refreshingNow.value = true
        try {
            return kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                val p = store.playlist(playlistId) ?: throw IllegalStateException("Playlist not found")
                val c = creds(p)
                val auth = runCatching { api.authenticate(c) }.getOrNull()
                if (auth != null && !auth.ok) throw IllegalStateException(auth.message ?: "Login failed")
                val cat = fetchAll(c)
                if (cat.vod.isEmpty() && cat.series.isEmpty() && cat.live.isEmpty()) throw IllegalStateException("The server returned an empty library")
                writeDisk(playlistId, cat)
                catalogs[playlistId] = cat
                vodInfoCache.keys.removeAll { it.startsWith("$playlistId:") }
                seriesInfoCache.keys.removeAll { it.startsWith("$playlistId:") }
                epgCache.keys.removeAll { it.startsWith("$playlistId:") }
                if (this@CatalogRepository.playlistId == playlistId) _state.value = CatalogState.Ready(cat)
                store.upsertPlaylist((store.playlist(playlistId) ?: p).copy(
                    lastSync = System.currentTimeMillis(), status = auth?.status ?: p.status, expiry = auth?.expiry ?: p.expiry,
                    activeCons = auth?.activeCons ?: p.activeCons, maxCons = auth?.maxCons ?: p.maxCons,
                    liveCount = cat.live.size, movieCount = cat.vod.size, seriesCount = cat.series.size,
                ))
                cat
            }
        } finally {
            refreshing = null
            _refreshingNow.value = false
        }
    }

    fun clear(playlistId: String) {
        catalogs.remove(playlistId)
        diskFile(playlistId).delete()
        if (this.playlistId == playlistId) { this.playlistId = null; _state.value = CatalogState.Idle }
    }

    suspend fun vodInfo(id: Int): VodInfo? {
        val pid = playlistId ?: return null
        vodInfoCache["$pid:$id"]?.let { return it }
        val c = creds(pid) ?: return null
        return runCatching { api.vodInfo(c, id) }.getOrNull()?.also { vodInfoCache["$pid:$id"] = it }
    }

    suspend fun seriesInfo(id: Int, playlistId: String? = this.playlistId): SeriesInfo? {
        val pid = playlistId ?: return null
        seriesInfoCache["$pid:$id"]?.let { return it }
        val c = creds(pid) ?: return null
        return runCatching { api.seriesInfo(c, id) }.getOrNull()?.also { seriesInfoCache["$pid:$id"] = it }
    }

    fun cachedEpg(streamId: Int): List<EpgEntry>? {
        val pid = playlistId ?: return null
        val e = epgCache["$pid:$streamId"] ?: return null
        val now = System.currentTimeMillis()
        // invalidate when the current programme has ended
        if (now - e.first > 30 * 60_000 || (e.second.firstOrNull()?.end ?: Long.MAX_VALUE) < now) return null
        return e.second
    }

    suspend fun epg(streamId: Int): List<EpgEntry> {
        cachedEpg(streamId)?.let { return it }
        val pid = playlistId ?: return emptyList()
        val p = store.playlist(pid) ?: return emptyList()
        if (!p.loadEpg) return emptyList()
        val now = System.currentTimeMillis()
        val list = runCatching { api.shortEpg(creds(p), streamId, 4) }.getOrDefault(emptyList())
            .filter { it.end > now }.take(2)
        epgCache["$pid:$streamId"] = now to list
        return list
    }

    companion object {
        private val adultWords = listOf("adult", "xxx", "18+", "+18", "porn", "for adults", "erotic")
        fun isAdult(name: String) = adultWords.any { name.contains(it, ignoreCase = true) }
    }
}
