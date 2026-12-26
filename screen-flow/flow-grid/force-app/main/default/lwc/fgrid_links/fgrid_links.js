/**
 * Links inside text, opened where the grid's Open Links in the Same Tab says.
 *
 * Salesforce's lightning-formatted-text and lightning-formatted-rich-text find
 * the addresses in a value and link them, but always to a new tab: the target
 * is written into their templates (formattedText.html, linkTextNodes.js in
 * lightning-base-components). Every other link in the grid follows the
 * setting, so these are drawn here instead.
 *
 * The patterns are Salesforce's own, copied verbatim from lightning/utils
 * linkUtils.js (lightning-base-components, (c) 2025 Salesforce, Inc.), so the
 * same words become links as before. lightning/utils is not a module a
 * customer component may import, which is why they are copied, not imported.
 */

// Verbatim from linkUtils.js urlRegexString.
const URL_PATTERN =
    "((?:(?:https?|ftp):\\/\\/(?:[\\w\\-\\|=%~#\\/+*@\\.,;:\\?!']|&){0,2047}(?:[\\(\\)\\.\\w=\\/+#-]*)[^\\s()\\.<>,;\\[\\]`'\"])|(?:\\b(?:[a-z0-9](?:[-a-z0-9]{0,62}[a-z0-9])?\\.)+(?:AC|AD|AE|AERO|AF|AG|AI|AL|AM|AN|AO|AQ|AR|ARPA|AS|ASIA|AT|AU|AW|AX|AZ|BA|BB|BD|BE|BF|BG|BH|BI|BIZ|BJ|BM|BN|BO|BR|BS|BT|BV|BW|BY|BZ|CA|CAT|CC|CD|CF|CG|CH|CI|CK|CL|CM|CN|CO|COM|COOP|CR|CU|CV|CX|CY|CZ|DE|DJ|DK|DM|DO|DZ|EC|EDU|EE|EG|ER|ES|ET|EU|FI|FJ|FK|FM|FO|FR|GA|GB|GD|GE|GF|GG|GH|GI|GL|GM|GN|GOV|GP|GQ|GR|GS|GT|GU|GW|GY|HK|HM|HN|HR|HT|HU|ID|IE|IL|IM|IN|INFO|INT|IO|IQ|IR|IS|IT|JE|JM|JO|JOBS|JP|KE|KG|KH|KI|KM|KN|KP|KR|KW|KY|KZ|LA|LB|LC|LI|LK|LR|LS|LT|LU|LV|LY|MA|MC|MD|ME|MG|MH|MIL|MK|ML|MM|MN|MO|MOBI|MP|MQ|MR|MS|MT|MU|MUSEUM|MV|MW|MX|MY|MZ|NA|NAME|NC|NE|NET|NF|NG|NI|NL|NO|NP|NR|NU|NZ|OM|ORG|PA|PE|PF|PG|PH|PK|PL|PM|PN|PR|PRO|PS|PT|PW|PY|QA|RE|RO|RS|RU|RW|SA|SB|SC|SD|SE|SG|SH|SI|SJ|SK|SL|SM|SN|SO|SR|ST|SU|SV|SY|SZ|TC|TD|TEL|TF|TG|TH|TJ|TK|TL|TM|TN|TO|TP|TR|TRAVEL|TT|TV|TW|TZ|UA|UG|UK|US|UY|UZ|VA|VC|VE|VG|VI|VN|VU|WF|WS|XN--0ZWM56D|XN--11B5BS3A9AJ6G|XN--80AKHBYKNJ4F|XN--9T4B11YI5A|XN--DEBA0AD|XN--FIQS8S|XN--FIQZ9S|XN--G6W251D|XN--HGBK6AJ7F53BBA|XN--HLCJ6AYA9ESC7A|XN--J6W193G|XN--JXALPDLP|XN--KGBECHTV|XN--KPRW13D|XN--KPRY57D|XN--MGBAAM7A8H|XN--MGBERP4A5D4AR|XN--P1AI|XN--WGBH1C|XN--ZCKZAH|YE|YT|ZA|ZM|ZW)(?!@(?:[a-z0-9](?:[-a-z0-9]{0,62}[a-z0-9])?\\.)+(?:AC|AD|AE|AERO|AF|AG|AI|AL|AM|AN|AO|AQ|AR|ARPA|AS|ASIA|AT|AU|AW|AX|AZ|BA|BB|BD|BE|BF|BG|BH|BI|BIZ|BJ|BM|BN|BO|BR|BS|BT|BV|BW|BY|BZ|CA|CAT|CC|CD|CF|CG|CH|CI|CK|CL|CM|CN|CO|COM|COOP|CR|CU|CV|CX|CY|CZ|DE|DJ|DK|DM|DO|DZ|EC|EDU|EE|EG|ER|ES|ET|EU|FI|FJ|FK|FM|FO|FR|GA|GB|GD|GE|GF|GG|GH|GI|GL|GM|GN|GOV|GP|GQ|GR|GS|GT|GU|GW|GY|HK|HM|HN|HR|HT|HU|ID|IE|IL|IM|IN|INFO|INT|IO|IQ|IR|IS|IT|JE|JM|JO|JOBS|JP|KE|KG|KH|KI|KM|KN|KP|KR|KW|KY|KZ|LA|LB|LC|LI|LK|LR|LS|LT|LU|LV|LY|MA|MC|MD|ME|MG|MH|MIL|MK|ML|MM|MN|MO|MOBI|MP|MQ|MR|MS|MT|MU|MUSEUM|MV|MW|MX|MY|MZ|NA|NAME|NC|NE|NET|NF|NG|NI|NL|NO|NP|NR|NU|NZ|OM|ORG|PA|PE|PF|PG|PH|PK|PL|PM|PN|PR|PRO|PS|PT|PW|PY|QA|RE|RO|RS|RU|RW|SA|SB|SC|SD|SE|SG|SH|SI|SJ|SK|SL|SM|SN|SO|SR|ST|SU|SV|SY|SZ|TC|TD|TEL|TF|TG|TH|TJ|TK|TL|TM|TN|TO|TP|TR|TRAVEL|TT|TV|TW|TZ|UA|UG|UK|US|UY|UZ|VA|VC|VE|VG|VI|VN|VU|WF|WS|XN--0ZWM56D|XN--11B5BS3A9AJ6G|XN--80AKHBYKNJ4F|XN--9T4B11YI5A|XN--DEBA0AD|XN--FIQS8S|XN--FIQZ9S|XN--G6W251D|XN--HGBK6AJ7F53BBA|XN--HLCJ6AYA9ESC7A|XN--J6W193G|XN--JXALPDLP|XN--KGBECHTV|XN--KPRW13D|XN--KPRY57D|XN--MGBAAM7A8H|XN--MGBERP4A5D4AR|XN--P1AI|XN--WGBH1C|XN--ZCKZAH|YE|YT|ZA|ZM|ZW))(?:/[\\w\\-=?/.&;:%~,+@#*]{0,2048}(?:[\\w=/+#-]|\\([^\\s()]*\\)))?(?:$|(?=\\.$)|(?=\\.\\s)|(?=[^\\w\\.]))))";
