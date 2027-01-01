/**
 * Decodifica entidades HTML como &iexcl;, &iquest;, &quot;, &amp;, etc.
 */
export function decodeHtmlEntities(raw: string): string {
  if (!raw) return ''
  const entities: Record<string, string> = {
    '&iexcl;': '¡',
    '&iquest;': '¿',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&nbsp;': ' ',
    '&mdash;': '—',
    '&ndash;': '–',
    '&copy;': '©',
    '&reg;': '®',
    '&aacute;': 'á',
    '&eacute;': 'é',
    '&iacute;': 'í',
    '&oacute;': 'ó',
    '&uacute;': 'ú',
    '&uuml;': 'ü',
    '&Aacute;': 'Á',
    '&Eacute;': 'É',
    '&Iacute;': 'Í',
    '&Oacute;': 'Ó',
    '&Uacute;': 'Ú',
    '&Uuml;': 'Ü',
    '&agrave;': 'à',
    '&egrave;': 'è',
    '&igrave;': 'ì',
    '&ograve;': 'ò',
    '&ugrave;': 'ù',
    '&Agrave;': 'À',
    '&Egrave;': 'È',
    '&Igrave;': 'Ì',
    '&Ograve;': 'Ò',
    '&Ugrave;': 'Ù',
    '&acirc;': 'â',
    '&ecirc;': 'ê',
    '&icirc;': 'î',
    '&ocirc;': 'ô',
    '&ucirc;': 'û',
    '&Acirc;': 'Â',
    '&Ecirc;': 'Ê',
    '&Icirc;': 'Î',
    '&Ocirc;': 'Ô',
    '&Ucirc;': 'Û',
    '&auml;': 'ä',
    '&euml;': 'ë',
    '&iuml;': 'ï',
    '&ouml;': 'ö',
    '&yuml;': 'ÿ',
    '&Auml;': 'Ä',
    '&Euml;': 'Ë',
    '&Iuml;': 'Ï',
    '&Ouml;': 'Ö',
    '&atilde;': 'ã',
    '&otilde;': 'õ',
    '&ntilde;': 'ñ',
    '&Atilde;': 'Ã',
    '&Otilde;': 'Õ',
    '&Ntilde;': 'Ñ',
    '&aring;': 'å',
    '&Aring;': 'Å',
    '&aelig;': 'æ',
    '&AElig;': 'Æ',
    '&ccedil;': 'ç',
    '&Ccedil;': 'Ç',
    '&oslash;': 'ø',
    '&Oslash;': 'Ø',
    '&szlig;': 'ß',
    '&oelig;': 'œ',
    '&OElig;': 'Œ',
    '&hellip;': '…',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&laquo;': '«',
    '&raquo;': '»',
    '&bull;': '•',
    '&middot;': '·',
    '&times;': '×',
    '&divide;': '÷',
    '&plusmn;': '±',
    '&sect;': '§',
    '&para;': '¶',
    '&dagger;': '†',
    '&Dagger;': '‡',
    '&euro;': '€',
    '&pound;': '£',
    '&yen;': '¥',
    '&cent;': '¢',
    '&deg;': '°',
    '&trade;': '™',
  }

  let str = raw
  for (const [entity, char] of Object.entries(entities)) {
    str = str.replaceAll(entity, char)
  }

  // XMage writes some entities without their semicolon ("&bull Mardu &mdash; ...", `Modes.java`),
  // so the named pass above never sees them and the raw entity reached the card.
  str = str.replace(/&(bull|mdash|ndash|nbsp|amp|hellip|middot|times|deg)(?![a-z;])/gi, (_, name) => {
    const char = entities[`&${String(name).toLowerCase()};`]
    return char ?? `&${name}`
  })

  // Decodifica entidades numéricas &#123; o &#x1f;
  str = str.replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
  str = str.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  return str
}
