package dev.lazarus.necromancer.stop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.FileNotFoundException

/**
 * Requirements 9.13, 17.7: the Kotlin fallback reads the asset generated from @lazarus/brain
 * and gives the same answers as brain `stopKeywordCheck` (stopAliases.unit.test.ts).
 * roman-urdu-gaps Requirements 1.6, 2.12, 2.13, 3.17: the v3 asset and the shared
 * `packages/brain/fixtures/stop-parity.json` cases.
 */
class StopKeywordCheckTest {
    private val assetText: String by lazy {
        val path = System.getProperty("lazarus.stopAliasesPath")
            ?: error("lazarus.stopAliasesPath not set; run via Gradle")
        File(path).readText(Charsets.UTF_8)
    }

    private val parityCases: List<Pair<String, Boolean>> by lazy {
        val path = System.getProperty("lazarus.stopParityPath")
            ?: error("lazarus.stopParityPath not set; run via Gradle")
        val root = MiniJson.parse(File(path).readText(Charsets.UTF_8)) as List<*>
        root.map { item ->
            val case = item as Map<*, *>
            (case["body"] as String) to (case["stop"] as Boolean)
        }
    }

    /** [assetText] with its `"v":3` replaced by `"v":[version]`. */
    private fun withVersion(version: Int): String {
        val replaced = assetText.replace("\"v\":3", "\"v\":$version")
        assertNotEquals("asset must contain \"v\":3", assetText, replaced)
        return replaced
    }

    /** [assetText] without the top-level `"[field]":{...}` object (its values hold no braces). */
    private fun withoutField(field: String): String {
        val removed = assetText.replace(Regex(",\"$field\":\\{[^}]*\\}"), "")
        assertNotEquals("asset must contain $field", assetText, removed)
        return removed
    }

    private fun realCheck(logs: MutableList<String> = mutableListOf()) =
        StopKeywordCheck(readAsset = { assetText }, log = { logs.add(it) })

    @Test
    fun matchesBrainPassExamples() {
        val check = realCheck()
        listOf("STOP", "stop!", "Band.", "بند", "  STOP please", "please stop", "!!! stop", "please stop sending me messages", "please stop sending me so many messages now", "ＳＴＯＰ", "Stop 🙏", "🛑 stop").forEach {
            assertTrue("expected match for '$it'", check.matches(it))
        }
    }

    @Test
    fun rejectsBrainFailExamples() {
        val check = realCheck()
        listOf("STOPPED", "", "darwaza band karo", "help me stop", "bus stopped").forEach {
            assertFalse("expected no match for '$it'", check.matches(it))
        }
    }

    @Test
    fun realAssetGivesStopMarkerAndLogsNothing() {
        val logs = mutableListOf<String>()
        val check = realCheck(logs)
        assertEquals("STOP", check.stopMarker())
        assertTrue(logs.isEmpty())
    }

    @Test
    fun missingAssetReturnsFalseAndLogsOnce() {
        val logs = mutableListOf<String>()
        val check = StopKeywordCheck(
            readAsset = { throw FileNotFoundException(StopKeywordCheck.ASSET_NAME) },
            log = { logs.add(it) },
        )
        repeat(3) { assertFalse(check.matches("STOP")) }
        assertNull(check.stopMarker())
        assertEquals(listOf(StopKeywordCheck.UNREADABLE_LINE), logs)
    }

    @Test
    fun everyParityCaseMatchesTheBrain() {
        val check = realCheck()
        assertTrue(parityCases.isNotEmpty())
        val mismatches = parityCases.filter { (body, stop) -> check.matches(body) != stop }
        assertEquals("parity mismatches: $mismatches", emptyList<Pair<String, Boolean>>(), mismatches)
    }

    @Test
    fun unsupportedVersionsReturnFalseAndLogOnce() {
        listOf(2, 4).forEach { version ->
            val asset = withVersion(version)
            val logs = mutableListOf<String>()
            val check = StopKeywordCheck(readAsset = { asset }, log = { logs.add(it) })
            repeat(2) { assertFalse(check.matches("STOP")) }
            assertNull(check.stopMarker())
            assertEquals("v$version", 1, logs.size)
        }
    }

    @Test
    fun invalidJsonReturnsFalse() {
        val logs = mutableListOf<String>()
        val check = StopKeywordCheck(readAsset = { "{not json" }, log = { logs.add(it) })
        assertFalse(check.matches("STOP"))
        assertEquals(1, logs.size)
    }

    @Test
    fun parseAcceptsOnlyVersionThree() {
        assertNotNull(StopAliasAsset.parse(assetText))
        assertNull(StopAliasAsset.parse(withVersion(2)))
        assertNull(StopAliasAsset.parse(withVersion(4)))
    }

    @Test
    fun parseRejectsAssetWithoutFillerOrPhraseRule() {
        assertNull(StopAliasAsset.parse(withoutField("fillerRule")))
        assertNull(StopAliasAsset.parse(withoutField("phraseRule")))
    }

    @Test
    fun wordCoreStripsEmojiAndPunctuationLikeTheBrain() {
        assertEquals("stop", StopAliasAsset.wordCore("\"Stop!\""))
        assertEquals("stop", StopAliasAsset.wordCore("stop🙏"))
        assertEquals("stop", StopAliasAsset.wordCore("🛑stop"))
        assertEquals("", StopAliasAsset.wordCore("🙏"))
    }

    @Test
    fun parseRejectsAssetWithoutWordRule() {
        assertNull(StopAliasAsset.parse("{\"v\":3,\"aliases\":[\"stop\"],\"trailingPunctuation\":\".\",\"stopMarker\":\"STOP\"}"))
    }
}