// Verbatim from linkUtils.js emailRegexString.
const EMAIL_PATTERN = "([\\w-\\.\\+_']{1,64}@(?:[\\w-]){1,255}(?:\\.[\\w-]{1,255}){1,10})";
const NEW_LINE_PATTERN = "(\\r\\n|\\r|\\n)";
const LINK_REGEX = new RegExp(`(${NEW_LINE_PATTERN})|${URL_PATTERN}|${EMAIL_PATTERN}`, "gi");
const NEW_LINE_REGEX = new RegExp(NEW_LINE_PATTERN, "gi");
const WHOLE_NEW_LINE_REGEX = new RegExp(`^${NEW_LINE_PATTERN}$`);
const WHOLE_URL_REGEX = new RegExp(`^${URL_PATTERN}/?$`, "i");
const WHOLE_EMAIL_REGEX = new RegExp(`^${EMAIL_PATTERN}$`, "i");
// formatUrl's test: anything else gets the page's protocol put in front, so
// "www.acme.com" goes to https://www.acme.com rather than a relative path.
const HAS_SCHEME = /^(\/+|\.+|ftp|http(s?):\/\/)/i;

/** The anchor target for the grid's Open Links in the Same Tab setting. */
export function linkTargetFor(openLinksInSameTab) {
    return openLinksInSameTab ? "_self" : "_blank";
}

function httpHref(url) {
    return HAS_SCHEME.test(url) ? url : `${window.location.protocol}//${url}`;
}

function linkPart(link, key, target) {
    if (WHOLE_EMAIL_REGEX.test(link)) {
        // An email opens the mail app, not a page, so it has no tab to choose.
        return { key, isLink: true, value: link, href: `mailto:${link}`, target: null };
    }
    return { key, isLink: true, value: link, href: httpHref(link), target };
}

