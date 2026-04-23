const fs = require('fs');
const path = require('path');

const filepath = path.join(__dirname, 'Ignacio Guerra Canamar.html');
const content = fs.readFileSync(filepath, 'latin1');

// ─── 1. Extract the genealogy <ul> block (the big nested one after the prose) ───
// Find the <ul> that starts with Ignacio Guerra Canamar b. 6 Nov 1633
const startIdx = content.indexOf('<ul>\n<li>Ignacio Guerra Canamar b. 6 Nov 1633');
if (startIdx === -1) { console.error('Could not find genealogy list'); process.exit(1); }

// Find matching </ul> by counting nesting
let depth = 0, endIdx = startIdx;
for (let i = startIdx; i < content.length; i++) {
    if (content.substring(i, i + 4) === '<ul>') depth++;
    if (content.substring(i, i + 5) === '</ul>') {
        depth--;
        if (depth === 0) { endIdx = i + 5; break; }
    }
}
const ulBlock = content.substring(startIdx, endIdx);

// ─── 2. Recursive HTML parser for <ul>/<li> tree ───
function parseUL(html, pos) {
    // pos should point at '<ul>'
    pos = skipWS(html, pos);
    if (html.substring(pos, pos + 4) !== '<ul>') return { items: [], pos };
    pos += 4; // skip '<ul>'
    const items = [];
    while (true) {
        pos = skipWS(html, pos);
        if (html.substring(pos, pos + 5) === '</ul>') { pos += 5; break; }
        if (html.substring(pos, pos + 4) === '<li>') {
            const result = parseLI(html, pos);
            items.push(result.item);
            pos = result.pos;
        } else {
            pos++; // skip unexpected char
        }
    }
    return { items, pos };
}

function parseLI(html, pos) {
    pos += 4; // skip '<li>'
    // Collect text until we hit <ul> or </li>
    let text = '';
    let children = [];
    while (pos < html.length) {
        if (html.substring(pos, pos + 4) === '<ul>') {
            const sub = parseUL(html, pos);
            children = sub.items;
            pos = sub.pos;
        } else if (html.substring(pos, pos + 5) === '</li>') {
            pos += 5;
            break;
        } else {
            text += html[pos];
            pos++;
        }
    }
    return { item: { text: text.trim(), children }, pos };
}

function skipWS(html, pos) {
    while (pos < html.length && /\s/.test(html[pos])) pos++;
    return pos;
}

const tree = parseUL(ulBlock, 0);

// ─── 3. Parse person text into structured data ───
const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
// Date pattern: optional "abt"/"ABT", optional day, optional month, then year OR _____
const DATE_RE_STR = `(?:(?:abt|ABT)\\s+)?(?:\\d{1,2}\\s+)?(?:(?:${MONTHS})\\s+)?\\d{4}|_____`;
const DATE_RE = new RegExp(`^(${DATE_RE_STR})`);

// Matches a date that might have day-month-year in various orders
// e.g. "Dec 24 1772", "6 Nov 1633", "1724", "abt 1680", "_____"
function matchDate(str) {
    str = str.trim();
    // Try standard: [abt] [DD] [Mon] YYYY
    let m = str.match(new RegExp(`^((?:(?:abt|ABT)\\s+)?(?:\\d{1,2}\\s+)?(?:(?:${MONTHS})\\s+)?\\d{4}|_____)`));
    if (m) return m[1];
    // Try reversed: Mon DD YYYY (e.g. "Dec 24 1772")
    m = str.match(new RegExp(`^((?:${MONTHS})\\s+\\d{1,2}\\s+\\d{4})`));
    if (m) return m[1];
    return null;
}

function parsePersonText(rawText) {
    // Split by <br> to separate marriage lines
    const segments = rawText.split(/<br>/);
    const firstSeg = segments[0].trim();

    // Skip "see children above" entries
    if (/^see children above/i.test(firstSeg)) {
        return { name: 'see children above', birth: null, death: null, marriages: [] };
    }

    const person = { name: null, birth: null, death: null, marriages: [] };

    // Parse first segment: NAME [b. BIRTH] [d. DEATH] [m. [DATE] SPOUSE [b. BIRTH] [d. DEATH]]
    parseSegment(firstSeg, person, true);

    // Parse additional marriage segments
    for (let i = 1; i < segments.length; i++) {
        let seg = segments[i].trim();
        if (!seg) continue;
        // Should start with "m." or "m "
        if (/^m\.\s/.test(seg)) {
            const marriage = parseMarriageText(seg.substring(2).trim());
            if (marriage) person.marriages.push(marriage);
        }
    }

    return person;
}

