const fs = require('fs');
const path = require('path');

const filepath = path.join(__dirname, 'Ignacio Guerra Canamar.html');
let content = fs.readFileSync(filepath, 'latin1'); // windows-1252 compatible

// Find the first <pre>...</pre> block
const preMatch = content.match(/<pre>([\s\S]*?)<\/pre>/);
if (!preMatch) {
    console.log("No <pre> tag found");
    process.exit(1);
}

const preContent = preMatch[1];
const preFull = preMatch[0];

// Remove <b>, </b>, <font>, </font> tags
let cleaned = preContent.replace(/<\/?b>/g, '');
cleaned = cleaned.replace(/<font[^>]*>|<\/font>/g, '');

// Replace <br> tags with newlines, then split
cleaned = cleaned.replace(/<br\s*\/?>/g, '\n');
const lines = cleaned.split('\n');

// Parse entries: list of {level, text}
const entries = [];
let currentEntry = null;

for (const rawLine of lines) {
    const lineRstripped = rawLine.replace(/\s+$/, '');

    if (!lineRstripped.trim()) continue;

    // Check for * marker (new entry)
    const m = lineRstripped.match(/^(\s*)\*\s+(.*)/);
    if (m) {
        if (currentEntry !== null) {
            entries.push(currentEntry);
        }
        const indentSpaces = m[1].length;
        const level = Math.floor(indentSpaces / 3);
        const text = m[2].trim();
        currentEntry = { level, text };
    } else {
        // Continuation line (e.g. second marriage)
        if (currentEntry !== null) {
            const contText = lineRstripped.trim();
            if (contText) {
                currentEntry.text += '<br>' + contText;
            }
        }
    }
}

if (currentEntry !== null) {
    entries.push(currentEntry);
}

console.log(`Parsed ${entries.length} entries`);

// Validate: check that level never jumps by more than 1
for (let i = 1; i < entries.length; i++) {
    const prevLvl = entries[i - 1].level;
    const curLvl = entries[i].level;
    if (curLvl > prevLvl + 1) {
        console.log(`WARNING: Level jump from ${prevLvl} to ${curLvl} at entry ${i}: ${entries[i].text.substring(0, 60)}`);
    }
}

// Build nested unordered list HTML
const output = [];
let prevLevel = -1;

for (const { level, text } of entries) {
    if (level > prevLevel) {
        for (let j = 0; j < level - prevLevel; j++) {
            output.push('<ul>');
        }
        output.push(`<li>${text}`);
    } else if (level === prevLevel) {
        output.push('</li>');
        output.push(`<li>${text}`);
    } else {
        for (let j = 0; j < prevLevel - level; j++) {
            output.push('</li>');
            output.push('</ul>');
        }
        output.push('</li>');
        output.push(`<li>${text}`);
    }
    prevLevel = level;
}

// Close all remaining open tags
for (let j = 0; j < prevLevel + 1; j++) {
    output.push('</li>');
    output.push('</ul>');
}

const resultHtml = output.join('\n');

// Replace the first <pre> block in the content
const newContent = content.replace(preFull, resultHtml);

fs.writeFileSync(filepath, newContent, 'latin1');

console.log("Done! First <pre> block converted to nested <ul>/<li> structure.");