/**
 * A text value as the parts a template draws: text, line breaks and, when
 * `linkify` is on, links. The same parts lightning-formatted-text makes
 * (parseToFormattedLinkifiedParts in utilsPrivate/linkify.js), with the
 * target added and a key on every part.
 *
 * @param {string} text the stored value
 * @param {boolean} linkify whether addresses become links
 * @param {string} target the links' anchor target
 * @returns {object[]} `{ key, isText|isLink|isNewline, value, href, target }`
 */
export function textParts(text, linkify, target) {
    if (!text || typeof text !== "string") {
        return [];
    }
    if (!linkify) {
        return text.split(NEW_LINE_REGEX).map((part, index) => {
            return index % 2 === 0 ? { key: index, isText: true, value: part } : { key: index, isNewline: true };
        });
    }
    const parts = [];
    let rest = text;
    let match;
    LINK_REGEX.lastIndex = 0;
    while ((match = LINK_REGEX.exec(rest)) !== null) {
        let link = match[0];
        const endsWithQuote = link.endsWith("&quot");
        if (match.index > 0) {
            parts.push({ key: parts.length, isText: true, value: rest.slice(0, match.index) });
        }
        if (endsWithQuote) {
            link = link.slice(0, link.lastIndexOf("&quot"));
        }
        parts.push(
            WHOLE_NEW_LINE_REGEX.test(link)
                ? { key: parts.length, isNewline: true }
                : linkPart(link, parts.length, target)
        );
        if (endsWithQuote) {
            parts.push({ key: parts.length, isText: true, value: "&quot" });
        }
        rest = rest.substring(LINK_REGEX.lastIndex);
        LINK_REGEX.lastIndex = 0;
    }
    if (rest) {
        parts.push({ key: parts.length, isText: true, value: rest });
    }
    return parts;
}

/**
 * A rich text value with every web link opening in `target`: the links its
 * author made, and, when `linkify` is on, the addresses in its text, found as
 * lightning-formatted-rich-text finds them (linkTextNodes.js). The result goes
 * to lightning-formatted-rich-text with its own linking off; its sanitizer
 * keeps `target` (richTextConfig ALLOWED_ATTR) and still removes anything
 * unsafe, so nothing here needs to be trusted.
 *
 * @param {string} html the stored value
 * @param {boolean} linkify whether addresses in the text become links
 * @param {string} target the links' anchor target
 * @returns {string} the value to render
 */
export function retargetRichText(html, linkify, target) {
    if (!html || typeof html !== "string") {
        return html;
    }
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (linkify) {
        linkTextNodes(doc);
    }
    doc.body.querySelectorAll("a[href]").forEach((anchor) => {
        if (/^(mailto|tel):/i.test(anchor.getAttribute("href"))) {
            return;
        }
        anchor.setAttribute("target", target);
        anchor.setAttribute("rel", "noopener");
    });
    // Read, never written: a detached document's markup, handed to
    // lightning-formatted-rich-text, which sanitizes it before it is shown.
    // eslint-disable-next-line @lwc/lwc/no-inner-html
    return doc.body.innerHTML;
}

/** Links the addresses in a document's text; retargetRichText sets their target. */
function linkTextNodes(doc) {
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const replacements = [];
    while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentNode.closest("a")) {
            continue;
        }
        // Salesforce's split: words, with quotes, semicolons and trailing
        // punctuation kept apart so "acme.com." links "acme.com".
        const items = node.nodeValue.split(/(&quot;|;|["']?\s+["']?|["]|[.,!?]+(?=\s|$))/g);
        const fragment = doc.createDocumentFragment();
        let linked = false;
        items.forEach((text, index) => {
            if (!text) {
                return;
            }
            const isWord = index % 2 === 0;
            const href = !isWord
                ? null
                : WHOLE_URL_REGEX.test(text)
                  ? httpHref(text)
                  : WHOLE_EMAIL_REGEX.test(text)
                    ? `mailto:${text}`
                    : null;
            if (href) {
                const anchor = doc.createElement("a");
                anchor.setAttribute("href", href);
                anchor.textContent = text;
                fragment.appendChild(anchor);
                linked = true;
            } else {
                fragment.appendChild(doc.createTextNode(text));
            }
        });
        if (linked) {
            replacements.push([node, fragment]);
        }
    }
    replacements.forEach(([node, fragment]) => node.parentNode.replaceChild(fragment, node));
}
