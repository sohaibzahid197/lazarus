package dev.lazarus.necromancer.stop

import java.text.Normalizer
import java.util.Locale

/**
 * The build-time `stop_aliases.json` asset generated from `@lazarus/brain` `stopAliasAsset()`:
 * `{"v":3,"aliases":[...],"trailingPunctuation":"...","stopMarker":"...",
 *   "wordRule":{"aliases":[...],"maxWords":5,"otherKeywords":[...]},
 *   "fillerRule":{"fillers":[...]},"phraseRule":{"phrases":[...],"messagingWords":[...]}}`.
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
    val fillers: Set<String>,
    /** Stop_Phrases in asset order, each already split on single spaces into 2 or more words. */
    val phrases: List<List<String>>,
    val messagingWords: Set<String>,
) {
    /**
     * Same steps as brain `stopKeywordCheck` (packages/brain/src/stopAliases.ts):
     * trim, empty → false, first whitespace-separated token, strip the trailing run of
     * [trailingPunctuation] characters, lowercase, membership in [aliases]; otherwise the
     * word, filler or phrase rule on the NFKC-normalized body.
     *
     * Whitespace follows the JS `trim()` / `\s` set ([JsWhitespace]) rather than Kotlin's
     * `Char.isWhitespace`, which differs on U+FEFF (JS: space, Kotlin: not) and
     * U+001C..U+001F (JS: not, Kotlin: space). Lowercasing uses `Locale.ROOT`, which matches
     * JS `toLowerCase()` for the alias scripts in use (Latin, Arabic/Urdu).
     */
    fun matches(body: String): Boolean {
        val trimmed = JsWhitespace.trim(body)
        if (trimmed.isEmpty()) return false
        val keyword = strippedKeyword(JsWhitespace.firstToken(trimmed))
        return keyword in aliases || matchesRules(normalize(body))
    }

    /** brain `stopRules`: the three rule-based checks on an already normalized body. */
    private fun matchesRules(normalized: String): Boolean {
        if (normalized.isEmpty()) return false
        val words = JsWhitespace.split(normalized)
        return matchesWordRule(words) || matchesFillerRule(words) || matchesPhraseRule(words)
    }

    /** brain `stopWordRule` on `normalizeMessage(body)`. Kept public for existing callers and tests. */
    fun matchesWordRule(body: String): Boolean {
        val normalized = normalize(body)
        return normalized.isNotEmpty() && matchesWordRule(JsWhitespace.split(normalized))
    }

    /**
     * brain `stopWordRule`: at most [maxWords] words, first word core not one of
     * [otherKeywords], and some word core is one of [wordAliases].
     */
    private fun matchesWordRule(words: List<String>): Boolean {
        if (words.size > maxWords) return false
        if (wordCore(words[0]) in otherKeywords) return false
        return words.any { wordCore(it) in wordAliases }
    }

    /**
     * brain `fillerStopRule`: word 0 is a filler and word 1 is a STOP alias, each with
     * trailing punctuation stripped and lowercased. No emoji removal.
     */
    private fun matchesFillerRule(words: List<String>): Boolean {
        if (words.size < 2) return false
        return strippedKeyword(words[0]) in fillers && strippedKeyword(words[1]) in aliases
    }

    /**
     * brain `stopPhraseRule`: at most [maxWords] words, first core not one of
     * [otherKeywords], a Stop_Phrase at consecutive cores, and either a Messaging_Word
     * core or the message is only that phrase.
     */
    private fun matchesPhraseRule(words: List<String>): Boolean {
        if (words.size > maxWords) return false
        val cores = words.map { wordCore(it) }
        if (cores[0] in otherKeywords) return false
        val phrase = findPhrase(cores) ?: return false
        return cores.any { it in messagingWords } || isPhraseOnly(cores, phrase)
    }

    /** brain `findPhrase`: the first phrase, in asset order, found at consecutive indexes. */
    private fun findPhrase(cores: List<String>): List<String>? =
        phrases.firstOrNull { phrase -> (0..cores.size - phrase.size).any { hasPhraseAt(cores, phrase, it) } }

    /** brain `isPhraseOnly`: the non-empty cores are exactly the phrase words. */
    private fun isPhraseOnly(cores: List<String>, phrase: List<String>): Boolean {
        val kept = cores.filter { it.isNotEmpty() }
        return kept.size == phrase.size && hasPhraseAt(kept, phrase, 0)
    }

    /** brain `strippedKeyword`: trailing [trailingPunctuation] run stripped, lowercased. */
    private fun strippedKeyword(word: String): String =
        word.trimEnd { it in trailingPunctuation }.lowercase(Locale.ROOT)

    companion object {
        const val SUPPORTED_VERSION = 3

        /** brain `normalizeMessage` for rule purposes: NFKC, then JS-whitespace trim. */
        private fun normalize(body: String): String =
            JsWhitespace.trim(Normalizer.normalize(body, Normalizer.Form.NFKC))

        /** brain `hasPhraseAt`: the phrase words appear in [cores] starting at [at]. */
        private fun hasPhraseAt(cores: List<String>, phrase: List<String>, at: Int): Boolean =
            phrase.indices.all { k -> cores.getOrNull(at + k) == phrase[k] }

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


        /** A list of strings, or null when [value] is not a list or holds a non-string. */
        private fun stringList(value: Any?): List<String>? =
            (value as? List<*>)?.map { it as? String ?: return null }

        /** A non-empty list of non-empty strings, or null. */
        private fun nonEmptyStrings(value: Any?): List<String>? =
            stringList(value)?.takeIf { list -> list.isNotEmpty() && list.none { it.isEmpty() } }

        /** Phrases split on single spaces; null unless every phrase has 2 or more non-empty words. */
        private fun splitPhrases(phrases: List<String>): List<List<String>>? =
            phrases.map { p -> p.split(' ').takeIf { w -> w.size >= 2 && w.none { it.isEmpty() } } ?: return null }

        private fun parseRoot(json: String): Map<*, *>? = try {
            MiniJson.parse(json) as? Map<*, *>
        } catch (e: IllegalArgumentException) {
            null
        }

        /** Parses the asset text; returns null unless it is valid JSON with `v == 3` and the expected fields. */
        fun parse(json: String): StopAliasAsset? {
            val root = parseRoot(json) ?: return null
            val v = root["v"] as? Double ?: return null
            if (v != SUPPORTED_VERSION.toDouble()) return null
            val aliases = nonEmptyStrings(root["aliases"]) ?: return null
            val punctuation = root["trailingPunctuation"] as? String ?: return null
            val marker = (root["stopMarker"] as? String)?.takeIf { it.isNotEmpty() } ?: return null
            val rule = root["wordRule"] as? Map<*, *> ?: return null
            val wordAliases = nonEmptyStrings(rule["aliases"]) ?: return null
            val maxWords = (rule["maxWords"] as? Double ?: return null).toInt()
            if (maxWords < 1) return null
            val others = stringList(rule["otherKeywords"]) ?: return null
            val fillerRule = root["fillerRule"] as? Map<*, *> ?: return null
            val fillers = nonEmptyStrings(fillerRule["fillers"]) ?: return null
            val phraseRule = root["phraseRule"] as? Map<*, *> ?: return null
            val phrases = splitPhrases(nonEmptyStrings(phraseRule["phrases"]) ?: return null) ?: return null
            val messaging = nonEmptyStrings(phraseRule["messagingWords"]) ?: return null
            return StopAliasAsset(
                aliases.toSet(), punctuation, marker, wordAliases.toSet(), maxWords, others.toSet(),
                fillers.toSet(), phrases, messaging.toSet(),
            )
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
