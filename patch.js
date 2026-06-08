const fs = require('fs');
const files = fs.readdirSync('.').filter(f => f.endsWith('.html'));
files.forEach(f => {
  if (f === 'ambiguity.html') return;
  let content = fs.readFileSync(f, 'utf8');
  if (!content.includes('ambiguity.html')) {
    content = content.replace(
      '<a href="practice.html" class="nav-link">12. Practice</a>',
      '<a href="practice.html" class="nav-link">12. Practice</a>\n    <a href="ambiguity.html" class="nav-link">13. Ambiguity</a>'
    );
    fs.writeFileSync(f, content);
  }
});
console.log('Updated ' + files.length + ' files');
