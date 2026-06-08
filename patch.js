const fs = require('fs');
const files = fs.readdirSync('.').filter(f => f.endsWith('.html'));
files.forEach(f => {
  if (f === 'conflicts.html') return;
  let content = fs.readFileSync(f, 'utf8');
  if (!content.includes('conflicts.html')) {
    content = content.replace(
      '<a href="ambiguity.html" class="nav-link">13. Ambiguity</a>',
      '<a href="ambiguity.html" class="nav-link">13. Ambiguity</a>\n    <a href="conflicts.html" class="nav-link">14. Conflicts</a>'
    );
    // Also handle cases where it might have an active class
    content = content.replace(
      '<a href="ambiguity.html" class="nav-link active">13. Ambiguity</a>',
      '<a href="ambiguity.html" class="nav-link active">13. Ambiguity</a>\n    <a href="conflicts.html" class="nav-link">14. Conflicts</a>'
    );
    fs.writeFileSync(f, content);
  }
});
console.log('Updated ' + files.length + ' files with conflicts link');
