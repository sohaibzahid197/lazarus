package dev.lazarus.necromancer.stop

import java.text.Normalizer
import java.util.Locale

/**
 * The build-time `stop_aliases.json` asset generated from `@lazarus/brain` `stopAliasAsset()`:
 * `{"v":2,"aliases":[...],"trailingPunctuation":"...","stopMarker":"...",
 *   "wordRule":{"aliases":[...],"maxWords":5,"otherKeywords":[...]}}`.
 * Kotlin keeps no keyword, punctuation or marker literal (Requirement 9.13, 17.7).
 * Pure Kotlin, no Android dependencies.
 */
class StopAliasAsset private constructor(
    val aliases: Set<String>,
    val trailingPunctuation: String,
    val stopMarker: String,
    val wordAliases: Set<String>,
    val maxWords: Int,
    val otherKeywords: Set<String>,
) {
    /**
     * Same steps as brain `stopKeywordCheck` (packages/brain/src/stopAliases.ts):
     * trim, empty → false, first whitespace-separated token, strip the trailing run of
     * [trailingPunctuation] characters, lowercase, membership in [aliases].
     *
     * Whitespace follows the JS `trim()` / `\s` set ([JsWhitespace]) rather than Kotlin's
     * `Char.isWhitespace`, which differs on U+FEFF (JS: space, Kotlin: not) and
     * U+001C..U+001F (JS: not, Kotlin: space). Lowercasing uses `Locale.ROOT`, which matches
     * JS `toLowerCase()` for the alias scripts in use (Latin, Arabic/Urdu).
     */
    fun matches(body: String): Boolean {
        val trimmed = JsWhitespace.trim(body)
        if (trimmed.isEmpty()) return false
        val token = JsWhitespace.firstToken(trimmed)
        val keyword = token.trimEnd { it in trailingPunctuation }.lowercase(Locale.ROOT)
        return keyword in aliases || matchesWordRule(body)
    }

    /**
     * Same steps as brain `stopWordRule` on `normalizeMessage(body)`: NFKC, split on
     * whitespace, at most [maxWords] words, first word not one of [otherKeywords], and some
     * word, with punctuation, symbols (emoji), marks and format characters cut from both
     * ends and lowercased, is one of [wordAliases] ("please stop sending me messages").
     */
    fun matchesWordRule(body: String): Boolean {
        val normalized = JsWhitespace.trim(Normalizer.normalize(body, Normalizer.Form.NFKC))
        if (normalized.isEmpty()) return false
        val words = JsWhitespace.split(normalized)
        if (words.size > maxWords) return false
        if (wordCore(words[0]) in otherKeywords) return false
        return words.any { wordCore(it) in wordAliases }
    }

    companion object {
        const val SUPPORTED_VERSION = 2

        /** Unicode categories P*, S*, M* and Cf, matching JS `[\p{P}\p{S}\p{M}\p{Cf}]`. */
        private val EDGE_TYPES: Set<Int> = setOf(
            Character.CONNECTOR_PUNCTUATION, Character.DASH_PUNCTUATION, Character.START_PUNCTUATION,
            Character.END_PUNCTUATION, Character.INITIAL_QUOTE_PUNCTUATION, Character.FINAL_QUOTE_PUNCTUATION,
            Character.OTHER_PUNCTUATION, Character.MATH_SYMBOL, Character.CURRENCY_SYMBOL,
            Character.MODIFIER_SYMBOL, Character.OTHER_SYMBOL, Character.NON_SPACING_MARK,
            Character.ENCLOSING_MARK, Character.COMBINING_SPACING_MARK, Character.FORMAT,
        ).map { it.toInt() }.toSet()

        private fun isEdge(codePoint: Int): Boolean = Character.getType(codePoint) in EDGE_TYPES

        /** brain `wordCore`: cut edge code points from both ends, then lowercase. */
        fun wordCore(word: String): String {
            var start = 0
            var end = word.length
            while (start < end && isEdge(word.codePointAt(start))) start += Character.charCount(word.codePointAt(start))
            while (end > start && isEdge(word.codePointBefore(end))) end -= Character.charCount(word.codePointBefore(end))
            return word.substring(start, end).lowercase(Locale.ROOT)
        }



        /** Parses the asset text; returns null unless it is valid JSON with `v == 2` and the expected fields. */
        fun parse(json: String): StopAliasAsset? {
            val root = try {
                MiniJson.parse(json)
            } catch (e: IllegalArgumentException) {
                return null
            } as? Map<*, *> ?: return null
            val v = root["v"] as? Double ?: return null
            if (v != SUPPORTED_VERSION.toDouble()) return null
            val rawAliases = root["aliases"] as? List<*> ?: return null
            val aliases = rawAliases.map { it as? String ?: return null }
            if (aliases.isEmpty() || aliases.any { it.isEmpty() }) return null
            val punctuation = root["trailingPunctuation"] as? String ?: return null
            val marker = root["stopMarker"] as? String ?: return null
            if (marker.isEmpty()) return null
            val rule = root["wordRule"] as? Map<*, *> ?: return null
            val wordAliases = (rule["aliases"] as? List<*> ?: return null).map { it as? String ?: return null }
            val maxWords = (rule["maxWords"] as? Double ?: return null).toInt()
            val others = (rule["otherKeywords"] as? List<*> ?: return null).map { it as? String ?: return null }
            if (wordAliases.isEmpty() || wordAliases.any { it.isEmpty() } || maxWords < 1) return null
            return StopAliasAsset(aliases.toSet(), punctuation, marker, wordAliases.toSet(), maxWords, others.toSet())
        }
    }
}

/** The ECMAScript WhiteSpace + LineTerminator set used by JS `String.prototype.trim` and `\s`. */
internal object JsWhitespace {
    fun isJsWhitespace(c: Char): Boolean = when (c) {
        '\u0009', '\u000A', '\u000B', '\u000C', '\u000D', '\u0020', '\u00A0',
        '\u2028', '\u2029', '\uFEFF' -> true
        else -> Character.getType(c) == Character.SPACE_SEPARATOR.toInt()
    }

    fun trim(s: String): String = s.trim { isJsWhitespace(it) }

    /** Words of [s] split on runs of JS whitespace; [s] must already be trimmed and non-empty. */
    fun split(s: String): List<String> {
        val words = mutableListOf<String>()
        val current = StringBuilder()
        for (c in s) {
            if (isJsWhitespace(c)) {
                if (current.isNotEmpty()) { words.add(current.toString()); current.clear() }
            } else {
                current.append(c)
            }
        }
        if (current.isNotEmpty()) words.add(current.toString())
        return words
    }

    /** Text before the first whitespace character; [s] must already be trimmed. */
    fun firstToken(s: String): String {
        val end = s.indexOfFirst { isJsWhitespace(it) }
        return if (end < 0) s else s.substring(0, end)
    }
}
