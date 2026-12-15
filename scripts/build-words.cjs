// Generates src/data/*.json from wordlist-english (SCOWL). Run: node scripts/build-words.cjs
const wl = require("wordlist-english");
const fs = require("fs");
const ok = (w) => /^[a-z]{2,20}$/.test(w);
const valid = [...new Set([...wl["english"], ...wl["english/american"], ...wl["english/british"]].filter(ok))].sort();
const common = [...new Set([...wl["english/10"], ...wl["english/20"], ...wl["english/35"]].filter((w) => ok(w) && w.length >= 3 && w.length <= 9))].sort();
fs.writeFileSync(__dirname + "/../src/data/valid.json", JSON.stringify(valid.join(" ")));
fs.writeFileSync(__dirname + "/../src/data/common.json", JSON.stringify(common.join(" ")));
console.log("valid", valid.length, "common", common.length);