function parseSegment(text, person, isFirst) {
    // Find markers: b. d. m. — but only as standalone markers (preceded by space)
    // We'll find positions of all markers
    const markers = [];
    const re = /\s+(b\.|d\.|m\.)\s+/g;
    let match;
    while ((match = re.exec(text)) !== null) {
        markers.push({ type: match[1], pos: match.index, end: match.index + match[0].length });
    }

    if (markers.length === 0) {
        person.name = text;
        return;
    }

    // Name is everything before first marker
    person.name = text.substring(0, markers[0].pos).trim();

    // Process markers in order
    for (let i = 0; i < markers.length; i++) {
        const marker = markers[i];
        const nextMarkerPos = (i + 1 < markers.length) ? markers[i + 1].pos : text.length;
        const value = text.substring(marker.end, nextMarkerPos).trim();

        if (marker.type === 'b.' && person.birth === null) {
            person.birth = value || null;
        } else if (marker.type === 'd.' && person.marriages.length === 0) {
            // Death of the person (before any marriage marker)
            person.death = value || null;
        } else if (marker.type === 'm.') {
            // Marriage: m. [DATE] SPOUSE [b. BIRTH] [d. DEATH]
            // Collect everything from m. to end of text
            const marriageText = text.substring(marker.end).trim();
            const marriage = parseMarriageText(marriageText);
            if (marriage) person.marriages.push(marriage);
            break; // marriage parsing consumes the rest
        } else if (marker.type === 'd.' && person.marriages.length > 0) {
            // This d. belongs to the last spouse — but we already processed via marriage
            // Skip
        }
    }
}

function parseMarriageText(text) {
    if (!text) return null;

    const marriage = { date: null, spouse: null, spouseBirth: null, spouseDeath: null };

    // Try to extract marriage date at the beginning
    const dateMatch = matchDate(text);
    let rest;
    if (dateMatch) {
        marriage.date = dateMatch;
        rest = text.substring(dateMatch.length).trim();
    } else {
        rest = text;
    }

    // Now rest is: SPOUSE_NAME [b. DATE] [d. DATE]
    // Find b. and d. markers for the spouse
    const markers = [];
    const re = /\s+(b\.|d\.)\s+/g;
    let match;
    while ((match = re.exec(rest)) !== null) {
        markers.push({ type: match[1], pos: match.index, end: match.index + match[0].length });
    }

    if (markers.length === 0) {
        marriage.spouse = rest || null;
    } else {
        marriage.spouse = rest.substring(0, markers[0].pos).trim() || null;
        for (let i = 0; i < markers.length; i++) {
            const marker = markers[i];
            const nextPos = (i + 1 < markers.length) ? markers[i + 1].pos : rest.length;
            const value = rest.substring(marker.end, nextPos).trim();
            if (marker.type === 'b.') marriage.spouseBirth = value || null;
            if (marker.type === 'd.') marriage.spouseDeath = value || null;
        }
    }

    return marriage;
}

// ─── 4. Convert tree to JSON ───
function treeToJSON(items) {
    return items.map(item => {
        const person = parsePersonText(item.text);
        if (item.children && item.children.length > 0) {
            person.children = treeToJSON(item.children);
        } else {
            person.children = [];
        }
        return person;
    });
}

const jsonData = treeToJSON(tree.items);

// ─── 5. Write JSON file ───
const outPath = path.join(__dirname, 'ignacio_guerra_canamar.json');
fs.writeFileSync(outPath, JSON.stringify(jsonData, null, 2), 'utf8');

console.log(`Done! Wrote ${outPath}`);
console.log(`Root entries: ${jsonData.length}`);

// Count total persons
function countPersons(items) {
    let count = items.length;
    for (const item of items) {
        if (item.children) count += countPersons(item.children);
    }
    return count;
}
console.log(`Total persons: ${countPersons(jsonData)}`);

// Print first entry as sample
console.log('\nSample (root person):');
const sample = { ...jsonData[0], children: `[${jsonData[0].children.length} children]` };
console.log(JSON.stringify(sample, null, 2));
