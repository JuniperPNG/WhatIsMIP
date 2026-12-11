/* =================================================================================================
   fix_sums.js — give summation signs their full size inside multi-line display equations
   =================================================================================================
   WHY     The site renders maths as MathML. Inside an `aligned` block, MathML shrinks a sum and
           tucks its limits to the side. Writing \displaystyle\sum restores the textbook look.
   USAGE   node 90_support/tools/fix_sums.js page1.qmd page2.qmd ...     (safe to run more than once)
   ================================================================================================= */
'use strict';
const fs = require('fs');
for (const f of process.argv.slice(2)) {
  let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/\$\$[\s\S]*?\$\$/g, (block) => block.replace(/(?<!\\displaystyle)\\(sum|max|min)(?![a-z])/g, '\\displaystyle\\$1'));
  fs.writeFileSync(f, s);
  console.log(f + ': ' + (s.match(/\\displaystyle\\/g) || []).length + ' display-size operators');
}
